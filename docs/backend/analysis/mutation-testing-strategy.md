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
  when the `MUTATION_SCOPE` repository variable is `backend`/`both`), not a required PR check.
  The manual backend run and the scheduled backend run both mutate the small default
  (`CreateChild`), about 40 minutes. Don't widen the default: an unscoped run can't finish in one
  job.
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
unhandled exception, zero mutants, no final score and a non-zero exit). It proves the script, not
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
