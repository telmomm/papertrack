ç# Deployment

PaperTrack is designed to run entirely within Cloudflare's free plans. Quotas and terms can
change: check the official limits before configuring production and periodically afterwards.

- Pages limits: https://developers.cloudflare.com/pages/platform/limits/
- Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- D1 limits: https://developers.cloudflare.com/d1/platform/limits/

## Web app — Cloudflare Pages

The web app is a static SPA built from `apps/web` into `apps/web/dist` and deployed with
[Wrangler](https://developers.cloudflare.com/workers/wrangler/) from GitHub Actions
(`.github/workflows/deploy-pages.yml`) on every push to `main` that passes CI.

Client-side routing works without extra configuration: when a Pages project has no `404.html`,
Cloudflare serves `index.html` for unknown paths (SPA fallback).

### One-time setup

1. **Create the Pages project** (Direct Upload type) in the Cloudflare dashboard
   (_Workers & Pages → Create → Pages → Upload assets_) named `papertrack`, or with Wrangler:

   ```sh
   pnpm dlx wrangler pages project create papertrack --production-branch main
   ```

2. **Create an API token** in _My Profile → API Tokens → Create Token_ using the
   _Edit Cloudflare Workers_ template, or a custom token with only the
   **Account · Cloudflare Pages · Edit** permission. Scope it to your account.

3. **Add repository secrets** in GitHub (_Settings → Secrets and variables → Actions_):

   | Secret                  | Value                                                   |
   | ----------------------- | ------------------------------------------------------- |
   | `CLOUDFLARE_API_TOKEN`  | The token from step 2                                   |
   | `CLOUDFLARE_ACCOUNT_ID` | Your account ID (dashboard sidebar / `wrangler whoami`) |

   Until both secrets exist, the deploy job is skipped and CI still passes.

The site is then available at `https://papertrack.pages.dev` (or the subdomain Cloudflare
assigned). No custom domain is required.

### Manual deploy

```sh
pnpm --filter @papertrack/web build
pnpm --filter @papertrack/web exec wrangler pages deploy dist --project-name papertrack --branch main
```

## Worker API

Added in Milestone 4.

## Rules

- Secrets live in GitHub Actions secrets or Cloudflare Worker secrets — never in Git and never in
  `VITE_*` variables.
- Paid services are never enabled automatically.
- Destructive database migrations are never run automatically.
