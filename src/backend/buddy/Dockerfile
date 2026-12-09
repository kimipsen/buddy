# syntax=docker/dockerfile:1

# Build context is src/backend so Directory.Build.props / Directory.Packages.props
# (one level above this file) are visible to the restore/build steps.

# Pinned by version tag. The SDK tag matches global.json at the repo root (which this build context
# can't see): bump both together, and the runtime tag with them.
FROM mcr.microsoft.com/dotnet/sdk:11.0.100 AS build
WORKDIR /src

# .editorconfig carries the analyzer exceptions; without it the analyzers (warnings as errors) fail
# a build that passes everywhere else.
COPY Directory.Build.props Directory.Packages.props .editorconfig ./
COPY buddy/ buddy/
# The build context has no .git, so MinVer can't read the tags here: the deploy passes the
# version from deploy/version.sh instead (defaults keep a bare `docker build` working).
ARG BUDDY_VERSION=0.0.0-dev
ARG BUDDY_COMMIT=unknown
RUN dotnet publish buddy/buddy.csproj -c Release -o /app \
      -p:MinVerVersionOverride="$BUDDY_VERSION" -p:SourceRevisionId="$BUDDY_COMMIT"

FROM mcr.microsoft.com/dotnet/aspnet:11.0.0 AS runtime

# Ubuntu publishes package fixes before the aspnet image is rebuilt, so the upgrade picks up what
# the Trivy gate reports as fixable. BuildKit keys this layer on the base image and the instruction
# text only, so a cached layer would keep the old packages for as long as the base stays the same.
# PKG_CACHE_BUST is part of the instruction, so a new value reruns the upgrade against the current
# Ubuntu repository; publish-images.yml sets it from a daily (UTC) stamp, and a local build without
# it keeps its cache. Keep this upgrade when the base image tags are bumped; the .NET 11 GA bump
# once dropped its predecessor and the Trivy gate then failed on every new Ubuntu fix.
ARG PKG_CACHE_BUST=none
RUN echo "Ubuntu package stamp: ${PKG_CACHE_BUST}" \
    && apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y -o Dpkg::Options::=--force-confold \
    && rm -rf /var/lib/apt/lists/*

# A home directory, because Data Protection (MealplansFeature) keeps its key ring under
# ~/.aspnet when nothing else is configured; without one the keys would live only in memory.
RUN if ! id -u aspnet >/dev/null 2>&1; then \
			groupadd --system aspnet && useradd --system --gid aspnet --create-home aspnet; \
		fi

WORKDIR /app
COPY --from=build /app .

ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
USER aspnet
ENTRYPOINT ["dotnet", "buddy.dll"]
