# syntax=docker/dockerfile:1
#
# Multi-stage build for every PaperTrack service. Build from the repository root:
#   docker build -f deploy/Dockerfile --target api .
# Targets: web, api (also used by `migrate`), worker.

ARG NODE_IMAGE=node:24-bookworm-slim

# ---- Workspace with all dependencies -------------------------------------------------
FROM ${NODE_IMAGE} AS workspace
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /repo
# Fetch packages from the lockfile only, so this layer is cached across code changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --offline --frozen-lockfile

# ---- Build -----------------------------------------------------------------------------
FROM workspace AS build
ARG APP_VERSION=dev
RUN pnpm --filter @papertrack/web build \
 && pnpm --filter @papertrack/api build \
 && pnpm --filter @papertrack/worker build
# Production node_modules for each server app (only their direct npm dependencies are
# needed: workspace code is bundled into dist/).
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter @papertrack/api deploy --legacy --prod /out/api \
 && pnpm --filter @papertrack/worker deploy --legacy --prod /out/worker \
 && cp -r apps/api/dist /out/api/dist \
 && cp -r apps/worker/dist /out/worker/dist \
 && cp -r packages/db/migrations /out/api/migrations \
 && rm -rf /out/api/src /out/worker/src

# ---- web: static SPA + reverse proxy ---------------------------------------------------
FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
EXPOSE 80

# ---- api (and migrate) -----------------------------------------------------------------
FROM ${NODE_IMAGE} AS api
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=${APP_VERSION} PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /out/api ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "--enable-source-maps", "dist/main.js"]

# ---- worker ----------------------------------------------------------------------------
# Portal connectors (Milestones S6, S7) will switch this stage to the Playwright image.
FROM ${NODE_IMAGE} AS worker
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=${APP_VERSION}
WORKDIR /app
COPY --from=build --chown=node:node /out/worker ./
USER node
CMD ["node", "--enable-source-maps", "dist/main.js"]
