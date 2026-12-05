# API-Image für den Server (#109, ADR 0016). Build-Kontext ist das Repo:
#   docker build -f apps/api/Dockerfile -t goldstein-api .
#
# Node führt TypeScript direkt aus. Das klappt nur außerhalb von node_modules,
# deshalb bleibt die Workspace-Struktur erhalten und die Pakete @gt/contracts
# und @gt/domain liegen als Quelltext unter /app/packages.

FROM node:26-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS deps
WORKDIR /app
# pnpm in der Version aus package.json, ohne Install-Skripte.
RUN npm install --global --ignore-scripts pnpm@12.25.1 && npm cache clean --force
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/
COPY packages/domain/package.json packages/domain/
COPY packages/config-typescript/package.json packages/config-typescript/
RUN pnpm install --frozen-lockfile --prod --filter @gt/api...

FROM node:26-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    MEDIA_DIR=/data/media
WORKDIR /app
COPY --from=deps /app ./
COPY packages/contracts/src packages/contracts/src
COPY packages/domain/src packages/domain/src
COPY apps/api/src apps/api/src
COPY apps/api/scripts apps/api/scripts
COPY apps/api/drizzle apps/api/drizzle
# Sicherheitsupdates von Debian, die nach dem Basis-Image erschienen sind.
# npm und corepack braucht die API nicht. Weniger Pakete, weniger Lücken.
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    && mkdir -p /data/media && chown node:node /data/media
USER node
WORKDIR /app/apps/api
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/server.ts"]
