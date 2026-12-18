# Security policy

## Supported versions

PaperTrack is in early development. Only the latest commit on `main` (and the deployment built
from it) receives security fixes.

## Reporting a vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

Report them privately using GitHub's
[private vulnerability reporting](https://docs.github.com/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
("Report a vulnerability" in the repository's **Security** tab).

Please include:

- A description of the issue and its impact.
- Steps to reproduce or a proof of concept.
- Affected components (web app, API, worker, a specific connector, deployment…).

We will acknowledge your report as soon as possible and keep you informed while we work on a fix.

## Scope and sensitive data

Of particular interest:

- Server-side request forgery (SSRF) or using the API or worker as an open HTTP proxy.
- Leakage of tracking URLs (they may act as access credentials) through logs, errors or analytics.
- Secrets exposed in the repository or in the frontend bundle.
- Cross-user data access, session handling and ORCID sign-in (CSRF, session fixation, open
  redirects).
- Portal credentials and portal sessions: any way to read them in clear outside the `worker`, in
  logs, errors, backups or the API.
- The server deployment: containers, the Cloudflare Tunnel, exposed services.

When reporting, **do not include real tracking URLs, tokens or personal manuscript data**. Use
redacted examples instead.
