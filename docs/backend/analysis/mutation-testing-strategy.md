# Mutation testing strategy

The integration test suite ([integration-testing-strategy.md](integration-testing-strategy.md))
proves that endpoints are covered, but coverage alone doesn't prove the assertions are
meaningful — a test that calls an endpoint and only checks the status code will show as "covered"
while missing a broken response body. Mutation testing closes that gap: Stryker.NET rewrites
small pieces of the production code (a `==` to `!=`, a boundary `<` to `<=`, a string literal to
`""`) one at a time and reruns the test suite; a mutant that still passes ("survived") marks a
spot the tests don't actually pin down. Status: implemented and working as of 2026-12-29, on
Stryker.NET 5.2.0 and the GA .NET 11 SDK, with no workaround for the SDK left in the script.
[`buddy.IntegrationTests/run-stryker.sh`](../../../src/backend/buddy.IntegrationTests/run-stryker.sh)
only makes the tool run on the .NET 11 runtime and checks the log. See "Running on .NET 11" below
for what broke earlier and why, and "Verification status" for the evidence.

## Why Stryker.NET

The de-facto mutation testing tool for .NET — actively maintained, understands Roslyn syntax
trees directly (no IL-rewriting fragility), and ships a `dotnet-stryker` local tool so no global
install is required. No real alternative exists in the .NET ecosystem worth considering instead.

## Why it runs from `buddy.IntegrationTests`, not `buddy`

Stryker.NET mutates a "project under test" (`buddy.csproj`) using a test project's own test run to
judge each mutant. `buddy` has no separate unit test project — `buddy.IntegrationTests` is the only
test project in the solution, so it's both the coverage source and the natural place to run
Stryker from. This does mean mutation runs pay the same cost the integration suite already pays
(Postgres/Keycloak/mailpit via Testcontainers), not a fast in-memory unit-test cost — see
"Performance characteristics" below.

## Configuration (`buddy.IntegrationTests/stryker-config.json`)

- `solution: "../backend.slnx"` — Stryker resolves the project under test and the
  `buddy.IntegrationTests` test project from the solution instead of the explicit `project` /
  `test-projects` pins used previously (both are now `null`/empty). The path is relative to the
  directory Stryker runs from (`buddy.IntegrationTests`). It used to say `backend.slnx`, which
  made every unscoped run fail at once with `Given path does not exist: backend.slnx`.
- No `language-version` key. It used to be `"Preview"`, to match the project's
  `<LangVersion>preview</LangVersion>` (`Directory.Build.props`), because with `latest` the
  compile-error rollback crashed on the `union` `Result<T>`. Stryker 5.2.0 logs the setting as
  ignored, and a real run without it passes (2026-12-29), so it was removed.
- `concurrency: 8` — raised from the previous `1`. `BuddyApiFixture` starts one
  Postgres/Keycloak/mailpit trio and shares it across the whole test run _within one process_
  (see the integration test doc); Stryker's concurrency setting spawns that many independent test
  host processes in parallel, each starting its own trio of containers. Adjust based on the
  Docker headroom available in the environment running mutation testing.
- `mutation-level: "Standard"`, `coverage-analysis: "perTest"` — Stryker's default mutation
  breadth and per-test coverage capture, made explicit rather than left implicit.
- `thresholds` — `high: 80`, `low: 60`, `break: 0`; a mutation score break threshold still isn't
  enforced (`break: 0`) for the reason described under "Performance characteristics" below.
- `mutate` — `**/*.cs` excluding `obj/`/`bin/`/`*.Designer.cs`/`*.g.cs`, i.e. all of `buddy`'s
  source. Nothing feature specific is excluded by default.
- `reporters` — `Progress`, `Html` (browsable report under the output folder), and `cleartext` for
  terminal feedback during a run.

## Running it

```bash
task test:mutation:backend            # = dotnet tool restore + ./run-stryker.sh, from the repo root
# or, by hand:
cd src/backend && dotnet tool restore && cd buddy.IntegrationTests
./run-stryker.sh [stryker args...]    # e.g. -f <scoped-config.json> -c 2
```

Don't call `dotnet stryker` directly: with .NET 10 and .NET 11 installed side by side it starts
on .NET 10 and can't load what it compiles for net11.0 (see below), and it can exit 0 without
having tested anything. `run-stryker.sh` passes its arguments through to Stryker, sets
`DOTNET_ROLL_FORWARD=LatestMajor` (a value you export yourself wins) so the tool runs on the
newest installed runtime, keeps the full log at
`StrykerOutput/stryker-run.log` (override with `STRYKER_LOG`), and exits 1 unless the log shows
that mutants were actually tested. It fails on: test discovery aborted / no tests reported, the
initial test run failing, "Failed to restore the project to a buildable state" / any `FTL` line,
unhandled exceptions, a non-zero Stryker exit code, or a log without `<N> total mutants will be
tested` (N > 0) and a final score line. On GitHub Actions it also emits an `::error` annotation.

Scope to one feature while iterating (full-solution runs are slow — see below) with a separate
config passed via `-f` whose `mutate` lists only those files (the `mutation-fix-backend` skill's
`scoped-config.mjs` generates one). On 4.16 the `--mutate` CLI flag didn't help: with a config
file that sets `mutate`, the config's list won. On 5.2.0 it is the other way round: the CLI
`--mutate` wins over the config's list (verified 2026-12-29, a run with the `CreateChild` glob in
the config and `--mutate 'Features/Guardians/DeleteChild/**/*.cs'` on the command line tested only
`DeleteChild`). The scoped config is still the way to go, because it also adds the Json reporter.
A `test-case-filter` in the scoped config (e.g. `FullyQualifiedName~CreateChild`) also shrinks the
initial test run, at the cost of mutants that only other tests would kill showing as survivors.

The GitHub workflow takes the same kind of scope: **Run workflow** with `scope` `backend` has a
`backend_files` input, a comma-separated list of globs relative to `src/backend/buddy` (default
`Features/Guardians/CreateChild/**/*.cs`). The `backend` job first runs the shell tests for the
scripts below, then `.github/scripts/validate-mutation-files.sh` checks the list (a blank value,
`..`, a leading `/`, braces, a non-`.cs` entry or a glob that matches no file fails in seconds,
before the build), then `scoped-config.mjs` turns it into a config with concurrency 2 and
`run-stryker.sh -f` runs it. Run the shell tests by hand with
`bash src/backend/buddy.IntegrationTests/run-stryker.test.sh` and
`bash .github/scripts/validate-mutation-files.test.sh`.

Reports are written to `buddy.IntegrationTests/StrykerOutput/` (git-ignored).

## Performance characteristics

Every mutant reruns (a filtered slice of) the real integration suite — real HTTP calls through
Alba, a real Postgres/Marten round-trip, real Keycloak token issuance. That's the same trade-off
the integration suite itself makes deliberately (see "Goals" in the integration testing doc): true
infrastructure over mocks, at the cost of wall-clock time. For mutation testing specifically this
cost multiplies by mutant count, so:

- Don't run a full, unscoped run in CI on every PR — it's a deliberately slow,
  thorough check, not a fast feedback loop. It's wired as an opt-in workflow
  (`.github/workflows/mutation-testing.yml`: `workflow_dispatch` with a `scope` input, or nightly
  unless the `MUTATION_SCOPE` repository variable is `frontend`), not a required PR check. Both work
  through the backend in batches (see "Nightly batch mode" below); a manual `scoped` run mutates the small
  default (`CreateChild`), about 40 minutes.
- Prefer scoping the `mutate` config (see above) to the feature slice you're actively hardening
  tests for while iterating.
- A mutation score threshold (`--break-at`) isn't configured yet — the suite doesn't have enough
  of a mutation-testing track record to know what score is realistic per feature. Add one once a
  few real runs establish a baseline instead of guessing a number now.
- Measured on 5.0.0 (2026-10-01 and earlier): 18 mutants scoped to one feature (`CreateChild`) took ~14.5 minutes end to end (~3.5 minutes for
  the coverage-capture dry run against the full 145-test suite, then ~11 minutes for the 18
  mutants themselves) at `concurrency: 1` (the config now defaults to `concurrency: 8`; these
  numbers predate that change and don't reflect the higher parallelism). Extrapolating linearly,
  an unscoped run would take multiple hours — plan CI runs accordingly (e.g. overnight, or scoped
  to the area of a specific PR) rather than expecting a quick turnaround. Stryker 5.0.0 created
  4734 mutants across all of `buddy` (2026-10-01); 1277 of them were dropped as `CompileError` by
  its Safe Mode rollback (mostly "use of unassigned local variable" around `out`/pattern
  variables), leaving roughly 3450 to test.
- Measured on 5.2.0 (2026-12-29, concurrency 2, no test filter): the default scope
  (`Features/Guardians/CreateChild/**/*.cs`, 4 files by glob, 3 of them with mutants) tested 12
  mutants in 41.6 minutes by the wall clock (Stryker's own "Time Elapsed" was 39m26s): 11 killed,
  1 survived, 2 had no coverage, no timeouts, score 78.57 %. The time went to the build (about 1
  minute), the initial run of 3443 tests (about 17 minutes), the per-test coverage capture (about
  13 minutes) and the 12 mutants (about 8 minutes). 5.2.0 reports 14975 mutants created for the
  whole project, a different count from 5.0.0's 4734, so the two numbers can't be compared.
  A one-file run with a `FullyQualifiedName~CreateChild` test filter (4 mutants, all killed) took
  6m40s.
- Stryker instruments and compiles the whole project even for a one-file scope, so a scoped run
  has a fixed overhead before the first mutant is tested: about 3 minutes on 5.0.0, and about
  30 minutes on 5.2.0 with the whole test suite (the initial run and the coverage capture
  dominate). A `test-case-filter` removes most of it.

### Where the time goes: the "before" table (local, 2026-12-29)

Measured for issue #358 (nightly backend mutation testing in batches). **These are local numbers**,
taken on the development machine before any change to how the fixture starts containers: 16 logical
CPUs (11th Gen Intel i7-11800H, WSL2), 15.9 GB RAM, Docker, Stryker.NET 5.2.0, .NET 11 GA. A GitHub
`ubuntu-latest` runner has 4 vCPU and 16 GB, so CI will be slower per process. The first nightly
batch runs add the CI numbers (the per-batch table in the job summary); until then these drive the
gates below. The timing instrumentation was a temporary stopwatch in `BuddyApiFixture`, not
committed.

**M1. One fixture start** (`dotnet test --filter FullyQualifiedName~Features.Guardians.CreateChild.`,
15 tests, 1 min 11 s in all):

| Step                                                         | Time       |
| ------------------------------------------------------------ | ---------- |
| Postgres start (in parallel)                                 | 5.5 s      |
| Mailpit start (in parallel)                                  | 4.2 s      |
| Keycloak start with realm import (in parallel, the slowest)  | 38.3 s     |
| All three containers (they start in parallel)                | 38.5 s     |
| Admin service account setup                                  | 0.9 s      |
| Host build (Marten schema creation, Wolverine startup)       | 4.3 s      |
| **Fixture `InitializeAsync` in all**                         | **43.7 s** |
| The 15 tests                                                 | 6 s        |
| Build, discovery and test host start (rest of the 71 s wall) | about 20 s |

**M3. The same containers alone** (`docker run`, time to healthy): Mailpit 0.3 s, Postgres 2.2 s,
Keycloak 35.7 s (598 MiB of its 1 GiB limit with `-Xms64m -Xmx512m`). Keycloak's boot and realm
import is the cost; the other two are noise. Starting them through Testcontainers adds a few
seconds over plain `docker run`.

**M2. Stryker on one small file** (`Features/Guardians/CreateChild/CreateChild.Validator.cs`,
`test-case-filter` `FullyQualifiedName~CreateChild.`, 15 tests, 4 mutants, all killed in every run):

| Concurrency | Wall (guard) | Analysis + build | Initial run + create mutants | Coverage capture | Testing 4 mutants | Per mutant, wall | Per mutant, per slot | Fixture start in a process |
| ----------- | ------------ | ---------------- | ---------------------------- | ---------------- | ----------------- | ---------------- | -------------------- | -------------------------- |
| 1           | 466 s        | 32 s             | 168 s                        | 62 s             | 203 s             | 51 s             | 51 s                 | 41 to 49 s (mean 44 s)     |
| 2           | 400 s        | 34 s             | 164 s                        | 60 s             | 141 s             | 35 s             | 70 s                 | 39 to 61 s                 |
| 4           | 397 s        | 62 s             | 177 s                        | 54 s             | 104 s             | 26 s             | 104 s                | 41 to 89 s                 |

("Analysis + build" is from "Analysis starting" to "Initial test run started"; "Initial run + create mutants" is
from there to "14975 mutants created", so it includes the compile of the instrumented project; the
log has no separate timestamp for the initial run.) The start cost per batch, `s`, is everything
before the first mutant: analysis, build, initial run, coverage capture. It was 4.3 min at
concurrency 2 and 4.9 min at concurrency 4 (the first four columns of the table).

**Fixture starts per mutant: exactly 1.** Every run logged 6 `InitializeAsync` calls for 4 mutants:
one for the initial run, one for the coverage capture and one for each mutant. So every mutant starts
a new test process, with a new Postgres, Keycloak and Mailpit. At concurrency 4 the Keycloak starts
are serialised by CPU and memory (the fixture start is about 89 s, twice the single-process 44 s), so
the per-mutant time per slot grows with concurrency (51, 70, 104 s) while the wall time per mutant
shrinks more slowly (51, 35, 26 s). Four processes took about 5.3 GB of the machine's memory (the
available memory fell from 11.0 to 5.7 GB), so 4 fits a 16 GB runner and 8 does not leave room for
the host.

**Mutants per file** (`mutants_per_file`): 14,975 mutants created for the project, 2,021 do not
compile (`CompileError`), so 12,954 are testable, over 1,612 mutable files (1,887 `.cs` files minus
generated ones, and minus the 275 committed Wolverine files in `Internal/Generated`, which the batch
plan excludes). 12,954 / 1,612 = **8.0 mutants per file**. There are 253 use-case folders in 22 domains.

### Gate G1: shared containers (decides slice 2)

Rule: do slice 2 if container start plus per-process setup is at least 50 % of the per-mutant wall
time and the fixture starts per mutant are at least 1.

- Per-process fixture start 44 s of 51 s per mutant at concurrency 1 (86 %), 89 s of 104 s at
  concurrency 4 (86 %). More than 50 %.
- Fixture starts per mutant: 1.

**G1 outcome: do slice 2 (shared containers for mutation runs).** The reason: about 86 % of every
mutant's time is starting the same three containers again. Keycloak alone is 38 s of the 44.

### Gate G2: default shard count (before slice 2)

`nights = (mutants × t / c + batches × s) / 230 min`, for one job, with these inputs:

- mutants: 12,900 (12,954 testable, rounded as in the plan);
- `c` = 4 (what a 4 vCPU runner carries by the memory figure above), `t` = 104 s per mutant per slot
  (measured at concurrency 4; the runner has fewer cores than this machine, so CI is probably slower);
- `s` = 4.9 min (measured at concurrency 4), batches 70 (about 38 first-pass batches plus their
  re-checks).

Arithmetic: 12,900 × 104 s / 4 = 335,400 s = 5,590 min; 70 × 4.9 min = 343 min; total 5,933 min;
5,933 / 230 = **25.8 nights** for one job. The same with the concurrency-2 measurement (`t` = 70 s,
`s` = 4.3 min) gives 12,900 × 70 / 2 = 7,525 min + 301 min = 7,826 min = 34.0 nights.

**G2 outcome: more than 3 nights, so the default shard count is 8** (about 3.2 nights per shard before
slice 2; slice 2 removes most of the 86 % that is container start, and its "after" table decides whether
the default can come down). The shard mechanism is built for any count, and `MUTATION_BACKEND_SHARDS`
overrides the default. Because these are local numbers, 8 stays the default until a CI batch table exists.
The `t` and `s` inputs here were measured with `perTest` coverage analysis, on a build in which Stryker's
mutant switch broke the Marten queries ("Marten queries and Stryker (#366)" below), so some of the kills
that set `t` were failing tests, not killed behaviour. The outcome (more than 3 nights, 8 shards) rests on
the mutant count and the 4 minute start cost, which the Marten comments do not change; it is not
re-measured after the fix.

### Sizing rule for `--max-files`, and the defaults

`max-files = floor(0.6 × 230 min × 60 × c / (t × mutants_per_file))`, rounded down to a multiple of 5,
with a floor of one use-case folder (a unit larger than the cap is a batch alone). The 0.6 leaves room
for the start cost and the survivor re-check.

- Measured at `c` = 4, `t` = 104 s, 8.0 mutants per file: 0.6 × 230 × 60 = 8,280 s; 8,280 × 4 /
  (104 × 8.0) = 39.8, so 39, rounded down to **35 files**. With the concurrency-2 figures
  (`t` = 70 s) it would be 8,280 × 2 / (70 × 8.0) = 29.6, so 25.
- **Default `--max-files` = 35** (superseded by the "after" table below: 100 files, 8 shards, concurrency 4), below 80 as expected before slice 2 (80 files is about 640 mutants and
  more than 4 hours at these speeds, which never fits in the budget). After slice 2 `t` shrinks and the
  rule is applied again to its "after" numbers.
- **Coverage analysis.** The `t` and `s` above were measured with `perTest`, on the build with the broken
  Marten queries. Filtered batches now run with coverage analysis `off` (see "Coverage analysis: `off` with
  a test filter (#361, #366)" below). The default stayed 100 files until the first
  run on GitHub.
- **After the first run on GitHub (2026-12-30): 50 files.** With 8 shards and 100 files, all small batches
  finished, but none of the eight feature batches of more than 75 files did before the time ran out: `Features/Mealplans/Mealie` (97 files, 623
  mutants) was still running after 147 minutes, and `Features/FlashCards` (86 files) has 1,166 mutants. A
  batch that never fits would start over every night. With 50 files there are 78 batches instead of 63.
  A folder was still never split then, so `Features/Mealplans/AiAssistant` (79 files) and
  `Features/Mealplans/Mealie` (62 files) stayed larger, and the AiAssistant batch was cut off by the
  budget every night (#430). Since #430 a folder over the cap is split into near-equal chunks:
  AiAssistant into 40 + 39 files and Mealie into 31 + 31, so no batch is above 50 files.
- **Default concurrency** = `min(nproc, 4)`: 4 on the runner. Eight processes would need about 10.6 GB
  for the containers alone (4 took about 5.3 GB), and the measured speed-up from 2 to 4 is only 35 to
  26 s per mutant.
- **Keycloak heap**: keep `-Xms64m -Xmx512m` and the 1 GiB container limit of the fixture (a single
  Keycloak used 598 MiB at idle after import). The one shared Keycloak of slice 2 serves several processes
  and 200+ realm create and delete cycles, so slice 2 starts it with `-Xms128m -Xmx1g` and a 1.5 GiB
  limit and confirms that against its own run; these are starting values, not measurements.
- Postgres `max_connections` for the shared server is not measured here; slice 2 sets it from the
  concurrency and measures it.

### Slice 2: shared containers, the "after" table (local, 2026-12-29)

Gate G1 said to do it, so `BuddyApiFixture` has an **external-infrastructure mode** and
`src/backend/buddy.IntegrationTests/mutation/infra.sh` starts the containers it uses.

- **Switch.** The mode is on only when all four variables are set: `BUDDY_TEST_INFRA_POSTGRES` (an admin
  connection string), `BUDDY_TEST_INFRA_KEYCLOAK` (base URL), `BUDDY_TEST_INFRA_MAILPIT_HTTP` (URL) and
  `BUDDY_TEST_INFRA_MAILPIT_SMTP` (`host:port`). None set is the normal mode, whose code path is the
  container path as before; a partial set throws an error that names the missing variables
  (`ExternalInfraSettings.Parse`, unit-tested without Docker in `ExternalInfraSettingsTests`).
- **Isolation per test process.** A database `buddy_test_<id>` (Marten), a realm `buddy-test-<id>`
  imported from `TestRealm.json` with the name replaced, and a master-realm admin client
  `buddy-admin-cli-<id>`. `RealmName` is an instance property, so the three MCP test files use
  `fixture.RealmName`. Mailpit is shared (the tests search by a unique recipient). The pool of the
  process is capped at 10 (`Maximum Pool Size`). `DisposeAsync` drops the database with `WITH (FORCE)`
  and deletes the realm and the client; it is best effort, because Stryker may kill the process, and
  `infra.sh down` removes the containers with whatever is left in them.
- **`infra.sh up [--concurrency N] [--env-file F]` / `down`.** The Keycloak image comes from
  `BuddyApiFixture.KeycloakImage`. Keycloak starts as in the fixture (`start-dev`,
  `KC_BOOTSTRAP_ADMIN_USERNAME=admin`, `KC_BOOTSTRAP_ADMIN_PASSWORD=admin`) with heap `-Xms128m -Xmx1g`
  in a 2 GiB limit. Postgres gets `max_connections = max(100, concurrency x 10 x 4)`, printed by `up`.
  The four variables go to a `KEY=value` file (the `$GITHUB_ENV` format). `down` is idempotent. The shell
  test `mutation/infra.test.sh` uses a stub `docker`; `mutation/infra-isolation-check.sh` is the scripted
  proof that two `dotnet test` processes at once against one infra both pass and leave no database,
  realm or admin client behind.
- **Checked.** The whole suite passes in the normal mode (3,496 passed, 3 skipped, 15 min 8 s) and in
  the external mode (3,499 tests, 14 min 14 s; its one failure was `PostgresDataSourceTests`, which
  expected the default pool cap of 50, so it now expects the external cap of 10 when the variables are
  set, and that class passes in external mode). The two-process check passed on the 125 MCP tests, which delete every
  dynamically registered client of a realm and so fail if two processes ever shared one.
- **Fallbacks not needed.** A template database was not needed (schema creation is part of the host build,
  4.3 s before), and Keycloak did not need a restart between runs: after the full suite, the isolation
  check and three Stryker runs (about 30 realm create and delete cycles, one per test process), it held 1.2 GiB of its 1.5 GiB
  limit with no out-of-memory errors in its log. That is close to the limit, so the limit was raised to 2 GiB
  and `batch.mjs` starts fresh containers for every batch. The first CI table shows whether that is enough.
  The 100 Postgres connections were enough at concurrency 4 (9 open at the end).

**M2 again, after** (same file, filter and 15 tests as the before table; 4 mutants, all killed, no
timeouts, guard exit 0 in every run; shared containers from `infra.sh up`):

| Concurrency | Wall (guard) | Analysis + build | Initial run + create mutants | Coverage capture | Testing 4 mutants | Per mutant, wall | Per mutant, per slot |
| ----------- | ------------ | ---------------- | ---------------------------- | ---------------- | ----------------- | ---------------- | -------------------- |
| 1           | 258 s        | 64 s             | 128 s                        | 20 s             | 45 s              | 11 s             | 11 s                 |
| 2           | 218 s        | 48 s             | 126 s                        | 18 s             | 24 s              | 6 s              | 12 s                 |
| 4           | 191 s        | 28 s             | 128 s                        | 18 s             | 16 s              | 4 s              | 16 s                 |

Before and after, per mutant: wall 51, 35, 26 s became 11, 6, 4 s; per slot 51, 70, 104 s became 11, 12,
16 s. The start cost per batch, `s`, fell from 4.3 and 4.9 min (concurrency 2 and 4) to 3.2 and 2.9 min
(analysis, build, initial run, coverage capture), because the initial run and the coverage capture start
their fixture from shared containers too; what remains is the build and the compile of the instrumented
project (about 2 min). With four mutants per run the per-mutant figures are a small sample, and this
machine has 16 logical CPUs.

**What this changes in the gates.** G2 again, with `t` = 16 s, `c` = 4, `s` = 2.9 min, 70 batches:
12,900 x 16 / 4 = 51,600 s = 860 min, plus 70 x 2.9 = 203 min, so 1,063 min = **4.6 nights** for one job
(it was 25.8). The default shard count stays **8** (about 0.6 night per shard, which leaves room for a
4 vCPU runner being slower than this machine) until a CI table exists; `MUTATION_BACKEND_SHARDS` lowers
it. The sizing rule for `--max-files` gives 8,280 x 4 / (16 x 8.0) = 258, so 255 files; as `t` comes from
four mutants, slice 5 should not default to that. A default of 100 files (about 800 mutants, about 55
minutes at these speeds) keeps a batch far inside the budget, and the first CI table can raise it.

**Health check of the shared containers.** Stryker.NET counts a failing test run as a kill, so a Keycloak
that was OOM-killed or a Postgres out of connections would turn every later mutant into a false "Killed".
With `--infra`, `batch.mjs` therefore runs `infra.sh check` (containers running, Keycloak not
`OOMKilled`, `pg_isready`, the Keycloak realm URL and Mailpit's info endpoint, with one retry after 5 s)
before every batch and after its last Stryker run. A failed check before a batch restarts the
infrastructure once with `infra.sh up`, and stops the shard (exit 1) if that does not help. A failed check
after the run discards the batch: status `failed`, reason "shared infrastructure unhealthy after the run",
nothing written to the results or the progress file, and the shard stops, since the remaining batches
would fail the same way. The next night tests those files again. The commands can be replaced with
`BATCH_INFRA_CHECK` and `BATCH_INFRA_UP`. Every batch but the first starts with fresh containers (`infra.sh up`),
because Stryker may kill a test process before it deletes its realm, and Keycloak held 1.2 GiB after about 30
realm cycles. `pg_isready` also succeeds when all connections are taken, so the check also looks for refused
connections in the log of the batch's Postgres.

## Coverage analysis: `off` with a test filter (#361, #366)

**The rule.** A run with a non-empty `test-case-filter` runs with `coverage-analysis: off`.
`scoped-config.mjs --test-filter` sets both keys, so the nightly batches and any filtered scoped run get
it. A run without a filter, or with an empty one, keeps `perTest` from the checked-in config.

**Why.** With `off`, every mutant runs against the filtered tests, so each mutant gets a result from exactly
the tests the filter names. That is the reason, and the only one: the filter is the scope the caller chose,
and no coverage record can narrow it further. Whether `perTest` would give the same results in a filtered
run is not known (see below).

**What an earlier version of this section claimed, and why it was dropped (#366).** #361 measured a filtered
`perTest` run against an `off` run (34 files, 64 tests) and concluded that `perTest` reports `NoCoverage`
for mutants that `off` kills (example: `ArchiveBabysitter`), with timings for both. Both runs were made on
a build in which every Marten query Stryker mutated returned a 500 (the next sections). Stryker's mutant
switch had broken the queries, so many "kills" were tests failing on the broken queries, and the
`NoCoverage` counts, the 8.5 against 19.4 minutes and the G2 and sizing arithmetic built on them were
measured on that build. They are removed here. The decision stays; its numbers are not carried over.

**What the code does with `NoCoverage`** (`results.mjs`, unchanged by #366).

- Results from a `perTest` run keep their `NoCoverage` mutants apart as **not verified**
  (`counts.notVerified` and `unverified[]` in `backend-mutation-results.json`). They are outside the score,
  outside `survived` and `noCoverage`, and outside the open survivors. Runs with coverage analysis `off`
  count `NoCoverage` as before, because every mutant was tested. This is a cautious reading, not a
  finding: after #366 it is not known whether a filtered `perTest` run still reports `NoCoverage` for
  mutants that `off` kills (the repeat was not measured, see below).
- The score is (killed + timeout) / (killed + timeout + survived + no coverage). Not verified, compile
  errors and ignored mutants are not in it.
- `batch.mjs` reads the coverage mode each pass ran with. The survivor re-check treats a survivor that the
  re-check lists as not verified as a survivor: it is not credited as killed, and the run is not repeated for it.
- The fingerprint includes the coverage rules (`COVERAGE_RULES`). It was bumped to `off-with-filter-v2`
  in #366, so results recorded before it read as stale, and the first nightly run after the merge tests
  every file again.
- The scoped workflow summary says that `NoCoverage` in its score is not verified, because that run has no
  test filter and so uses `perTest`.

**The false scores reach every backend result recorded before #366.** While a Marten query was mutated,
the tests that use it failed, and a failing test kills the mutant. Every backend mutation result written by
the nightly batches or by a scoped run before the fix may therefore hold false kills, high scores and
missing survivors in code that reads or writes through Marten. That is why `COVERAGE_RULES` was bumped:
the old progress and results are not reused.

### Measurements after the fix (local, 2026-12-30, #366)

Stryker.NET 5.2.0, concurrency 1 (another worker's Stryker was running, so the wall times are not
comparable with any earlier table; only the counts are), `coverage-analysis: off` with a filter, shared
containers from `infra.sh up`, every Marten query inside a disable/restore pair.

| What                                                   | Scope and filter                                                                   | Result                                                                 |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Instrumented-assembly check on the final code          | whole suite, no mutant active                                                      | 3,496 passed, 0 failed, 3 skipped, 14,975 mutants created, 23 min 22 s |
| Calendar types                                         | `CalendarEvents.cs`, `CalendarItemEvents.cs`; `Features.Calendars.CreateCalendar.` | 2 tested, 0 killed, 2 survived (6 min 11 s)                            |
| `ArchiveBabysitter` handler (the four mutants of #361) | `ArchiveBabysitter.Handler.cs`; `Babysitters.\|Calendars.CreateItem.`              | 4 tested, 4 killed, 0 survived, 0 timeout                              |

- **Calendar survivors.** Both are a `String` mutation of the message of the `ArgumentException` thrown
  for an unknown event payload (`CalendarEvents.cs:27`, id 2254; `CalendarItemEvents.cs:32`, id 2271). No
  test reads that message. They are listed in `TODO.md` and not fixed here.
- **`ArchiveBabysitter` killers** (from `killedBy` in the report): lines 19, 33 and 36 (ids 1101, 1105, 1107) by `AddBabysitterTests.An_archived_babysitters_name_can_be_reused`, line 20 (id 1102) by
  `ArchiveBabysitterTests.A_child_account_is_forbidden`. Three of the four are killed by an AddBabysitter
  test, not an ArchiveBabysitter one.
- **Not measured:** the same babysitter scope with `coverage-analysis: perTest`, to see whether
  `NoCoverage` still appears. It was optional and not attempted. The `perTest` against `off` timings and
  the G2 and sizing arithmetic are therefore not re-measured: the sizing above (`t`, `s`, 100 files, 8
  shards) stands on the "before" and "after" tables, and the first nightly job summaries are the next
  data. The Marten shielding does not change the number of mutants that are tested, only which ones are
  ignored (the shielded queries' mutants show as `Ignored`).

## Marten queries and Stryker (#366)

**The problem.** Stryker.NET rewrites an expression such as `x.Id == id` into
`MutantControl.IsActive(n) ? x.Id != id : x.Id == id`. Inside a lambda that Marten has to translate into
SQL (an `Expression<Func<..>>` handed to `.Query<T>()`, `.Where(`, `DeleteWhere`, `QueryAllRawEvents`) that is
not translatable, so Marten throws. The endpoint answered 500 (or a handler swallowed the exception, as
`DeleteAccountAsync` did: `ErasureIncomplete`), the test failed, and the mutant counted as **Killed** by a
test that did not check the mutated behaviour. Stryker's initial test run uses the unmodified assembly, so
nothing failed before the mutants ran. Results looked good and were false.

**The rule.** Wrap every Marten query, and every call of a helper that takes an `Expression<Func<..>>` and is
given a lambda at the call site, in a pair of comments:

```csharp
// Stryker disable all : Marten translates this expression tree to SQL; a mutant breaks the query, not the logic
var links = await session.Query<GuardianLink>().Where(l => l.GuardianId == id).ToListAsync(ct);
// Stryker restore all
```

The pair covers the statement between them. A `restore all` that is the last thing before a `}` closes the
range, and it does not leak into the next member (checked on `MartenGuardianLinkEventStore.cs`, see the
spike). A new Marten query without the pair is a bug in the test harness, not in the product, and is found
in three places, cheapest first:

1. `node src/backend/buddy.IntegrationTests/mutation/check-marten-queries.mjs`, the static scan. It runs in
   seconds, in the backend tests workflow on every pull request and at the start of the mutation workflow,
   and reports each `.Query<`, `QueryAllRawEvents`, `DeleteWhere` and `Expression<Func` use, and each call of
   a method that declares an `Expression<Func<..>>` parameter with a lambda, that no pair covers. It is a
   fast aid: it knows these patterns and no others.
2. `mutation/check-instrumented.sh`, the dynamic check (next section). It finds a query the scan does not
   know, because a broken query fails a test.
3. A kill count that looks too good. Run the check.

**What it costs.** The scan is seconds. The check runs the whole suite once on the instrumented assembly:
13 min 18 s when it was first run (concurrency 2, shared containers) and 23 min 22 s on the final code at
concurrency 1 beside another worker's Stryker; plan for 15 to 25 minutes, and the build and the containers
on top. It is skipped when the sources have not changed (the stamp, below).

**Limits.**

- **Completeness equals the suite's coverage of Marten paths.** The check proves that every query the
  tests run works on the instrumented assembly. A query no test runs can still be broken by Stryker and
  nobody sees it; the scan is the only guard there, and it only knows its patterns.
- **When the check fails, no progress artifact is saved.** The nightly job stops before any shard runs, so
  no `backend-mutation-progress-*` artifact is written for that night. The next night restores the newest
  earlier artifact (the last good one), and the artifact retention limit (30 days) may expire it if the check
  keeps failing, in which case the shards start over.
- **`FLAKY:` policy.** A test that fails once and passes on its re-run is printed as `FLAKY: <name>` and does
  not fail the check. A flaky test on the instrumented assembly is not a broken query, but read the line:
  a query that fails only sometimes (a race) would look the same.
- **The stamp is local only.** `StrykerOutput/.instrumented-check-ok` stays on the machine. In CI it is not
  stored under `reports/` and not uploaded, so each run checks afresh, and a developer's stamp never
  vouches for another checkout.
- **What the stamp does not cover.** It hashes the sources, the project and props files, the tool manifest
  and `global.json`. It excludes the .NET SDK patch version and the Marten and Npgsql versions beyond what
  `Directory.Packages.props` pins, so a runner with another patch version can differ without a new check.
- **The first run after the merge is a full re-test.** `COVERAGE_RULES` changed, so every fingerprint
  changed, and no stamp exists yet: the first nightly run (or `batch.mjs`) runs the check and then every
  file again.
- **The check's time does not count against `--max-minutes`.** `batch.mjs` starts that clock after the
  check; the CI job `backend-instrumented-check` has its own 120 minute timeout.

## Findings of the instrumented-assembly spike (#366)

Date: 2026-12-30, Stryker.NET 5.2.0, commit `792481ea`, shared containers from `infra.sh up` (concurrency
2). Question: how does one run the whole integration suite once against the instrumented assembly with no
mutant switched on, and get the names of the failing tests? Why it matters: Stryker's own initial test run
uses the unmodified assembly, so a Marten query that Stryker's `IsActive(n) ? mutated : original` switch
breaks (an expression tree Marten cannot translate) fails nothing and is only seen as false kills later.

**What each option did**

1. **Stryker run, default scope, `coverage-analysis: perTest`, stopped after the capture phase.** Not
   accepted. The initial test run took 15 minutes, the instrumented assembly was written at "14975 mutants
   created" (06:05:18) and the capture phase took another 14 minutes. At `verbosity: info` the log names no
   failing test of the capture phase: it goes from "Capture mutant coverage" straight to "9410 total
   mutants will be tested". Not tried: `verbosity: debug` or `trace`, because the 30 minutes were spent
   and option 2 works. After SIGTERM of the Stryker process (the `dotnet stryker` wrapper and its
   `Stryker.CLI.dll` child both have to be signalled, and the VsTest children then exit with it) the
   instrumented `buddy.dll` stays in `bin/`.
2. **Stryker stopped (SIGTERM) right after "mutants created", then `dotnet test --no-build`.** Accepted.
   - The injected dll is `buddy.IntegrationTests/bin/Debug/net11.0/buddy.dll` (6.58 MB, the original is 6.19
     MB). `buddy/bin/Debug/net11.0/buddy.dll` and `buddy/obj/...` keep the original.
   - Stryker does not restore it on SIGTERM. A later `dotnet build backend.slnx` does: it copied the
     original over the instrumented dll in 4.9 s (checked by SHA-256 of both files).
   - The instrumented assembly is the same whatever `mutate` and `test-case-filter` say: a run with
     `--mutate '**/MartenGuardianLinkEventStore.cs'` also logged "14975 mutants created", and the
     other 11,935 were "Removed by mutate filter". Leaving a file out of `mutate` does not keep it out of
     the assembly. So a one-test filter makes the instrumenting step fast (2.5 minutes in all: the build,
     the initial run of 3 tests, the mutant creation).
   - No environment variable is needed: with none set, `MutantControl` has no active mutant.
3. **A config that mutates every file but filters the mutant test run to nothing.** Not tried. Option 2
   satisfied every criterion.

**Choice: option 2.** Exact command lines for S4 (from `src/backend/buddy.IntegrationTests`, with the four
`BUDDY_TEST_INFRA_*` variables exported from `$INFRA_ENV_FILE`, which is what makes it use the caller's
containers):

```bash
# 1. Instrument: the checked-in stryker-config.json (mutate `**/*.cs`, perTest) plus a one-test filter.
#    Start it in the background, wait for the log line, then stop only this process tree.
export DOTNET_ROLL_FORWARD=LatestMajor
dotnet stryker --concurrency 1 \
  --test-case-filter 'FullyQualifiedName~buddy.IntegrationTests.Features.Guardians.ListMyGuardians.' \
  -O "$OUT" > "$LOG" 2>&1 &
pid=$!
until grep -q 'mutants created' "$LOG"; do kill -0 "$pid" 2>/dev/null || exit 1; sleep 1; done
kill -TERM $(pgrep -P "$pid") "$pid"; wait "$pid"
# 2. Run the whole suite on the instrumented output. --no-build matters: a build would copy the original
#    dll back over the instrumented one.
dotnet test buddy.IntegrationTests.csproj --no-build \
  --logger "trx;LogFileName=$TRX" --logger "console;verbosity=minimal" > "$TEST_LOG" 2>&1
# 3. Make bin/ the original again (a later Stryker run builds anyway; this is for anything else).
dotnet build ../backend.slnx
```

Never `pkill -f Stryker`: it also stops another worker's run. Signal the child of the process the script
started. The first run time of step 2 was 13 min 18 s (3,496 passed, 3 skipped: the Mealie contract tests,
which skip themselves without a Mealie container), with xUnit's default parallelism. A failing run is
`Failed!  - Failed: <n>, ...` on the last line and one `Failed <fully qualified name> [<time>]` line (indented by two spaces) per
failing test; `dotnet test` exits 1. The `.trx` file has the same names.

**Acceptance criteria, as measured**

| Criterion                                                      | Result                                                                                                                                                                                               |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) instruments every file                                     | 14,975 mutants created over all `**/*.cs` of `buddy`, also with `mutate` set to one file                                                                                                             |
| (b) runs the whole suite                                       | 3,499 tests (Stryker's discovery says 3,459 test cases for the initial run)                                                                                                                          |
| (c) names failing tests                                        | `Failed <name>` lines and the `.trx` file                                                                                                                                                            |
| (d) fails without the comment on `ListForChildAsync`, else not | with the disable/restore pair on all 6 queries of `MartenGuardianLinkEventStore.cs` and the 35 files file-wide: 3,496 passed. Without the pair on `ListForChildAsync` only: 638 failed (500 answers) |
| (e) leaves `bin/` buildable                                    | `dotnet build backend.slnx` restores the original dll                                                                                                                                                |
| (f) before any Stryker run, caller's containers                | it runs on its own, uses the exported `BUDDY_TEST_INFRA_*`, and a later Stryker run builds a fresh dll                                                                                               |
| (g) restore position                                           | settled, see below                                                                                                                                                                                   |

The spike needed the comment in every file with a query, because none exist yet (slice S3 adds them). For
the passing run it was a file-wide `// Stryker disable all : <reason>` as the first line of the 35 files
that contain `.Query<`, `Expression<Func`, `QueryAllRawEvents` or `DeleteWhere` (the issue counted 32 for
the first two; the wider search finds 35, including the personal-data readers),
then, for `MartenGuardianLinkEventStore.cs`, a statement-level pair around every
query. All of it is reverted.

**The restore-position finding.** `// Stryker restore all` is honoured at both positions tested, on a
scoped run of `MartenGuardianLinkEventStore.cs` (59 mutants listed in the JSON report):

- **As trivia of the closing `}`** (the query is the last statement, `ListForGuardianAsync`,
  `ListRevokedForGuardianAsync`, `ListForChildAsync`): the query's mutants are `Ignored` ("Marten
  translates this query": `Where`, `OrderBy`/`ThenBy`, `!`, `&&`, `==`), and the next method,
  `IsChildAsync`, which had no comment, still has its mutant (`Equality`, line 114). So the restore does not
  leak to the following member.
- **A statement after the query** (`UpdateDocumentAsync`, `FilterChildrenAsync`): the query's mutants are
  `Ignored`, and `session.Store(update(document))` after the pair still has its `Statement` mutant.

What a pair does **not** cover: the `Block removal` mutant of the method body (`{` of the method) stays,
because the comment is inside that block. It is not an expression tree switch (a statement `if`), and it
ran fine in all three runs, so the form S3 uses is the statement-level pair, and S2's scan needs no rule
change for the `}` position. S2's scan rule is: a `.Query<`, `QueryAllRawEvents`, `DeleteWhere` or
`Expression<Func` occurrence is covered when a `// Stryker disable all` comment precedes its statement
with no `// Stryker restore all` between them, or the file starts with a file-wide one. A restore that is
the last thing before a `}` counts as the end of the covered range.

**Not tested here:** `Expression<Func<...>>` parameters and `DeleteWhere` inside the pair form (the
spike's files carried the file-wide comment), and a pair around a statement that is not the last of a
lambda. S3 and S2's tests have to cover them.

Samples of a real run, with the absolute paths replaced by `/repo/` and `/tmp/`:
`src/backend/buddy.IntegrationTests/mutation/fixtures/instrumented-check-pass-sample.txt` (the whole
console output) and `instrumented-check-failure-sample.txt` (the first 62 lines, three of the 638 failed
tests, and the last three lines of the console output, from the run without the pair on
`ListForChildAsync`).

## The instrumented-assembly check (#366, slice S4)

`src/backend/buddy.IntegrationTests/mutation/check-instrumented.sh` runs the whole integration suite once
on the Stryker-instrumented assembly with **no mutant active**, and fails when a test fails. It is the
dynamic proof next to the static scan `check-marten-queries.mjs` (S2): the scan says every Marten query is
inside a `// Stryker disable` / `// Stryker restore` pair, the check says that the assembly really works.
Stryker's own initial test run uses the unmodified assembly, so a query that Stryker's switch breaks
(`IsActive(n) ? mutated : original` in an expression tree Marten cannot translate) fails nothing there and
shows up later as thousands of false "Killed" mutants.

**What it does** (the spike's option 2, see the findings above):

1. Containers: with `INFRA_ENV_FILE` set (the nightly job and `batch.mjs --infra` pass theirs) it uses those;
   otherwise it runs `infra.sh up` itself (prefix `buddy-instrumented-check-<pid>`, so checks in two worktrees don't disturb each other) and `infra.sh down` on exit.
   It refuses to start while a Stryker process runs in the same test project directory.
2. `dotnet stryker` with the checked-in `stryker-config.json` (mutate `**/*.cs`, `coverage-analysis:
perTest`; not the batches' scoped config with coverage `off`) and a one-test filter, stopped (SIGTERM to
   its own process tree) when it logs "mutants created". The instrumented dll covers every file whatever
   `mutate` says.
3. `dotnet test --no-build` on it: the whole suite, about 13 minutes.
4. A failed test is run once more. A second failure fails the check; a pass is printed as `FLAKY: <name>`
   and does not fail it.
5. `dotnet build backend.slnx` puts the original dll back, so `bin/` stays buildable.

**Output.** `FAILED: <fully qualified name>` per test (at most 20, then `and N more`), all names in
`StrykerOutput/instrumented-check-failures.txt`, the whole log in `StrykerOutput/instrumented-check.log`.
Failing tests exit 1 with `ERROR: the instrumented assembly fails tests with no mutant active: ...` and,
under GitHub Actions, `::error title=Instrumented assembly::...`. A run that found zero tests, or never
reached the suite (the containers or Stryker did not start, no test summary), has its own message
(`... did not run the suite: ...`) and error title `Instrumented assembly (suite did not run)`, so it is
not read as a failing test.

**The stamp.** On success the check writes `StrykerOutput/.instrumented-check-ok`: a sha1 over every
`*.cs`, `*.csproj` and `Directory.Build.*` of `buddy` and `buddy.IntegrationTests` (without `obj/`, `bin/`
and `Internal/Generated`), `Directory.Packages.props`, `dotnet-tools.json`, `global.json`,
`stryker-config.json`, the test project's copied settings files and a `CHECK_VERSION` constant
(`mutation/lib/instrumented-stamp.mjs`; bump the constant when the check changes). With `--if-stale` the
check exits 0 at once when the stamp matches. Nothing in the repository deletes `StrykerOutput/` between
batches (checked 2026-12-30: only `.gitignore` and the docs mention it), so the stamp stays there.

**Where it runs.**

- `batch.mjs` runs `check-instrumented.sh --if-stale` once, after the shared containers are healthy and
  before the first Stryker run, only when there are files to test. A failing check exits 1 with no batch
  started and nothing written (no results, no progress, no `batch-run.json`). The `--max-minutes` clock
  starts after the check. Its child `run-stryker.sh` runs get `STRYKER_SKIP_INSTRUMENTED_CHECK=1`.
  With that variable already set to 1 it skips the check itself: the nightly shards do, because the
  `backend-instrumented-check` job ran it for all of them.
  `BATCH_INSTRUMENTED_CHECK` replaces the command (tests).
- `run-stryker.sh` runs `check-instrumented.sh --if-stale` before Stryker unless
  `STRYKER_SKIP_INSTRUMENTED_CHECK=1`. A failing check exits 1 (never 3) and Stryker is not started. A
  scoped run by hand therefore pays the 15 minutes once per change of the sources, and not again until the
  stamp changes.

**What the first real run found (2026-12-30).** With S3's pairs in place the check still failed 15 tests
(all erasure and delete-account tests; the personal data was still in `users.mt_events`): four calls of a
query helper that takes an `Expression<Func<..>>` parameter, `EraseInvitesAsync(..., d => ...)` in
`GuardiansPersonalData.cs` and `RewriteInvitesAsync(d => ..., ...)` in `GroupsPersonalData.cs`. The
lambda is written at the call site, so Stryker rewrote it there, outside the pair around the helper's
`.Query<`; Marten could not translate it, `DeleteAccountAsync` swallowed the exception
(`ErasureIncomplete`) and nothing was erased. The scan now collects the methods that declare an
`Expression<Func<` parameter (outside `ALLOW_LIST`) and reports a call of one that passes a lambda and is
not inside a pair; the four call sites got their pairs. The failure without one comment removed is
reproduced in the PR description (R2.6): 643 tests failed in the first run, and the output names them.

**If it fails.** Open `instrumented-check-failures.txt`, find the Marten query behind the failing tests
and wrap it with a disable/restore pair (S3's form). If the static scan did not flag that query, extend
the scan's patterns and tests in `lib/marten-queries.mjs` first.

## Nightly batch mode (issue #358)

The nightly job used to mutate one small default scope, so most of the backend never got a mutation
run. Batch mode (`src/backend/buddy.IntegrationTests/mutation/batch.mjs`, run by the `backend` job of
`.github/workflows/mutation-testing.yml`) works through every mutable file over several nights.

**Before and after, in numbers** (local, 2026-12-29; the sections above hold the tables):

| What                           | Before                           | After (shared containers)        |
| ------------------------------ | -------------------------------- | -------------------------------- |
| Fixture start per test process | 44 s (Keycloak 38 s of it)       | none per mutant (one per job)    |
| Per mutant, wall (c = 1, 2, 4) | 51, 35, 26 s                     | 11, 6, 4 s                       |
| Per mutant, per slot           | 51, 70, 104 s                    | 11, 12, 16 s                     |
| Start cost per batch `s`       | 4.3 min (c = 2), 4.9 min (c = 4) | 3.2 min (c = 2), 2.9 min (c = 4) |
| One job over the whole backend | 25.8 nights (gate G2)            | 4.6 nights                       |
| Default shard count            | 8 (G2 outcome)                   | 8, about 0.6 night per shard     |

**G1 and G2 arithmetic.** G1: 44 s of 51 s per mutant is container start (86 %, at least 50 %) and
there is one fixture start per mutant, so slice 2 was done. G2: `nights = (mutants × t / c + batches × s)
/ 230 min`. Before: (12,900 × 104 s / 4 + 70 × 4.9 min) / 230 = 5,933 / 230 = 25.8. After:
(12,900 × 16 s / 4 + 70 × 2.9 min) / 230 = 1,063 / 230 = 4.6. More than 3 nights either way, so
the default stays 8 shards, with `MUTATION_BACKEND_SHARDS` to change it.

**Batch design.**

- **Files.** The mutable files are the `.cs` files of `buddy` without `obj/`, `bin/`, designer and
  generated files and without the committed Wolverine code in `Internal/Generated`: 1,612 files and
  about 8.0 testable mutants each.
- **Batches.** The use-case folders of a feature are joined in sorted order up to `--max-files`
  (default 50). A folder over the cap is split into `k = ceil(n / cap)` chunks of near-equal size (79
  files, cap 50: 40 + 39), named `<folder> [i/k]`, and each chunk is a batch alone; no batch is above
  the cap, and the chunks of one folder stay on one shard. A file whose tests fall back to the whole
  suite is a batch alone. Batches are spread over the shards by size in steps of 25 files.
- **Test selection.** First pass: the first folder from the file's own up to its feature that has
  tests (the namespaces are read from the test sources), else the whole suite. This is passed as a
  `test-case-filter` by `scoped-config.mjs --test-filter`, which also sets `coverage-analysis: off` (see
  "Coverage analysis: `off` with a test filter (#361, #366)").
- **Survivor re-check.** A first-pass survivor or uncovered mutant may only be killed by tests
  outside the narrow selection. Those mutants run again, on their own spans (`--mutate
"<file>{a..b}"`, character offsets, verified on 5.2.0), against the feature's tests plus
  `SnapshotTests` and `EventShapeTests`; shared code gets the whole suite. If spans stop working, the
  files are re-run whole and only the earlier survivors take the new status. A batch that fails, hits
  `--max-batch-minutes` or runs out of time is discarded and not recorded as done.
- **Progress.** `.backend-mutation-progress` (path and fingerprint of each finished file) and
  `backend-mutation-results.json` (counts and survivors per file), kept per shard as an artifact
  between nights. Stryker.NET has no incremental file like StrykerJS, hence the own store.
- **Fingerprint.** sha1 over the source, the `.cs` files of the first-pass test folders and the pinned
  Stryker version, 12 hex characters. It leaves out `Fixtures/`, the production code a file depends on
  and the re-check's extra tests; `--reset` or a Stryker bump forces a full pass.
- **Matrix.** `setup` computes the shard list; `backend` runs once per shard (`fail-fast` off), each
  with its own infrastructure, 230 minute budget and concurrency `min(nproc, 4)`; `backend-summary`
  adds the shards up and runs after failed shards too.
- **Score.** (killed + timeout) / (killed + timeout + survived + no coverage); compile errors,
  ignored mutants and not verified mutants (`NoCoverage` of a `perTest` run, kept apart as a cautious
  reading, see the coverage section above) are not counted. `Timeout` counts as detected but proves little.

**Batch cap and exit rule (#430).** One batch that never fits keeps a shard red every night and, when
it comes first, starves the batches behind it. Three rules stop that:

- `--max-batch-minutes` (default `floor(0.75 * --max-minutes)`, clamped to the deadline) is the hard limit
  of one batch. It applies only when other batches wait behind it and at least `--min-batch-minutes`
  would be left for them. A batch that hits it is discarded with reason `batch-budget` (nothing saved, as
  for `deadline`) and the run goes on with the next batch. `batch-run.json` keeps its shape;
  `discarded` is the last reason, and `sigterm` wins.
- Order: the batches that were cut off and have not finished since are kept in
  `.backend-mutation-cut-off.json`, saved with the shard's progress. The next run puts them after the
  other batches, the latest cut-off last, and gives each all the budget that is left. Without this a
  batch of 172 to 230 minutes would be cut off every night while it held up the others; on 2027-01-01
  three finished batches took that long (`Features/Mealplans` 195 minutes, `Features/Calendars` 185,
  `Features/Mealplans/Mealie` 182).
- Exit rule: 0 when at least one batch finished in this run, also when another was cut off by the cap
  or the budget; 1 when a batch failed, or when a batch was cut off (`batch-budget` or `deadline`) and
  no batch finished, because nothing was saved and the same would repeat tomorrow. The summary shows a
  cut-off batch in "Failed and discarded batches" as "was cut off by the batch cap (or the shard
  budget); it will be tried again tomorrow", also on a green night; the "No batch finished" notice
  appears only when no batch finished.

Rejected follow-up: saving the first pass of a cut-off batch (the survivors found before the
re-check) so that the next night starts from it. The first pass without the re-check would record
survivors that the re-check may kill, which is the false signal the re-check exists to remove, and
the progress file has no "half done" state. Splitting the folder into chunks fixes the cause.

### Findings issues (issue #431)

The nightly run keeps one rolling GitHub issue per backend feature that has surviving mutants, so the
survivors are found without opening a job summary. The `backend-issues` job of
`.github/workflows/mutation-testing.yml` builds and syncs them; `src/backend/buddy.IntegrationTests/mutation/issues.mjs`
decides everything and the workflow step only executes its plan. The grouping, body, marker and plan
engine is the frontend's `scripts/mutation-issue.mjs` (see [testing](../../testing.md#nightly-mutation-testing)),
with a backend scope on top.

- **Input.** The job downloads the `backend-mutation-progress-*` artifacts of the run, merges the
  shards' `backend-mutation-results.json` files (newest `testedAt` per file, the same merge as
  `backend-summary`) and runs after failed shards too, because their saved progress still counts. It is a
  separate job from `backend-summary`, which stays read-only. Without any results file it leaves the
  issues alone.
- **Grouping by feature.** A group is the feature folder of a file (`Features/Guardians`,
  `Common/Aggregates`; files directly under `buddy` are `(root)`), about 39 groups over the whole
  backend. Unlike the frontend, a group is not split into hash slots of at most 5 files: it is one issue
  per feature, and a body over the limit is cut instead (below). A group exists only while it has open
  survivors. The title is
  `Backend mutation testing findings (<feature>)`.
- **The `backend/` key and the scope marker.** The group key is `backend/<feature>`, written to the
  first line of the body as `<!-- mutation-group: backend/<feature> -->`, next to
  `<!-- mutation-scope: backend -->`. Both issue sets share the label `mutation-testing`, so the marker is
  what keeps them apart: the backend plan (scope `backend`) only looks at issues that carry the scope
  marker or a `backend/` key, and the frontend sync ignores them. Nothing reacts to the label itself.
- **Lifecycle.** Per group, each night: no issue yet, **create**; an open issue, **edit** (rewrite the
  body with the new findings and score; it is skipped only when the body is identical, as on a re-run of
  the same commit, so ticked boxes are not kept and a fixed mutant just disappears); no findings left,
  **close** with a comment naming the commit; findings back, **reopen** the newest closed issue of the group
  and rewrite it, also when someone closed it by hand. Of several open issues with one key the lowest
  number is kept and the others are left alone. An issue is never closed or rewritten while a file it lists
  is untested or stale (below); it is skipped.
- **Cap of 25 new issues per run.** The cap is part of the plan: `planSync` takes `maxCreates` (`--max-creates`
  in the CLI, 25 from `MAX_CREATES` in the workflow) and plans the creations beyond it as `defer`, in key
  order, so the cap is unit-tested and the shell only counts them. The deferred groups are created on the
  next nights; a first run over the whole backend plans about 39 creates, 25 live and the rest deferred.
  It is independent of the frontend's cap of 25: that one is a shell counter in `frontend-merge`, a different
  job that plans a different issue set, so neither run can use up or starve the other's creations. Edits,
  reopens and closes are not capped. Both jobs write to the repository in the same run, so creations are
  spaced 2 seconds apart and a rate-limit or abuse error is retried once after 60 seconds; an issue that
  still fails is listed at the end of the step and retried the next night.
- **Dry run and the `BACKEND_MUTATION_ISSUES` switch.** The sync writes only on the default branch and only
  while the repository variable `BACKEND_MUTATION_ISSUES` is `true` (read live, so it can be turned on or
  off without a commit; unset means off). Otherwise the step is a dry run: it prints the plan, one line per
  action (`create backend/Features/X: no issue for this group yet`), to the step summary under "Backend
  findings issues (dry run, variable BACKEND_MUTATION_ISSUES is not true; set it to true for live
  sync)". A manual run with the `dry_run` input gives the same plan under "(dry run, nothing was
  changed)", also when the variable is `true`. Off by default, so the first nights can be read before
  the issues exist; the build step, the artifact and the summary run either way.
- **Outdated files.** A file whose source, first-pass tests or Stryker version changed after its recorded
  result has a different fingerprint and is _stale_. Its old line numbers no longer fit, so its survivors
  are not listed; the issue names the file and its old count in a note ("file(s) changed since their last
  mutation run and are waiting to be re-run"). A stale file that had open survivors is listed in the manifest, and
  an open issue that lists one is not closed (its "no findings" would be a guess), though it is still
  edited when the group has other findings.
- **Untested files.** A mutable file without any entry (first nights, or progress lost after 30
  days) says nothing about its mutants. An open issue that lists one is neither rewritten nor closed
  until it has results. The counts are in the build step's output line (`N untested, M stale`).
- **Failed shards.** Shards that died before saving add nothing, so their files stay untested or stale and
  the guards above keep their issues as they are. If no shard saved anything, the job stops before
  writing. `issues.mjs` also exits 2 when the merged store has no entries, so a night on which every
  shard died closes no issue.
- **Body limit and the artifact.** A body is cut at 60,000 characters (`--max-chars`, GitHub allows 65,536):
  the trailing findings of the largest file are dropped and the body points at
  `mutation-findings.md`. The `backend-mutation-findings` artifact of the run holds that file with the
  complete, uncut list of every feature, the bodies and `manifest.json`.
- **Step summary.** The live step ends with "Created c, edited e, reopened r, closed x, unchanged u,
  deferred d (creation cap 25 per run), failed f." and a link per changed issue; a failed call fails the
  step after the others ran.
- **Command line** (from `buddy.IntegrationTests`, `node mutation/issues.mjs ...`):

  | Option                         | Mode  | Meaning                                                                            |
  | ------------------------------ | ----- | ---------------------------------------------------------------------------------- |
  | `--results FILE...`            | build | The shards' `backend-mutation-results.json` files; build mode is the default.      |
  | `--out-dir DIR`                | both  | Where the bodies and `manifest.json` are written (build) or read (plan). Required. |
  | `--out FILE`                   | build | Also writes the uncut list of every feature (`backend-mutation-findings.md`).      |
  | `--max-chars N`                | build | Body limit, default 60000.                                                         |
  | `--plan-sync issues.json`      | plan  | The open and closed `mutation-testing` issues (`gh api`); prints the plan as JSON. |
  | `--dry-run`                    | plan  | One line per action instead of JSON.                                               |
  | `--max-creates N`              | plan  | Cap on `create` actions, the rest become `defer`; default unlimited.               |
  | `--source-root`, `--test-root` | both  | The `buddy` and `buddy.IntegrationTests` folders; defaults fit the repository.     |
  | `--tools-json FILE`            | both  | `dotnet-tools.json`, for the Stryker version in the fingerprint.                   |

  Locally, `--results` on a shard's results file writes the bodies without touching GitHub; the plan needs
  an issues file, which `gh api --paginate "repos/<repo>/issues?labels=mutation-testing&state=all"`
  produces.

**Follow-up (not done).** The create, edit, reopen and close loop is a shell executor inside the workflow, and the
frontend's `frontend-merge` job has its own copy. One shared script, tested with a fake `gh`, would remove the
duplicate; it is left out of #431 so that the frontend's job stays untouched.

**Status of the analysis.** Slices 1 to 8 are implemented. The numbers are local (a 16 CPU machine);
a GitHub runner has 4 vCPU, so the first nightly job summaries will add the CI table, and until
then they drive G1, G2 and the defaults (8 shards, concurrency 4; the 50 files come from the first run on GitHub). The nightly run
covers both suites unless `MUTATION_SCOPE` says otherwise. Local use:
`task test:mutation:backend:batch` (see [testing](../../testing.md#backend-mutation-testing)).

## Running on .NET 11

The backend targets `net11.0` with `LangVersion preview`. The SDK is the GA 11.0.100 pinned in
`global.json`. Getting Stryker.NET to test mutants on it took, in the end, three things:

| What                            | Needed                                                         | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stryker version                 | 5.x (`src/backend/dotnet-tools.json`)                          | 4.16.0 bundles a net8.0 `vstest.console` that can't start the net11.0 testhost. Discovery fails about 25 seconds in with `TestDiscoverer: Test discovery has been aborted!` / `did not report any test`, and at `--verbosity debug` the cause is a `NullReferenceException` in `DotnetTestHostManager.GetTestHostPath`. 5.x discovers and runs the xunit v2 tests through VSTest with no test-project changes. No move to xunit v3 or the Microsoft Testing Platform runner was needed, so `--test-runner mtp` wasn't pursued. |
| A Roslyn that knows unions      | bundled since 5.2.0 (Roslyn 5.12, the version in SDK 11.0.100) | 5.0.0 bundled Roslyn 5.9, which can't compile the C# `union` `Result<T>`. Instrumenting the mutants then produced thousands of follow-on errors and Safe Mode gave up with `Failed to restore the project to a buildable state`.                                                                                                                                                                                                                                                                                               |
| The tool on the .NET 11 runtime | `DOTNET_ROLL_FORWARD=LatestMajor`, set by `run-stryker.sh`     | `dotnet-stryker` ships net10.0 only. With .NET 10 and .NET 11 runtimes installed side by side it runs on .NET 10, and then fails to load what it compiled for net11.0 (`FileNotFoundException: System.Runtime, Version=11.0.0.0`). With the roll-forward set it starts on .NET 11 and tests mutants (4 of 4 mutants killed in the check on the issue).                                                                                                                                                                         |

The env var reaches the tool because `dotnet stryker` starts it through the `dotnet` muxer.
`rollForward: false` in `dotnet-tools.json` is about tool versions and is unrelated. A caller can
still export `DOTNET_ROLL_FORWARD` (for example `Disable`, to see the old failure): the script only
sets it when it is unset.

`language-version` is no longer set in `stryker-config.json`: 5.2.0 ignores it and a real run passes
without it (see "Configuration").

**History of the workarounds.** Kept because the verification log below refers to them. On 5.0.0
the run needed `run-stryker.sh` to copy the restored tool to a temp folder, overwrite
`Microsoft.CodeAnalysis.dll` and `Microsoft.CodeAnalysis.CSharp.dll` with the SDK's Roslyn
(`STRYKER_SDK_ROSLYN=0` switched it off), and `language-version: "Preview"`. That Roslyn overlay
was unsupported by Stryker, and it was removed once 5.2.0 bundled a Roslyn that understands
unions. The checked-in `solution` path was also broken at one point (`backend.slnx` instead of
`../backend.slnx`), so unscoped runs failed at once regardless of the SDK.

**Why the guard exists.** Every one of these failure modes can exit 0, or print a final score
without testing anything. `run-stryker.sh` (used by `task test:mutation:backend`, the
mutation-testing workflow and the `mutation-fix-backend` skill) therefore checks the log, not
just the exit code. See "Running it" above. It was checked against the recorded logs of each failure
above (4.16 discovery abort with exit 0 or 1, the 5.0 rollback crash, the "can not proceed" run
that printed a 0.00 % score, an initial-test-run failure, a missing solution, and a killed run).
All of them fail the guard, and the successful runs pass it. `run-stryker.test.sh` pins the
script's contract with a stub `dotnet` (the roll-forward value, no tool copy, and exit 1 for an
unhandled exception, no final score and a non-zero exit, exit 3 when no mutant is in scope). It proves the script, not
the runtime fix: the real runs under "Verification status" prove that.

**Remaining rough edges:**

- Safe Mode marks a share of the project-wide mutants as `CompileError` (1277 of 4734 on 5.0.0;
  the 5.2.0 log of the `CreateChild` run has 18 `Safe Mode! Stryker will remove all mutations in
<Method>` lines, all in files outside that scope, and 2 `CompileError` mutants in the scope's
  own report). Those mutants are never tested. Most are "use of unassigned local variable"
  (CS0165) around `out`/pattern variables, plus a few CS0161/CS0266. That's a Stryker
  instrumentation limitation, not a test gap, but it means whole methods (e.g.
  `IdempotencyKeyRepository.DeleteExpiredAsync`, `CalendarOccurrenceExpansion.ExpandAsync`)
  currently get no mutation coverage. Look for `Safe Mode! Stryker will remove all mutations in
<Method>` in the log.
- The Razor analyzer warning (`Failed to load analyzer 'Microsoft.CodeAnalysis.Razor.Compiler'
... references a newer version of the compiler`) is gone on 5.2.0: the 2026-12-29 log has no
  Razor or analyzer line.
- A run on 5.2.0 spends about 30 minutes before the first mutant (see "Performance
  characteristics"), so a one-feature run is never quick.
- Running two Stryker or `dotnet build`/`dotnet test` processes against the same checkout at
  once corrupts `bin/`. One run then failed its initial test run with `Could not load file or
assembly 'Microsoft.AspNetCore.Mvc.Testing'`. Run one at a time per checkout.

## Verification status

This environment has Docker available. History:

- 2026-08-22, Stryker.NET 4.16 on an older preview SDK: `CreateChild/**/*.cs`, 18 mutants, 17
  killed / 1 survived (85.00%), 14m25s at `concurrency: 1`.
- 2026-09-09 to 2026-09-30: blocked. 4.16 couldn't discover tests on the preview.7 SDK (see
  above).
- 2026-10-01, Stryker.NET 5.0.0 plus the SDK Roslyn plus `language-version: Preview`, through
  `run-stryker.sh`: scope `Features/Guardians/CreateChild/CreateChild.Validator.cs` with
  `test-case-filter: FullyQualifiedName~CreateChild` (4 tests) at `concurrency: 2`. 3 mutants
  tested: 1 killed, 2 survived (33.33%), 3m11s, guard exit 0. The survivors are the `Statement`
  removals of the `FamilyName` and `Username` rules: no CreateChild test sends a blank family
  name or username. An earlier identical run reported the `Username` one as `Timeout` instead,
  so expect some timing-dependent `Timeout`/`Survived` flips on this suite. The JSON report's
  shape (absolute file keys, `projectRoot`, string ids, `mutatorName` like `"Statement
mutation"`, 1-based `location`, `statusReason`) matches what the skill's `survivors.mjs`
  reads, and its score matched Stryker's.

- 2026-12-29, Stryker.NET 5.2.0 on the GA .NET 11 SDK, through `run-stryker.sh` with the stock
  tool and no `language-version` key (`DOTNET_ROLL_FORWARD=LatestMajor`, with .NET 10 and
  .NET 11 runtimes side by side, no runtime-mismatch warning): scope
  `CreateChild.Validator.cs` with `test-case-filter: FullyQualifiedName~CreateChild` at
  `concurrency: 2`, 4 mutants, 4 killed (100.00 %), 6m40s, guard exit 0. Then the default scope
  as the workflow runs it (`Features/Guardians/CreateChild/**/*.cs`, no test filter): 12 mutants,
  11 killed, 1 survived, 2 no coverage, 0 timeouts (78.57 %), 41.6 minutes, guard exit 0. The
  survivors are the `That username is already in use.` string in the endpoint and two string
  mutants in the handler. `survivors.mjs` reads the 5.2.0 report as is. A third run showed that
  the CLI `--mutate` wins over the config's `mutate` list on 5.2.0.

A full, unscoped run hasn't been executed on 5.0.0 or 5.2.0. It's still multiple hours, so it's
left for CI or an overnight local run.
