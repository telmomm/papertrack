# Deployment

PaperTrack runs on one server with Docker Compose and is published on your domain through
[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/):
the server opens an outbound connection to Cloudflare, so it needs no public IP address and no
open ports. Everything lives in [`deploy/`](../../deploy).

| File                 | Purpose                                                          |
| -------------------- | ---------------------------------------------------------------- |
| `Dockerfile`         | Multi-stage build: `web` (Caddy + SPA), `api`, `worker` images   |
| `Caddyfile`          | Static SPA, `/api` proxy, security headers                       |
| `compose.yaml`       | Production stack (see [architecture](../architecture/README.md)) |
| `compose.local.yaml` | Publishes `web` on `127.0.0.1:8080` to try the stack locally     |
| `compose.dev.yaml`   | PostgreSQL only, for development                                 |
| `backup/backup.sh`   | Daily `pg_dump` with rotation                                    |
| `vault-key.sh`       | Vault key pair: create, rotate, prune (below)                    |
| `setup.sh`           | One-command deployment from your computer (below)                |
| `.env.example`       | Settings for `deploy/.env` (never committed)                     |

## Requirements

- **Server:** Linux (x86-64 or arm64; Debian or Ubuntu if Docker has to be installed) reachable by
  SSH from your computer. 2 GB of RAM is enough until portal accounts (headless browser) arrive;
  plan for 4 GB after that. The script installs Docker and git if they are missing.
- **Domain** whose DNS is managed by Cloudflare (free plan). A domain bought with Cloudflare
  Registrar already is; otherwise add it in the Cloudflare dashboard and change its nameservers
  at the registrar (the only manual step).
- **Your computer:** `cloudflared` (`brew install cloudflared`), `ssh`, `openssl`, `curl`.

## ORCID client (sign-in)

Users sign in with ORCID. Register a free **Public API** client once:

1. Sign in at https://orcid.org and open _Developer tools_ (https://orcid.org/developer-tools).
2. Register the application: name `PaperTrack`, website `https://<hostname>`, and redirect URI
   `https://<hostname>/api/v1/auth/orcid/callback`.
3. Keep the **Client ID** (`APP-…`) and **Client secret** at hand: `deploy/setup.sh` asks for them
   the first time and stores them only in `deploy/.env` on the server.

Without a client the app runs with sign-in disabled. To test against ORCID's sandbox instead, add
`ORCID_BASE_URL=https://sandbox.orcid.org` to `deploy/.env` and use a sandbox client.

## Deploy (and update)

From the repository on your computer:

```sh
deploy/setup.sh --hostname papertrack.example.org --server user@192.168.1.10
```

The script uses the `cloudflared` CLI, so nothing is configured by hand in the dashboard:

1. **Sign-in.** The first time, a browser window opens: choose the domain and authorize. The
   certificate is saved as `~/.cloudflared/papertrack-cert.pem`, so tunnels of other domains on
   the same computer (which use `~/.cloudflared/cert.pem`) are not affected.
2. **Tunnel.** Creates the tunnel `papertrack` if it does not exist.
3. **DNS.** Points the hostname to the tunnel (a proxied CNAME). If the hostname already points
   elsewhere it stops without changing anything.
4. **Server.** Over SSH: installs Docker and git if missing (asks first, needs `sudo`), clones the
   repository into `~/papertrack` or pulls the latest version.
5. **Settings.** Writes `~/papertrack/deploy/.env` (mode 600) with `PUBLIC_URL`, the tunnel token,
   the database password and the ORCID client. A new password is generated only the first time,
   and the ORCID client is asked for only while the server has none; later runs keep both.
   Secrets travel over SSH input, never as command arguments.
6. **Start.** `docker compose --profile tunnel up -d --build`: `migrate` applies the database
   migrations and exits, then `api` and `worker` start, and `cloudflared` connects the tunnel to
   `web`.
7. **Check.** Waits until `https://<hostname>/api/v1/health` answers `ok`.

**Updating** is the same command: it pulls the latest code, rebuilds and restarts. Migrations run
automatically on every start. They are additive; a migration that drops or rewrites data is
announced in the release notes and needs a backup first.

Options: `--tunnel <name>` (default `papertrack`), `--dir <folder>` on the server (default
`papertrack`, relative to the home folder).

### Useful commands

```sh
cloudflared tunnel --origincert ~/.cloudflared/papertrack-cert.pem list     # tunnels
cloudflared tunnel --origincert ~/.cloudflared/papertrack-cert.pem info papertrack
ssh user@server 'cd papertrack/deploy && docker compose --profile tunnel ps'
ssh user@server 'cd papertrack/deploy && docker compose --profile tunnel logs -f api worker'
```

### Without the script

On the server: clone the repository, copy `deploy/.env.example` to `deploy/.env`, fill it in
(the tunnel token comes from `cloudflared tunnel token papertrack`), run `./vault-key.sh init`
and `docker compose --profile tunnel up -d --build` in `deploy/`.

## Trying the stack locally

```sh
cd deploy
cp .env.example .env    # any password; PUBLIC_URL=http://localhost:8080
./vault-key.sh init
docker compose -f compose.yaml -f compose.local.yaml up -d --build
open http://localhost:8080
docker compose -f compose.yaml -f compose.local.yaml down -v   # stop and delete data
```

## Backups and restore

The `backup` service writes `papertrack-<UTC timestamp>.sql.gz` to `deploy/backups/` (or `BACKUP_DIR`)
once a day and deletes files older than `BACKUP_KEEP_DAYS` (default 14). Copy that folder off
the server regularly. To restore into an empty database:

```sh
docker compose stop api worker
gunzip -c backups/papertrack-<timestamp>.sql.gz | docker compose exec -T postgres \
  psql -U papertrack -d papertrack
docker compose start api worker
```

Database backups contain tracking links and portal credentials only sealed. **Keep a copy of
`deploy/secrets/vault-private.pem` outside the server, apart from the database backups**: without
it, sealed values cannot be opened and users must enter their tracking links and portal
accounts again (nothing else is lost).

## Vault keys

Tracking links and portal credentials are sealed with the vault's public key; only the `worker`
holds the private key ([ADR 0002](../adr/0002-sealed-portal-credentials.md)). `setup.sh` creates
the key pair on the server, in `deploy/secrets/` (mode 600, never copied off by the script):
`vault-private.pem` is mounted only into `worker`, `vault-public.pem` only into `api`.

To rotate the key (yearly, or if the private key may have leaked), on the server in `deploy/`:

```sh
./vault-key.sh rotate                              # new key first; the old one stays
docker compose up -d --force-recreate api worker   # the worker reseals old values
docker compose logs worker | grep 'vault reseal'   # until nothing is left to reseal
./vault-key.sh prune                               # keep only the new key
docker compose up -d --force-recreate worker
```

`./vault-key.sh status` lists the key ids (the worker logs the current one at start).

## Logs

`api` and `worker` log one JSON object per line. Logs never contain credentials, cookies, tracking
links or manuscript titles.

## Browser-only version (legacy)

Until the server version is live, the browser-only version is still deployed on Cloudflare
Workers static assets from [`wrangler.jsonc`](../../wrangler.jsonc): every push to `main` builds
`apps/web` and deploys it (_Workers Builds_). Manual deploy: `pnpm deploy:web`. It is retired
after the cutover (Milestone S8), when its users can import their exported data.

## Rules

- Secrets live only in `deploy/.env` on the server (mode 600) or in GitHub Actions secrets — never
  in Git, never in images, never in `VITE_*` variables.
- Paid services are never enabled automatically.
- Destructive database migrations are never run automatically.
