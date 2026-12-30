# --- Build stage ---------------------------------------------------------------
# The Alpine release is named, not left to node:24-alpine: that tag moved to
# Alpine 3.25 on 2026-12-04, which no longer packages postgresql16-client
# (the runner stage below), and the image stopped building. Move both stages
# together, and only with a PostgreSQL client that restores into the
# Postgres 16 server the compose files run.
FROM node:24-alpine3.24 AS builder
WORKDIR /app

# Install dependencies against the lockfile for reproducible builds.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Edition switch: the community build (default) resolves `@ee` to the stub. The
# enterprise build overlays a private `./ee` package and sets COMPASSDOCS_EE=1
# (see next.config.js). DATABASE_URL is only needed at runtime (DB access is lazy).
ARG COMPASSDOCS_EE=0
ENV COMPASSDOCS_EE=$COMPASSDOCS_EE
# 1.20.6: =1 skips the type check inside `next build` (next.config.js). Only
# for a build pipeline that runs `npx tsc --noEmit` as its own step, such as
# the enterprise image build on small build machines. Default: checked here.
ARG COMPASSDOCS_BUILD_SKIP_TYPECHECK=0
ENV COMPASSDOCS_BUILD_SKIP_TYPECHECK=$COMPASSDOCS_BUILD_SKIP_TYPECHECK
RUN npm run build

# --- Runtime stage -------------------------------------------------------------
FROM node:24-alpine3.24 AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
# pg_dump / pg_restore for database backups (match the Postgres 16 server).
RUN apk add --no-cache postgresql16-client
# Default locations for backups and attachments (mount volumes to persist).
ENV COMPASSDOCS_BACKUP_DIR=/backups
ENV COMPASSDOCS_UPLOAD_DIR=/uploads
# Bind to all interfaces so the container is reachable (Next standalone
# otherwise defaults to localhost, which is unreachable from outside).
ENV HOSTNAME=0.0.0.0

# Run as a non-root user (uid/gid 1001). The three writable data directories
# — attachments, backups, and the optional custom-TLS cert dir shared with the
# bundled proxy — are created up front and owned by that user. Existing
# deployments with root-owned volumes need a one-time chown on upgrade; see
# the self-hosting "Updating" guide.
RUN addgroup -g 1001 -S nodejs \
 && adduser -u 1001 -S nextjs -G nodejs \
 && mkdir -p /uploads /backups /caddy-certs \
 && chown -R nextjs:nodejs /uploads /backups /caddy-certs

# Next.js standalone output bundles only the files the server actually needs.
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# 1.21.0: the server entry beside Next's server.js: graceful shutdown on
# SIGTERM (requests and background jobs finish, the database pool closes,
# exit 0, within COMPASSDOCS_SHUTDOWN_TIMEOUT seconds) and JSON logs from the
# first line in cloud mode. `node server.js` still works without them.
COPY --from=builder --chown=nextjs:nodejs /app/scripts/start.cjs ./start.cjs
# 1.21.2: copies an existing uploads folder into the workspace's Azure Blob
# Storage container (README "File storage"): `node copy-uploads-to-blob.cjs`.
COPY --from=builder --chown=nextjs:nodejs /app/scripts/copy-uploads-to-blob.cjs ./copy-uploads-to-blob.cjs
# 1.31.0: what is wrong when the app won't start (README "Troubleshooting"): `node diagnose.cjs`.
COPY --from=builder --chown=nextjs:nodejs /app/scripts/diagnose.cjs ./diagnose.cjs

USER nextjs
EXPOSE 3000
CMD ["node", "start.cjs"]
