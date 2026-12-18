# Roadmap

PaperTrack started as a browser-only app (Milestones 1–5 below). Following portals that require
signing in (ScholarOne, SNAPP) needs a server, so development continues on a self-hosted,
multi-user architecture ([ADR 0001](../adr/0001-self-hosted-server.md)) in milestones S1–S8.

Legend: ✅ done · 🚧 in progress · ⏳ not started

## Done: browser-only version

- **Milestone 1 — Repository foundation** ✅ pnpm monorepo, TypeScript, ESLint, Prettier, Vitest,
  community files, CI (format, lint, typecheck, tests, build, audit, secret scan), deployment on
  Cloudflare Workers static assets.
- **Milestone 2 — Domain and local storage** ✅ `Manuscript`, `Submission`, `EditorialEvent`,
  `TrackingSnapshot` ([data model](../data-model/README.md)), repository interfaces, IndexedDB
  storage with versioned schema, JSON [export/import](../data-model/export-format.md), deletion.
- **Milestone 3 — User interface** ✅ dashboard, manuscripts, submissions, manual events,
  timeline (manual vs. automatic), empty/error/loading states, responsive layout. "Track a
  submission" is the main entry point.
- **Milestone 4 — Connector engine** ✅ connector contract and typed errors
  (`packages/connector-core`); applying observations (fill empty fields, status events on change,
  snapshots).
- **Milestone 5 — Elsevier** ✅ the tracking link alone retrieves status, journal, title,
  manuscript number, submission date and reviewer activity
  ([connector](../connectors/elsevier-track-url.md)).

A bookmarklet / paste-the-page capture for sign-in portals was built and then withdrawn: it was not
practical for authors.

## Server version

### S1 — Server foundation 🚧

- [x] Monorepo restructured: `apps/api` (Hono), `apps/worker` (pg-boss), `packages/db` (Drizzle,
      PostgreSQL schema and migrations).
- [x] Docker images (`web`, `api`, `worker`) and Docker Compose stack with migrations, backups and
      Cloudflare Tunnel ([deployment](../deployment/README.md)).
- [x] `/api/v1/health`; database integration tests; CI builds the images.
- [x] Architecture documents and ADRs.
- [ ] First deployment on the server with the project's domain.

Acceptance: `docker compose --profile tunnel up -d` serves the app on the domain · health is `ok`
· no open ports · no secrets in Git or images.

### S2 — Accounts with ORCID 🚧

- [x] ORCID OAuth sign-in (`/authenticate` scope; the ORCID record is never read or written).
- [x] Users and sessions in PostgreSQL; only a hash of the session token is stored; 30-day
      sessions renewed with use; expired sessions removed by the worker.
- [x] `__Host-` session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`) and `Origin` checks.
- [x] Sign-out, account page, account deletion (cascading).
- [x] `deploy/setup.sh` asks for the ORCID client once and keeps it.
- [ ] Register the ORCID client and enable sign-in on the production server.

Acceptance: sign in and out with ORCID · sessions expire and can be revoked · deleting the account
deletes all its data.

### S3 — Data on the server ✅

- [x] PostgreSQL store for each user (`packages/db`), primary keys `(user_id, id)`.
- [x] `/api/v1/data` routes mirroring the store; the web app's remote store
      (`packages/storage-remote`) calls them.
- [x] Signed in, the app reads and writes the account; signed out, this browser (no account
      needed).
- [x] "Move to my account" copies the data kept in the browser into the account; export and import
      work on the account.
- [x] One behaviour test suite (`@papertrack/domain/store-contract`) runs against IndexedDB,
      PostgreSQL and the HTTP API.

Acceptance: a user only ever sees their own data (tested) · the browser-only export imports
without loss.

### S4 — Scheduled tracking; Elsevier in the worker ✅

- [x] `schedule` tick every 15 min enqueues due checks; queue `tracking-check` (policy
      `exclusive`: one check per submission at a time); two checks at a time.
- [x] Checks every 6 h; failures back off (30 min, 2 h, 6 h, then daily); submissions with a final
      outcome are looked at monthly.
- [x] State per submission (`submission_checks`): last check, last success, last error, next
      check; shown in the app.
- [x] "Check now" asks the server (at most every 10 min); a new submission is checked at once.
- [x] Check logic shared by browser and worker (`checkSubmission` in `connector-core`).

Acceptance: an Elsevier submission updates without the user opening the app · failures back off
and are visible.

### S5 — Portal accounts and credential vault ✅

- [x] `packages/vault`: RSA-OAEP-wrapped AES-256-GCM, bound to purpose, user and record
      ([ADR 0002](../adr/0002-sealed-portal-credentials.md)); keys made on the server by
      `deploy/vault-key.sh`, the private one mounted only into `worker`.
- [x] Tracking links sealed in the database; the api shows them redacted to their site.
- [x] Portal accounts: connect, test sign-in, change credentials, disconnect (Account page);
      statuses _not verified yet_, _connected_, _needs attention_ (wrong password, two-step
      sign-in, CAPTCHA, locked account).
- [x] Worker job `portal-account-test` and the `PortalConnector` contract for S6 and S7 (no portal
      can be signed in to yet: accounts can be connected and wait for their connector).
- [x] Key rotation: `vault-key.sh rotate`, the worker reseals old values, then `prune`.

Acceptance: `api` cannot decrypt credentials · deleting an account deletes its secrets · logs
contain no secrets.

### S6 — ScholarOne (IEEE and others) ⏳

Playwright in `worker`; sign in, list the author's submissions, read status and dates; anonymized
fixtures; terms of use reviewed and documented.

### S7 — SNAPP (Springer Nature) ⏳

Same as S6 for SNAPP.

### S8 — Release ⏳

Security and privacy review, user documentation, cutover from the browser-only deployment, first
tagged release.

## Definition of done (server version)

- [ ] The stack deploys from a clean clone with `deploy/.env` and one command.
- [ ] Users sign in with ORCID; each user's data is isolated and can be exported and deleted.
- [ ] Elsevier submissions are checked on a schedule.
- [ ] At least one sign-in portal (ScholarOne or SNAPP) is followed automatically, or its
      infeasibility is documented.
- [x] Portal credentials are sealed and can only be opened by `worker`.
- [ ] No secrets in the repository, the images or the frontend.
- [ ] Documentation explains the limitations of each portal.
