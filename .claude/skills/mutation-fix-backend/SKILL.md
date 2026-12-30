---
name: mutation-fix-backend
description: Run Stryker.NET (dotnet-stryker) on a few backend source files or one feature slice, triage the surviving and uncovered mutants, strengthen the xunit/Alba integration tests in buddy.IntegrationTests to kill the relevant ones, and re-run on the same files until nothing relevant survives, with a status update every 5 minutes while Stryker runs, then send a push notification with the outcome. Use for "run the backend mutation tests and fix survivors", "kill the surviving mutants in the CreateChild handler", "mutation-test this feature", "harden the backend tests with Stryker". For frontend (StrykerJS) use mutation-fix instead.
---

# Backend Mutation Fix Loop

Goal: take a small set of backend source files (one feature slice, or the files a change touched) through Stryker.NET, then keep tightening the integration tests and re-running Stryker **on that same set** until every relevant survivor is killed. Everything below runs from `src/backend/buddy.IntegrationTests` unless it says otherwise. Background on the setup: `docs/backend/analysis/mutation-testing-strategy.md`.

Arguments (optional, free text): the files or globs to mutate (paths relative to `src/backend/buddy`, e.g. `Features/Guardians/CreateChild/**/*.cs`), `CONCURRENCY=N` (default 2), `MAX_ROUNDS=N` (default 3). If no scope is given, use the backend `.cs` files changed on the current branch (`git diff --name-only master...HEAD -- src/backend/buddy` plus uncommitted ones). If that is empty too, ask which feature to harden. **Never run an unscoped `dotnet stryker` / `task test:mutation:backend`.** That mutates all of `buddy` (14975 mutants created on 5.2.0) and takes hours.

Every mutant re-runs the real integration suite against Postgres/Keycloak/Mailpit via Testcontainers, so **Docker must be running** (`docker info`). Each parallel Stryker session starts its own set of containers. The checked-in config uses `concurrency: 8`, which is too much for the devcontainer, so keep it at 2 unless the user asks for more. Measured cost on 5.2.0 at concurrency 2: the default scope `CreateChild` (12 mutants to test) took about 42 minutes, of which about 17 were the initial run of 3443 tests, about 13 the coverage capture and about 8 the mutants themselves. Expect each round to take 40 minutes or more.

## 0. Preflight

```bash
docker info >/dev/null && echo docker ok
cd src/backend && dotnet tool restore && cd buddy.IntegrationTests   # dotnet-stryker 5.2.0 from src/backend/dotnet-tools.json
```

**Always run Stryker through `./run-stryker.sh`, never `dotnet stryker` directly.** The script starts the tool on the newest installed .NET runtime (`DOTNET_ROLL_FORWARD=LatestMajor`). `dotnet-stryker` ships net10.0 only, so without that it runs on .NET 10 when both runtimes are installed and can't load what it compiles for net11.0. Stryker 5.2.0 bundles a Roslyn that knows the C# `union` `Result<T>`, so nothing has to be swapped into the tool. The script also fails (exit 1, with an `ERROR: Stryker.NET did not test any mutants: ...` line) whenever the log shows that no mutants were actually tested. Stryker itself can exit 0, and even print `The final mutation score is 0.00 %`, after a discovery failure, a failed initial test run or a failed mutated build. The strategy doc's "Running on .NET 11" section has the details. If the script fails, read the quoted line and the log (`StrykerOutput/stryker-run.log`, or `$STRYKER_LOG`). Then stop, report it, and notify (step 6). Don't work around it silently. If the failure is new (not in the strategy doc), say so. A newer `dotnet-stryker` may fix it (`dotnet tool search dotnet-stryker`), but tell the user rather than bumping `dotnet-tools.json` yourself.

## 1. Scope the run and run Stryker

Scope the run with a separate config passed via `-f`, and never edit the checked-in `stryker-config.json`. (Stryker 4.16 ignored `--mutate` on the CLI when the config set `mutate`; on 5.2.0 the CLI flag wins, verified 2026-12-29. The scoped config is still the way, because it also adds the Json reporter.) To run the same scope on GitHub instead, start **Actions → Mutation testing → Run workflow** with `scope` `backend` and the files in `backend_files` (default `Features/Guardians/CreateChild/**/*.cs`). It uses this same `scoped-config.mjs` at concurrency 2. `scoped-config.mjs` also takes `--test-filter <vstest expression>` (sets `test-case-filter`; the nightly batch CLI `mutation/batch.mjs` uses it) and has no output flag, because Stryker 5.2.0 rejects `output-path` in a config file (pass `-O <dir>` to Stryker). `--test-filter` also sets `coverage-analysis: off`, so every mutant is tested against the filtered tests; keep it that way: a filtered run means `off`, and use a filter by default for exact results. Unfiltered runs keep `perTest`, and the results file keeps the `NoCoverage` mutants of a `perTest` run apart as not verified, so check one with an `off` run before writing a test for it. **Marten queries:** Stryker's mutant switch breaks a Marten query it rewrites (the test fails, so the mutant looks killed), which is why every Marten query sits between `// Stryker disable all : <reason>` and `// Stryker restore all`. A new Marten query gets the same pair. Run `node check-marten-queries.mjs` (in `mutation/`, seconds) first, and run `mutation/check-instrumented.sh` (run-stryker.sh runs it for you and skips it while its stamp matches the sources) whenever kill counts look too good. In later rounds of this loop only tests change, which makes the stamp stale but can't break a query: set `STRYKER_SKIP_INSTRUMENTED_CHECK=1` for those, or each round repeats a check of 15 minutes or more. See "Marten queries and Stryker" in `docs/backend/analysis/mutation-testing-strategy.md`. Generate the scoped config into the scratchpad:

```bash
node ../../../.claude/skills/mutation-fix-backend/scoped-config.mjs --out <scratchpad>/stryker-scoped.json --concurrency 2 \
  Features/Guardians/CreateChild/CreateChild.Handler.cs Features/Guardians/CreateChild/CreateChild.Validator.cs
```

The script copies `stryker-config.json`, replaces the `mutate` list with your files or globs (it keeps the `!obj`/`!bin`/generated-file excludes), makes the solution path absolute, and adds the `Json` reporter. The checked-in config only has Progress/Html/cleartext, which produce no machine-readable report. The checked-in config no longer sets `language-version` (5.2.0 ignores it, and runs without it). Then run:

```bash
STRYKER_LOG=<scratchpad>/stryker-round-1.log ./run-stryker.sh -f <scratchpad>/stryker-scoped.json -O StrykerOutput/mutation-fix --skip-version-check > /dev/null 2> <scratchpad>/stryker-round-1.err; echo $? > <scratchpad>/stryker-round-1.log.exit
```

Run it with `run_in_background: true` and a generous timeout (at least 60 minutes for a feature slice). The trailing `echo $? > ….log.exit` tells the status updates when the run is over. Start the status updates (below), then wait for the completion notification. Don't poll the log yourself.

**Status updates every 5 minutes.** Right after starting each round, load the `Monitor` tool if it isn't loaded yet (`ToolSearch` with `select:Monitor`) and start it with `timeout_ms: 1800000`, a description such as `mutation-fix-backend round 1 progress`, and:

```bash
"$(git rev-parse --show-toplevel)/.claude/skills/mutation-fix/progress.sh" <scratchpad>/stryker-round-1.log
```

The script is shared with the frontend `mutation-fix` skill. Every 5 minutes it prints one line with the elapsed time and the latest progress line from the log (the `Testing mutant N / M` progress once mutants are being tested, otherwise the last log line, e.g. the build or initial test run). It adds `WARNING: no log output for Nm, may be hung` once the log hasn't changed for 10 minutes, and it exits with a `finished with exit N` line once the `.exit` file appears. Optional arguments: interval and stall threshold in seconds (defaults `300 600`). The build, the initial test run and the coverage capture (about 30 minutes on 5.2.0) can be quiet, so a single stall warning early in a round isn't unusual.

- Relay each event to the user as one short line of chat text, e.g. `Stryker round 1: testing mutant 13/30 (K 11, S 2), running 9m.` That's the whole reply. Don't start triage or other work from a progress event, don't run `dotnet build`/`dotnet test` because of one (see the shared `bin/` note below), and don't send a push notification for it.
- A Monitor ends after 30 minutes. When it expires and the `.exit` file still doesn't exist, start it again with the same command. Elapsed time counts from the log's creation, so it carries on across re-arms.
- On a `may be hung` warning, check that the run's still alive (`ps -ef | grep -c '[S]tryker.CLI'`, `docker ps` for its Testcontainers, and the end of the log) and tell the user what you found. Don't kill the run unless they ask.

- `-O StrykerOutput/mutation-fix` gives every round the same output folder, so the report is always at `StrykerOutput/mutation-fix/reports/mutation-report.json`, with the HTML report next to it in `mutation-report.html`. `StrykerOutput/` is git-ignored. Each run overwrites the folder, so copy the report after round 1 (`cp StrykerOutput/mutation-fix/reports/mutation-report.json <scratchpad>/round-1.json`). You need it for the before score.
- Check the exit code first. On a non-zero exit, `stryker-round-N.err` says why (no tests discovered, initial test run failed, mutated build failed, crash, or no mutants in scope). Stop, report the error and notify (step 6). Don't try to fix unrelated breakage silently. On exit 0, the end of the log has the Killed/Survived/Timeout counts and the score.
- Don't run another Stryker, `dotnet build` or `dotnet test` in the same checkout while a round is running. They share `bin/`, and the round fails or reports bogus results (e.g. `Could not load file or assembly 'Microsoft.AspNetCore.Mvc.Testing'`).
- Expect a fixed overhead of about 30 minutes per round on 5.2.0, even for one file. Stryker builds the solution, runs the initial tests (about 17 minutes), captures per-test coverage (about 13), and instruments and compiles all ~15000 project mutants before it filters to your scope. Safe Mode drops many of them as `CompileError`. Lines like `Safe Mode! Stryker will remove all mutations in <Method>` are normal. If one names a method in your scope, its mutants are never tested: report that, it's a Stryker limitation and not a test gap.
- Measured on 5.0.0 (2026-10-01): `CreateChild.Validator.cs` (3 mutants) with `test-case-filter: FullyQualifiedName~CreateChild` took 3m11s at concurrency 2. One mutant flipped between `Timeout` and `Survived` across two identical runs.
- Measured on 5.2.0 (2026-12-29): the `CreateChild` glob (12 mutants to test, 0 timeouts, 78.57 %) took 41.6 minutes at concurrency 2 with no test filter. The same validator file with the `FullyQualifiedName~CreateChild` filter (4 mutants, all killed) took 6m40s. A narrower `test-case-filter` is the lever that shortens a round, at the cost of mutants only other tests would kill.
- Other CLI flags, re-verified in `dotnet stryker --help` on 5.2.0 (2026-12-29): `-c|--concurrency`, `-f|--config-file`, `-O|--output`, `-r|--reporter` (Json, Html, ClearText, ClearTextTree, Markdown, …), `-m|--mutate`, `-l|--mutation-level`, `-V|--verbosity`, `-L|--log-to-file`, `-s|--solution`, `-p|--project`, `-tp|--test-project`, `--configuration`, `--target-framework`, `--since[:<committish>]` ("only test changed files", diffs against git), `--with-baseline[:<committish>]` (experimental, needs a dashboard or disk baseline, not set up here), `-b|--break-at`, `--break-on-initial-test-failure`, `--disable-bail`, `--diag`, `--skip-version-check`, `--test-case-filter <expression>` (new since 4.16: the `dotnet test --filter` syntax, like the config's `test-case-filter`), `-t|--test-runner vstest|mtp`. An explicit file list in the scoped config is the verified way to scope. `--since:master` is an alternative for "everything changed on this branch", but it hasn't been verified here.

## 2. List the survivors

```bash
node ../../../.claude/skills/mutation-fix-backend/survivors.mjs Features/Guardians/CreateChild/CreateChild.Handler.cs ...
```

It reads `StrykerOutput/mutation-fix/reports/mutation-report.json`, or the newest `StrykerOutput/*/reports/mutation-report.json`. Use `--report <path>` to read another one, such as a saved round. Per file it prints the score and each `Survived` / `NoCoverage` mutant as `L<line> <mutator display name> #<id> (disable as: <Mutator>)`, with the original (`-`) and replacement (`+`) code, plus counts of `Ignored` and `CompileError` mutants. Stryker.NET keys files by absolute path, and the script matches the paths you pass by suffix, so `Features/...`, `buddy/Features/...` and absolute paths all work. Stryker 5 lists every project file in the report. The script skips files that weren't mutated in this run (no mutants, or only ones `Removed by mutate filter`), so an out-of-scope file shows as "not in report". Exit code 1 means there are findings. `NoCoverage` lines from a `perTest` run are not verified (see step 1), so a run with `--test-filter` (coverage analysis `off`) is the one whose `NoCoverage` list is exact. Many kills in code that reads or writes through Marten, with no survivors, are suspect: see the Marten note in step 1. Add `--json` for structured output. If the total is 0, go to step 5.

## 3. Triage, then fix

Before deciding, read the source file and the tests that exercise it. Tests live in `buddy.IntegrationTests/Features/<Domain>/<UseCase>/*Tests.cs` and mirror `buddy/Features/<Domain>/<UseCase>/`. They share `BuddyApiFixture` (one Postgres/Keycloak/Mailpit trio per test process) and per-domain helpers (`<Domain>TestHelpers.cs`, `<Domain>TestDtos.cs`). The `claude-backend` skill covers the slice layout (command, handler, endpoint, validator) and test conventions. Load it if you need them. Classify each finding:

**Relevant: kill it with a test.** The mutation changes observable behaviour: a validation rule or its limit, an authorization check, a Result → HTTP status mapping, a response body field, an appended domain event or its payload, a comparison boundary, a branch in a handler, a LINQ filter or ordering in a read model or projection. Most findings belong here. `NoCoverage` means no test runs that code at all. That holds for a run with coverage analysis `off`; with `perTest` it is not verified. That usually points to a missing test for an endpoint path or error branch.

**Equivalent: suppress with a reason.** Use this only when no test could ever tell the difference. Examples: a `Statement` removal of a call whose effect is immediately overwritten, a `<` vs `<=` where the equal case can't occur, a `NullCoalescing` mutation on a value that's never null by type. Stryker.NET's comment syntax is a `//` comment placed on the line directly above the statement:

```csharp
// Stryker disable once Equality,Boolean : <why it's equivalent>
```

`once` limits it to the next statement/syntax node. Without `once`, it applies until a matching `// Stryker restore <Mutator>` (or `restore all`). The mutator list takes the names printed as `disable as:`, comma-separated, or `all`. A `:` and a reason are required by house rule here, even though Stryker treats the reason as optional. Suppressed mutants show up as `Ignored` in the next report. Check that they did: a misspelled mutator name or a misplaced comment is silently ignored, and the mutant stays `Survived`. Only suppress when you can state concretely why the mutant is equivalent. "Hard to test" is not a reason, and unreachable code is dead code, not an equivalent mutant (see below). Logger calls and `ToString` are already excluded by `ignore-methods` in the config.

**Not worth killing: leave it and report it.** These are mutants where a test would only pin incidental detail: log or exception message text nobody reads, OpenAPI metadata (`.WithSummary(...)`, `.WithTags(...)`, `.WithName(...)` strings), DI or registration boilerplate where a test would only restate the config. Don't suppress them. List them in the final report so the user can decide. When unsure between "relevant" and "not worth it", treat the mutant as relevant.

Fixing rules:

- **Change tests, not production code.** Add or tighten assertions in the existing test class, in its style (the fixture, the domain helpers, Alba scenarios). Assert on the precise value the mutant changes: the exact status code, the exact field in the response body or in the persisted/projected state, the exact validation boundary (e.g. a 200-character name passes and a 201-character name fails), the exact event appended. "Returns 2xx" or "is not null" isn't enough.
- For `Equality` / `Conditional` survivors, test the boundary from both sides. For `Logical` / `Boolean`, test both branches. For `String` survivors that matter, assert the exact string. For `Block` / `Statement` / `NoCoverage`, add a test that actually goes down that path (the error branch, the "already exists" branch, the other role).
- **Dead or unreachable production code: delete it** rather than suppressing its mutants. This is the only production change allowed without asking. Keep the deletion minimal and behaviour-preserving, rebuild, run the affected tests, and list each deletion in the report. A `// Stryker disable` is never the answer for dead code.
- If a survivor reveals a real bug, don't paper over it. Note it for the user and ask before changing production code.
- Each new test must make sense on its own. Don't write a test whose only purpose is to name the mutant.

After editing, run just the affected tests to confirm they pass (Docker required):

```bash
dotnet test --filter "FullyQualifiedName~CreateChild"
```

Fix any failing test before you move on. Then run the whole suite once (`dotnet test` here, or `task test:backend` from the repo root), because Stryker's initial run uses all of it.

## 4. Re-run Stryker on the same files

Regenerate the scoped config with only the files that still have relevant survivors. Then run step 1's `./run-stryker.sh -f ... -O StrykerOutput/mutation-fix` command again in the background, with `STRYKER_LOG` set to `stryker-round-N.log` and the exit code written to `stryker-round-N.log.exit`, and start the 5-minute status updates on that log. Stryker.NET has no incremental cache in this setup (the baseline is disabled), so each run retests every mutant in scope. That is why the scope should shrink each round. Then go back to step 2 with the same file list. A file you dropped from scope will show as "not in report", which is expected. Take its final numbers from the round where it was last run.

Stop looping when any of these is true:

- no relevant survivors remain (only suppressed equivalent mutants or reported "not worth it" ones);
- a round killed nothing new, which means you're stuck. Report what's left and why instead of retrying the same approach;
- `MAX_ROUNDS` (default 3) re-runs have been done.

## 5. Report

Finish with a short summary:

- the files in scope, with mutation score before → after (round 1 vs the last round each file was in);
- how many survivors were killed, and which test files were changed;
- every `// Stryker disable` added, with its reason, and confirmation that each one now shows as `Ignored`;
- any dead code deleted;
- anything left unfixed (not worth it, or stuck), with the reason, and any possible bugs found;
- total wall-clock time of the Stryker rounds, so the next run can be sized.

Don't commit unless the user asks. Nothing in `StrykerOutput/` is committed. The HTML report for a closer look is `StrykerOutput/mutation-fix/reports/mutation-report.html`.

## 6. Notify

A cycle takes long enough that the user has usually walked away, so end every cycle with one notification. Load the `PushNotification` tool first if it isn't loaded yet (`ToolSearch` with `select:PushNotification`). Send it after the step 5 report, with `status: "proactive"`. Keep it to one line, under 200 characters, no markdown, and lead with the outcome:

- finished: `mutation-fix-backend done: CreateChild 85.0%→100%, 3 killed, 1 left (not worth it). Tests changed, uncommitted.`
- stuck or hit `MAX_ROUNDS`: `mutation-fix-backend stuck: 2 survivors left in CreateChild.Handler.cs after 3 rounds, needs your call.`
- blocked: `mutation-fix-backend blocked: run-stryker.sh says no mutants tested (Failed to restore the project to a buildable state). Nothing run.`

Also notify, in the same format, whenever the loop stops early and needs the user: Docker isn't running, Stryker fails before it tests mutants (`run-stryker.sh` exits non-zero), or a survivor points to a real bug and needs their go-ahead before production code changes.

Send only one notification per cycle, plus these early stops. Don't notify after the individual Stryker runs in steps 1 and 4, or for the 5-minute status updates (those are chat lines only). If the tool says the notification wasn't sent (for example because the user is at the terminal), that's fine. Don't retry.
