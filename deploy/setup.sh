#!/usr/bin/env bash
# shellcheck disable=SC2016,SC2029
# Deploy PaperTrack to a server and publish it through Cloudflare Tunnel.
#
# Run it from your own computer (not on the server):
#
#   deploy/setup.sh --hostname papertrack.example.org --server user@192.168.1.10
#
# It is safe to run again: the same command updates the server to the latest
# version of the repository. See docs/deployment/README.md.
#
# Requirements on your computer: cloudflared, ssh, openssl, curl, python3.
# Requirements on the server: Linux with SSH access; Docker and git are
# installed if missing (Debian/Ubuntu, asks for sudo).
set -euo pipefail

REPO_URL="https://github.com/telmomm/papertrack.git"
TUNNEL_NAME="papertrack"
REMOTE_DIR="papertrack" # relative to the server user's home
CF_DIR="$HOME/.cloudflared"
CERT="$CF_DIR/papertrack-cert.pem"
HOSTNAME_=""
SERVER=""

usage() {
  cat <<EOF
Usage: $0 --hostname <public hostname> --server <user@host> [options]

  --hostname   Public address of the app, e.g. papertrack.example.org.
               Its domain must already be in your Cloudflare account.
  --server     SSH destination of the server, e.g. user@192.168.1.10.
  --tunnel     Cloudflare Tunnel name (default: $TUNNEL_NAME).
  --dir        Folder on the server, relative to the home folder
               (default: $REMOTE_DIR).
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --hostname) HOSTNAME_="${2:-}"; shift 2 ;;
    --server) SERVER="${2:-}"; shift 2 ;;
    --tunnel) TUNNEL_NAME="${2:-}"; shift 2 ;;
    --dir) REMOTE_DIR="${2:-}"; shift 2 ;;
    -h | --help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done
if [ -z "$HOSTNAME_" ] || [ -z "$SERVER" ]; then
  usage >&2
  exit 2
fi
HOSTNAME_="${HOSTNAME_#https://}"
HOSTNAME_="${HOSTNAME_%/}"

step() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
fail() { printf '\033[31mError: %s\033[0m\n' "$*" >&2; exit 1; }
ask() {
  local answer
  read -r -p "$1 [y/N] " answer
  [ "$answer" = "y" ] || [ "$answer" = "Y" ]
}

# ---------------------------------------------------------------------------
step "Checking tools on this computer"
for tool in ssh openssl curl python3; do
  command -v "$tool" >/dev/null || fail "$tool is not installed."
done
if ! command -v cloudflared >/dev/null; then
  if command -v brew >/dev/null && ask "cloudflared is missing. Install it with Homebrew?"; then
    brew install cloudflared
  else
    fail "Install cloudflared: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
  fi
fi
cloudflared --version

# ---------------------------------------------------------------------------
step "Cloudflare sign-in for this domain"
# `cloudflared tunnel login` stores a certificate for ONE domain in
# ~/.cloudflared/cert.pem. PaperTrack keeps its own copy so that other
# tunnels on this computer (other domains) are not affected.
if [ -f "$CERT" ]; then
  echo "Using $CERT"
else
  echo "A browser window will open. Choose the domain of $HOSTNAME_ and authorize."
  mkdir -p "$CF_DIR"
  backup=""
  if [ -f "$CF_DIR/cert.pem" ]; then
    backup="$CF_DIR/cert.pem.before-papertrack"
    mv "$CF_DIR/cert.pem" "$backup"
  fi
  restore() { if [ -n "$backup" ] && [ -f "$backup" ]; then mv "$backup" "$CF_DIR/cert.pem"; fi; }
  trap restore EXIT
  cloudflared tunnel login
  mv "$CF_DIR/cert.pem" "$CERT"
  chmod 600 "$CERT"
  restore
  trap - EXIT
  echo "Saved $CERT"
fi
cf() { cloudflared tunnel --origincert "$CERT" --loglevel error "$@"; }

# The certificate belongs to one Cloudflare zone (domain). `route dns` with a
# hostname outside it would create "<hostname>.<zone>", so check first.
ZONE="$(python3 - "$CERT" <<'PY'
import base64, json, re, sys, urllib.request
pem = open(sys.argv[1]).read()
block = re.search(r'-----BEGIN ARGO TUNNEL TOKEN-----(.*?)-----END', pem, re.S)
cert = json.loads(base64.b64decode(''.join(block.group(1).split())))
req = urllib.request.Request(
    'https://api.cloudflare.com/client/v4/zones/' + cert['zoneID'],
    headers={'Authorization': 'Bearer ' + cert['apiToken']})
print(json.load(urllib.request.urlopen(req, timeout=20))['result']['name'])
PY
)" || fail "Could not read the Cloudflare domain of $CERT."
echo "Authorized domain: $ZONE"
case "$HOSTNAME_" in
  "$ZONE" | *."$ZONE") ;;
  *) fail "$HOSTNAME_ is not in $ZONE. Use a hostname in $ZONE, or delete $CERT and rerun to authorize another domain." ;;
esac

# ---------------------------------------------------------------------------
step "Tunnel '$TUNNEL_NAME'"
if cf list --name "$TUNNEL_NAME" --output json | grep -q '"id"'; then
  echo "Tunnel exists."
else
  cf create "$TUNNEL_NAME"
fi

step "DNS: $HOSTNAME_ -> tunnel '$TUNNEL_NAME'"
# Fails without changing anything if the hostname already points elsewhere.
cf route dns "$TUNNEL_NAME" "$HOSTNAME_"
echo "OK"

TUNNEL_TOKEN="$(cf token "$TUNNEL_NAME")"
[ -n "$TUNNEL_TOKEN" ] || fail "Could not read the tunnel token."

# ---------------------------------------------------------------------------
step "Connecting to $SERVER"
SOCKET_DIR="$(mktemp -d /tmp/pt.XXXXXX)" # macOS limits socket paths to 104 bytes
SSH_OPTS=(-o ControlMaster=auto -o "ControlPath=$SOCKET_DIR/%C" -o ControlPersist=10m)
# Commands in single quotes are expanded on the server, on purpose.
remote() { ssh "${SSH_OPTS[@]}" "$SERVER" "$@"; }
# Same, with a terminal, for commands that may ask for the sudo password.
remote_tty() { ssh "${SSH_OPTS[@]}" -t "$SERVER" "$@"; }
close_ssh() { ssh "${SSH_OPTS[@]}" -O exit "$SERVER" 2>/dev/null || true; rm -rf "$SOCKET_DIR"; }
trap close_ssh EXIT
remote 'echo "Connected to $(hostname) ($(uname -sm))"'

if ! remote 'command -v git >/dev/null'; then
  ask "git is missing on the server. Install it (apt, needs sudo)?" || fail "Install git on the server."
  remote_tty 'sudo apt-get update && sudo apt-get install -y git'
fi

if ! remote 'docker compose version >/dev/null 2>&1'; then
  if remote 'command -v docker >/dev/null'; then
    echo "Docker is installed but this user cannot use it (or the Compose plugin is missing)."
  fi
  ask "Install Docker on the server with the official script (get.docker.com, needs sudo)?" ||
    fail "Install Docker Engine and the Compose plugin on the server."
  remote_tty 'curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker "$USER"'
  # Group membership applies to new sessions only.
  close_ssh
  SOCKET_DIR="$(mktemp -d /tmp/pt.XXXXXX)" # macOS limits socket paths to 104 bytes
  SSH_OPTS=(-o ControlMaster=auto -o "ControlPath=$SOCKET_DIR/%C" -o ControlPersist=10m)
  remote 'docker compose version' || fail "Docker still not usable. Log in to the server again and rerun."
fi

# ---------------------------------------------------------------------------
step "Code: ~/$REMOTE_DIR"
remote "if [ -d '$REMOTE_DIR/.git' ]; then git -C '$REMOTE_DIR' pull --ff-only; \
  else git clone '$REPO_URL' '$REMOTE_DIR'; fi; git -C '$REMOTE_DIR' log --oneline -1"

step "Settings: ~/$REMOTE_DIR/deploy/.env"
# Values already on the server are kept: the database was created with its
# password, and the ORCID client only has to be entered once.
REMOTE_ENV="$(remote "cat '$REMOTE_DIR/deploy/.env' 2>/dev/null" || true)"
current() { printf '%s\n' "$REMOTE_ENV" | sed -n "s/^$1=//p" | tail -1; }

POSTGRES_PASSWORD="$(current POSTGRES_PASSWORD)"
if [ -z "$POSTGRES_PASSWORD" ]; then
  POSTGRES_PASSWORD="$(openssl rand -hex 32)"
  echo "Generated a new database password."
else
  echo "Kept the existing database password."
fi

ORCID_CLIENT_ID="$(current ORCID_CLIENT_ID)"
ORCID_CLIENT_SECRET="$(current ORCID_CLIENT_SECRET)"
if [ -z "$ORCID_CLIENT_ID" ] || [ -z "$ORCID_CLIENT_SECRET" ]; then
  echo "ORCID sign-in: register a Public API client at https://orcid.org/developer-tools"
  echo "with the redirect URI https://$HOSTNAME_/api/v1/auth/orcid/callback"
  echo "(leave empty to skip: the app runs with sign-in disabled)."
  if [ -t 0 ]; then
    read -r -p "ORCID client ID: " ORCID_CLIENT_ID || true
    if [ -n "$ORCID_CLIENT_ID" ]; then
      read -r -s -p "ORCID client secret (hidden): " ORCID_CLIENT_SECRET || true
      echo
    fi
  fi
  [ -n "$ORCID_CLIENT_SECRET" ] || ORCID_CLIENT_ID=""
else
  echo "Kept the existing ORCID client ($ORCID_CLIENT_ID)."
fi
case "$ORCID_CLIENT_ID" in
  "" | APP-*) ;;
  *) fail "An ORCID client ID looks like APP-XXXXXXXXXXXXXXXX." ;;
esac

# Secrets travel over SSH stdin, never as command-line arguments.
printf '%s\n' \
  "# Written by deploy/setup.sh. Rerunning it keeps the password and the ORCID client." \
  "PUBLIC_URL=https://$HOSTNAME_" \
  "POSTGRES_PASSWORD=$POSTGRES_PASSWORD" \
  "CLOUDFLARE_TUNNEL_TOKEN=$TUNNEL_TOKEN" \
  "ORCID_CLIENT_ID=$ORCID_CLIENT_ID" \
  "ORCID_CLIENT_SECRET=$ORCID_CLIENT_SECRET" |
  remote "umask 077 && cat > '$REMOTE_DIR/deploy/.env'"
unset POSTGRES_PASSWORD TUNNEL_TOKEN ORCID_CLIENT_SECRET REMOTE_ENV

# ---------------------------------------------------------------------------
step "Vault key: ~/$REMOTE_DIR/deploy/secrets"
# Made on the server and never copied off it by this script (ADR 0002).
remote "'$REMOTE_DIR/deploy/vault-key.sh' init"

# ---------------------------------------------------------------------------
step "Building and starting the containers (the first build takes a few minutes)"
remote "cd '$REMOTE_DIR/deploy' && \
  APP_VERSION=\$(git rev-parse --short HEAD) docker compose --profile tunnel up -d --build --remove-orphans && \
  docker image prune -f >/dev/null && docker compose --profile tunnel ps"

# ---------------------------------------------------------------------------
step "Checking https://$HOSTNAME_/api/v1/health"
for _ in $(seq 1 30); do
  if body="$(curl -fsS --max-time 10 "https://$HOSTNAME_/api/v1/health" 2>/dev/null)"; then
    echo "$body"
    printf '\n\033[32mPaperTrack is online: https://%s\033[0m\n' "$HOSTNAME_"
    exit 0
  fi
  sleep 10
done
# A new domain may not resolve yet on this network (cached "does not exist").
# Ask Cloudflare's resolver directly to tell DNS delays from real failures.
ip="$(curl -fsS --max-time 10 -H 'accept: application/dns-json' \
  "https://cloudflare-dns.com/dns-query?name=$HOSTNAME_&type=A" 2>/dev/null |
  sed -n 's/.*"type":1,"TTL":[0-9]*,"data":"\([0-9.]*\)".*/\1/p')"
if [ -n "$ip" ] && body="$(curl -fsS --max-time 10 --resolve "$HOSTNAME_:443:$ip" \
  "https://$HOSTNAME_/api/v1/health" 2>/dev/null)"; then
  echo "$body"
  printf '\n\033[32mPaperTrack is online: https://%s\033[0m\n' "$HOSTNAME_"
  echo "Your network does not resolve $HOSTNAME_ yet (DNS cache of a new domain);"
  echo "it will open in your browser once that cache expires, usually within hours."
  exit 0
fi
echo "The app did not answer yet. Logs on the server:" >&2
echo "  ssh $SERVER 'cd $REMOTE_DIR/deploy && docker compose --profile tunnel logs --tail 50'" >&2
exit 1
