# syntax=docker/dockerfile:1

# Shared by both deployments:
#   - Azure:   az acr build --registry $ACR_NAME --image buddy-keycloak:latest \
#                --build-arg HEALTH_ENABLED=true --file deploy/azure/keycloak/Dockerfile .
#   - Compose: deploy/docker-compose.prod.yml builds it with HEALTH_ENABLED=true
# Build context is the repo root so themes/buddy is visible.
#
# `start --optimized` skips Keycloak's auto-build, so build-time options (the
# database vendor, health endpoints) only take effect if they're baked in here
# by `kc.sh build`. The stock image is built for `dev-file` (embedded H2).

# The same version as .devcontainer/docker-compose.yml and the integration tests' fixture
# (KeycloakParityTests checks it). The final stage below repeats the tag: keep them in step.
FROM quay.io/keycloak/keycloak:26.8.4-2 AS keycloak-base

# Red Hat publishes UBI package fixes (e.g. glibc 2.34-290.el9_9.2 for CVE-2026-136270, OpenJDK
# 21.0.13.1.2 for CVE-2026-114938..114942) before Keycloak rebuilds its image, and that image is
# ubi9-micro, with no rpm or dnf to upgrade itself. So a full UBI stage upgrades the packages of a
# copy of Keycloak's root file system (against its own ubi.repo and keys) and hands the final stage
# only what changed: the files the upgrade wrote (by change time: RPM sets each file's modification
# time to the package's build time), including the RPM database Trivy reads, and a
# list of the files it removed (e.g. the previous JDK's directory). Only packages that are already
# installed are upgraded, with --nodeps: Keycloak's image build removes packages its RPM dependencies
# name (e.g. python3 and cups-libs), and `dnf upgrade` would install them all back.
# PKG_CACHE_BUST works as in the api and web images: publish-images.yml sets it from a daily (UTC)
# stamp, so the upgrade reruns against the current repositories; a local build without it keeps its
# cache. Drop this stage once Keycloak's image ships the fixes Trivy reports.
FROM registry.access.redhat.com/ubi9/ubi:9.9 AS package-fixes
COPY --from=keycloak-base / /mnt/rootfs
ARG PKG_CACHE_BUST=none
RUN echo "UBI package stamp: ${PKG_CACHE_BUST}" \
    && cd /mnt/rootfs \
    && find . -path ./proc -prune -o -print | sort > /tmp/before \
    && touch /tmp/marker && sleep 1 \
    && dnf -q --disableplugin=subscription-manager repoquery \
      --installroot /mnt/rootfs --releasever 9 --upgrades --latest-limit 1 \
      --qf '%{name}' > /tmp/upgrades \
    && if [ -s /tmp/upgrades ]; then \
      mkdir /tmp/rpms \
      && xargs dnf -q --disableplugin=subscription-manager download \
        --installroot /mnt/rootfs --releasever 9 --destdir /tmp/rpms \
        < /tmp/upgrades \
      && rpm --root /mnt/rootfs -Uvh --nodeps --excludedocs /tmp/rpms/*.rpm; \
    fi \
    && rm -rf var/cache/dnf var/lib/dnf var/log/dnf* var/log/hawkey.log \
    && find . -path ./proc -prune -o -print | sort > /tmp/after \
    && mkdir -p /out/root \
    && find . -path ./proc -prune -o -path ./tmp -prune -o ! -type d -cnewer /tmp/marker -print \
      | tar -cf - --no-recursion -T - | tar -xf - -C /out/root \
    && comm -23 /tmp/before /tmp/after | sed 's|^\.||' > /out/removed

FROM quay.io/keycloak/keycloak:26.8.4-2

USER 0
COPY --from=package-fixes /out/root/ /
COPY --from=package-fixes /out/removed /tmp/removed-by-package-fixes
RUN xargs -r -d '\n' rm -rf -- < /tmp/removed-by-package-fixes \
    && rm /tmp/removed-by-package-fixes
# Back to the base image's user before `kc.sh build`, so its output belongs to keycloak.
USER 1000

# Exposes /health, /health/started, /health/ready, /health/live on the management port (9000). Off by default; both deployments turn it on for their probes.
ARG HEALTH_ENABLED=false

COPY themes/buddy /opt/keycloak/themes/buddy

RUN /opt/keycloak/bin/kc.sh build --db=postgres --health-enabled="${HEALTH_ENABLED}"

# The base image already runs as keycloak (uid 1000); say so explicitly so the build never ends as root.
USER 1000

ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
CMD ["start", "--optimized"]
