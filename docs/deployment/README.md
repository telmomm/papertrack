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
| `.env.example`       | Settings to copy into `deploy/.env` (never committed)            |

## Requirements

- A Linux server (x86-64 or arm64) with Docker Engine and the Compose plugin. 2 GB of RAM is
  enough until portal accounts (headless browser) arrive; plan for 4 GB after that.
- A domain whose DNS is managed by Cloudflare (free plan).

## First deployment

1. **Domain.** Add the domain to Cloudflare and point its nameservers to Cloudflare.
2. **Tunnel.** In Cloudflare _Zero Trust → Networks → Tunnels_, create a tunnel of type
   _Cloudflared_ and copy its token. Add a _public hostname_ (for example `papertrack.example.org`)
   with service `HTTP` and URL `web:80`.
3. **Code.** On the server:

   ```sh
   git clone https://github.com/telmomm/papertrack.git
   cd papertrack/deploy
   cp .env.example .env
   chmod 600 .env
   ```

4. **Settings.** Edit `deploy/.env`:
   - `PUBLIC_URL` — `https://` plus the public hostname.
   - `POSTGRES_PASSWORD` — a long random value (`openssl rand -base64 32`).
   - `CLOUDFLARE_TUNNEL_TOKEN` — the tunnel token.
5. **Start.**

   ```sh
   docker compose --profile tunnel up -d --build
   docker compose ps
   ```

   `migrate` applies the database migrations and exits; `api` and `worker` start after it.

6. **Check.** `https://<your hostname>/api/v1/health` returns `{"status":"ok", …}`.

In Cloudflare, under _SSL/TLS_, use the _Full_ mode and enable _Always Use HTTPS_.

## Updating

```sh
cd papertrack
git pull
cd deploy
docker compose --profile tunnel up -d --build
```

Migrations run automatically on every start. They are additive; a migration that drops or
rewrites data is announced in the release notes and needs a backup first.

## Trying the stack locally

```sh
cd deploy
cp .env.example .env    # any password; PUBLIC_URL=http://localhost:8080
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

From Milestone S5, also keep a copy of the credential key pair outside the server: without the
private key, stored portal credentials cannot be opened (users would have to enter them again).

## Logs

```sh
docker compose logs -f api worker
```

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
