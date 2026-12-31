# syntax=docker/dockerfile:1
#
# Kept's production image (D147, D151, D186, D193).
#
#   docker buildx build --platform linux/arm64 --load \
#     --build-arg REVISION=$(git rev-parse HEAD) --build-arg VERSION=1.2.3 -t kept:dev .
#
# One image for every role (KEPT_ROLE = all, web, worker) and for the one-shot `kept migrate`.
# `--target ha` builds the Home Assistant app's image instead (D272, at the end of this file): Kept
# with its own Postgres 18 and pgvector, published as ghcr.io/keptinventory/kept-ha.
# `--target unraid` builds the same without Home Assistant, settings from the environment, for
# Unraid and a plain `docker run`: ghcr.io/keptinventory/kept-unraid.
# It runs as uid 10001 (user `kept`) with a read-only root filesystem: the only writable paths are
# /data (local file storage), /config (first-boot keys, D193), /owner (the database owner's
# password, which Compose's bootstrap writes and migrate and kept mount read-only) and /tmp.
#
# Both installs share the pnpm store and pnpm's cache directory as BuildKit cache mounts, so a warm
# build reuses downloaded packages. (The lockfile's supply-chain check still asks the registry for
# metadata on every install; on a slow link that is most of a build's time.)
#
# Stages: `build` compiles on the build machine's own platform (its output is JavaScript, CSS and
# fonts, the same for every architecture), so a cross-build emulates only `prod-deps` (sharp's and
# Typst's per-architecture binaries) and the OS stage. `os` is Debian plus what Kept runs beside
# Node (pg_dump, restic, ssh) and is copied into the runtime as one flattened layer, which is what
# lets it drop npm, yarn and corepack (never run) instead of only hiding them under a later layer.

# node:24.21.0-bookworm-slim, pinned by its multi-arch index digest (read from Docker Hub,
# 2026-09-26). Debian/glibc rather than Alpine, for sharp/libvips.
ARG NODE_IMAGE=node:24.21.0-bookworm-slim@sha256:0e0ff40c39bc087845bfb27465a0df4ea419520094bc35842ff83dd8cbe6f9b6

# ---------------------------------------------------------------------------------------------
# The manifests alone, so the dependency layers are reused until a manifest or the lockfile
# changes.
FROM scratch AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml /src/
COPY apps/server/package.json /src/apps/server/
COPY apps/web/package.json /src/apps/web/
COPY packages/shared/package.json /src/packages/shared/
COPY packages/mcp/package.json /src/packages/mcp/

# ---------------------------------------------------------------------------------------------
# Everything, dev dependencies included, to compile the server, the shared package and the web.
# On the build machine's platform: nothing it produces is architecture-specific.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
# pnpm through corepack, at the version in package.json's packageManager field.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    COREPACK_HOME=/corepack \
    CI=true
RUN corepack enable
WORKDIR /src
COPY --from=manifests /src/ ./
RUN corepack install
RUN --mount=type=cache,id=kept-pnpm-store,target=/pnpm-store \
    --mount=type=cache,id=kept-pnpm-cache,target=/pnpm-cache \
    pnpm install --frozen-lockfile --store-dir /pnpm-store --config.cache-dir=/pnpm-cache
COPY . .
# The web build reads KEPT_VERSION (vite.config.ts `define`), so a release's client says its real
# version in the sidebar and in the sync protocol's clientVersion (D148), not 0.0.0-dev.
ARG VERSION=0.0.0-dev
RUN pnpm --filter @kept/shared build \
 && pnpm --filter @kept/mcp build \
 && pnpm --filter @kept/server build \
 && KEPT_VERSION="${VERSION}" pnpm --filter @kept/web build \
 && node scripts/third-party-notices.mjs --collect apps/web --also tailwindcss --out web-packages.json
# In the repo @kept/shared and @kept/mcp (the tool contracts) export their TypeScript
# source (for tsx, vitest and vite); at runtime node needs the compiled files. Apply each one's
# publishConfig the way a publish would. drizzle-kit's `meta/*_snapshot.json` are for generating
# the next migration; drizzle's migrator and Kept's release guard read only `meta/_journal.json`
# and the `.sql` files, so the image leaves them out (~30 MB).
RUN node -e ' \
  const fs = require("node:fs"); \
  for (const file of ["packages/shared/package.json", "packages/mcp/package.json"]) { \
    const pkg = JSON.parse(fs.readFileSync(file, "utf8")); \
    Object.assign(pkg, pkg.publishConfig); \
    delete pkg.publishConfig; \
    delete pkg.devDependencies; \
    fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n"); \
  }' \
 && find apps/server/migrations/meta -name '*_snapshot.json' -delete

# ---------------------------------------------------------------------------------------------
# Runtime dependencies of the server (and of @kept/shared and @kept/mcp) only, for the target
# architecture. No install scripts: none of them needs one (pnpm-workspace.yaml allows builds for
# esbuild alone, a dev tool). Then the trim: better-auth's optional peers pull vitest,
# drizzle-kit and their build tooling into a prod install; docker/prune-optional-peers.mjs
# removes every store entry the shipped packages never reach (~90 MiB).
FROM ${NODE_IMAGE} AS prod-deps
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    COREPACK_HOME=/corepack \
    CI=true
RUN corepack enable
WORKDIR /src
COPY --from=manifests /src/ ./
RUN corepack install
RUN --mount=type=cache,id=kept-pnpm-store,target=/pnpm-store \
    --mount=type=cache,id=kept-pnpm-cache,target=/pnpm-cache \
    pnpm install --frozen-lockfile --prod --ignore-scripts --store-dir /pnpm-store \
      --config.cache-dir=/pnpm-cache --filter '@kept/server...'
RUN --mount=type=bind,source=docker/prune-optional-peers.mjs,target=/tmp/prune-optional-peers.mjs \
    node /tmp/prune-optional-peers.mjs /src >/tmp/pruned.json

# ---------------------------------------------------------------------------------------------
# restic (D64): 0.19.1, read from
# github.com/restic/restic/releases (2026-10-06). The SHA-256s are the release's own SHA256SUMS,
# whose signature verified against restic's key CF8F 18F2 8445 7597 3F79 D4E1 91A6 868B D3F7 A907
# (restic.net/gpg-key-alex.asc). One stage per architecture, each with its literal checksum;
# TARGETARCH picks one. bzip2 is installed in that stage only, never in the image.
FROM ${NODE_IMAGE} AS restic-amd64
ADD --checksum=sha256:f415415624dcc452f2a02b8c33641791a8c6d6d3b65bbb3543fcf9a25151585c \
    https://github.com/restic/restic/releases/download/v0.19.1/restic_0.19.1_linux_amd64.bz2 /restic.bz2

FROM ${NODE_IMAGE} AS restic-arm64
ADD --checksum=sha256:a5f64aaab53d51e311fa3829124c5b703f2d14cf187d8640b6be3b2b49376465 \
    https://github.com/restic/restic/releases/download/v0.19.1/restic_0.19.1_linux_arm64.bz2 /restic.bz2

FROM restic-${TARGETARCH} AS restic
RUN apt-get update \
 && apt-get install -y --no-install-recommends bzip2 \
 && bunzip2 /restic.bz2 \
 && chmod 0755 /restic \
 && /restic version

# ---------------------------------------------------------------------------------------------
# The operating system the runtime gets, flattened into one layer below. `os-base` is what both
# images share (PGDG, the Postgres 18 client, ssh, restic, the kept user); `os` then purges Perl for
# the `kept` image, and `ha-os` adds the Postgres server for the Home Assistant app instead (D272):
# the server needs Perl, so the purge can only ever come after a server install, never before it.
FROM ${NODE_IMAGE} AS os-base

# pg_dump and pg_restore for backups and `kept admin backup | restore` (D207). They must be
# the database's major version, 18 (an older pg_dump refuses a newer server), and Debian
# bookworm's own client is 15, so they come from PGDG: the key kept in this repository (fingerprint
# B97B 0AFC AA1A 47F0 44F2 44A0 7FCC 7D46 ACCC 4CF8), the package pinned to the version in
# bookworm-pgdg's index for both amd64 and arm64 (read 2026-09-27; moved to 18.7-1.pgdg12+5 on
# 2026-12-10 with the Home Assistant app's server, below). Plain http, as the official postgres
# image uses: apt checks every package against the key.
#
# openssh-client is restic's SFTP transport, from Debian bookworm, pinned to
# the version in bookworm's index for both architectures (read 2026-10-06). Pinned like the
# Postgres client: a build after Debian publishes the next security update fails here and the pin
# is bumped, rather than the image quietly changing.
#
# ca-certificates gives restic (a Go binary) the system roots it verifies an HTTPS S3 or other
# remote with; Node bundles its own, but without these every restic request over TLS fails with
# "x509: certificate signed by unknown authority" and retries without end (#573). Pinned the same
# way, to bookworm-security's version (read 2026-11-18; architecture `all`).
#
# Full Perl (~49 MB installed) comes only from postgresql-client-common, whose /usr/bin/pg_dump,
# psql, … are Perl wrappers that pick a version. Kept never runs them: the PATH below puts
# /usr/lib/postgresql/18/bin first. So Perl is purged (perl-base, which Debian requires, stays)
# and each wrapper link is pointed at the version-18 binary of the same name, or removed when 18
# has none: `pg_dump` reaches the same binary whatever the PATH. The notices stage reads dpkg
# after this, so they list what the image really ships.
COPY --chmod=0644 docker/pgdg-ACCC4CF8.asc /usr/share/keyrings/pgdg.asc
RUN echo 'deb [signed-by=/usr/share/keyrings/pgdg.asc] http://apt.postgresql.org/pub/repos/apt bookworm-pgdg main' \
      >/etc/apt/sources.list.d/pgdg.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends \
      postgresql-client-18=18.7-1.pgdg12+5 \
      postgresql-client-common=294.pgdg12+2 \
      openssh-client=1:9.2p1-2+deb12u10 \
      ca-certificates=20250419~deb12u2 \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/* /var/log/apt /var/log/dpkg.log

COPY --from=restic /restic /usr/local/bin/restic
# Its licence (BSD-2-Clause), kept in this repository: the release's program comes without it.
COPY docker/licence-texts/restic-0.19.1-LICENSE /usr/share/doc/restic/LICENSE

# The runtime user. ssh refuses to start for a uid with no passwd entry ("No user exists for uid
# 10001"), so SFTP backups need it; Helm's runAsUser: 10001 matches it too.
# npm, yarn and corepack come with the Node base and are never run; the flattening drops them, and
# Node's C headers (for compiling native addons, ~6 MB) and its changelog with them.
# `kept` on the PATH: `docker compose run --rm migrate admin …`, `docker compose exec kept kept …`.
# The volumes belong to the runtime user; a fresh named volume copies this ownership. /owner is
# not a VOLUME: only the services that mount kept-owner there have anything in it.
RUN groupadd --gid 10001 kept \
 && useradd --uid 10001 --gid 10001 --home-dir /tmp --no-create-home --shell /usr/sbin/nologin kept \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn \
      /usr/local/bin/yarnpkg /usr/local/include/node /usr/local/CHANGELOG.md \
 && printf '#!/bin/sh\nexec node /app/apps/server/dist/cli/index.js "$@"\n' >/usr/local/bin/kept \
 && chmod 0755 /usr/local/bin/kept \
 && mkdir -p /data /config /owner \
 && chown 10001:10001 /data /config /owner \
 && chmod 0700 /data /config /owner

# The `kept` image's OS: Perl purged, the version-picking wrappers pointed at version 18 (above).
FROM os-base AS os
RUN dpkg --purge --force-depends perl libperl5.36 perl-modules-5.36 \
 && for f in /usr/bin/*; do \
      [ "$(readlink "$f")" = ../share/postgresql-common/pg_wrapper ] || continue; \
      if [ -x "/usr/lib/postgresql/18/bin/${f##*/}" ]; then \
        ln -sfn "/usr/lib/postgresql/18/bin/${f##*/}" "$f"; \
      else \
        rm -f "$f"; \
      fi; \
    done \
 && /usr/bin/pg_dump --version | grep -q '(PostgreSQL) 18\.' \
 && /usr/bin/pg_restore --version | grep -q '(PostgreSQL) 18\.' \
 && rm -f /var/log/dpkg.log

# ---------------------------------------------------------------------------------------------
# The Home Assistant app's OS (D272): Postgres 18 and pgvector beside Kept, in one container. The
# server, postgresql-common and pgvector come from the same PGDG repository and key as the client,
# each pinned to the version in bookworm-pgdg's index for both amd64 and arm64 (read 2026-10-28:
# postgresql-18 18.6-1.pgdg12+2, the client's own; postgresql-18-pgvector 0.8.7-1.pgdg12+1;
# postgresql-common 294.pgdg12+2, Architecture: all; read again 2026-11-12, when PGDG moved
# postgresql-client-common to 294 and the unpinned client-common no longer matched common 293, so
# client-common is now pinned with the client in os-base; read again 2026-12-10, when PGDG replaced
# pgvector 0.8.7-1.pgdg12+1 with its rebuild 0.8.7-1.pgdg12+2, the same 0.8.7, which depends on
# postgresql-18 (>> 18.7): the server and the client moved to 18.7-1.pgdg12+5, a minor release with
# the same data format). Perl and locales
# come back as their dependencies. postgresql-common is installed first and told to make no cluster:
# the app's start script makes its own under /data (docker/one-container.sh), and nothing may live
# outside /data. `db-os` is that OS; `ha-os` and `unraid-os` add their start scripts.
FROM os-base AS db-os
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-common=294.pgdg12+2 \
 && sed -ri 's/#(create_main_cluster) .*$/\1 = false/' /etc/postgresql-common/createcluster.conf \
 && apt-get install -y --no-install-recommends \
      postgresql-18=18.7-1.pgdg12+5 \
      postgresql-18-pgvector=0.8.7-1.pgdg12+2 \
 && /usr/lib/postgresql/18/bin/postgres --version | grep -q '(PostgreSQL) 18\.' \
 && test -f /usr/share/postgresql/18/extension/vector.control \
 && test ! -e /var/lib/postgresql/18/main \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/* /var/log/apt /var/log/dpkg.log

# The start and backup scripts, the steps they share and the options reader (docker/ha/). Root runs
# them: the start script drops to `postgres` for the database and to 10001 for Kept.
FROM db-os AS ha-os
COPY --chmod=0755 docker/ha/kept-ha-start docker/ha/kept-ha-backup /usr/local/bin/
COPY --chmod=0644 docker/ha/options.mjs /usr/local/lib/kept-ha/options.mjs
COPY --chmod=0644 docker/one-container.sh /usr/local/lib/kept-ha/one-container.sh

# The Unraid image's: its start script, the same steps and the same dump on stop.
FROM db-os AS unraid-os
COPY --chmod=0755 docker/unraid/kept-unraid-start docker/ha/kept-ha-backup /usr/local/bin/
COPY --chmod=0644 docker/one-container.sh /usr/local/lib/kept-unraid/one-container.sh

# ---------------------------------------------------------------------------------------------
# Third-party notices (D151): generated from this architecture's own pruned
# node_modules, the packages compiled into the web app (listed by the build stage, the only one that
# has them), the OS packages above, Node's and restic's licences. It also fails the build when
# a shipped package's licence is off the runtime allowlist (scripts/check-licences.mjs), so the
# licence scan covers everything the image ships.
FROM scratch AS notices-inputs
COPY --from=prod-deps /src/node_modules /notices/node_modules
COPY --from=build /src/apps/server/assets/fonts/*-OFL.txt /notices/fonts/
COPY --from=build /src/apps/web/src/map/models/NOTICE.txt /notices/map-models-NOTICE.txt
COPY --from=build /src/web-packages.json /notices/web-packages.json

FROM os AS notices
COPY --from=notices-inputs /notices /notices
ARG VERSION=0.0.0-dev
ARG TARGETARCH
RUN --mount=type=bind,source=docker/notices.sh,target=/notices/bin/notices.sh \
    --mount=type=bind,source=scripts/third-party-notices.mjs,target=/notices/bin/third-party-notices.mjs \
    --mount=type=bind,source=scripts/check-licences.mjs,target=/notices/bin/check-licences.mjs \
    --mount=type=bind,source=docker/licence-texts,target=/notices/texts \
    sh /notices/bin/notices.sh "${VERSION}" "${TARGETARCH}"

# The same for the Home Assistant app's image, over its own OS's packages (the Postgres server,
# pgvector, Perl, locales and what they bring).
FROM ha-os AS ha-notices
COPY --from=notices-inputs /notices /notices
ARG VERSION=0.0.0-dev
ARG TARGETARCH
RUN --mount=type=bind,source=docker/notices.sh,target=/notices/bin/notices.sh \
    --mount=type=bind,source=scripts/third-party-notices.mjs,target=/notices/bin/third-party-notices.mjs \
    --mount=type=bind,source=scripts/check-licences.mjs,target=/notices/bin/check-licences.mjs \
    --mount=type=bind,source=docker/licence-texts,target=/notices/texts \
    sh /notices/bin/notices.sh "${VERSION}" "${TARGETARCH}"

# ---------------------------------------------------------------------------------------------
# The Home Assistant app (D272): `docker buildx build --target ha`, published as
# ghcr.io/keptinventory/kept-ha:<Kept's version>. Kept, Postgres 18 and pgvector in one container
# the Supervisor manages; everything that lasts is under /data, which Home Assistant keeps across
# updates and puts in its backups (homeassistant/kept/config.yaml). The start script runs as root,
# makes or restores the database, and runs Postgres as `postgres` and Kept as 10001
# (docker/ha/kept-ha-start). It declares no VOLUME: under the Supervisor one would become an
# anonymous volume, lost on every update (the spike's T8). The `io.hass.*` labels are what the
# Supervisor reads; `io.hass.arch` is Home Assistant's name for the architecture. It sits before
# `runtime`, which stays the last stage: a build without --target is the `kept` image.
FROM scratch AS ha-arch-amd64
LABEL io.hass.arch="amd64"
FROM scratch AS ha-arch-arm64
LABEL io.hass.arch="aarch64"

FROM ha-arch-${TARGETARCH} AS ha
COPY --from=ha-os / /

ARG VERSION=0.0.0-dev
ARG REVISION=
ARG SOURCE=https://github.com/keptinventory/kept

LABEL org.opencontainers.image.title="Kept for Home Assistant" \
      org.opencontainers.image.description="Kept, a home inventory you can self-host, as a Home Assistant app with its own database" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.version="${VERSION}" \
      io.hass.version="${VERSION}" \
      io.hass.type="app"

# As the runtime's, with the app's own: KEPT_HA=1 (app mode: the one ingress check, D273), the
# config and the files under /data.
ENV NODE_ENV=production \
    KEPT_VERSION="${VERSION}" \
    KEPT_REVISION="${REVISION}" \
    KEPT_SOURCE_URL="${SOURCE}${REVISION:+/tree/${REVISION}}" \
    KEPT_HA=1 \
    KEPT_CONFIG_DIR=/data/config \
    KEPT_DATA_DIR=/data/kept \
    KEPT_RESTIC_BIN=/usr/local/bin/restic \
    HOME=/tmp \
    PATH=/usr/lib/postgresql/18/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

WORKDIR /app
COPY --from=prod-deps /src/node_modules ./node_modules
COPY --from=prod-deps /src/apps/server/node_modules ./apps/server/node_modules
COPY --from=prod-deps /src/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=prod-deps /src/packages/mcp/node_modules ./packages/mcp/node_modules
COPY --from=build /src/package.json ./package.json
COPY --from=build /src/apps/server/package.json ./apps/server/package.json
COPY --from=build /src/apps/server/dist ./apps/server/dist
COPY --from=build /src/apps/server/assets ./apps/server/assets
COPY --from=build /src/apps/server/migrations ./apps/server/migrations
COPY --from=build /src/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /src/packages/shared/dist ./packages/shared/dist
COPY --from=build /src/packages/mcp/package.json ./packages/mcp/package.json
COPY --from=build /src/packages/mcp/dist ./packages/mcp/dist
COPY --from=build /src/apps/web/dist ./apps/web/dist
COPY LICENSE ./LICENSE
COPY --from=ha-notices /THIRD-PARTY-NOTICES.txt ./THIRD-PARTY-NOTICES.txt

# Root: the start script owns the processes (homeassistant/kept/config.yaml sets `init: true`, so
# Docker's init is PID 1 and passes the stop signal on).
USER 0:0
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/kept-ha-start"]

# ---------------------------------------------------------------------------------------------
# The Unraid image: `docker buildx build --target unraid`, published as
# ghcr.io/keptinventory/kept-unraid with the same tags as kept (X.Y.Z, and X.Y and X for the
# newest release of a line): Unraid's template (unraid/kept.xml) follows the major version. The
# Home Assistant app without Home Assistant: Kept, Postgres 18 and pgvector in one container, its
# settings from the environment (KEPT_PUBLIC_URL required), everything that lasts under /data, keys
# generated there on the first start, a dump to /data/backup on every stop. The start script runs
# as root, owns /data's folders for Postgres and 10001 on each start (Unraid's appdata is usually
# 99:100), and runs Postgres as `postgres` and Kept as 10001 (docker/unraid/kept-unraid-start).
# /app is the Home Assistant image's, notices included: the two OSes hold the same packages.
FROM scratch AS unraid
COPY --from=unraid-os / /

ARG VERSION=0.0.0-dev
ARG REVISION=
ARG SOURCE=https://github.com/keptinventory/kept

LABEL org.opencontainers.image.title="Kept for Unraid" \
      org.opencontainers.image.description="Kept, a home inventory you can self-host, with its own database in one container" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.version="${VERSION}"

# As the Home Assistant image's, without KEPT_HA.
ENV NODE_ENV=production \
    KEPT_VERSION="${VERSION}" \
    KEPT_REVISION="${REVISION}" \
    KEPT_SOURCE_URL="${SOURCE}${REVISION:+/tree/${REVISION}}" \
    KEPT_CONFIG_DIR=/data/config \
    KEPT_DATA_DIR=/data/kept \
    KEPT_RESTIC_BIN=/usr/local/bin/restic \
    HOME=/tmp \
    PATH=/usr/lib/postgresql/18/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

WORKDIR /app
COPY --from=ha /app /app
COPY docker/healthcheck.mjs ./docker/healthcheck.mjs

# Root: the start script owns the processes. Without --init it is PID 1 and handles the stop
# signal itself.
USER 0:0
VOLUME ["/data"]
EXPOSE 8080
# The first start makes the database and runs every migration: a longer start period than kept's.
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 \
  CMD ["node", "/app/docker/healthcheck.mjs"]
ENTRYPOINT ["/usr/local/bin/kept-unraid-start"]

# ---------------------------------------------------------------------------------------------
# The release tarball, kept-<version>-linux-<x64|arm64>.tar.gz, for an install without Docker
# (deploy/proxmox/): the runtime's /app tree under kept/, from the same stages and with the same
# files, plus kept/release.env, the version, commit and source the runtime sets as ENV, and the
# Node version it was built with (the installer checks it against its own). Built by
# scripts/release/tarball.sh as `--target app-tarball --output type=tar`. The notices are the
# image's: they also list the image's OS packages, which the tarball doesn't ship (the installer
# installs Node, Postgres and restic itself).
FROM ${NODE_IMAGE} AS app-release-env
ARG VERSION=0.0.0-dev
ARG REVISION=
ARG SOURCE=https://github.com/keptinventory/kept
RUN printf 'KEPT_VERSION=%s\nKEPT_REVISION=%s\nKEPT_SOURCE_URL=%s\nKEPT_NODE_VERSION=%s\n' \
      "$VERSION" "$REVISION" "${SOURCE}${REVISION:+/tree/${REVISION}}" "$(node -p process.versions.node)" \
      >/release.env

FROM scratch AS app-tarball
COPY --from=prod-deps /src/node_modules /kept/node_modules
COPY --from=prod-deps /src/apps/server/node_modules /kept/apps/server/node_modules
COPY --from=prod-deps /src/packages/shared/node_modules /kept/packages/shared/node_modules
COPY --from=prod-deps /src/packages/mcp/node_modules /kept/packages/mcp/node_modules
COPY --from=build /src/package.json /kept/package.json
COPY --from=build /src/apps/server/package.json /kept/apps/server/package.json
COPY --from=build /src/apps/server/dist /kept/apps/server/dist
COPY --from=build /src/apps/server/assets /kept/apps/server/assets
COPY --from=build /src/apps/server/migrations /kept/apps/server/migrations
COPY --from=build /src/packages/shared/package.json /kept/packages/shared/package.json
COPY --from=build /src/packages/shared/dist /kept/packages/shared/dist
COPY --from=build /src/packages/mcp/package.json /kept/packages/mcp/package.json
COPY --from=build /src/packages/mcp/dist /kept/packages/mcp/dist
COPY --from=build /src/apps/web/dist /kept/apps/web/dist
COPY LICENSE /kept/LICENSE
COPY --from=notices /THIRD-PARTY-NOTICES.txt /kept/THIRD-PARTY-NOTICES.txt
COPY --from=app-release-env /release.env /kept/release.env

# ---------------------------------------------------------------------------------------------
FROM scratch AS runtime
COPY --from=os / /

# Stamped by the build (D147, D186). REVISION is the commit; SOURCE the repository.
ARG VERSION=0.0.0-dev
ARG REVISION=
ARG SOURCE=https://github.com/keptinventory/kept

LABEL org.opencontainers.image.title="Kept" \
      org.opencontainers.image.description="Kept: a home inventory you can self-host" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.version="${VERSION}"

# KEPT_SOURCE_URL defaults from the labels (D186): the repository at the exact commit when the
# revision is known, the repository otherwise. Forks override it at build or run time (D147).
# NODE_ENV=production makes boot refuse an unset KEPT_SOURCE_URL (config/env.ts). The version's
# own Postgres bin directory goes first on the PATH, so nothing depends on Debian's
# version-picking wrapper. KEPT_RESTIC_BIN names the pinned restic (it is on the PATH too).
ENV NODE_ENV=production \
    KEPT_VERSION="${VERSION}" \
    KEPT_REVISION="${REVISION}" \
    KEPT_SOURCE_URL="${SOURCE}${REVISION:+/tree/${REVISION}}" \
    KEPT_CONFIG_DIR=/config \
    KEPT_DATA_DIR=/data \
    KEPT_RESTIC_BIN=/usr/local/bin/restic \
    HOME=/tmp \
    PATH=/usr/lib/postgresql/18/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

WORKDIR /app
# The pnpm layout is kept as built (root node_modules/.pnpm plus per-package symlinks), so the
# relative links from apps/server to packages/shared resolve exactly as they do in the repo.
COPY --from=prod-deps /src/node_modules ./node_modules
COPY --from=prod-deps /src/apps/server/node_modules ./apps/server/node_modules
COPY --from=prod-deps /src/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=prod-deps /src/packages/mcp/node_modules ./packages/mcp/node_modules
COPY --from=build /src/package.json ./package.json
COPY --from=build /src/apps/server/package.json ./apps/server/package.json
COPY --from=build /src/apps/server/dist ./apps/server/dist
# The inventory report's fonts (D201): eleven TTFs the server build converts from the @ibm/plex-*
# devDependencies, with their OFL texts. dist/ already holds the report's child renderer and
# Typst template beside the modules that load them (src/reports/render/build-assets.ts).
COPY --from=build /src/apps/server/assets ./apps/server/assets
COPY --from=build /src/apps/server/migrations ./apps/server/migrations
COPY --from=build /src/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /src/packages/shared/dist ./packages/shared/dist
COPY --from=build /src/packages/mcp/package.json ./packages/mcp/package.json
COPY --from=build /src/packages/mcp/dist ./packages/mcp/dist
COPY --from=build /src/apps/web/dist ./apps/web/dist
COPY LICENSE ./LICENSE
COPY --from=notices /THIRD-PARTY-NOTICES.txt ./THIRD-PARTY-NOTICES.txt
COPY docker/healthcheck.mjs ./docker/healthcheck.mjs

USER 10001:10001
VOLUME ["/data", "/config"]
EXPOSE 8080

# web or all: /readyz on KEPT_PORT. A worker (KEPT_ROLE=worker) serves no HTTP: the same script
# checks its liveness file instead (docker/healthcheck.mjs), so a split deployment needs no
# healthcheck override.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "/app/docker/healthcheck.mjs"]

# The tracing preload (D84) loads no OpenTelemetry package unless OTEL_EXPORTER_OTLP_ENDPOINT
# is set; it has to run before fastify and pg load, so it is an --import, not an import.
ENTRYPOINT ["node", "--import", "/app/apps/server/dist/observability/tracing.js", "/app/apps/server/dist/main.js"]
