# Roadmap

Development is organized in two phases. Phase 1 delivers a working local-first app and proves
that automatic tracking is feasible with at least one real connector. Phase 2 adds optional cloud
persistence, scheduled tracking and multi-user capabilities.

Legend: ✅ done · 🚧 in progress · ⏳ not started

## Phase 1 — Local-first MVP and connector feasibility

**Goal:** publish a functional open-source web app with no mandatory sign-up, local data, and at
least one real connector whose feasibility has been demonstrated.

### Milestone 1 — Repository foundation ✅

- [x] Initialize the pnpm monorepo.
- [x] Configure TypeScript, ESLint, Prettier and Vitest.
- [x] Create the initial package structure (`apps/web`, `packages/domain`).
- [x] Add README, LICENSE, CONTRIBUTING, SECURITY and CODE_OF_CONDUCT.
- [x] Configure GitHub Actions (CI: format, lint, typecheck, tests, build, audit, secret scan).
- [x] Create the public `papertrack` repository.
- [x] Configure Cloudflare hosting (Worker with static assets + Workers Builds; replaces Pages).
- [x] Publish a first screen of the application: https://papertrack.miguelmedinatelmo.workers.dev

Acceptance criteria: `pnpm install` works from a clean clone · CI passes · the app deploys
automatically · no secrets in the repository.

### Milestone 2 — Domain and local storage ✅

- [x] Define `Manuscript`, `Submission`, `EditorialEvent` and `TrackingSnapshot`
      ([data model](../data-model/README.md)).
- [x] Define repository interfaces (`packages/domain`).
- [x] Implement Dexie/IndexedDB storage (`packages/storage-local`).
- [x] Versioned local schema (migrations).
- [x] JSON export/import ([format](../data-model/export-format.md)).
- [x] Local data deletion.
- [x] Persistence tests.

Acceptance criteria: create, edit and delete manuscripts · several submissions per manuscript ·
data persists across browser restarts · export and import a backup · works without an account.
The "Your data" panel in the web app exposes counts, export, import, deletion and example data;
full editing UI arrives in Milestone 3.

### Milestone 3 — MVP user interface ✅

- [x] Dashboard: active, recently recorded and closed submissions.
- [x] Manuscript list and detail; create, edit and delete.
- [x] Create and edit submissions (several per manuscript).
- [x] Manual event entry, including statuses with no normalized equivalent.
- [x] Editorial timeline (manual vs. automatic entries are visually distinct).
- [x] Empty, error, not-found and loading states.
- [x] Responsive layout.

Acceptance criteria: users can manage the basic lifecycle of their submissions · unknown statuses
are never turned into invented ones · manual and automatic events are distinguishable.

### Milestone 4 — Worker and connector engine 🚧

Done: common connector contract and typed errors (`packages/connector-core`), applying
observations (fill empty fields, status events on change, snapshots), browser runtime for
endpoints that allow cross-origin calls. Still to do, needed when a connector cannot run in the
browser and for Phase 2 scheduled tracking: Worker created with Wrangler; `/api/v1` API; Zod validation; common connector contract; connector
registry; status normalizer; limits, timeouts and destination validation; Worker deployment.

Acceptance criteria: Worker deployed at a public URL · health endpoint available · contracts
shared between frontend and backend · a test connector works with fixtures · the endpoint cannot
be used as an open HTTP proxy.

### Milestone 5 — Real-world Elsevier test ✅

Done: see [Elsevier connector](../connectors/elsevier-track-url.md). The tracking page reads a
public JSON endpoint that allows cross-origin calls, so the connector runs in the browser. Status,
journal, title, manuscript number, submission date and reviewer activity are retrieved; decisions
and production are not exposed by Elsevier's tracker.

Original plan: analyze an authorized tracking URL; identify the information visible to the author; determine
whether it is reachable from Workers; document fields and limitations; implement the connector if
feasible; anonymized fixtures; regression tests.

Acceptance criteria: at least one real status is retrieved reproducibly (if the portal allows it)
· the original status is preserved · a normalized status is produced only when a reliable mapping
exists · evidence and observation date are recorded · inaccessible data is documented · if not
feasible, the limitation is documented and the manual flow remains.

### Milestone 6 — Portal capture for portals that require sign-in 🚧

Done: `packages/portal-capture` (capture format, bookmarklet, reader contract,
`portal_format_unrecognized`), `/import` page (bookmarklet and paste), preview with confirmation,
matching by manuscript number, storage as `official_portal_capture`. See
[portal capture](../connectors/portal-capture.md). Pending: the ScholarOne and SNAPP readers,
which need anonymized real pages.

No extension: the author sends PaperTrack what they see. A "Send to PaperTrack" bookmarklet reads
the visible text of the portal page and hands it to PaperTrack's import page with `postMessage`;
or the author pastes the page. Portal reader contract; study, with anonymized real pages, what an author
sees in ScholarOne (IEEE) and SNAPP (Springer Nature) and their terms of use; implement those
readers if feasible, with fixtures; import screen with preview and confirmation; check the
bookmarklet against each portal's content security policy and document blocks.

Acceptance criteria: a ScholarOne or SNAPP capture creates or updates submissions with original
and normalized status (or infeasibility is documented) · nothing is saved without confirmation ·
captured content never leaves the browser and is not retained · data arrives with source
`official_portal_capture` and observation date · an unrecognized format yields a clear error,
never invented data.

### Milestone 7 — MVP release ⏳

Security review; privacy review; user documentation; developer documentation; initial release;
issue and contribution templates.

## Phase 2 — Optional cloud, persistence and automatic tracking

- **Milestone 8** — D1 and cloud persistence.
- **Milestone 9** — Optional authentication.
- **Milestone 10** — Cloud synchronization.
- **Milestone 11** — Scheduled tracking (Cron Triggers).
- **Milestone 12** — More connectors.
- **Milestone 13** — Stabilization and community.

## MVP definition of done

- [x] The public repository can be cloned and built by following the README.
- [x] CI runs lint, typecheck, tests and builds.
- [x] Cloudflare (Workers static assets) publishes the application.
- [ ] The Cloudflare Worker is deployed and its API is documented.
- [x] Users can create and manage manuscripts locally.
- [x] Users can attach several submissions to a manuscript.
- [x] Users can record manual events.
- [x] Users can browse a timeline.
- [x] Users can export and import their data.
- [ ] A common connector contract exists.
- [ ] At least one connector is tested with fixtures.
- [ ] Real-world feasibility of the Elsevier connector is proven, or documented as not feasible.
- [ ] Portal capture (bookmarklet or paste) works for at least one sign-in portal (ScholarOne or
      SNAPP), or infeasibility is documented.
- [ ] Captures are parsed only in the browser and never retained.
- [ ] URLs are validated to prevent SSRF and open-proxy abuse.
- [ ] No secrets in the repository or the frontend.
- [ ] Documentation explains the limitations of each portal.
- [x] Local mode requires neither an account nor an available backend.
