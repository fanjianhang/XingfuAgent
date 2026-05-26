# syntax=docker/dockerfile:1

# ---------- build stage ----------
FROM node:22-bookworm-slim AS build
WORKDIR /app

# install all deps (incl. dev) using the lockfile + workspace manifests
COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY web/package.json ./web/
RUN npm ci

# build server (tsc) and web (vite)
COPY . .
RUN npm run build

# ---------- runtime stage ----------
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
# ca-certificates: TLS to the Anthropic API / custom ANTHROPIC_BASE_URL
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# production dependencies only (excludes tsx/typescript/vite)
COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY web/package.json ./web/
RUN npm ci --omit=dev

# compiled artifacts
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/web/dist ./web/dist
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./docker-entrypoint.sh

# workspaces + db.json live here; mount a volume to persist across restarts
VOLUME ["/app/server/data"]

ENV PORT=8787
EXPOSE 8787

ENTRYPOINT ["./docker-entrypoint.sh"]
