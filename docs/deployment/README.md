# Deployment

PaperTrack is designed to run entirely within Cloudflare's free plans. Quotas and terms can
change: check the official limits before configuring production and periodically afterwards.

- Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Static assets: https://developers.cloudflare.com/workers/static-assets/
- D1 limits: https://developers.cloudflare.com/d1/platform/limits/

## Web app — Cloudflare Workers static assets

The web app is a static SPA built from `apps/web` into `apps/web/dist` and served by a Cloudflare
Worker named `papertrack` that only contains
[static assets](https://developers.cloudflare.com/workers/static-assets/) — no server code. This
is Cloudflare's recommended successor to Pages for static sites and keeps the frontend and the
future API on the same platform.

Configuration lives in [`wrangler.jsonc`](../../wrangler.jsonc) at the repository root:

- `build.command` builds the web app before every deploy.
- `assets.directory` points at `apps/web/dist`.
- `assets.not_found_handling: "single-page-application"` serves `index.html` for unknown paths,
  so client-side routes work on reload.

### Continuous deployment (Workers Builds)

The Worker is connected to this GitHub repository through Cloudflare's Git integration
(_Workers & Pages → papertrack → Settings → Builds_). Every push to `main` triggers a build and
deploy on Cloudflare; pushes to other branches create preview versions. Build status is reported
on each commit as the **Workers Builds: papertrack** check.

Expected build settings:

| Setting         | Value                                               |
| --------------- | --------------------------------------------------- |
| Build command   | _(empty — `wrangler.jsonc` runs the build)_         |
| Deploy command  | `npx wrangler deploy`                               |
| Root directory  | `/`                                                 |
| Node.js version | from `.nvmrc` (or build variable `NODE_VERSION=24`) |

Cloudflare installs dependencies with pnpm automatically (detected from `pnpm-lock.yaml` and the
`packageManager` field), so the Wrangler version pinned in the lockfile is the one that deploys.

CI on GitHub Actions only verifies the code; it does not deploy.

### Manual deploy

Requires Node.js 24 and a Cloudflare login (`pnpm exec wrangler login`):

```sh
pnpm deploy:web          # build + wrangler deploy
pnpm deploy:web --dry-run  # build and validate without uploading
```

## Worker API

Added in Milestone 4 as a separate Worker.

## Rules

- Secrets live in Cloudflare (Worker secrets / build variables) or GitHub Actions secrets — never
  in Git and never in `VITE_*` variables.
- Paid services are never enabled automatically.
- Destructive database migrations are never run automatically.
