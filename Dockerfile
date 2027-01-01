# syntax=docker/dockerfile:1.7
# Fleisch-Teufel: one image serving API + PWA on port 3000.

# ---------------------------------------------------------------- build
FROM node:22-alpine AS build
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=true
RUN corepack enable
WORKDIR /app

# Dependency layer (cached until a manifest or the lockfile changes).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY tools/bls-import/package.json tools/bls-import/
COPY tools/skin-pack/package.json tools/skin-pack/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile

COPY . .
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
RUN pnpm --filter @ft/web build && pnpm --filter @ft/api build
# The runtime stage installs the native Argon2 binding on its own: take its version from the lockfile install.
RUN node -p "JSON.parse(require('fs').readFileSync('apps/api/node_modules/@node-rs/argon2/package.json', 'utf8')).version" > /app/argon2-version

# ---------------------------------------------------------------- 3D exercise data
# FILL IN THE DIGEST: the workflow .github/workflows/exercise-3d.yml publishes this image and prints the digest in
# its summary. The zeros are a placeholder: the build fails until they are replaced.
FROM ghcr.io/david-stefan-hermann/fleisch-teufel-3d:81c9cb3@sha256:0000000000000000000000000000000000000000000000000000000000000000 AS exercise-3d

# ---------------------------------------------------------------- runtime
FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
WORKDIR /app
# The only runtime dependency not bundled by esbuild: the native Argon2 binding (musl build), in the version
# of pnpm-lock.yaml (written by the build stage, so a Dependabot update cannot drift from it).
COPY --from=build /app/argon2-version /tmp/argon2-version
RUN npm install --omit=dev --no-audit --no-fund --no-save "@node-rs/argon2@$(cat /tmp/argon2-version)" \
  && npm cache clean --force && rm /tmp/argon2-version
# Before the app files and with --link: the layer stays the same from build to build, an update does not load it again.
COPY --link --from=exercise-3d / ./exercise-3d
COPY --from=build /app/apps/api/dist ./
COPY --from=build /app/apps/web/dist ./public
ARG APP_VERSION=dev
LABEL org.opencontainers.image.title="Fleisch-Teufel" \
      org.opencontainers.image.description="Offline-first nutrition tracker PWA with self-hosted sync" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${APP_VERSION}"
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health >/dev/null || exit 1
CMD ["node", "--enable-source-maps", "server.js"]
