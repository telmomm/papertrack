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
    SP[Sign-in portal in another tab: ScholarOne, SNAPP…] -->|bookmarklet or paste, started by the user| FE
```

## Connector runtimes

| Runtime | For                                                                      | Source type                             |
| ------- | ------------------------------------------------------------------------ | --------------------------------------- |
| Browser | Official endpoints that allow cross-origin calls (e.g. Elsevier tracker) | `official_api`, `official_tracking_url` |
| Worker  | Endpoints a browser cannot call; scheduled tracking (Phase 2)            | `official_api`, `official_tracking_url` |
| Capture | Portals that require the author to sign in                               | `official_portal_capture`               |

Browser connectors are preferred: the request goes from the user's browser straight to the
publisher, so tracking links never reach PaperTrack servers. Connectors implement the contract in
[`packages/connector-core`](../../packages/connector-core) and live in [`connectors/`](../../connectors).
Documented connectors: [Elsevier Track your submission](../connectors/elsevier-track-url.md).

PaperTrack is a web app only, with no browser extension. A browser does not let one site read
another site's pages with the user's session, so for sign-in portals the author sends what they
see: a "Send to PaperTrack" bookmarklet reads the visible text of the portal page and opens
PaperTrack's import page, handing the text over with `postMessage` (never through a server, and
not in the URL, which browsers keep in their history), or the author pastes the page.
Portal readers parse the capture in the browser, show a preview, and store only the extracted
fields after confirmation. PaperTrack never logs in, reads cookies or acts on the user's behalf.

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
| Portal capture | Bookmarklet + TS readers   | Parse what the author sees in portals  | 1     |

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
