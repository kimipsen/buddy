# Testing

Buddy has frontend unit tests, backend integration and event-shape tests, and
nightly and manual mutation-testing workflows. Run commands from the repository root unless
a command changes directory explicitly.

## Frontend

Install dependencies once:

```bash
cd src/frontend/buddy
npm install
```

Run the Angular unit suite once with the Vitest-backed builder:

```bash
npm test -- --watch=false
```

`vitest-base.config.ts` (the builder's `runnerConfig`) caps Vitest at half the
cores and raises the per-test timeout to 15 seconds, so the `settle()`-based
specs don't time out when dev servers, language servers or Stryker load the
machine.

Run mutation testing with StrykerJS:

```bash
npm run test:mutation
```

The HTML mutation report is written to
`src/frontend/buddy/reports/mutation/index.html`. See the
[frontend overview](frontend/README.md#mutation-testing) for configuration and
resource considerations.

### End-to-end tests

Run the Playwright suite, which drives a real browser against the real
backend API and Keycloak instance (not mocked):

```bash
cd src/frontend/buddy
npx playwright install --with-deps chromium   # once per machine
npm run test:e2e
```

This needs Postgres, Keycloak, and Mailpit running -- inside the devcontainer
they already are, seeded automatically from
`.devcontainer/keycloak/buddy-realm.json` (see the
[development container guide](../.devcontainer/README.md)).
`playwright.config.ts` starts the Angular dev server and the backend API
itself, giving that API a larger anonymous rate-limit budget (1000 tokens, 100 per
second) because every logged-out request in the suite shares one localhost IP;
production limits are unchanged, and an already-running dev API keeps its own
limits. Most specs authenticate via a fast direct-grant token fetch
(`e2e/support/auth-fixture.ts`) rather than driving Keycloak's hosted login
form; `e2e/login.spec.ts` is the one spec that drives the real form, to prove
the redirect/PKCE flow itself still works.

### Documentation screenshots

`task docs:screenshots` (`npm run screenshots` in `src/frontend/buddy`) seeds a fresh demo family
and uses a separate Playwright config
(`src/frontend/buddy/playwright.screenshots.config.ts`) to capture every page listed in
`src/frontend/buddy/screenshots/pages.ts`, once at desktop size (1280×800) into `docs/screenshots/`
and once as an iPhone 15 into `docs/screenshots/mobile/`, regenerating
[docs/screenshots/README.md](screenshots/README.md). It needs the same Postgres, Keycloak, and
Mailpit prerequisites as the e2e suite.
`src/frontend/buddy/src/app/screenshot-coverage.spec.ts` runs as part of the regular Vitest suite
and fails when a route is missing from `pages.ts` (or its documented
`UNCAPTURED_ROUTES` exceptions). See the `doc-screenshots` skill for details.

The `Documentation screenshots` workflow (`.github/workflows/docs-screenshots.yml`, started by
hand from the Actions tab) runs the same task on a GitHub runner and opens a pull request when any
image changed. Fonts render slightly differently there than in the devcontainer, so commit
screenshots from one place only, preferably the workflow.

### Waiting for async work in component tests

The frontend has no `zone.js` dependency and runs zoneless. Component tests
that use `fixture.whenStable()` to wait for a component's `ngOnInit` (or a
click handler) to finish its async work will find that it resolves
immediately and does nothing, because `ApplicationRef`'s stability tracking
only waits on `PendingTasks` entries -- things like in-flight `HttpClient`
requests -- and a plain `Promise` returned by a stubbed/mocked service is
never registered as one. Tests built against `provideHttpClient` +
`HttpTestingController` are unaffected, since `HttpClient` registers a
pending task per request; this only bites tests that stub the service layer
directly (the pattern used throughout this app's component specs).

The fix used across the child feature specs
([home.spec.ts](../src/frontend/buddy/src/app/features/child/home/home.spec.ts),
[child-mealplan.spec.ts](../src/frontend/buddy/src/app/features/child/mealplan/child-mealplan.spec.ts))
is a macrotask flush instead of `whenStable()`:

```ts
async function settle(fixture: ComponentFixture<unknown>) {
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
}
```

A `setTimeout` callback only runs after the microtask queue is fully drained,
so this reliably flushes any depth of chained `await`s in a mocked service
call (including a `Promise.all` of several mocked calls), as long as nothing
in that chain schedules a further macrotask itself.

### `window.matchMedia` in specs

jsdom doesn't implement `window.matchMedia`, which `ThemeService` calls on construction. A global
stub in
[`src/test-setup.ts`](../src/frontend/buddy/src/test-setup.ts) (wired up via `angular.json`'s
`test.options.setupFiles`) keeps any spec that injects `ThemeService` through real DI from
crashing with "matchMedia is not a function". Specs that care about a specific OS preference
(e.g. `theme.service.spec.ts`) stub `matchMedia` themselves instead of relying on the default.

## Backend

Build the complete backend solution:

```bash
dotnet build src/backend/backend.slnx --configuration Release
```

Run the full integration suite:

```bash
dotnet test src/backend/backend.slnx --configuration Release
```

The integration suite uses Testcontainers for PostgreSQL, Keycloak, and
Mailpit. A working Docker daemon is required. The development container and the
GitHub-hosted CI runner both provide one.

Run only the container-free event serialization checks:

```bash
dotnet test src/backend/backend.slnx \
  --filter FullyQualifiedName~EventShapeTests
```

Run a narrower test class or namespace with the standard .NET test filter:

```bash
dotnet test src/backend/backend.slnx \
  --filter FullyQualifiedName~Features.Pickups
```

The [integration testing strategy](backend/analysis/integration-testing-strategy.md)
documents the Testcontainers fixture, endpoint coverage guard, and event-shape
golden files.

### Keycloak 401s or a hanging run on WSL2

If tests fail in `BuddyApiFixture.CreateUserAsync` with `401 (Unauthorized)`,
take 10 s or more each, or the run stops making progress while the test
Keycloak container sits at about one full core of CPU, check the clock before
the fixture. On WSL2 the VM's wall clock can keep stepping backwards (seen:
-500 ms every 5 s plus a ±7.6 s swing). Each backward step makes Keycloak's
Hibernate spin in `SimpleTimestamper.next()` until real time catches up, and
tokens stamped before the step look issued in the future, so the admin API
rejects them. It isn't memory: the heap stays well under its 512 MB cap. CI is
unaffected.

Measure the drift for 30 s (prints nothing but the summary when the clock is
steady):

```bash
python3 -c '
import time
p = time.time() - time.monotonic(); n = 0
for _ in range(600):
    time.sleep(0.05); o = time.time() - time.monotonic()
    if abs(o - p) > 0.002: n += 1; print(f"wall clock stepped {(o - p) * 1000:+.0f} ms")
    p = o
print(f"jumps={n}")'
```

Any jumps mean the fix is on the Windows side: run `wsl --shutdown` and reopen
the devcontainer. If the jumps return, two time services are correcting the
clock against each other: keep only one (WSL's own sync, or `systemd-timesyncd`
/ `chrony` in the distro) and run `w32tm /resync` on the host.

## Backend mutation testing

Restore the repository-local Stryker.NET tool and run it from the integration
test project:

```bash
cd src/backend/buddy.IntegrationTests
dotnet tool restore
dotnet stryker
```

A full run is intentionally slow because mutants are checked against real
container-backed integration tests. Reports are written under
`src/backend/buddy.IntegrationTests/StrykerOutput/`. See the
[mutation testing strategy](backend/analysis/mutation-testing-strategy.md) for
verified scoping instructions and expected runtime characteristics.

To work through the whole backend a batch at a time, as the nightly run does:

```bash
docker info > /dev/null   # needs Docker
cd src/backend/buddy.IntegrationTests
bash mutation/infra.sh up --concurrency 4 --env-file /tmp/buddy-infra.env
task test:mutation:backend:batch -- --infra /tmp/buddy-infra.env --max-minutes 60
bash mutation/infra.sh down
```

`infra.sh` starts one Postgres, Keycloak and Mailpit that every Stryker test
process shares; without `--infra` each mutant starts its own three containers,
which was 86 % of its time. Useful flags (all in the header of
`mutation/batch.mjs`): `--dry-run` lists the batches and their test filters,
`--status`, `--stale` and `--untested` report the progress, `--max-files N` sets
the files per batch (default 100), `--max-minutes N` the time budget,
`--concurrency N` the test processes (default the lower of the CPU count and 4),
`--shard I --shards N` runs one slice, `--rerun-changed` also queues files whose
fingerprint changed, and `--reset` forgets the progress.
Before the first batch (and before any `run-stryker.sh` run) the instrumented-assembly
check runs the whole suite once on the instrumented assembly with no mutant
active, and stops the run if a test fails (15 to 25 minutes, then skipped until a
source or build file changes); see "Marten queries and Stryker" below.
A batch with a test filter runs with coverage analysis `off` (see "Coverage
analysis" below). Progress is
`.backend-mutation-progress` and `backend-mutation-results.json` in the current
folder (git-ignored). `task test:mutation:backend:batch:scripts` runs the Node
tests of these scripts without Docker.

## Load testing (k6)

Performance and load tests for the API live in `src/load-tests` and run with
[k6](https://grafana.com/docs/k6/latest/) against an isolated, production-sized
Compose stack (own Postgres and Keycloak, the API built from the working tree,
Grafana on <http://localhost:3300>):

```bash
task load:stack:up
task test:load                                  # smoke
task test:load PROFILE=load VUS=50 HOLD=10m     # or stress, spike, soak, breakpoint, rate-limit
task load:stack:down
```

`task test:load:typecheck` checks the scripts against the generated API types.
Pull requests run the type check and a smoke run in the e2e workflow; the
`Load tests (k6)` workflow runs smoke, load and rate-limit nightly and any
profile on demand. See [src/load-tests/README.md](../src/load-tests/README.md)
and the design in
[load-testing-k6.md](backend/analysis/load-testing-k6.md).

## Continuous integration

- `.github/workflows/backend-tests.yml` restores, builds, and runs the backend
  suite for backend changes.
- `.github/workflows/frontend-tests.yml` type-checks the app and spec
  tsconfigs, runs the Vitest unit suite, and runs the en/da translation parity
  check (`.claude/skills/i18n/check-parity.mjs`) for frontend changes.
- `.github/workflows/e2e-tests.yml` starts Postgres, Keycloak, and Mailpit via
  `.devcontainer/docker-compose.yml` and runs the Playwright suite against a
  real backend and frontend. A CI-only override (`docker-compose.ci.yml`,
  written by the workflow) publishes Postgres on `localhost:5432` for the API
  running on the runner.
- `.github/workflows/docs-screenshots.yml` (manual only) starts the same
  services, runs `task docs:screenshots` and opens a pull request with the
  changed images. It uses the built-in token, so no other workflow runs on that
  pull request, and it needs the repository setting "Allow GitHub Actions to
  create and approve pull requests".
- `.github/workflows/mutation-testing.yml` runs mutation testing nightly and on
  demand. See [nightly mutation testing](#nightly-mutation-testing).
- `.github/workflows/mutation-script-tests.yml` runs the tests of the backend
  mutation scripts when a pull request changes those scripts or the mutation
  workflow. The frontend's run in `frontend-tests.yml`.
- `.github/workflows/sonarcloud-release-label-tests.yml` runs the tests of the SonarCloud
  release-label script against a local stub of the SonarCloud API when a pull request changes
  the script or its workflows. See [SonarCloud version label](versioning.md#sonarcloud-version-label).
- `.github/workflows/codeql.yml` runs CodeQL's `security-and-quality` queries
  on the backend (C#, built with the SDK from `global.json`) and the frontend
  (TypeScript, no build) for changes under `src/`, and weekly. Findings appear
  under the repository's Security → Code scanning alerts. The backend config
  excludes `cs/useless-assignment-to-local`, `cs/useless-upcast` and
  `cs/useless-cast-to-self`, which misread the C# preview (union) code (about
  1000 false positives, none real). Results in source-generator output under
  `obj/` (Marten/JasperFx evolvers) and in the committed Wolverine code in
  `Internal/Generated` are filtered out of the SARIF with `jq` before it is
  uploaded.
- `.github/workflows/security-scan.yml` checks for known vulnerabilities on
  every backend, frontend, theme or Keycloak image change, and daily (new
  advisories arrive for code that hasn't changed):
  - **NuGet**: `dotnet list package --vulnerable --include-transitive` fails on
    any advisory. A local restore already fails on one too, because NuGet
    audit warnings (NU1901-NU1904) are errors under `TreatWarningsAsErrors`.
    Lift a vulnerable transitive package with a pin in the "Transitive security
    pins" group of `src/backend/Directory.Packages.props`.
  - **npm**: `audit-ci --moderate` in `src/frontend/buddy` and
    `themes/buddy/build`, dev dependencies included. Advisories with no
    patched release are allowlisted in `.github/workflows/security-scan.yml`
    with a reason (currently `GHSA-vfj7-8cjw-p6xm`, braces).
  - **Container images**: builds the API, web and Keycloak images and scans
    them with Trivy. Every finding is uploaded to Security → Code scanning
    (category `trivy-<image>`); the job fails on high or critical ones that
    have a fixed version. Accept one in `.trivyignore` with a reason and an
    `exp:` date.
- The SonarCloud check `SonarCloud Code Analysis` is required to merge a pull
  request into `master`. It comes from the SonarCloud GitHub app, not from a
  workflow file. See [SonarCloud quality gate](#sonarcloud-quality-gate).

### Code coverage

The backend and frontend test workflows also measure line and branch coverage.
Each one writes the totals to the job summary, and on a pull request keeps one
comment per side up to date (`.github/scripts/coverage-report.sh`). The full
report is the run's `backend-coverage` or `frontend-coverage` artifact; the
frontend one includes an HTML report. Coverage is reported only, and no
threshold fails a build. Mutation testing is the stronger check of test quality.

To measure locally:

```bash
# Backend: Cobertura XML under ./coverage (coverlet, the API assembly only)
dotnet test src/backend/backend.slnx --settings src/backend/coverage.runsettings --results-directory coverage

# Frontend: src/frontend/buddy/coverage/buddy, open index.html for the HTML report
cd src/frontend/buddy && npx ng test --watch=false --coverage --coverage-reporters=html --coverage-reporters=text-summary
```

### Pre-commit checks

`task hooks:install` (with `AGENT=none` to skip the AI documentation sync)
adds a pre-commit hook. It runs Prettier and ESLint on staged frontend files,
the en/da parity check when translations change, `dotnet format whitespace`
on staged C# files, and Prettier plus `tsc` on staged load-test files. See `.devcontainer/git-hooks/README.md`.

### SonarCloud quality gate

A pull request can only be merged into `master` when the check
`SonarCloud Code Analysis` has passed. The SonarCloud GitHub app (app id 12526)
reports it on every pull request, and the rule set "Master" requires it, so it
cannot be bypassed. The check applies SonarCloud's "Sonar way" quality gate to
the new code in the pull request:

- Reliability, Security and Maintainability are all rated A.
- At most 3% of the lines are duplicated.
- All security hotspots are reviewed.

The gate also asks for 80% coverage on new code. That condition is not applied
here, because the project sends SonarCloud no coverage data.

Open the check's Details page on the pull request to see which condition
failed and which findings caused it. The gate's conditions are set in
SonarCloud; this page does not change them.

**A finding.** Fix it in the pull request. The `sonar-triage` skill helps
classify findings, and
`.claude/skills/claude-backend/references/sonar-known-issues.md` lists the
known false positives.

**A false alarm.** Don't suppress it in the code: no `// NOSONAR` and no
`#pragma warning disable`. Ask the maintainer to mark the issue as "False
positive" or "Accept" in SonarCloud, or to review the security hotspot.
The check passes after the next analysis of the pull request.

**SonarCloud is down.** If the check never reports, the maintainer switches
the requirement off temporarily: in the repository, Settings → Rules →
Rulesets → "Master", remove the required check `SonarCloud Code Analysis` (or
set the rule set's enforcement to Disabled). Merge, then switch it back on
and check that a new pull request gets the check again.

### Nightly mutation testing

The mutation workflow runs every night at 02:00 UTC and can also be started
from **Actions → Mutation testing → Run workflow**, where a `scope` input picks
`frontend`, `backend` or `both` (default).

Scheduled runs can't take inputs, so they read the `MUTATION_SCOPE` repository
variable (**Settings → Secrets and variables → Actions → Variables**) and fall
back to `both` when it is unset. Set it to `frontend` or `backend` to run only
that suite at night. The frontend and backend shards run side by side,
each on its own runner.

The backend job runs Stryker.NET on .NET 11 through
`src/backend/buddy.IntegrationTests/run-stryker.sh`. A whole-project backend
run takes hours and can't finish in one job, so the job mutates a chosen set of
files. The manual run has a `backend_files` input, a comma-separated list of
globs relative to `src/backend/buddy`, and it defaults to
`Features/Guardians/CreateChild/**/*.cs`, about 12 mutants and 40 minutes at
concurrency 2. That is the job's **scoped** mode; a scheduled run always uses
the batch mode described below. The job validates the list first (a blank value,
`..`, braces or a glob that matches no file fails in seconds, before the
build). Its summary shows the scope, the mutant count and the final score.

The job starts with the two shell tests for its scripts, so a broken script
fails before the Stryker build. You can run them by hand:

```bash
bash src/backend/buddy.IntegrationTests/run-stryker.test.sh
bash .github/scripts/validate-mutation-files.test.sh
```

#### Backend batch mode

The backend job has two modes. A scheduled run is always **batch**: it works
through every mutable backend file (the `.cs` files of `buddy`, without the
committed Wolverine code in `Internal/Generated`) in batches of whole use-case
folders, inside a 230 minute budget per job, and records what it finished. The
next night continues with the files that are untested or changed, so a first
pass over the backend takes several nights. A manual run can also pick
**scoped**, one Stryker run over the `backend_files` globs described above.

- **Shards.** The batches are spread over parallel jobs. The number comes from
  the `backend_shards` input of a manual run, else the `MUTATION_BACKEND_SHARDS`
  repository variable, else 8. Eight is conservative: the local numbers say
  4.6 nights for one job, so a shard needs about 0.6 night, and a 4 vCPU runner
  is slower than the development machine. Lower it once the table below shows
  shards finishing early. Changing the number (or `MAX_FILES`) moves batches
  between shards, and adding or removing source files can too; the files that move are tested once
  more.
- **Batches.** At most 50 files (`MAX_FILES` in the workflow, `--max-files`).
  A folder with more files is split into near-equal chunks (79 files: 40 + 39), which
  stay on one shard, so no batch is above the cap. A batch with others waiting
  behind it also has a cap of `--max-batch-minutes` (default 0.75 of `--max-minutes`); a
  batch that hits it is discarded as `batch-budget`, and the run goes on with the next
  batch. The next night tries a cut-off batch again after the others, without the cap. The run exits 1 only when a batch failed
  or a batch was cut off and none finished. Each batch runs only the tests of its own
  folder, its parent or its feature with coverage analysis `off`,
  or the whole suite with `perTest` when it has no tests of its own. Each job
  runs up to 4 test processes against one shared set of containers, started
  fresh for every batch. Files without mutants (interfaces, records) count as
  covered.
- **Survivor re-check.** After the first pass, the survivors and uncovered
  mutants of a batch run again, on their own spans of the file, against the wider
  feature tests plus the snapshot and event-shape tests. Only the ones that
  survive that count as open survivors. A survivor that the re-check lists as
  not verified stays a survivor; it is not counted as killed.
- **Progress** is the `backend-mutation-progress-<shard>-of-<shards>` artifact
  of each shard (the progress file and the results file), restored at the start
  of the next night. Without one (first run, or after 30 days) the shard starts
  over.
- **What the fingerprint covers.** A file is tested again when the sha1 of its
  source, the `.cs` files of its first-pass test folders, or the pinned
  `dotnet-stryker` version changes. It does not include `Fixtures/`, the
  production code the file depends on, or the extra tests of the re-check, so a
  change there does not requeue anything. Use `--reset` (or bump Stryker) for a
  full pass.
- **Reading the summary.** Each shard and a final `backend-summary` job write a
  job summary: a row per batch with its minutes, the failed and discarded
  batches with a log tail, files covered of the total, the stale and untested
  counts, and the open survivors. The score is
  (killed + timeout) / (killed + timeout + survived + no coverage); compile
  errors, ignored and not verified mutants are left out. `Timeout` counts as detected but
  proves little, so many of them are listed on their own.
- **Coverage analysis.** A run with a test filter uses `coverage-analysis: off`,
  so every mutant runs against the filtered tests. Without a filter the config's
  `perTest` stays. The results keep the `NoCoverage` mutants of `perTest` runs
  apart as **not verified**: they are shown in their own column and table, and
  are not in the score or the open survivors. Read a not verified mutant as
  unchecked, not as proof that no test reaches the code. The
  [strategy doc](backend/analysis/mutation-testing-strategy.md#coverage-analysis-off-with-a-test-filter-361-366)
  has the reasoning and says what was dropped.
- **Marten queries and Stryker.** Stryker rewrites comparisons inside the lambda
  of a Marten query into something Marten cannot translate, the query throws,
  the test fails and the mutant counts as killed. Every new Marten query
  (`.Query<`, `QueryAllRawEvents`, `DeleteWhere`, and a call of a helper that
  takes an `Expression<Func<..>>` with a lambda) needs the pair
  `// Stryker disable all : <reason>` before and `// Stryker restore all` after
  its statement. `node mutation/check-marten-queries.mjs` (seconds, also in the
  backend tests workflow) finds a missing one it knows the pattern of;
  `mutation/check-instrumented.sh` runs the whole suite on the instrumented
  assembly with no mutant active and finds any query that breaks (3,496 tests,
  23 minutes when last measured, skipped while the stamp matches). Before
  #366 those false kills inflated every backend score; see the strategy doc,
  "Marten queries and Stryker (#366)".
- **Findings issues.** Like the frontend, the backend keeps rolling GitHub
  issues of its surviving mutants, one per feature, titled **Backend mutation
  testing findings (`<feature>`)** (same label, told apart by a scope marker).
  The nightly `backend-issues` job creates, rewrites, closes and reopens them
  and creates at most 25 per run. It only writes on the default branch; with
  `dry_run` it prints the plan to the job summary instead. See the
  [strategy doc](backend/analysis/mutation-testing-strategy.md#findings-issues-issue-431).
- **Numbers.** The sizing in the
  [strategy doc](backend/analysis/mutation-testing-strategy.md) (gates G1 and
  G2, 8 shards) rests on local measurements made before #366. The batch size
  went from 100 to 50 files after the first run on GitHub (2026-12-30): with 100,
  none of the batches of more than 75 files finished. Folders over the cap were
  still one batch then, so `AiAssistant` (79 files) was cut off every night (#430);
  splitting it (40 + 39, `Mealie` 31 + 31) moved no files to other shards, so the saved
  progress stayed valid. After #366 the same calendar and babysitter scopes were measured
  again: `ArchiveBabysitter` 4 mutants, 4 killed; the two calendar event files 2
  mutants, 2 survived (in `TODO.md`). The first nightly after the change tests
  every file again, because the fingerprint includes the coverage rules
  (`off-with-filter-v2`).

#### Frontend shards

A full frontend run doesn't fit in one job, so it is split into three steps:

- **`frontend` (the shards).** A matrix of test jobs, one per shard. The number
  comes from the `frontend_shards` input of a manual run, else the
  `MUTATION_FRONTEND_SHARDS` repository variable, else 8; it must be a whole
  number from 1 to 256. Every shard restores the same saved progress, works out
  the same list of files still to test, and takes its own share of it
  (`scripts/mutation-shards.mjs` divides the files by source size, the same way
  in every job). It then works through its share in batches of 3 files with
  `scripts/mutation-batch.sh --shard N --shards M` on all runner vCPUs, for up to
  230 minutes, and uploads a small **slice**
  (`reports/mutation-shard.json`, artifact `frontend-mutation-shard-<N>-<M>`,
  kept 7 days) that holds only the files it tested. One failing shard never
  cancels the others.
- **`frontend-merge`.** Restores the saved progress, downloads the slices of the
  run, applies them (`scripts/mutation-merge.mjs merge`), saves the combined
  progress as the `stryker-progress` artifact (`reports/stryker-incremental.json`
  and `.mutation-batch-progress`) and writes the job summary, the findings issues and the HTML report. It also runs
  after failed shards, so their slices are merged; the next run carries on from
  the saved progress (`scripts/mutation-restore-progress.sh`).
- **Do not cancel a run.** A failed run is merged anyway, but a cancelled one is
  not: the merge job doesn't run, the slices stay unmerged, and the night's work
  is lost. Cancel only when you are willing to repeat the night.
- **Late re-run guard.** A slice records the id of the saved progress it started
  from. If another run has saved since (for example a re-run of an older run
  finishing after a newer one), the merge skips that slice as stale, so old
  results never overwrite newer ones. The progress carries a small lineage file
  (`.mutation-batch-lineage`) with the saves its own run built on, so re-running
  the merge of the same run is fine. When every slice is stale, the merge writes
  `Mutation merge: all slices skipped as stale (late re-run guard).` to the job
  summary and does not save the progress.
- **Re-running failed jobs.** If the merge failed (for example because the slices
  couldn't be downloaded), nothing was saved; "Re-run failed jobs" merges the
  night's results after all. Re-running a failed shard is not worth much: it
  divides the files that are still left over all shards again, so it tests only a
  part of what it missed. The next night picks up all of them.
- **Missing or bad slices.** A warning in the merge job reads
  `No mutation slice from shard(s): 3, 5.` when a shard uploaded nothing (it
  failed before the export, or the restore failed). Those files are simply not
  tested yet and come up again next night. Other warnings name a slice that was
  unreadable, malformed or stale. The merge summary line lists the stale and
  missing shards. A shard whose export step is skipped because its restore
  failed uploads no slice on purpose.
- **Changing the shard count** moves files between shards. A file with a saved
  result at its current fingerprint is not tested again, whichever shard takes
  it, so only files still waiting are affected.

The rest of this section describes what every shard does. The progress carries
over from night to night: the merge job saves it as the `stryker-progress`
artifact and the shards restore it. It isn't kept in the Actions cache,
because the image builds fill that to its 10 GB limit and the progress was
evicted between nights. A first pass over every file takes a few
nights. After that, a night only re-runs the files whose source or specs
changed. With no artifact (first run, or expired after 30 days), the run
starts from the committed `stryker-incremental.json` and goes through every
file again.

The progress restore replaces the committed report, so the workflow first keeps a
copy and passes it to the batch script as `--baseline`. A file whose hash in
`reports/mutation-fingerprints.json` (see below) matches its current source and
specs, while the saved progress has an older hash or none, takes its results
from the committed report and counts as covered. That way survivors fixed and
committed with `/mutation-fix` disappear the next night, instead of the
pre-fix results in the saved progress being reported again until the batches reach the
file.

With the command test runner, Stryker stores the whole test output of every
mutant run as its `statusReason`, which pushed the report past GitHub's 100 MB
file limit. When the batch script exits, `scripts/mutation-slim-report.mjs`
keeps only the last 1000 characters of each reason, so both the saved and the
committed report stay small. It also drops report entries for files that were
deleted or fall outside the `mutate` globs in `stryker.conf.json`, which
Stryker never re-tests and which would otherwise stay in the score for good.
The workflow runs it once more before saving the progress. When the time budget
stops a batch mid-run, the script puts back the report from before that batch,
so a half-run batch adds no findings and is re-run next time (it runs Stryker
directly, not through `npx`, so `timeout` waits for Stryker to finish writing).
Run it yourself after a direct `npx stryker run`.

The script skips files it can't learn anything new about.
`reports/mutation-fingerprints.json`, committed next to the report, holds a
hash of each file and its specs as of the file's recorded results. When the
report shows no surviving or uncovered mutants for a file and that hash still
matches, the file is counted as covered without running Stryker, so a batch of
such files finishes in seconds (`--dry-run` lists them). A change to the file or
to any of its specs makes it run again. After re-running Stryker on files
yourself (`/mutation-fix` does, with `--force`), record their new hash with
`scripts/mutation-batch.sh --record <files>`.

Each batch runs only the specs that exercise its files: the colocated
`foo.spec.ts` and every spec that imports `foo`. A file that no spec imports,
such as a child component, uses the specs of the files that import it. The
script passes these specs to `ng test --include` through the `MUTATION_SPECS`
variable in `stryker.conf.json`. This is much cheaper than running the whole
suite for every mutant. The cost is that a mutant only an unrelated spec would
kill is reported as surviving. Without `MUTATION_SPECS`, Stryker runs the whole
suite as before.

Each run writes the mutation score and the number of files covered to the job
summary. It uploads an HTML report of all results so far
(`scripts/mutation-html.mjs`) and the incremental JSON as the
`frontend-mutation-report` artifact.

Runs on the default branch also keep rolling issues of findings, one per
group of at most 5 report files, titled **Frontend mutation testing findings
(`<group key>`)** (label `mutation-testing`). Each lists every surviving and
uncovered mutant of its files as a checklist grouped by file, with a link to
the line, the mutator, and the original and replacement code.

- **Groups.** A group comes from the file path alone: the feature folder, with a
  large folder split over slots by a hash of the path, and a slot with more than
  5 files split again (`.a`, `.b`, ...). It never depends on which mutants
  survive, so fixing a mutant never moves a file to another issue. The group key
  is in the fixed title and in a hidden marker on the first line of the body,
  `<!-- mutation-group: KEY -->`. The marker, compared as a whole key, maps an
  issue to its group.
- **Lifecycle, per group.** The nightly run creates the issue when its group has
  findings, rewrites it while it still has them, and closes it once nothing is
  left, so a fixed mutant just drops off the list. A group with no findings
  (including one whose files are all stale) gets no issue; its open issue is
  closed. If findings come back later, the newest closed issue of the group is
  reopened, also when someone closed it by hand while findings were left. If
  several open issues carry the same marker, the one with the lowest number is
  kept up to date and the others are left alone. Each rewrite refreshes the
  header (score, commit, date), so an issue is only skipped when the body is
  identical, which in practice means a re-run on the same commit.
- **Legacy issue.** The old single issue (#101) has no marker and is never
  touched. It stays open until you close it by hand.
- **Stale files.** A file whose source or specs changed after its recorded
  results, and which the run didn't reach, is only named in a note with its old
  count (`scripts/mutation-batch.sh --stale` lists them, `mutation-issue.mjs
--stale` takes that list). Its old line numbers no longer match the source,
  and the change may already have fixed them, so its mutants stay out of the
  score and the checklist until a later night re-runs it.
- **Untested files.** A file without any results, for example because the
  saved progress was lost and the run didn't get to it, says nothing about its
  mutants. `scripts/mutation-batch.sh --untested` lists these files. They still
  count for the grouping, and an open issue that lists one is neither rewritten
  nor closed until every file it lists has results again (`mutation-issue.mjs
--untested` takes that list, with and without `--plan-sync`).
- **Size.** A body over GitHub's limit drops its trailing findings of the
  largest file and points at `mutation-findings.md`, which holds the complete
  list, in the artifact.

`mutation-issue.mjs` decides everything (grouping, bodies, which issue to
create, edit, reopen or close); the workflow step only executes its plan.
Locally, in `src/frontend/buddy`:

- `node scripts/mutation-issue.mjs` prints the full combined list from your own
  baseline.
- `node scripts/mutation-issue.mjs --out-dir <dir>` writes `manifest.json` and
  one body per group with findings.
- `node scripts/mutation-issue.mjs --plan-sync issues.json --out-dir <dir>
--dry-run` prints the action for each group, given the merged open and closed
  `mutation-testing` issues as `gh api` returns them. Without `--dry-run` it
  prints the plan as JSON.
- `npm run test:scripts` runs the script tests.

Run the workflow by hand with the `dry_run` input to get the same plan in the
run summary without touching any issue. Do that before the first live run after
a change to the grouping: the first live run can create dozens of issues (at
most 25 per night, the rest follows the next nights).

Before submitting a documentation-only change, run the relevant Markdown/link
checks and `git diff --check`. Application tests are only necessary when the
change includes executable samples or source code.
