<p align="center">
  <img src="docs/brand-marketing-kit/assets/social/papertrack-github-header.svg" alt="PaperTrack — Track your scientific manuscripts" />
</p>

# PaperTrack

**An open-source, local-first tracker for scientific manuscript submissions.**

PaperTrack gives researchers a single view of the editorial status of every manuscript they have
submitted to journals and publishers: current status, history of editorial events, and review
times. When a publisher's portal allows it, status updates can be fetched automatically.

> **Status:** early development (Phase 1 — local-first MVP). Not ready for real use yet.
> See the [roadmap](docs/roadmap/README.md).
>
> **Live preview:** https://papertrack.miguelmedinatelmo.workers.dev

## Principles

- **Local-first.** Works without an account. Your data lives in your browser (IndexedDB).
- **Optional cloud.** Accounts and cross-device sync will be opt-in, and the local experience never
  depends on them.
- **Portal-first.** Automatic data comes only from official submission/tracking portals: their
  official APIs, tracking URLs you are authorized to use, or — when you choose to send it — what
  you can already see as an author in a portal after signing in.
- **No email integration.** PaperTrack never reads your mailbox.
- **No editorial-portal passwords.** Ever. PaperTrack never signs in for you and never reads
  cookies or session tokens.
- **Web app only, no extension.** For portals that require signing in (ScholarOne, SNAPP,
  Editorial Manager…) you send PaperTrack what you see, with a "Send to PaperTrack" bookmarklet or
  by pasting the page. It is read in your browser and never sent to a server.
- **Transparency.** Every observed status keeps its source, observation date and confidence level.
  Publisher wording is always preserved; it is only normalized when there is a reliable mapping.

## Architecture at a glance

| Layer         | Technology                                |
| ------------- | ----------------------------------------- |
| Web app       | React + TypeScript + Vite, Tailwind CSS   |
| Local storage | IndexedDB (Dexie)                         |
| API           | Cloudflare Workers                        |
| Cloud data    | Cloudflare D1 (SQLite) — Phase 2          |
| Hosting       | Cloudflare Workers (static assets)        |
| Tooling       | pnpm workspaces, ESLint, Prettier, Vitest |

More detail in [docs/architecture](docs/architecture/README.md).

## Repository layout

```text
apps/
  web/            React single-page application (served by a Cloudflare Worker)
packages/
  domain/         Domain model, schemas and repository interfaces
  storage-local/  Local-first storage in IndexedDB (Dexie)
docs/             Architecture, roadmap, development and deployment docs
  brand-marketing-kit/  Logos, icons, brand guidelines and launch material
```

New packages (Worker, connectors, storage…) are added when a milestone needs them, not before.

## Getting started

Requirements: **Node.js 24 LTS** (see `.nvmrc`; 22.22+ also works, Node 23 does not) and **pnpm 10** (the exact version
is pinned in `package.json` and can be activated with `corepack enable`).

```sh
git clone https://github.com/telmomm/papertrack.git
cd papertrack
pnpm install
pnpm dev          # start the web app at http://localhost:5173
```

Other useful scripts:

```sh
pnpm check        # everything CI runs: format, lint, typecheck, tests, build
pnpm test         # unit tests
pnpm build        # production build
```

See [docs/development](docs/development/README.md) for details.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our
[Code of Conduct](CODE_OF_CONDUCT.md). To report a vulnerability, follow
[SECURITY.md](SECURITY.md) — please do not open a public issue.

## License

[MIT](LICENSE)
