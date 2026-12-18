# Development guide

## Requirements

- **Node.js 24 LTS** (pinned in `.nvmrc`). Node 22.22+ also works. Node 23 is not supported:
  the test environment (jsdom) and Wrangler depend on `undici`, which fails on it.
- **pnpm 10**, pinned via the `packageManager` field in `package.json`. The simplest way to get
  the exact version is `corepack enable`, after which `pnpm` resolves to the pinned release.

## Scripts

Run from the repository root:

| Command             | What it does                                         |
| ------------------- | ---------------------------------------------------- |
| `pnpm dev`          | Start the web app dev server (http://localhost:5173) |
| `pnpm build`        | Build every package that has a `build` script        |
| `pnpm lint`         | ESLint over the whole repository                     |
| `pnpm format`       | Format files with Prettier                           |
| `pnpm format:check` | Check formatting without writing                     |
| `pnpm typecheck`    | `tsc` in every package                               |
| `pnpm test`         | Vitest in every package                              |
| `pnpm check`        | Everything CI runs, in order                         |

Run a script in one package with `pnpm --filter <name> <script>`, e.g.
`pnpm --filter @papertrack/domain test -- --watch`.

## Adding a package

1. Create `packages/<name>/` with a `package.json` named `@papertrack/<name>`, `"type": "module"`
   and `"exports": { ".": "./src/index.ts" }`.
2. Add a `tsconfig.json` extending `../../tsconfig.base.json`.
3. Add `typecheck` and `test` scripts.
4. Depend on it from another workspace package with `"@papertrack/<name>": "workspace:*"`.

Only create a package when it has a real responsibility.

## Environment variables

Copy `.env.example` to `apps/web/.env.local` if you need to override public settings.
Everything prefixed with `VITE_` ends up in the browser bundle: **never put secrets there.**
Worker secrets are managed with `wrangler secret put` and are never committed.
