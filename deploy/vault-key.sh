#!/usr/bin/env bash
# Vault keys (ADR 0002): the worker's private keys and the api's public key.
#
#   deploy/vault-key.sh init     create the key pair if there is none (idempotent)
#   deploy/vault-key.sh rotate   add a new key; the old one stays to open old values
#   deploy/vault-key.sh prune    keep only the newest key (after the worker resealed)
#   deploy/vault-key.sh status   show the key ids
#
# Files, in deploy/secrets/ (never committed, not in database backups):
#   vault-private.pem  private keys, newest first: mounted only into the worker
#   vault-public.pem   public key of the newest: mounted only into the api
#
# Back up vault-private.pem somewhere safe and separate from the database
# backups. Without it, tracking links and portal accounts must be entered again.
set -euo pipefail

DIR="${VAULT_KEY_DIR:-$(cd "$(dirname "$0")" && pwd)/secrets}"
PRIVATE="$DIR/vault-private.pem"
PUBLIC="$DIR/vault-public.pem"

# The containers read the keys as user `node` (uid 1000).
check_owner() {
  if [ "$(uname)" = Linux ] && [ "$(id -u)" != 1000 ]; then
    echo "Note: run as uid 1000, or make $PRIVATE readable by uid 1000 (the worker's user)." >&2
  fi
}

new_key() { openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 2>/dev/null; }

# Public key of the first (newest) private key.
write_public() {
  awk '/-----BEGIN/{n++} n==1' "$PRIVATE" | openssl pkey -pubout -out "$PUBLIC.tmp"
  chmod 644 "$PUBLIC.tmp"
  mv "$PUBLIC.tmp" "$PUBLIC"
}

key_ids() {
  # Same id as @papertrack/vault: base64url(sha256(SPKI DER)), first 16 characters.
  awk '/-----BEGIN/{n++; f=sprintf("%s/.key.%d", dir, n)} {print > f}' dir="$DIR" "$PRIVATE"
  for file in "$DIR"/.key.*; do
    openssl pkey -in "$file" -pubout -outform DER 2>/dev/null |
      openssl dgst -sha256 -binary | openssl base64 -A | tr '+/' '-_' | tr -d '=' | cut -c1-16
    rm -f "$file"
  done
}

umask 077
mkdir -p "$DIR"

case "${1:-}" in
  init)
    if [ -s "$PRIVATE" ]; then
      echo "Vault key exists: $(key_ids | head -1)"
    else
      new_key > "$PRIVATE"
      echo "Created a vault key: $(key_ids | head -1)"
      echo "Back up $PRIVATE somewhere safe (not with the database backups)."
    fi
    chmod 600 "$PRIVATE"
    write_public
    check_owner
    ;;
  rotate)
    [ -s "$PRIVATE" ] || { echo "No vault key yet: run init first." >&2; exit 1; }
    { new_key; cat "$PRIVATE"; } > "$PRIVATE.tmp"
    chmod 600 "$PRIVATE.tmp"
    mv "$PRIVATE.tmp" "$PRIVATE"
    write_public
    echo "New vault key: $(key_ids | head -1). Restart api and worker:"
    echo "  docker compose up -d --force-recreate api worker"
    echo "The worker reseals old values (log: 'vault reseal'); then run: $0 prune"
    ;;
  prune)
    [ -s "$PRIVATE" ] || { echo "No vault key." >&2; exit 1; }
    awk '/-----BEGIN/{n++} n==1' "$PRIVATE" > "$PRIVATE.tmp"
    chmod 600 "$PRIVATE.tmp"
    mv "$PRIVATE.tmp" "$PRIVATE"
    echo "Kept only $(key_ids | head -1). Restart the worker: docker compose up -d --force-recreate worker"
    ;;
  status)
    [ -s "$PRIVATE" ] || { echo "No vault key." >&2; exit 1; }
    echo "Vault keys, newest first:"
    key_ids | sed 's/^/  /'
    ;;
  *)
    sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
    exit 1
    ;;
esac
