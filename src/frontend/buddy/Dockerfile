# syntax=docker/dockerfile:1

# Node's major version matches .nvmrc (which CI reads too).
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json .npmrc .nvmrc ./
RUN npm ci --ignore-scripts

COPY . .

# The development runtime config (localhost URLs) mustn't ship: the Caddyfile serves
# /config/runtime-config.json from the container's environment instead.
RUN npm run build -- --configuration production \
    && rm dist/buddy/browser/config/runtime-config.json

# The project owns this Caddy build: the upstream runtime image bundles golang.org/x/net 0.60.0
# (CVE-2026-78661, fixed in 0.62.0; CVE-2026-97044 and CVE-2026-97047, fixed in 0.64.0) and
# github.com/klauspost/compress 1.20.1 (CVE-2026-116591, fixed in 1.20.2), so the modules are
# replaced at build time. Drop a --replace once an upstream
# runtime image bundles the fixed version, and this stage and the COPY below once none is left.
# The builder and runtime tags must move together.
FROM caddy:2.11.9-builder-alpine AS caddy-build
RUN xcaddy build v2.11.9 \
      --replace golang.org/x/net=golang.org/x/net@v0.64.0 \
      --replace github.com/klauspost/compress=github.com/klauspost/compress@v1.20.2 \
      --output /usr/bin/caddy

FROM caddy:2.11.9-alpine AS runtime

# Alpine publishes package fixes (e.g. brotli-libs 1.2.1 for CVE-2026-111497) before the caddy
# image is rebuilt, so the upgrade picks up what the Trivy gate reports as fixable.
# BuildKit keys this layer on the base image and the instruction text only, so a cached layer would
# keep the old packages for as long as the base stays the same. PKG_CACHE_BUST is part of the
# instruction, so a new value reruns the upgrade against the current Alpine repository;
# publish-images.yml sets it from a daily (UTC) stamp, and a local build without it keeps its cache.
# Nothing here uses curl (the healthcheck is busybox wget), so it goes, and its CVEs with it.
# Caddy writes its state under /data and /config (XDG_DATA_HOME/XDG_CONFIG_HOME in the base
# image), so the non-root user must own them.
ARG PKG_CACHE_BUST=none
RUN echo "Alpine package stamp: ${PKG_CACHE_BUST}" \
    && apk upgrade --no-cache \
    && apk del --no-cache curl \
    && if ! id -u caddy >/dev/null 2>&1; then \
      addgroup -S caddy && adduser -S -G caddy caddy; \
    fi \
    && chown -R caddy:caddy /data /config

# One image serves any deployment: API_BASE_URL, KEYCLOAK_AUTHORITY and the optional
# REPOSITORY_URL come from the container's environment at start, where the Caddyfile writes them
# into runtime-config.json and the Content-Security-Policy. Only the version is baked in, because
# it belongs to the image: from deploy/version.sh (the build context has no .git), shown in the
# profile menu.
ARG BUDDY_VERSION=0.0.0-dev
ENV BUDDY_VERSION=$BUDDY_VERSION

COPY --from=build /app/dist/buddy/browser /usr/share/caddy
COPY Caddyfile /etc/caddy/Caddyfile

# COPY drops file capabilities, so the rebuilt binary gets cap_net_bind_service back to bind :80.
COPY --from=caddy-build /usr/bin/caddy /usr/bin/caddy
RUN setcap cap_net_bind_service=+ep /usr/bin/caddy

USER caddy
