# Architecture overview

PaperTrack is a multi-user web application running on a self-hosted server with Docker Compose,
exposed to the Internet through Cloudflare Tunnel. Why: [ADR 0001](../adr/0001-self-hosted-server.md).

```mermaid
flowchart LR
    U[User's browser] -->|HTTPS| CF[Cloudflare: DNS + TLS]
    CF -->|outbound tunnel| T[cloudflared]
    subgraph S[Self-hosted server · Docker Compose]
      T --> W[web · Caddy: SPA + /api proxy]
      W --> A[api · Node + Hono]
      A --> DB[(postgres)]
      K[worker · Node + pg-boss + Playwright] --> DB
      M[migrate · runs once per deploy] --> DB
      B[backup · daily pg_dump] --> DB
    end
    A -->|OAuth| O[ORCID]
    K -->|HTTP| E[Elsevier tracker API]
    K -->|headless browser| P[ScholarOne · SNAPP · …]
```

## Services

| Service       | Image                          | Responsibility                                                                                      |
| ------------- | ------------------------------ | --------------------------------------------------------------------------------------------------- |
| `web`         | Caddy + SPA build              | Serves the React app, proxies `/api/*` to `api`, sets security headers (CSP, HSTS…)                 |
| `api`         | Node 24                        | `/api/v1`: sessions, ORCID sign-in, user data, portal accounts (seals credentials), enqueues checks |
| `worker`      | Node 24 (+ Playwright from S6) | Scheduled and on-demand checks; runs connectors; the only process that can open credentials         |
| `postgres`    | PostgreSQL 17                  | All data and the job queue                                                                          |
| `migrate`     | same as `api`                  | Applies SQL migrations, then exits; `api` and `worker` start after it succeeds                      |
| `backup`      | PostgreSQL 17                  | Daily compressed `pg_dump`, rotated                                                                 |
| `cloudflared` | Cloudflare                     | Outbound tunnel exposing `web` on the domain; no open ports on the server                           |

Networks: `internal` (no Internet access) joins `postgres` with the services that use it; `edge`
joins `web`, `api` and `cloudflared`; `egress` (Internet) is given only to `worker` and
`cloudflared`. Only `web` is reachable through the tunnel.

## Request flow

1. The browser loads the SPA from `web` and calls `/api/v1/…` on the same origin (cookie session,
   no CORS).
2. `api` validates input with Zod, reads and writes PostgreSQL, and enqueues jobs.
3. `worker` picks up jobs (`tracking-check`, `portal-account-test`, `sync-portal-account`, the
   `schedule` cron), runs the
   matching connector and stores the observation: it fills empty fields, appends a status event
   when the status changes, and records a snapshot.

## API

All routes live under `/api/v1` and answer JSON with `Cache-Control: no-store`. Errors use
`{ "error": { "code", "message" } }`. Requests other than `GET` must come from the app's own
origin.

| Route                              | Purpose                                                               |
| ---------------------------------- | --------------------------------------------------------------------- |
| `GET /health`                      | Status, version and database reachability                             |
| `GET /session`                     | Signed-in user (`orcid`, `displayName`) or `null`; sign-in options    |
| `GET /auth/orcid/start`            | Redirects to ORCID; `returnTo` (same-site path) is where to come back |
| `GET /auth/orcid/callback`         | ORCID returns here; creates the session                               |
| `POST /auth/logout`                | Ends the session                                                      |
| `DELETE /account`                  | Deletes the user and all their data                                   |
| `/data/…`                          | The signed-in user's data (below)                                     |
| `GET /data/submissions/:id/check`  | Automatic checks: last check, last error, next check                  |
| `POST /data/submissions/:id/check` | Check now (queued for the worker; at most every 10 min, else `429`)   |
| `GET /portal-accounts`             | Portal accounts: portal, masked username, status; never credentials   |
| `POST /portal-accounts`            | Connect an account; credentials are sealed on arrival                 |
| `PATCH /portal-accounts/:id`       | Change the name, or replace username and password together            |
| `DELETE /portal-accounts/:id`      | Disconnect: deletes the account and its sealed values                 |
| `POST /portal-accounts/:id/test`   | Test the sign-in (queued; at most once a minute, else `429`)          |

The `/data` routes mirror the store interface (`PaperTrackStore`), one route per operation:
`manuscripts`, `submissions`, `tracked`, `events`, `snapshots` and `observations` (list, get,
`PUT` to insert or replace, append, delete), `GET /data/export`, `PUT /data` (replace everything
with a validated export) and `DELETE /data`. They need a session and act only on that user's rows;
validation errors answer `400` with the list of issues, missing records `404`, rule violations
`409`.

Sign-in uses ORCID's `/authenticate` scope: it proves who the user is and nothing else; the ORCID
access token is not kept. Sessions are random 256-bit tokens in a `__Host-pt_session` cookie; the
database stores only their SHA-256 hash. They last 30 days, are renewed when used past half their
life, and the worker deletes expired ones. In development (`AUTH_DEV_LOGIN=true`, refused in
production) `GET /auth/dev?orcid=…` signs in without ORCID.

## Connectors

| Kind           | Example                          | Runs in                                                        | Source type               |
| -------------- | -------------------------------- | -------------------------------------------------------------- | ------------------------- |
| Tracking link  | Elsevier "Track your submission" | `worker` (HTTP) when signed in; the browser without an account | `official_tracking_url`   |
| Portal account | ScholarOne (IEEE), SNAPP         | `worker`, headless browser with the user's sealed credentials  | `official_portal_session` |
| Official API   | none available yet               | `worker`                                                       | `official_api`            |

Contract and observation logic: [`packages/connector-core`](../../packages/connector-core).
Documented connectors: [Elsevier Track your submission](../connectors/elsevier-track-url.md).

Rules: connectors only read; they contact only the hosts on their allow-list; checks are
infrequent (every 6 h for links, every 12 h for portal accounts, on demand at most once every
10 min); a portal asking for two-factor authentication or a CAPTCHA marks the account "needs
attention" instead of retrying; unknown statuses are kept as worded, never normalized by guesswork.

## Security model (summary)

- No open ports: Cloudflare Tunnel only. Containers run as non-root and read-only where possible.
- Sessions in `__Host-` cookies (`HttpOnly`, `Secure`, `SameSite=Lax`) plus `Origin` checks.
- Per-user isolation in the repositories and in the database itself: child rows reference their
  parent together with `user_id` (composite foreign keys).
- Portal credentials, portal sessions and tracking links are sealed with a public key held by
  `api`; only `worker` has the private key ([ADR 0002](../adr/0002-sealed-portal-credentials.md),
  [`packages/vault`](../../packages/vault)). The api shows a tracking link only redacted to its
  site (`https://host/`); storing that back keeps the sealed link. Keys rotate without downtime:
  the worker reseals old values with the newest key.
- Minimal personal data; full export and account deletion (cascading).

## Building blocks

| Component | Technology                                         |
| --------- | -------------------------------------------------- |
| Web app   | React, TypeScript, Vite, Tailwind CSS              |
| API       | Node.js 24, Hono, Zod                              |
| Jobs      | pg-boss (on PostgreSQL)                            |
| Database  | PostgreSQL 17, Drizzle ORM                         |
| Portals   | Playwright (Chromium)                              |
| Sign-in   | ORCID OAuth                                        |
| Hosting   | Docker Compose, Caddy, Cloudflare Tunnel           |
| Tests     | Vitest (unit, and integration against PostgreSQL)  |
| CI        | GitHub Actions (checks, image builds, secret scan) |

## Layering rules

- **Domain** (`packages/domain`) and **connectors** do not depend on React, Hono, PostgreSQL or
  Docker. The same domain code runs in the browser and on the server.
- **Persistence**: repository interfaces in the domain; PostgreSQL schema and client in
  `packages/db`. `packages/storage-local` (IndexedDB) remains until the web app moves to the API
  (Milestone S3), then only to import data from the browser-only version.
- **Transport**: `apps/api`. **Scheduling and execution**: `apps/worker`.

## Internal packages and builds

Workspace packages are TypeScript source (`"exports": "./src/index.ts"`). The web app is built by
Vite; `api` and `worker` are bundled with esbuild (`scripts/bundle-node-app.mjs`), which includes
workspace code and leaves their direct npm dependencies external; the image installs those with
`pnpm deploy`. New packages are created only when a milestone gives them a real responsibility.

## Data provenance

Every observation keeps:

- `rawStatus` — the publisher's original wording, always preserved.
- `normalizedStatus` — only when a reliable mapping exists, otherwise `null`.
- `sourceType` — `official_api`, `official_tracking_url`, `official_portal_session`,
  `manual_user_input` or `derived`.
- `confidence` — `confirmed`, `inferred`, `manual` or `unknown`.
- `occurredAt` (date reported by the source, if any) vs. `observedAt` (when PaperTrack saw it).

Unknown data is `null`, never zero. Editorial events are append-only.

## Web app structure

```text
apps/web/src/
  app/          Router, layout, error boundary, confirmation dialog
  components/   Small, dependency-free UI building blocks (Tailwind)
  data/         Store instance, reactive hooks, view-model summaries, tracking, sample data
  features/     One folder per area: dashboard, manuscripts, submissions, timeline, status, settings
  lib/          Pure helpers (dates)
  test/         Test setup and full-app flow tests
```

Decisions:

- **Routing:** React Router (data router). Caddy serves `index.html` for unknown paths, so deep
  links work.
- **Data:** pages use one store (`data/store.ts`) that forwards to the account on the server when
  signed in (`packages/storage-remote`) or to this browser's IndexedDB otherwise. Hooks
  (`useStoreQuery`) reload after every change made through the app, after changes to this
  browser's data in another tab, and when the user signs in or out. Writes always go through
  domain functions, and every store validates them again.
- **Derived state:** a submission's current status, whether it is closed, and its last activity
  are computed from its events (`data/summaries.ts`), never stored.
- **UI kit:** a handful of local components instead of a component library. Confirmations use the
  native `<dialog>` element.
- **Bundle:** vendor code is split into long-lived `react`, `router` and `data` chunks so app
  releases do not invalidate cached libraries.
- **Tests:** full-app flows render the real routes in jsdom using Testing Library.
