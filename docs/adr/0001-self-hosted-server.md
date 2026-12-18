# ADR 0001 — Self-hosted server with Docker, PostgreSQL and ORCID accounts

- **Status:** accepted (December 2026)
- **Supersedes:** the browser-only, local-first architecture (IndexedDB + static hosting)

## Context

PaperTrack's purpose is to follow the editorial status of submissions automatically. The first
version ran entirely in the browser. That works for publishers with public tracking links
(Elsevier's tracker answers cross-origin requests), but not for portals that require signing in
(ScholarOne for IEEE and others, SNAPP for Springer Nature, Editorial Manager, SuSy):

- a web page can never use the user's session on another site (same-origin policy, `HttpOnly`
  cookies), whatever code it downloads;
- these portals offer no author-facing API (ScholarOne Web Services are licensed to publishers,
  Springer Nature's public APIs cover published content only);
- the alternatives that stay in the browser were rejected by the maintainer: a browser extension,
  and capturing pages by bookmarklet or copy-paste (not practical);
- background tracking is impossible while the app only runs when a tab is open.

## Decision

Run PaperTrack on a self-hosted server:

- **Docker Compose** on the maintainer's machine: `web` (Caddy serving the SPA and proxying the
  API), `api` (Node.js + Hono), `worker` (jobs and connectors, Playwright for portals),
  `postgres`, `migrate`, `backup` and `cloudflared`.
- **Cloudflare Tunnel** exposes `web` on a custom domain: no open ports, TLS at Cloudflare.
- **PostgreSQL** is the source of truth (Drizzle ORM, SQL migrations); **pg-boss** provides the
  job queue on the same database.
- **Open multi-user service** with **ORCID** sign-in.
- Users may connect portal accounts; the worker signs in with their credentials (read only),
  which are sealed as described in [ADR 0002](0002-sealed-portal-credentials.md).

## Consequences

- Background tracking and sign-in portals become possible.
- PaperTrack now holds personal data and, optionally, portal credentials: security, privacy
  policy, backups and account deletion become release requirements.
- Accessing portals with users' credentials may conflict with some portals' terms of use: each
  connector is reviewed before activation, checks are infrequent, and connectors can be disabled
  per portal.
- Two-factor authentication or CAPTCHAs cannot be automated: accounts that need them are marked
  "needs attention" and the user is asked to act.
- The single server is a point of failure: automatic restarts, daily backups and monitoring.
- The browser-only deployment on Cloudflare Workers stays online until the server is running,
  then is retired. Data stored in browsers can be exported and imported into the server.
