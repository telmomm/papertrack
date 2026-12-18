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
    C --> E[Official APIs / tracking URLs]
    subgraph B[User's browser]
      FE
      IDB
      X[PaperTrack extension, optional]
    end
    X -->|messages, PaperTrack origins only| FE
    X -->|session the user opened| SP[Portals that require sign-in: ScholarOne, SNAPP, Editorial Manager…]
```

## Connector runtimes

| Runtime   | For                                                | Source type                             |
| --------- | -------------------------------------------------- | --------------------------------------- |
| Worker    | Official APIs and tracking URLs that need no login | `official_api`, `official_tracking_url` |
| Extension | Portals that require the author to sign in         | `official_portal_session`               |

Extension connectors run in the user's browser, read only the pages the author can already see,
and hand structured status data (never cookies, tokens or full HTML) to the web app, which stores
it locally. They never log in, submit forms or act on the user's behalf. The web app is fully
usable without the extension.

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
| Extension      | Manifest V3, TypeScript    | Read portals that require sign-in      | 1     |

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

## Web app structure

```text
apps/web/src/
  app/          Router, layout, error boundary, confirmation dialog
  components/   Small, dependency-free UI building blocks (Tailwind)
  data/         Local store instance, reactive hooks, view-model summaries, sample data
  features/     One folder per area: dashboard, manuscripts, submissions, timeline, status, settings
  lib/          Pure helpers (dates)
  test/         Test setup and full-app flow tests
```

Decisions:

- **Routing:** React Router (data router). Workers static assets serve `index.html` for unknown
  paths, so deep links work.
- **Local data:** pages read through `dexie-react-hooks` live queries, so every view updates
  automatically when IndexedDB changes — including from another tab. Writes always go through
  domain functions (`createX`/`updateX`) and the store, which validate them. Hooks return
  `undefined` while loading and `null` when an entity does not exist.
- **Derived state:** a submission's current status, whether it is closed, and its last activity
  are computed from its events (`data/summaries.ts`), never stored.
- **UI kit:** a handful of local components instead of a component library, until a screen needs
  something more complex (shadcn/ui remains the candidate). Confirmations use the native
  `<dialog>` element.
- **Bundle:** vendor code is split into long-lived `react`, `router` and `data` chunks so app
  releases do not invalidate cached libraries.
- **Tests:** full-app flows render the real routes against an in-memory IndexedDB
  (`fake-indexeddb`) in jsdom, using Testing Library.
