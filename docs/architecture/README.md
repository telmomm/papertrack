# Architecture overview

```mermaid
flowchart TB
    U[User] --> P[Cloudflare Workers static assets]
    P --> FE[React + TypeScript]
    FE --> IDB[(IndexedDB / Dexie)]
    FE -->|HTTPS| W[Cloudflare Worker API]
    W --> D1[(Cloudflare D1)]
    W --> C[Connector engine]
    CRON[Cron Triggers] --> W
    C --> E[Publisher portals / official APIs]
```

## Building blocks

| Component      | Technology                 | Responsibility                         | Phase |
| -------------- | -------------------------- | -------------------------------------- | ----- |
| Web app        | React, TypeScript, Vite    | User interface (static SPA)            | 1     |
| UI             | Tailwind CSS (+ shadcn/ui) | Visual system                          | 1     |
| Local storage  | IndexedDB + Dexie          | All user data in local mode            | 1     |
| API            | Cloudflare Workers         | HTTP API, connectors, rate limiting    | 1     |
| Validation     | Zod                        | Input validation and shared contracts  | 1     |
| Cloud database | Cloudflare D1 (SQLite)     | Synchronized data, jobs                | 2     |
| Jobs           | Cloudflare Cron Triggers   | Scheduled tracking                     | 2     |
| Tests          | Vitest, Playwright         | Unit, integration and end-to-end tests | 1     |
| CI/CD          | GitHub Actions, Wrangler   | Checks and deployment                  | 1     |

## Layering rules

The domain and the connectors must not depend on React, Dexie, D1 or Cloudflare-specific APIs.
Interfaces separate:

- **Domain** — manuscripts, submissions, events and statuses (`packages/domain`).
- **Persistence** — repository interfaces in `packages/domain`; local implementation in
  `packages/storage-local` (Dexie); cloud (D1) in Phase 2. See [data model](../data-model/README.md).
- **Connectors** — data acquisition from publisher portals.
- **Transport** — the HTTP API.
- **Scheduling** — manual or scheduled execution.

This lets the domain and normalization logic run unchanged in the browser and in the Worker.

## Internal packages

Workspace packages are consumed as TypeScript source (`"exports": "./src/index.ts"`); the
consuming bundler (Vite for the web app, Wrangler for the Worker) compiles them. There is no
separate build step for internal packages. New packages are created only when a milestone gives
them a real responsibility.

## Data provenance

Every observation keeps:

- `rawStatus` — the publisher's original wording, always preserved.
- `normalizedStatus` — only when a reliable mapping exists, otherwise `null`.
- `sourceType` — `official_api`, `official_tracking_url`, `manual_user_input` or `derived`.
- `confidence` — `confirmed`, `inferred`, `manual` or `unknown`.
- `occurredAt` (date reported by the source, if any) vs. `observedAt` (when PaperTrack saw it).

Unknown data is `null`, never zero. Editorial events are append-only.
