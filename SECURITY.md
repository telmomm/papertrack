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
- Affected components (web app, Worker API, a specific connector…).

We will acknowledge your report as soon as possible and keep you informed while we work on a fix.

## Scope and sensitive data

Of particular interest:

- Server-side request forgery (SSRF) or using the Worker as an open HTTP proxy.
- Leakage of tracking URLs (they may act as access credentials) through logs, errors or analytics.
- Secrets exposed in the repository or in the frontend bundle.
- Cross-user data access once cloud mode exists.
- The browser extension: excessive permissions, messages accepted from untrusted origins, or any
  path by which portal cookies, session tokens or page contents could leave the user's browser.

When reporting, **do not include real tracking URLs, tokens or personal manuscript data**. Use
redacted examples instead.
