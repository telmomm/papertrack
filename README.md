<p align="center">
  <img src="docs/brand-marketing-kit/assets/social/papertrack-github-header.svg" alt="PaperTrack — Track your scientific manuscripts" />
</p>

# PaperTrack

**An open-source tracker for the editorial status of scientific manuscript submissions.**

Add a submission — or connect your account on a publisher's portal — and PaperTrack follows its
editorial status for you: current status, history of editorial events and review times, updated
in the background.

> **Status:** early development. The architecture moved from a browser-only app to a self-hosted
> server (see [ADR 0001](docs/adr/0001-self-hosted-server.md)); the [roadmap](docs/roadmap/README.md)
> tracks progress. Not ready for real use yet.
>
> **Live preview (browser-only version):** https://papertrack.miguelmedinatelmo.workers.dev

## Principles

- **Automatic tracking first.** Adding a submission asks for as little as possible: a tracking link
  or a portal account. Journal, title, manuscript number and status come from the portal.
- **Official author sources only.** Data comes from what the author can see: official APIs,
  personal tracking links, and the author's own pages on submission portals — never editor or
  reviewer areas.
- **Read only.** PaperTrack never submits forms, answers invitations or acts on a portal.
- **Portal credentials are optional and sealed.** Only asked for portals without tracking links,
  encrypted so that only the background worker can read them, never shown or logged, deletable at
  any time.
- **No email integration.** PaperTrack never reads your mailbox.
- **Transparency.** Every status keeps its source, observation date, original wording and
  confidence. An unknown status is never turned into an invented one.
- **Your data.** Full JSON export and complete account deletion.

## Architecture at a glance

| Layer    | Technology                                                    |
| -------- | ------------------------------------------------------------- |
| Web app  | React + TypeScript + Vite, Tailwind CSS                       |
| API      | Node.js 24 + Hono                                             |
| Worker   | Node.js 24, pg-boss job queue, Playwright for portals         |
| Database | PostgreSQL 17 (Drizzle ORM)                                   |
| Sign-in  | ORCID                                                         |
| Hosting  | Self-hosted with Docker Compose, exposed by Cloudflare Tunnel |
| Tooling  | pnpm workspaces, ESLint, Prettier, Vitest                     |

More detail in [docs/architecture](docs/architecture/README.md).

## Repository layout

```text
apps/
  web/                 React single-page application
  api/                 HTTP API (/api/v1)
  worker/              Background jobs: scheduled checks, connectors
packages/
  domain/              Domain model, schemas, vocabulary, publisher catalogue
  connector-core/      Connector contract and how observations are applied
  db/                  PostgreSQL schema and migrations (Drizzle)
  storage-local/       Browser storage (IndexedDB) — kept to migrate existing data
connectors/
  elsevier-track-url/  Elsevier "Track your submission"
deploy/                Dockerfile, compose files, Caddy, backups, setup.sh
docs/                  Architecture, ADRs, roadmap, development and deployment
```

## Getting started

Requirements: **Node.js 24 LTS** (see `.nvmrc`), **pnpm 10** (`corepack enable`) and **Docker**.

```sh
git clone https://github.com/telmomm/papertrack.git
cd papertrack
pnpm install
cp .env.example .env
docker compose -f deploy/compose.dev.yaml up -d   # PostgreSQL for development
pnpm dev                                           # web :5173, api :3000, worker
```

Run the whole stack in containers instead:

```sh
cd deploy && cp .env.example .env   # fill in POSTGRES_PASSWORD and PUBLIC_URL
docker compose -f compose.yaml -f compose.local.yaml up -d --build   # http://localhost:8080
```

Deploy to your own server, published on your domain through Cloudflare Tunnel, with one command
from your computer:

```sh
deploy/setup.sh --hostname papertrack.example.org --server user@your-server
```

See [docs/development](docs/development/README.md) and [docs/deployment](docs/deployment/README.md).

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our
[Code of Conduct](CODE_OF_CONDUCT.md). To report a vulnerability, follow
[SECURITY.md](SECURITY.md) — please do not open a public issue.

## License

[MIT](LICENSE)
