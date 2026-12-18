# Contributing to PaperTrack

Thanks for your interest in PaperTrack! This document explains how to propose changes.

## Ground rules

PaperTrack has a few non-negotiable product rules. Pull requests that break them will not be
merged:

- No email integration (Gmail, Outlook, IMAP, notifications…).
- No storage or collection of editorial-portal passwords, and no automated logins.
- No browser extension. Sign-in portals are covered by portal capture (a bookmarklet or pasting
  the page), always started by the user. The bookmarklet only reads the visible text of the
  current page, loads no remote code, makes no network requests and only opens PaperTrack;
  captures are parsed in the browser and discarded.
- No bypassing of CAPTCHAs, MFA, rate limits or anti-bot controls.
- Connectors only use official APIs, tracking URLs the user is authorized to use, pages the
  author captures from their own signed-in session (portal readers), or other mechanisms
  explicitly supported by the provider. A portal whose terms forbid automated reading is not
  supported.
- The app must remain fully usable locally, without an account or backend.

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
- Domain logic and connectors must not depend on React, Dexie, D1 or Cloudflare-specific APIs.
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
