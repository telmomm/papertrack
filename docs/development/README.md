# Development guide

## Requirements

- **Node.js 24 LTS** (pinned in `.nvmrc`). Node 23 is not supported: the test environment (jsdom)
  and Wrangler depend on `undici`, which fails on it.
- **pnpm 10**, pinned via the `packageManager` field in `package.json`. The simplest way to get
  the exact version is `corepack enable`, after which `pnpm` resolves to the pinned release.
- **Docker** with the Compose plugin, for the development database and to build the images.

## First run

```sh
pnpm install
cp .env.example .env                                   # development settings, never committed
deploy/vault-key.sh init                               # vault keys, in deploy/secrets/
docker compose -f deploy/compose.dev.yaml up -d        # PostgreSQL on 127.0.0.1:5432
pnpm --filter @papertrack/api migrate                  # apply migrations
pnpm dev                                               # web, api and worker in watch mode
```

- Web app: http://localhost:5173 (Vite proxies `/api` to the API on port 3000).
- Sign-in: with `AUTH_DEV_LOGIN=true` (in `.env.example`), _Account → Development sign-in_ signs
  you in without ORCID. To try the real flow, use a client from https://sandbox.orcid.org with
  `ORCID_BASE_URL=https://sandbox.orcid.org`.
- API: http://localhost:3000/api/v1/health.
- Stop the database with `docker compose -f deploy/compose.dev.yaml down` (add `-v` to delete
  its data).

## Scripts

Run from the repository root:

| Command             | What it does                                  |
| ------------------- | --------------------------------------------- |
| `pnpm dev`          | Start web, api and worker in watch mode       |
| `pnpm build`        | Build every package that has a `build` script |
| `pnpm lint`         | ESLint over the whole repository              |
| `pnpm format`       | Format files with Prettier                    |
| `pnpm format:check` | Check formatting without writing              |
| `pnpm typecheck`    | `tsc` in every package                        |
| `pnpm test`         | Vitest in every package                       |
| `pnpm check`        | Everything CI runs, in order                  |

Run a script in one package with `pnpm --filter <name> <script>`, e.g.
`pnpm --filter @papertrack/domain test -- --watch`.

## Database

- The schema lives in [`packages/db/src/schema.ts`](../../packages/db/src/schema.ts) (Drizzle).
- After changing it, generate a migration and commit it:
  `pnpm --filter @papertrack/db generate`. Review the SQL; migrations are never edited after they
  are merged.
- Integration tests run against a real PostgreSQL when `TEST_DATABASE_URL` points to a server
  where the user may create databases; each run uses a throwaway database. Without the variable
  they are skipped. With the development database:

  ```sh
  TEST_DATABASE_URL=postgres://papertrack:papertrack@127.0.0.1:5432/papertrack pnpm test
  ```

  CI always runs them.

## Docker images

```sh
docker build -f deploy/Dockerfile --target api .      # or web, worker
```

To run the whole stack locally, see [deployment](../deployment/README.md#trying-the-stack-locally).

## Adding a package

1. Create `packages/<name>/` with a `package.json` named `@papertrack/<name>`, `"type": "module"`
   and `"exports": { ".": "./src/index.ts" }`.
2. Add a `tsconfig.json` extending `../../tsconfig.base.json`.
3. Add `typecheck` and `test` scripts.
4. Depend on it from another workspace package with `"@papertrack/<name>": "workspace:*"`.

Only create a package when it has a real responsibility. Workspace packages used by `api` or
`worker` are bundled into them; npm dependencies listed in the app's own `package.json` stay
external and are installed in the image.

## Environment variables

- Root `.env` (copied from `.env.example`): settings for `api` and `worker` in development.
- `deploy/.env` (copied from `deploy/.env.example`): production settings on the server.
- Everything prefixed with `VITE_` ends up in the browser bundle: **never put secrets there.**

`.env` files are ignored by Git; only the `.env.example` files are committed.
