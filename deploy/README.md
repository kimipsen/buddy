# Deploying to the Oracle Cloud free VM

For an overview of the ways to install Buddy and a reference of every setting and argument, see
[docs/installation.md](../docs/installation.md). This guide is the full walkthrough for one server.

Scope: ASP.NET API + PostgreSQL + Keycloak + the Angular frontend, all on one
Always Free VM behind Caddy. RabbitMQ/Redis/Mailpit are not part of this (see
the devcontainer compose for those, if they become real dependencies later).

The frontend is a static SPA (no SSR/Node server at runtime — Angular's
build has no `server.ts`/`@angular/ssr`), so it's built once by Node and then
served as plain static files by its own small Caddy container.

## 1. Provision the VM

1. Create an Oracle Cloud account, then in the console create a Compute
   instance using the **Always Free** ARM shape (`VM.Standard.A1.Flex`,
   e.g. 2 OCPU / 12GB — stays within the always-free allowance).
2. Pick Ubuntu as the image. Note the public IP.
3. In the instance's VCN security list (or NSG), allow ingress on
   `22` (SSH), `80`, `443`. Everything else (5432, keycloak's admin port,
   etc.) should stay closed to the internet — only Caddy is public.
4. SSH in and install Docker + the compose plugin:

   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo usermod -aG docker $USER
   sudo apt-get install -y docker-compose-plugin
   ```

## 2. DNS

Point three A records at the VM's public IP:
`api.yourdomain.com`, `auth.yourdomain.com`, `app.yourdomain.com`.

## 3. Configure secrets

```bash
git clone <this repo> && cd buddy/deploy
cp .env.example .env
# fill in real values, especially POSTGRES_PASSWORD and KEYCLOAK_ADMIN_PASSWORD
# and DEPLOY_HOST (the output of `hostname` on this VM)
```

`task deploy` runs `deploy/preflight.sh` first, which refuses to deploy:

- from inside a container (`REMOTE_CONTAINERS` / `CODESPACES` set, or
  `/.dockerenv` present, i.e. the devcontainer, Codespaces or a `docker exec`
  shell). `docker compose up` acts on the local Docker daemon, so run from the
  devcontainer it would start the production stack there and request real
  Let's Encrypt certificates for your domains;
- unless `DEPLOY_HOST` in `.env` equals this machine's `hostname`. This is a
  positive "this is the VM" check: a fresh `.env` from `.env.example`, or a
  copy on a laptop, fails it;
- while `POSTGRES_PASSWORD` or `KEYCLOAK_ADMIN_PASSWORD` is still the
  `.env.example` placeholder. A placeholder `KEYCLOAK_ADMIN_CLI_SECRET` only
  prints a warning (see below).

Values are compared without being printed.

`KEYCLOAK_ADMIN_CLI_SECRET` can be a placeholder on the very first boot —
you'll generate the real one in step 5 and then restart the `api` service.

**Turning features off (optional).** Every feature is on by default. To leave
out one this family doesn't use, add a line such as `Features__Medicines=false`
to `.env` (`.env.example` lists every flag, commented out) and restart the
`api` service with `docker compose up -d api`. The API stops serving that
feature's endpoints and the app hides its pages, cards and links. The frontend
reads the flags from the API at startup, so it needs no rebuild. A disabled
feature's data is kept, is still in data exports and erasure, and comes back as
it was when you set the flag to `true` again. A misspelt flag name stops the API
from starting, and the log names it. See
[docs/backend/analysis/feature-flags.md](../docs/backend/analysis/feature-flags.md).

## 4. First boot

From the repo root on the VM (needs [Task](https://taskfile.dev)):

```bash
task deploy
```

That runs the preflight above, then, in `deploy/`:

```bash
BUDDY_IMAGE_TAG=<git short SHA>[-dirty] docker compose -f docker-compose.prod.yml up -d --build --wait --wait-timeout 600
```

and, if every service came up, tags the three built images `:latest` too (so
`:latest` is always the last successful deploy). `--wait` makes the command
fail if a service with a healthcheck (db, keycloak, api) doesn't become
healthy within 10 minutes. Without Task, run the preflight and the compose
command yourself.

**Or deploy a published release without building.** Every release is
published as ready-made images for both `linux/amd64` and `linux/arm64`
(`ghcr.io/kimipsen/buddy-{api,frontend,keycloak}`, see
[docs/versioning.md](../docs/versioning.md#published-images)). Check out the
release tag, then:

```bash
git fetch --tags && git checkout v1.5.3
task deploy:pull               # the release HEAD is on; or VERSION=1.5.3
```

After the same preflight, [`deploy-pull.sh`](deploy-pull.sh) pulls the three
images (the VM gets the `arm64` ones), starts the stack with
`up -d --no-build --wait` and tags them `buddy-<service>:latest` like
`task deploy` does. It saves the VM several minutes of .NET and Angular
builds. The compose file, the edge Caddyfile and `.env` still come from the
checkout, which is why it wants HEAD on the release tag: with no `VERSION` it
refuses otherwise, and with one it warns. `VERSION=edge` runs the newest
`master` build. A fork that publishes its own images sets
`BUDDY_IMAGE_REGISTRY=ghcr.io/<owner>` in `.env`. `task deploy` keeps
building from the checkout, for unreleased changes.

This builds the API, frontend and Keycloak images, starts Postgres (creating both the
app DB and, via `init-keycloak-db.sql`, the `keycloak` DB), starts Keycloak
in production mode (from `deploy/azure/keycloak/Dockerfile`, the same image
the Azure deployment uses: the stock image plus `kc.sh build --db=postgres`
and the buddy theme; `start --optimized` skips the build step, so the stock
image would ignore `KC_DB=postgres` and use its built-in `dev-file` H2
database), and gets the edge Caddy to issue Let's Encrypt certs for
`API_DOMAIN`, `AUTH_DOMAIN`, and `APP_DOMAIN` automatically (DNS must already
resolve for this to succeed).

The frontend reads its `runtime-config.json` (authority/API URL) from the
container's environment when it starts, set from `API_DOMAIN`/`AUTH_DOMAIN`
in `.env` — see `src/frontend/buddy/Caddyfile`. If you change either domain
later, `task deploy` recreates the `frontend` container with the new values;
the image itself doesn't change. The same goes for the optional
`REPOSITORY_URL` (the profile menu's GitHub link, for a family running its
own fork).

**Upgrading from the stock Keycloak image.** Earlier versions of this
compose file ran `quay.io/keycloak/keycloak:21.1.1` with `start --optimized`
directly. That image is built for `dev-file`, so Keycloak may have been
storing the realm in an H2 file inside the container instead of Postgres, and
the first `task deploy` with the custom image recreates the container and
starts on the (possibly empty) `keycloak` Postgres database. Before that
deploy, check which one is in use:

```bash
docker compose -f docker-compose.prod.yml logs keycloak | grep -iE 'dev-file|h2|database'
docker compose -f docker-compose.prod.yml exec -T db \
  sh -c 'psql -U "$POSTGRES_USER" -d keycloak -c "\dt" | tail -n 3'
```

If psql says "Did not find any relations" (or the logs mention H2/dev-file), export the `buddy`
realm (Realm settings > Action > Partial export, include clients) before
deploying and re-import it afterwards (step 5); user accounts aren't part of a
partial export, so users have to be recreated or re-registered.

Startup order is driven by healthchecks: Keycloak waits for Postgres
(`pg_isready`), the API waits for both Postgres and Keycloak
(`/health/ready`), Caddy starts after the others have started.

## 5. Configure the realm

The dev realm isn't automatically ported over. Easiest path:

1. Log into `https://auth.yourdomain.com` as `KEYCLOAK_ADMIN`.
2. Export the realm from your working dev Keycloak (Realm settings >
   Action > Partial export, include clients) and import it here, **or**
   recreate the `buddy` realm and its clients (`buddy-frontend`,
   `buddy-admin-cli`) by hand.
3. Update each client's **Valid redirect URIs** / **Web origins** to the
   real `app.yourdomain.com` / `api.yourdomain.com` values.
   Check that **Realm settings > User profile > email** isn't required:
   children have no email, and a required one makes Keycloak refuse their
   sign-in until they enter one. `buddy-realm.json` ships it optional, but
   a realm created by hand, or before that change, needs the box unticked
   once.
   Buddy only lets in accounts in the `buddy-guardian` or `buddy-child` group
   (the API answers `403 not_a_buddy_member` otherwise). A realm created by
   hand, or before that change, needs: both groups (**Groups > Create
   group**); a **Group Membership** mapper on `buddy-frontend` (**Clients >
   buddy-frontend > Client scopes > buddy-frontend-dedicated > Configure a new
   mapper**, token claim name `groups`, **Full group path** off, added to the
   access and ID tokens); and every existing guardian in `buddy-guardian` and
   every existing child in `buddy-child` (**Users > user > Groups**). New
   children are put in `buddy-child` by the API.
   Since Keycloak 26.8.2 the Admin API only accepts tokens meant for it, so
   `buddy-admin-cli` needs the `kc-admin-api` client scope (**Clients >
   buddy-admin-cli > Client scopes > Add client scope > kc-admin-api >
   Default**). Without it every call the API makes to Keycloak gets `401`
   and creating a child fails with `500`. `buddy-realm.json` ships it, but a
   realm created by hand, or before 26.8.2 (upgrading Keycloak creates the
   scope but doesn't add it to the client), needs it added once.
   With `Features__Mcp` on, the API's daily cleanup of abandoned MCP client
   registrations (see `docs/backend/analysis/mcp-server.md`) also lists and
   deletes clients, so `buddy-admin-cli`'s service account needs the
   `manage-clients` role next to `manage-users` (**Clients > buddy-admin-cli >
   Service accounts roles > Assign role > Filter by clients >
   realm-management > manage-clients**). `buddy-realm.json` ships it. Without
   it the cleanup logs a failure (event 15004) each day and nothing is
   deleted; nothing else is affected.
   An existing realm is not updated by a new `buddy-realm.json` (Keycloak's
   `--import-realm` skips a realm that already exists). To use the MCP server
   on one, add by hand what `buddy-realm.json` ships: the `buddy-mcp:read`
   client scope (audience mapper for `buddy-mcp`, the `groups` mapper, shown on
   the consent screen); the public `buddy-mcp` client (PKCE S256, consent
   required, loopback redirect URIs); the anonymous client registration
   policies and the client policies listed in
   `docs/backend/analysis/mcp-server.md` ("Slice 4 results"); and
   `manage-clients` for `buddy-admin-cli`. Anonymous registration is turned
   off by emptying **Realm settings > Client registration > Client
   registration policies > Anonymous access policies > Trusted Hosts**. The
   cleanup of abandoned registrations starts as a dry run
   (`Mcp__ClientCleanup__DryRun=true` is the default): read its summary line
   (log event 15003), then set `Mcp__ClientCleanup__DryRun=false` to let it
   delete. `Mcp__ClientCleanup__Enabled=false` turns it off.
4. Generate a new secret for `buddy-admin-cli` (Clients > buddy-admin-cli >
   Credentials), put it in `.env` as `KEYCLOAK_ADMIN_CLI_SECRET`, then:

   ```bash
   docker compose -f docker-compose.prod.yml up -d --no-build api
   ```

   (`:latest` is the image of the last successful `task deploy`; `--no-build`
   makes sure compose doesn't rebuild from the current tree instead.)

## 6. Verify the deploy

On the VM, from `deploy/`:

```bash
docker compose -f docker-compose.prod.yml ps   # db, keycloak, api "healthy"; caddy, frontend "running"
docker compose -f docker-compose.prod.yml logs --tail=80 api keycloak caddy
```

From anywhere:

```bash
curl -fsS  https://api.yourdomain.com/health          # -> Healthy
curl -fsS  https://api.yourdomain.com/version         # -> {"version":"1.2.0","commit":"..."}
curl -fsSI https://app.yourdomain.com/ | head -1       # -> HTTP/2 200
curl -fsS  https://app.yourdomain.com/config/runtime-config.json   # apiBaseUrl / keycloak.authority
curl -fsS  https://auth.yourdomain.com/realms/buddy/.well-known/openid-configuration | jq -r .issuer
```

- `/health` is the API's anonymous `MapHealthChecks("/health")` endpoint
  (also what the compose healthcheck polls). No checks are registered, so it
  says the API process is serving, **not** that Postgres or Keycloak are
  reachable. Keycloak's own `/health/ready` (enabled in the compose build)
  does include its database check; it's only polled inside the network.
- `/version` should show the version `task deploy` printed (from git tags, see
  [docs/versioning.md](../docs/versioning.md)).
- The issuer must be exactly `https://auth.yourdomain.com/realms/buddy` (the
  API's `ValidIssuer`). A 404 for the `buddy` realm means step 5 isn't done.
- curl without `-k` must succeed; a TLS failure usually means DNS doesn't
  point at the VM yet, so Caddy couldn't get a certificate.
- Finally log into the app as a guardian.

### Checking and pinning the release images

`task deploy:pull` pulls by tag (`1.5.3`), and a tag can be moved. Every
release lists the digest of each of its images
([docs/versioning.md](../docs/versioning.md#image-digests)), so you can check
that the VM runs exactly those. From `deploy/`, after `task deploy:pull`:

```bash
v=1.5.3
curl -fsSL "https://github.com/kimipsen/buddy/releases/download/v$v/image-digests.txt" |
  while read -r ref; do
    docker image inspect --format '{{join .RepoDigests "\n"}}' "${ref%@*}" |
      grep -qxF "${ref%%:*}@${ref#*@}" && echo "OK        ${ref%@*}" || echo "MISMATCH  ${ref%@*}"
  done
```

`RepoDigests` holds the multi-arch index digest the image was pulled by, the
same digest the release lists, although the VM only has the `arm64` image. A
fork downloads from its own repository's release.

To run the listed digests instead of whatever the tags point at, start the
stack with a compose override that names each image by digest. Run
`./preflight.sh` first, as `task deploy:pull` would:

```bash
v=1.5.3
./preflight.sh
curl -fsSL "https://github.com/kimipsen/buddy/releases/download/v$v/image-digests.json" \
  | jq -r '"services:", (.images[] | "  \(.name | ltrimstr("buddy-")):\n    image: \(.reference)")' \
  > "$HOME/buddy-$v-digests.yml"
cat "$HOME/buddy-$v-digests.yml"
grep -o 'ghcr\.io/[^ ]*' "$HOME/buddy-$v-digests.yml" | xargs -n1 docker pull
docker compose -f docker-compose.prod.yml -f "$HOME/buddy-$v-digests.yml" up -d --no-build --wait --wait-timeout 600
```

A `name:tag@digest` reference pulls by the digest; the tag is only a label.
Keep the override file: a later `docker compose ... up` without the same two
`-f` options recreates the containers from the tags. The next
`task deploy:pull` goes back to tags.

## 7. Backups and restore

Postgres holds both the app database (`POSTGRES_DB`) and Keycloak's
(`keycloak`), in the named volume `deploy_postgres-data` (compose prefixes
volumes with the project name, which is the directory name `deploy`; check
with `docker volume ls`). There's no managed backup on a single VM.

Don't tar the volume while `db` is running: that copies files mid-write and
may not restore. Dump with `pg_dump` through the running container instead
(consistent snapshot, no downtime). From `deploy/`:

```bash
mkdir -p ~/buddy-backups
ts=$(date +%Y%m%d-%H%M%S)
docker compose -f docker-compose.prod.yml exec -T db \
  sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > ~/buddy-backups/app-$ts.dump
docker compose -f docker-compose.prod.yml exec -T db \
  sh -c 'pg_dump -U "$POSTGRES_USER" -Fc keycloak' > ~/buddy-backups/keycloak-$ts.dump

# sanity check: lists the archive's contents, fails on a truncated file
docker compose -f docker-compose.prod.yml exec -T db pg_restore --list < ~/buddy-backups/app-$ts.dump | head
```

Take one before every deploy, and copy them off the VM (`scp`, object
storage); a backup on the same disk doesn't survive losing the VM. Delete
backups after 30 days: they hold the data of people who have since deleted
their accounts (see the privacy notice and
[gdpr-data-protection.md](../docs/backend/analysis/gdpr-data-protection.md#backups)).

**Restore** (replaces the current data in that database; take a fresh dump
first if you might want it back):

```bash
# 0. save the erasure ledger: who has been erased since the backup was taken
docker compose -f docker-compose.prod.yml exec -T db \
  sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "copy (select id, data from erasure.mt_doc_erasureledgerentry) to stdout"' \
  > ~/buddy-backups/erasure-ledger-now.tsv

# 1. stop the apps that write to the databases
docker compose -f docker-compose.prod.yml stop api keycloak

# 2. recreate the app database empty and restore into it
docker compose -f docker-compose.prod.yml exec -T db \
  sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 \
    -c "DROP DATABASE \"$POSTGRES_DB\" WITH (FORCE)" -c "CREATE DATABASE \"$POSTGRES_DB\""'
docker compose -f docker-compose.prod.yml exec -T db \
  sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < ~/buddy-backups/app-<ts>.dump

# 3. same for Keycloak, if you're restoring it too (users/clients/secrets)
docker compose -f docker-compose.prod.yml exec -T db \
  sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 \
    -c "DROP DATABASE keycloak WITH (FORCE)" -c "CREATE DATABASE keycloak"'
docker compose -f docker-compose.prod.yml exec -T db \
  sh -c 'pg_restore -U "$POSTGRES_USER" -d keycloak --no-owner --exit-on-error' < ~/buddy-backups/keycloak-<ts>.dump

# 4. put the erasure ledger back (an older backup may not have the table yet)
docker compose -f docker-compose.prod.yml exec -T db \
  sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 \
    -c "create schema if not exists erasure" \
    -c "create table if not exists erasure.mt_doc_erasureledgerentry (id uuid primary key, data jsonb not null, mt_last_modified timestamptz default transaction_timestamp(), mt_version uuid not null default (md5(random()::text || clock_timestamp()::text))::uuid, mt_dotnet_type varchar)" \
    -c "create temp table ledger_import (id uuid, data jsonb)" \
    -c "\copy ledger_import from stdin" \
    -c "insert into erasure.mt_doc_erasureledgerentry (id, data) select id, data from ledger_import on conflict (id) do nothing"' \
  < ~/buddy-backups/erasure-ledger-now.tsv

# 5. start them again
docker compose -f docker-compose.prod.yml up -d --no-build --wait
```

About 30 seconds after the API starts, it erases again everyone on the ledger
whose data the backup brought back, Keycloak accounts included
(`UserErasureService`). Skip steps 0 and 4
only if nobody has deleted their account since the backup was taken.

Restore the two databases from the same backup run: the app's users are
linked to Keycloak user ids, so mixing timestamps can orphan accounts.

## 8. Rollback

**After `task deploy:pull`**, roll back by deploying the earlier release the
same way: check out its tag and run `task deploy:pull` again. Its images are
still on the VM, or are pulled again from the registry, so they are never
gone.

**After `task deploy`**, images are built on the VM, and it tags each build with the git
commit (`buddy-api:<sha>`, `buddy-frontend:<sha>`, `buddy-keycloak:<sha>`,
with a `-dirty` suffix if the tree had uncommitted changes), so earlier builds
stay on the VM until you delete them:

```bash
docker image ls --format '{{.Repository}}:{{.Tag}}  {{.CreatedSince}}' | grep '^buddy-'
```

**Roll back to an earlier build without rebuilding** (from `deploy/`):

```bash
BUDDY_IMAGE_TAG=<good sha> docker compose -f docker-compose.prod.yml up -d --no-build --wait
for svc in api frontend keycloak; do docker tag "buddy-$svc:<good sha>" "buddy-$svc:latest"; done
```

`--no-build` matters: without it compose would build the _current_ tree
under the old tag. Run it from a checkout whose `docker-compose.prod.yml` and
`.env` match that build (env vars and compose settings are not part of the
image). The `docker tag` keeps `:latest` (used by the manual commands in this
guide) pointing at what's running.

**If the image is gone** (pruned, or deployed before tagging existed): check
out the last good commit and deploy it again, which rebuilds it:

```bash
git checkout <good commit>
task deploy
```

Either way, run the checks in step 6 afterwards. Old images take disk space;
remove ones you won't roll back to with `docker image rm buddy-api:<sha> ...`.

> **Before rolling back across the calendar "mine + unassigned" release, revoke
> every `MineAndUnassigned` calendar link.** Older code ignores a link's kind and
> would serve the whole calendar on those URLs. Find them with
> `task db:marten:streams SCHEMA=calendars`: look for `IcalTokenIssued` events
> with `"Kind":"MineAndUnassigned"` and append an `IcalTokenRevoked` for each.
>
> **Warning: events don't roll back.** The API stores its data as Marten
> event streams. Rolling back the code doesn't remove events the newer
> version appended. If the release you're rolling back added new event types
> (or changed an event's shape), the older code may fail to load any stream
> containing them, e.g. errors loading an aggregate or rebuilding a snapshot
> for the users who used the new feature. Before rolling back across such a
> release, decide whether that's acceptable or whether you also need to
> restore the database from a backup taken before the deploy (step 7), which
> loses everything written since.

## 9. Staying up to date

Nothing in a running Buddy checks for new versions or calls home. Two things
tell you about a release instead:

- **GitHub release notifications.** On the repository your deploy is built
  from (`https://github.com/kimipsen/buddy`, or the fork in `REPOSITORY_URL`),
  choose **Watch → Custom → Releases**. GitHub then emails you each release
  with its notes. A fork only gets releases its owner publishes there, so on a
  fork also watch the upstream repository.
- **The release check in `task deploy`.** `preflight.sh` runs
  [`release-check.sh`](release-check.sh), which fetches tags and warns (without
  failing) when the commit you're deploying doesn't contain the newest
  `vX.Y.Z` release, with a link to its notes. Pre-release tags are ignored.
  If the VM can't reach the remote, it says so and compares against the tags
  it already has.

To upgrade, read the release notes, take a backup (step 7), check out the tag
(`git fetch --tags && git checkout v1.3.0`, or merge it into your fork) and
run `task deploy:pull` (the published images) or `task deploy` (a build on
the VM; the way for a fork without published images). Events don't roll back (step 8), so a release that adds
event types is a one-way step unless you restore the backup.

**Release note: calendar iCal links.** Every member with access to a calendar can
now subscribe, and a link can be limited to "mine + unassigned" tasks. Owners no
longer see other members' links in the list, and revoking an unknown link id is
now `404` instead of `204`. Release the API and the frontend together: a stale
browser tab (or cached PWA) creates a link without the new `kind` field and gets
`415` or `400` until it reloads.

## 10. Moving from Azure

To move a family's data from the Azure Container Apps deployment
([README-azure.md](README-azure.md)) onto this stack, use
[`migrate-from-azure.sh`](migrate-from-azure.sh). It copies both databases:
the app database (events, snapshots, erasure ledger) and Keycloak's (realm,
clients, users and their passwords), so nobody has to register again.

1. Set this server up as in steps 1 to 4, and deploy **the release Azure
   runs** (`curl https://<azure api>/version`), e.g.
   `git checkout v1.5.3 && task deploy:pull`. Skip step 5: the realm comes
   from Azure.
2. Copy the `deploy/azure/.env` you deploy Azure with to the same path here,
   and install the Azure CLI (`az login`), `jq` and `curl`.
3. Rehearse with a copy that leaves Azure running afterwards:

   ```bash
   task deploy:migrate-from-azure
   ```

4. When DNS for `API_DOMAIN`/`AUTH_DOMAIN`/`APP_DOMAIN` is ready to switch,
   run it again with `--move` (`task deploy:migrate-from-azure -- --move`),
   point DNS at this server and check it as in step 6.

Each run:

- runs `preflight.sh`, shows what it'll do and asks you to type `MIGRATE`
  (`--yes` skips the question);
- adds a firewall rule for this machine's public IP to the Azure Postgres
  server and removes it again when it exits;
- deactivates the Azure `api` and `keycloak` revisions while it dumps, so no
  write is lost or half copied (`--no-freeze` keeps Azure running). Without
  `--move` it reactivates them right after the dump, a few minutes later;
  with `--move` they stay stopped. If the script fails, it reactivates them
  either way;
- dumps this stack's databases first if they already hold data, then
  **replaces** them with the Azure dumps (`pg_restore --no-owner
--no-privileges`, as in step 7);
- replaces the Azure hostnames with the new domains in the buddy realm's
  clients (redirect URIs, web origins, post-logout URIs) through `kcadm.sh`;
- starts the stack and waits for it to be healthy.

All dumps go to `~/buddy-backups/azure-migration-<timestamp>/`
(`--dump-dir` to change). They hold personal data: delete them after 30 days
at the latest, as with the backups in step 7.

After the move:

- The Keycloak admin console signs in with Azure's `KEYCLOAK_ADMIN_PASSWORD`,
  since the master realm came over too. `KEYCLOAK_ADMIN_PASSWORD` in this
  `.env` is only used for a first boot on an empty database.
- `KEYCLOAK_ADMIN_CLI_SECRET` in this `.env` must be the `buddy-admin-cli`
  secret from Azure. The script warns when it isn't.
- The API's own mail settings don't come with the data. If Azure sends mail
  through Brevo, add the `Mail__*` settings `deploy/azure/deploy.sh` sets to
  this `.env` and restart `api`. Keycloak's mail settings are part of the
  realm and do come over.
- When you're sure, delete the Azure resources with
  `az group delete --name <RESOURCE_GROUP>`. That also deletes Azure's
  point-in-time backups.

## Notes

- Every base image is pinned by version tag, the same tags the devcontainer
  and the integration tests use: the .NET SDK/runtime in `../src/backend/buddy/Dockerfile` (the SDK
  tag matches `global.json`; bump them together), Node and Caddy in the frontend Dockerfile, and Caddy,
  Postgres and Keycloak here and in `azure/keycloak/Dockerfile`. A tag such as
  `postgres:18` or `caddy:2` moves with upstream patch releases, so a rebuild
  picks those up. Dependabot proposes new tags.
- Backups: see step 7. (An earlier version of this guide tarred a volume
  named `postgres-data`; the real volume is `deploy_postgres-data`, so that
  command backed up a new, empty volume.)
- Database connections: the `db` container runs with Postgres's default
  `max_connections=100`, shared by the API and Keycloak. The API uses one
  shared Npgsql pool for all its Marten stores, capped at
  `Maximum Pool Size=50` by default
  (`src/backend/buddy/Common/Postgres/PostgresDataSource.cs`), which leaves
  the rest for Keycloak and `psql`/`pg_dump`. To change the cap, append
  `;Maximum Pool Size=N` to `ConnectionStrings__Postgres` in
  `docker-compose.prod.yml` and leave room under 100 for Keycloak (its own
  pool, `KC_DB_POOL_MAX_SIZE`, defaults to 100 but normally holds only a
  handful). Check usage with
  `docker compose exec db psql -U "$POSTGRES_USER" -c "select count(*), application_name, state from pg_stat_activity group by 2,3"`
  (the API's rows are `buddy`, Keycloak's `PostgreSQL JDBC Driver`).
- Snapshots: the API keeps a snapshot of each aggregate in the `snapshots`
  schema, derived from its events. A release that adds a snapshot projection
  for an aggregate with existing data needs a rebuild, and a lost or suspect
  snapshot can always be rebuilt. With the API stopped
  (`docker compose -f docker-compose.prod.yml stop api`), list the stores with
  `docker compose -f docker-compose.prod.yml run --rm api projections list`,
  then rebuild each one with
  `docker compose -f docker-compose.prod.yml run --rm api projections rebuild --store marten://igroupsstore/`
  and start the API again. See
  [event-stream-snapshots.md](../docs/backend/analysis/event-stream-snapshots.md#backfilling-existing-streams).
- Renewing TLS certs, restarting on reboot, and image updates are all your
  responsibility on a self-hosted VM; `restart: unless-stopped` handles
  process crashes/reboots, but not certificate or OS-level maintenance.
