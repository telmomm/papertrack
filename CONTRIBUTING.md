# Contributing to PaperTrack

Thanks for your interest in PaperTrack! This document explains how to propose changes.

## Ground rules

PaperTrack has a few non-negotiable product rules. Pull requests that break them will not be
merged:

- No email integration (Gmail, Outlook, IMAP, notifications…).
- No browser extension and nothing installed on the user's computer.
- Portal credentials are only stored when the author connects a portal account, sealed as
  described in [ADR 0002](docs/adr/0002-sealed-portal-credentials.md), only opened by the
  `worker`, and never logged. Connectors only read; they never submit, edit or reply.
- No bypassing of CAPTCHAs, MFA, rate limits or anti-bot controls.
- Connectors only use official APIs, tracking URLs the user is authorized to use, pages the
  author sees in their own portal account, or other mechanisms
  explicitly supported by the provider. A portal whose terms forbid automated reading is not
  supported.
- Every user's data is isolated, exportable and deletable.

## Development workflow

1. Fork the repository and create a branch from `main`.
2. Install dependencies with `pnpm install` (see the [README](README.md) for requirements).
3. Make your change. Add or update tests where it makes sense.
4. Run `pnpm check` — it runs the same steps as CI (format, lint, typecheck, tests, build).
5. Open a pull request describing **what** changed and **why**.

Keep pull requests focused: one logical change per PR is much easier to review.

## Code style

- TypeScript everywhere, with `strict` settings.
- Formatting is handled by Prettier (`pnpm format`); linting by ESLint (`pnpm lint`).
- Domain logic and connectors must not depend on React, Hono, PostgreSQL or Docker.
- Code, comments, documentation and commit messages are written in English.

## Commit messages

Use short, imperative subject lines (e.g. `Add Dexie repository for manuscripts`). Prefixes such
as `feat:`, `fix:`, `docs:`, `chore:` are welcome but not required.

## Connectors

Each connector must ship with documentation of its compatibility and access conditions,
anonymized fixtures, parsing and normalization tests, error-case tests, and a declaration of
verified capabilities. **Never commit real tracking URLs, tokens or unredacted portal responses**:
a tracking URL can act as an access credential.

## Security issues

Do not open public issues for vulnerabilities. See [SECURITY.md](SECURITY.md).
