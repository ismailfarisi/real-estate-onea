# One Dockerfile for all three apps. Build from the repository root:
#   docker build -f deploy/Dockerfile --target api   -t onea-api .
#   docker build -f deploy/Dockerfile --target web   -t onea-web .
#   docker build -f deploy/Dockerfile --target admin -t onea-admin .
# deploy/docker-compose.prod.yml does this for you.

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo

# Install every dependency once; this layer is reused until a package.json or the lock file changes.
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
COPY apps/worker/package.json apps/worker/
COPY apps/voice/package.json apps/voice/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS source
COPY . .
RUN pnpm build:shared

# ---------- API ----------
FROM source AS api-build
RUN pnpm --filter @re/api build

# Only what the API needs at run time (no compilers or test tools).
FROM base AS api-deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --prod --filter @re/api...

FROM node:22-bookworm-slim AS api
ENV NODE_ENV=production API_PORT=4000 UPLOAD_DIR=/data/uploads
WORKDIR /app
COPY --from=api-deps /repo/node_modules ./node_modules
COPY --from=api-deps /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=source /repo/packages/shared/package.json ./packages/shared/
COPY --from=source /repo/packages/shared/dist ./packages/shared/dist
COPY --from=api-build /repo/apps/api/package.json ./apps/api/
COPY --from=api-build /repo/apps/api/dist ./apps/api/dist
COPY --from=api-build /repo/apps/api/drizzle ./apps/api/drizzle
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.API_PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]

# ---------- Temporal worker (optional; see docker-compose.temporal.yml) ----------
FROM api-build AS worker-build
RUN pnpm --filter @re/worker build

FROM base AS worker-deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --prod --filter @re/worker...

FROM node:22-bookworm-slim AS worker
ENV NODE_ENV=production
WORKDIR /app
COPY --from=worker-deps /repo/node_modules ./node_modules
COPY --from=worker-deps /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=worker-deps /repo/apps/worker/node_modules ./apps/worker/node_modules
COPY --from=source /repo/packages/shared/package.json ./packages/shared/
COPY --from=source /repo/packages/shared/dist ./packages/shared/dist
COPY --from=api-build /repo/apps/api/package.json ./apps/api/
COPY --from=api-build /repo/apps/api/dist ./apps/api/dist
COPY --from=worker-build /repo/apps/worker/package.json ./apps/worker/
COPY --from=worker-build /repo/apps/worker/dist ./apps/worker/dist
USER node
WORKDIR /app/apps/worker
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:9465').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]

# ---------- Voice agent (optional; see docker-compose.voice.yml) ----------
FROM source AS voice-build
RUN pnpm --filter @re/voice build

FROM base AS voice-deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/voice/package.json apps/voice/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --prod --filter @re/voice

FROM node:22-bookworm-slim AS voice
ENV NODE_ENV=production
# The calling library checks certificates with the system's own list, which the slim image leaves out.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && apt-get clean
WORKDIR /app
COPY --from=voice-deps /repo/node_modules ./node_modules
COPY --from=voice-deps /repo/apps/voice/node_modules ./apps/voice/node_modules
COPY --from=voice-build /repo/apps/voice/package.json ./apps/voice/
COPY --from=voice-build /repo/apps/voice/dist ./apps/voice/dist
USER node
WORKDIR /app/apps/voice
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:9466').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js", "start"]

# ---------- Website ----------
FROM source AS web-build
# Photo hosts are read when the site is built (Next fixes its image settings then).
ARG MEDIA_PUBLIC_URL=""
ARG S3_PUBLIC_URL=""
ARG IMAGE_HOSTS=""
ENV NEXT_OUTPUT=standalone MEDIA_PUBLIC_URL=$MEDIA_PUBLIC_URL S3_PUBLIC_URL=$S3_PUBLIC_URL IMAGE_HOSTS=$IMAGE_HOSTS
RUN pnpm --filter @re/web build

FROM node:22-bookworm-slim AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=web-build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/robots.txt').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]

# ---------- Admin panel ----------
FROM source AS admin-build
ENV NEXT_OUTPUT=standalone
RUN pnpm --filter @re/admin build

FROM node:22-bookworm-slim AS admin
ENV NODE_ENV=production PORT=3001 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=admin-build --chown=node:node /repo/apps/admin/.next/standalone ./
COPY --from=admin-build --chown=node:node /repo/apps/admin/.next/static ./apps/admin/.next/static
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:3001/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/admin/server.js"]

# ---------- Daily backups ----------
FROM postgres:16 AS backup
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY deploy/backup.sh deploy/restore.sh /usr/local/bin/
ENTRYPOINT []
CMD ["backup.sh", "loop"]
