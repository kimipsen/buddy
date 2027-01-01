# Versioning

Buddy's version comes from git tags. Nothing in the repo stores a version number.

## Cutting a release

```bash
task release VERSION=1.2.0   # or: task release -- 1.2.0
```

This tags `HEAD` as an annotated `v1.2.0` tag and pushes `HEAD` plus the tag to every git
remote. It refuses to run if the working tree is dirty, the version isn't a valid SemVer, or
the tag already exists locally or on any remote.

Tags are `v` + [SemVer](https://semver.org): `v1.2.0`, or `v1.3.0-rc.1` for a pre-release.
Deploy from the tagged commit to ship exactly that version.

## How the version is computed

[MinVer](https://github.com/adamralph/minver) rules (tag prefix `v`):

| HEAD                          | Version                  |
| ----------------------------- | ------------------------ |
| tagged `v1.2.0`               | `1.2.0`                  |
| 3 commits after `v1.2.0`      | `1.2.1-alpha.0.3`        |
| 2 commits after `v1.3.0-rc.1` | `1.3.0-rc.1.2`           |
| no `vX.Y.Z` tag yet           | `0.0.0-alpha.0.<height>` |

- **Backend**: the `MinVer` package (`src/backend/buddy/buddy.csproj`) sets the assembly version
  on every `dotnet build`. The SDK appends the commit SHA to the informational version.
- **Docker builds**: the build contexts (`src/backend`, `src/frontend/buddy`) have no `.git`.
  [`deploy/version.sh`](../deploy/version.sh) computes the same version from git on the host.
  `task deploy` and `deploy/azure/deploy.sh` pass it in as the `BUDDY_VERSION` / `BUDDY_COMMIT`
  build args. The API Dockerfile hands them to MinVer (`MinVerVersionOverride`) and the SDK
  (`SourceRevisionId`). The frontend Dockerfile bakes it into the image, and its Caddyfile
  serves it as `version` in `runtime-config.json`. A bare `docker build` without the args
  reports `0.0.0-dev`.

## Where it shows

- `GET /version` (anonymous) returns `{ "version": "1.2.0", "commit": "<sha>" }`.
- The guardian profile menu shows "Version 1.2.0" at the bottom. It is hidden in local
  development, where `public/config/runtime-config.json` has no `version`.

CI checkouts are shallow, so a test build there may compute a different height. Builds that
ship always go through `deploy/version.sh` on a full clone, including the published images below.

## Published images

[`publish-images.yml`](../.github/workflows/publish-images.yml) builds the api, frontend and
keycloak images for `linux/amd64` and `linux/arm64` and publishes them to the GitHub Container
Registry as `ghcr.io/kimipsen/buddy-api`, `buddy-frontend` and `buddy-keycloak`:

| Trigger                          | Image tags                            |
| -------------------------------- | ------------------------------------- |
| tag `v1.5.3`                     | `1.5.3`, `1.5`, `1`, `latest`, `sha-` |
| tag `v1.6.0-rc.1`                | `1.6.0-rc.1`, `sha-`                  |
| push to `master`                 | `edge`, `sha-`                        |
| manual run (`workflow_dispatch`) | `sha-`                                |

`sha-` is `sha-` plus the first 12 characters of the commit, the same as the image tags
`task deploy` gives its local builds. Each image is scanned with Trivy before it is tagged (the
same gate as `security-scan.yml`) and carries build provenance and an SBOM; check one with
`gh attestation verify oci://ghcr.io/kimipsen/buddy-api:1.5.3 --repo kimipsen/buddy`, or by the
digest the release lists (see [Image digests](#image-digests)).

Every published build also has software bills of materials (SBOMs;
[design](backend/analysis/sbom-generation.md)):

- Each image has BuildKit's SPDX SBOM per architecture:
  `docker buildx imagetools inspect ghcr.io/kimipsen/buddy-api:1.7.0 --format '{{json .SBOM}}'`.
- The api and frontend images also have a signed CycloneDX SBOM of their NuGet and npm packages
  (the frontend image's own SBOM can't see the bundled npm packages):
  `gh attestation verify oci://ghcr.io/kimipsen/buddy-frontend:1.7.0 --repo kimipsen/buddy --predicate-type https://cyclonedx.org/bom`.
- The run's `sbom` workflow artifact holds the two CycloneDX files.
- A release gets all eight files as assets. If the GitHub release doesn't exist yet when the
  workflow gets there, the workflow creates it with generated notes; edit the notes afterwards
  as usual.

### Image digests

A tag like `1.5.3` or `latest` can be moved to another image; a digest (`sha256:…`) can't. Every
`vX.Y.Z` release therefore lists the digest of each image it built
([design](backend/analysis/publish-docker-images.md#decision-publish-the-image-digests-with-each-release)):

- `image-digests.txt`: one pinned reference per image,
  `ghcr.io/kimipsen/buddy-api:1.5.3@sha256:<index digest>`. The index digest names the multi-arch
  image, so the same reference works on the arm64 VM and on amd64 Azure.
- `image-digests.json`: the same for scripts, plus each architecture's manifest digest
  (`linux/amd64`, `linux/arm64`), the version and the commit.
- `SHA256SUMS`: `sha256sum` checksums of the SBOMs and the two digest files.
- A "Container images" section at the end of the release notes, with the three references. A
  re-run of the workflow replaces that section (and the assets) and leaves the rest of the notes,
  hand-written or generated, as it is.

To check a release's images (with `docker`, `gh` and `curl`):

```bash
v=1.5.3
curl -fsSLO "https://github.com/kimipsen/buddy/releases/download/v$v/SHA256SUMS"
curl -fsSLO "https://github.com/kimipsen/buddy/releases/download/v$v/image-digests.txt"
sha256sum --check --ignore-missing SHA256SUMS
while read -r ref; do
  # The registry's digest for the tag must be the one the release lists...
  [[ "$(docker buildx imagetools inspect "${ref%@*}" --format '{{json .Manifest}}' | jq -r .digest)" == "${ref#*@}" ]] \
    && echo "tag matches: ${ref%@*}" || echo "TAG MOVED: ${ref%@*}"
  # ...and that digest must carry this repository's build provenance.
  gh attestation verify "oci://${ref%%:*}@${ref#*@}" --repo kimipsen/buddy > /dev/null \
    && echo "provenance verified: ${ref%%:*}@${ref#*@}"
done < image-digests.txt
```

`sha256sum --check` only shows that the files weren't damaged on the way: the checksums come from
the same release. The attestation is the check that GitHub signed. Add
`--predicate-type https://cyclonedx.org/bom` to `gh attestation verify` to check the CycloneDX SBOM
of the api and frontend images instead of the provenance.

Pinning a deployment to these digests is described for each deploy path:
[`task deploy:pull`](../deploy/README.md#checking-and-pinning-the-release-images) and
[`deploy/azure/deploy.sh`](../deploy/README-azure.md#checking-the-deployed-digests).

The frontend image works for any deployment: it reads `API_BASE_URL`, `KEYCLOAK_AUTHORITY` and
the optional `REPOSITORY_URL` from its environment when it starts.

Both deploy paths can run these images instead of building: `task deploy:pull` on the Oracle VM
([deploy/README.md](../deploy/README.md), step 4) and `BUDDY_IMAGE_VERSION` in
`deploy/azure/.env` ([deploy/README-azure.md](../deploy/README-azure.md), step 3).

## SonarCloud version label

SonarCloud only knows a version if it is added to an analysis. A version label makes "new code"
start at the release instead of at an older date, and shows in SonarCloud's activity list which
analysis belongs to which release.
[`sonarcloud-release-label.yml`](../.github/workflows/sonarcloud-release-label.yml) adds it when a
release tag `vX.Y.Z` is pushed: the tag `v1.9.0` adds the label `1.9.0`.

- **Separate workflow.** It is not part of `publish-images.yml`, so a SonarCloud problem can't stop
  a release. Its `GITHUB_TOKEN` only has `contents: read`, and it only runs in `kimipsen/buddy`.
- **Which analysis.** The analysis of branch `master` whose revision is the tagged commit. The
  script waits up to 15 minutes for it to appear. If it hasn't by the last check, it uses the
  oldest later analysis of `master` whose commit contains the tagged commit. If there is neither,
  the run fails and the message says how to add the label by hand.
- **One version per analysis.** SonarCloud names the version of the newest analysis "not provided".
  At a release that is usually the release's own analysis, so the script renames that label; an
  analysis without one gets a new label. It never changes the label of another release.
- **Pre-releases are skipped.** A tag such as `v1.9.0-rc.1` ends the run successfully without a
  label, so it doesn't reset "new code".
- **Safe to run again.** If an analysis of the branch already has a version label with that
  name, the run ends successfully and adds no second one. The script checks again right before
  it writes, so two runs at once don't add it twice.
- **The `SONAR_TOKEN` secret.** The maintainer creates it; agents and the workflow never do.
  Create a SonarCloud user token (My Account > Security) for a user who has the Administer
  permission on the project `kimipsen_buddy`, and store it as the repository secret `SONAR_TOKEN`
  (Settings > Secrets and variables > Actions). Only this workflow uses it, and the script never
  prints it. To rotate it, create a new token, replace the secret and revoke the old token. Without
  the secret, the run fails with a message that says so.
- **When a run fails.** Read the error in the run's log and summary. Then run the workflow again
  from Actions > SonarCloud release label > Run workflow with the tag (for example `v1.9.0`), or
  add the label by hand: SonarCloud > Activity > the analysis of the release commit > its menu >
  Add version, or the pencil next to "not provided" if it has that label.
- **Smoke check after merging.** Add the secret, then run the workflow by hand for a tag that is
  already labelled, such as `v1.8.2`. A green run saying the version "is already a version label"
  proves that the secret exists, that SonarCloud accepts the token and that the analysis search
  works. It does not prove that the token has the Administer permission, because nothing is
  written. That is only proved by the next release getting its label.
- **Tests.** `bash .github/scripts/sonarcloud-release-label.test.sh` runs the script against a
  local stub of the SonarCloud API, with no network, token or secret.
  [`sonarcloud-release-label-tests.yml`](../.github/workflows/sonarcloud-release-label-tests.yml)
  runs it when a pull request changes the script or the workflows.

## Finding out about new releases

A running installation never checks for updates. The operator watches the repository's
releases on GitHub, and both deploy paths run [`deploy/release-check.sh`](../deploy/release-check.sh),
which warns when the commit being deployed is missing the newest `vX.Y.Z` tag. See
"Staying up to date" in [deploy/README.md](../deploy/README.md) and
[update-check.md](backend/analysis/update-check.md) for why there is no in-app check.
