#!/usr/bin/env bash
# Tests check-instrumented.sh. Usage: bash check-instrumented.test.sh
#
# WHAT IS REAL: the check script itself, the stamp helper (lib/instrumented-stamp.mjs) on a temp source
# tree, the console output of `dotnet test` that the script parses (fixtures/instrumented-check-*-sample.txt
# are the real output of the #366 spike: the whole passing run, and the first 62 plus the last 3 lines of a
# run with 638 failures), the process handling (a stubbed Stryker that never ends is stopped, a Stryker
# in the project directory blocks the check).
# WHAT IS STUBBED: `dotnet` (stryker, test, build) and infra.sh, so nothing is built, instrumented or
# started and no Docker is needed. A green run says the script's logic is right; it does not say that
# Stryker's log or dotnet test still look like the samples (the next real run, R4.1 in the PR, does).
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$here/check-instrumented.sh"
pass_sample="$here/fixtures/instrumented-check-pass-sample.txt"
fail_sample="$here/fixtures/instrumented-check-failure-sample.txt"
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT

mkdir -p "$root/bin"
cat > "$root/bin/dotnet" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$STUB_DIR/calls"
case "$1" in
  stryker)
    echo "ENV: skip=${STRYKER_SKIP_INSTRUMENTED_CHECK-} roll=${DOTNET_ROLL_FORWARD-} postgres=${BUDDY_TEST_INFRA_POSTGRES-}" >> "$STUB_DIR/stryker-env"
    cat "$STUB_DIR/stryker.out"
    [[ -f "$STUB_DIR/stryker.exit" ]] && exit "$(cat "$STUB_DIR/stryker.exit")"
    echo "$$" > "$STUB_DIR/stryker.pid"
    exec sleep 300
    ;;
  test)
    echo "ENV: postgres=${BUDDY_TEST_INFRA_POSTGRES-}" >> "$STUB_DIR/test-env"
    if [[ "$*" == *"--filter"* ]]; then
      echo "$*" | sed 's/.*--filter \(.*\) --logger.*/\1/' >> "$STUB_DIR/filters"
      cat "$STUB_DIR/rerun.out"; exit "$(cat "$STUB_DIR/rerun.exit" 2>/dev/null || echo 0)"
    fi
    cat "$STUB_DIR/test.out"; exit "$(cat "$STUB_DIR/test.exit" 2>/dev/null || echo 0)"
    ;;
  build) exit "$(cat "$STUB_DIR/build.exit" 2>/dev/null || echo 0)" ;;
esac
STUB
cat > "$root/infra.sh" <<'STUB'
#!/usr/bin/env bash
echo "$1 prefix=${INFRA_PREFIX-} $*" >> "$STUB_DIR/infra-calls"
if [[ "$1" == up ]]; then
  env_file="${@: -1}"
  echo "BUDDY_TEST_INFRA_POSTGRES=Host=own;Port=1" > "$env_file"
fi
exit "$(cat "$STUB_DIR/infra.exit" 2>/dev/null || echo 0)"
STUB
chmod +x "$root/bin/dotnet" "$root/infra.sh"

failures=0
n=0
ok() { echo "ok:   $1"; }
bad() { echo "FAIL: $1"; failures=$((failures + 1)); }
check() { if [[ "$2" -eq 0 ]]; then ok "$1"; else bad "$1"; fi; }

# A fresh backend tree and stub directory per case. Sets: d (case dir), b (backend root), out, and
# the stub output files with defaults (a passing run).
new_case() {
  n=$((n + 1))
  d="$root/case$n"
  b="$d/repo/src/backend"
  out="$d/out"
  mkdir -p "$d/stub" "$b/buddy" "$b/buddy.IntegrationTests" "$d/tmp"
  echo 'class A {}' > "$b/buddy/A.cs"
  echo '<Project/>' > "$b/buddy/buddy.csproj"
  echo 'class T {}' > "$b/buddy.IntegrationTests/T.cs"
  echo '<Project/>' > "$b/buddy.IntegrationTests/buddy.IntegrationTests.csproj"
  echo '<Project/>' > "$b/Directory.Packages.props"
  echo '{}' > "$d/repo/global.json"
  echo '14975 mutants created' > "$d/stub/stryker.out"
  cp "$pass_sample" "$d/stub/test.out"
  : > "$d/stub/rerun.out"
}

# run_check <args...>: runs the script on the case; sets status and text (stdout and stderr). Extra
# environment goes in the EXTRA array.
EXTRA=()
run_check() {
  text="$(
    cd "$d" || exit 99
    env -u INFRA_ENV_FILE -u GITHUB_ACTIONS "${EXTRA[@]}" \
      PATH="$root/bin:$PATH" STUB_DIR="$d/stub" CHECK_BACKEND_ROOT="$b" CHECK_OUTPUT_DIR="$out" \
      CHECK_INFRA_SCRIPT="$root/infra.sh" CHECK_POLL_SECONDS=0.1 TMPDIR="$d/tmp" RUNNER_TEMP="$d/tmp" \
      bash "$script" "$@" 2>&1
  )"
  status=$?
}
has() { grep -Fq -- "$1" <<< "$text"; }
calls() { cat "$d/stub/calls" 2>/dev/null; }

# ---------------------------------------------------------------------------------------------------
new_case; EXTRA=()
run_check
[[ "$status" -eq 0 ]]; check "a passing run exits 0" $?
has "instrumented check passed: Passed!  - Failed:     0, Passed:  3496"; check "it prints the summary line" $?
[[ -f "$out/.instrumented-check-ok" ]]; check "it writes the stamp" $?
[[ "$(cat "$out/.instrumented-check-ok")" == "$(node "$here/lib/instrumented-stamp.mjs" --backend-root "$b")" ]]; check "the stamp is the helper's sha1" $?
grep -q '^stryker --concurrency 1 --test-case-filter FullyQualifiedName~buddy.IntegrationTests.Features.Guardians.ListMyGuardians. -O ' "$d/stub/calls"; check "Stryker runs with the default config, a one-test filter and no --config-file" $?
! calls | grep -q -e ' -f ' -e '--config-file'; check "no scoped config is passed" $?
grep -q '^test buddy.IntegrationTests.csproj --no-build --logger trx;LogFileName=.*instrumented-check.trx --logger console;verbosity=minimal$' "$d/stub/calls"; check "the suite runs with --no-build and the trx and console loggers" $?
grep -q '^build .*backend.slnx' "$d/stub/calls"; check "bin/ is restored with dotnet build backend.slnx" $?
grep -q 'skip=1 roll=LatestMajor' "$d/stub/stryker-env"; check "Stryker gets DOTNET_ROLL_FORWARD=LatestMajor and the skip variable" $?
grep -q 'postgres=Host=own' "$d/stub/test-env"; check "the suite uses the containers the script started" $?
[[ "$(sed -n 1p "$d/stub/infra-calls")" == up\ prefix=buddy-instrumented-check* && "$(sed -n 2p "$d/stub/infra-calls")" == down\ prefix=buddy-instrumented-check* ]]; check "infra.sh up, then down on exit, with its own prefix" $?
[[ "$(grep -oE 'prefix=buddy-instrumented-check-[0-9]+' "$d/stub/infra-calls" | sort -u | wc -l)" -eq 1 ]]; check "the prefix is unique per run, and the same for up and down" $?
! kill -0 "$(cat "$d/stub/stryker.pid")" 2>/dev/null; check "the Stryker process was stopped" $?
grep -q '=== instrument ===' "$out/instrumented-check.log" && grep -q '=== suite ===' "$out/instrumented-check.log"; check "instrumented-check.log holds the stages" $?
has "wall time"; check "it reports its wall time" $?

# --if-stale
: > "$d/stub/calls"
run_check --if-stale
[[ "$status" -eq 0 && -z "$(calls)" ]] && has "up to date"; check "--if-stale with a matching stamp exits 0 at once and runs nothing" $?
echo '<Project Sdk="Microsoft.NET.Sdk"/>' > "$b/buddy.IntegrationTests/buddy.IntegrationTests.csproj"
run_check --if-stale
grep -q '^stryker' "$d/stub/calls"; check "a changed .csproj runs the check again" $?
run_check --if-stale; : > "$d/stub/calls"
run_check --if-stale
[[ -z "$(calls)" ]]; check "...and the new stamp is up to date again" $?
echo '<Project>changed</Project>' > "$b/Directory.Packages.props"
run_check --if-stale
grep -q '^stryker' "$d/stub/calls"; check "a changed Directory.Packages.props runs the check again" $?
echo 'class A { int x; }' > "$b/buddy/A.cs"; : > "$d/stub/calls"
run_check --if-stale
grep -q '^stryker' "$d/stub/calls"; check "a changed source file runs the check again" $?
: > "$d/stub/calls"
run_check
grep -q '^stryker' "$d/stub/calls"; check "without --if-stale it always runs" $?

# ---------------------------------------------------------------------------------------------------
# failing tests (the real failure sample): they fail again on the re-run
new_case; EXTRA=()
cp "$fail_sample" "$d/stub/test.out"; echo 1 > "$d/stub/test.exit"
cp "$fail_sample" "$d/stub/rerun.out"; echo 1 > "$d/stub/rerun.exit"
run_check
[[ "$status" -eq 1 ]]; check "failing tests exit 1" $?
has "FAILED: buddy.IntegrationTests.Common.FeatureFlags.FeatureFlagsTests.The_anonymous_routes_of_disabled_features_answer_404"; check "it prints FAILED: <fully qualified name>" $?
[[ "$(grep -c '^FAILED: ' <<< "$text")" -eq 3 ]]; check "one FAILED line per test that failed twice" $?
has "ERROR: the instrumented assembly fails tests with no mutant active: 3 test(s) failed twice"; check "the error says what failed" $?
! has "::error"; check "no GitHub annotation outside GitHub Actions" $?
[[ ! -f "$out/.instrumented-check-ok" ]]; check "no stamp after a failure" $?
[[ "$(wc -l < "$out/instrumented-check-failures.txt")" -eq 3 ]] && grep -q '^buddy.IntegrationTests.Common.FeatureFlags.FeatureFlagsTests.Flash_cards_are_on_by_default$\|^buddy.IntegrationTests.Common.FeatureFlags.FeatureFlagsTests.A_disabled_features_data_is_still_in_the_personal_data_export$' "$out/instrumented-check-failures.txt"; check "the failures file has one name per line" $?
[[ "$(wc -l < "$d/stub/filters")" -eq 1 ]] && grep -q 'FullyQualifiedName~buddy.IntegrationTests.Common.FeatureFlags.FeatureFlagsTests.A_disabled_features_data_is_still_in_the_personal_data_export|' "$d/stub/filters"; check "the failed tests are run once more, by name" $?
grep -q '^build ' "$d/stub/calls"; check "bin/ is restored after a failure too" $?
[[ "$(sed -n 2p "$d/stub/infra-calls")" == down* ]]; check "the containers are removed after a failure" $?

# the cap and the GitHub annotation
EXTRA=(CHECK_MAX_NAMES=1 GITHUB_ACTIONS=true)
run_check
[[ "$(grep -c '^FAILED: buddy' <<< "$text")" -eq 1 ]] && has "FAILED: and 2 more"; check "the list is capped with an 'and N more' line" $?
has "::error title=Instrumented assembly::the instrumented assembly fails tests with no mutant active"; check "under GitHub Actions it also prints ::error title=Instrumented assembly::" $?
EXTRA=()

# a failure that passes on the re-run is flaky and does not fail the check
new_case; EXTRA=()
cp "$fail_sample" "$d/stub/test.out"; echo 1 > "$d/stub/test.exit"
cp "$pass_sample" "$d/stub/rerun.out"
run_check
[[ "$status" -eq 0 ]]; check "failures that pass on the re-run exit 0" $?
[[ "$(grep -c '^FLAKY: buddy' <<< "$text")" -eq 3 ]]; check "each one is printed as FLAKY: <name>" $?
[[ -f "$out/.instrumented-check-ok" ]]; check "the stamp is written for a flaky run" $?
! has "FAILED:"; check "no FAILED line" $?

# one of the three fails again: mixed
grep -v 'A_disabled_features_data_is_still\|The_anonymous_routes' "$fail_sample" | sed 's/^Failed!  - Failed:   638/Failed!  - Failed:   1/' > "$d/stub/rerun.out"
echo 1 > "$d/stub/rerun.exit"
run_check
[[ "$status" -eq 1 && "$(grep -c '^FAILED: buddy' <<< "$text")" -eq 1 && "$(grep -c '^FLAKY: buddy' <<< "$text")" -eq 2 ]]; check "one failing again, two flaky: exit 1 with one FAILED and two FLAKY" $?
has "1 test(s) failed twice"; check "the count is of the tests that failed twice" $?

# a theory case has random data in its name: it is matched by the name up to the "("
new_case; EXTRA=()
sed 's/^  Failed \(.*A_disabled_features_data_is_still_in_the_personal_data_export\) \[/  Failed \1(id: 11111111-aaaa) [/' "$fail_sample" > "$d/stub/test.out"; echo 1 > "$d/stub/test.exit"
sed 's/^  Failed \(.*A_disabled_features_data_is_still_in_the_personal_data_export\) \[/  Failed \1(id: 22222222-bbbb) [/' "$fail_sample" > "$d/stub/rerun.out"; echo 1 > "$d/stub/rerun.exit"
run_check
[[ "$status" -eq 1 && "$(grep -c '^FAILED: buddy' <<< "$text")" -eq 3 ]] && has "FAILED: buddy.IntegrationTests.Common.FeatureFlags.FeatureFlagsTests.A_disabled_features_data_is_still_in_the_personal_data_export(id: 11111111-aaaa)"; check "a theory case that fails again under another random name is still a failure" $?
! has "FLAKY:"; check "...and is not reported as FLAKY" $?
grep -q 'A_disabled_features_data_is_still_in_the_personal_data_export|' "$d/stub/filters"; check "the re-run filter uses the name without its arguments" $?
grep -v 'A_disabled_features_data_is_still_in_the_personal_data_export' "$fail_sample" | sed 's/^Failed!  - Failed:   638/Failed!  - Failed:   2/' > "$d/stub/rerun.out"
run_check
[[ "$status" -eq 1 && "$(grep -c '^FAILED: buddy' <<< "$text")" -eq 2 && "$(grep -c '^FLAKY: buddy.*A_disabled.*(id: 11111111-aaaa)' <<< "$text")" -eq 1 ]]; check "a theory case whose method passes on the re-run is FLAKY" $?

# a crashed test host still prints a summary of the tests that did run
abort_line='The active test run was aborted. Reason: Test host process crashed'
new_case; EXTRA=()
{ cat "$fail_sample"; echo "$abort_line"; } > "$d/stub/test.out"; echo 1 > "$d/stub/test.exit"
cp "$pass_sample" "$d/stub/rerun.out"
run_check
[[ "$status" -eq 1 ]] && has "the test run was aborted halfway"; check "an aborted run is not a pass, even if its failures would pass on a re-run" $?
[[ ! -f "$out/.instrumented-check-ok" ]]; check "...and writes no stamp" $?

new_case; EXTRA=()
cp "$fail_sample" "$d/stub/test.out"; echo 1 > "$d/stub/test.exit"
{ cat "$pass_sample"; echo "$abort_line"; } > "$d/stub/rerun.out"; echo 1 > "$d/stub/rerun.exit"
run_check
[[ "$status" -eq 1 && "$(grep -c '^FAILED: buddy' <<< "$text")" -eq 3 ]]; check "an aborted re-run does not turn failures into flaky" $?

# a re-run that finds nothing proves nothing: the first failures stand
new_case; EXTRA=()
cp "$fail_sample" "$d/stub/test.out"; echo 1 > "$d/stub/test.exit"
echo "No test matches the given testcase filter" > "$d/stub/rerun.out"
run_check
[[ "$status" -eq 1 && "$(grep -c '^FAILED: buddy' <<< "$text")" -eq 3 ]]; check "a re-run without a summary does not turn failures into flaky" $?

# ---------------------------------------------------------------------------------------------------
# the suite did not run: a separate message and title
new_case; EXTRA=(GITHUB_ACTIONS=true)
printf 'Test run for x.dll\nPassed!  - Failed:     0, Passed:     0, Skipped:     0, Total:     0, Duration: 1 s - buddy.IntegrationTests.dll (net11.0)\n' > "$d/stub/test.out"
run_check
[[ "$status" -eq 1 ]]; check "zero tests exit 1" $?
has "ERROR: the instrumented assembly check did not run the suite: dotnet test found zero tests"; check "zero tests: its own message" $?
has "::error title=Instrumented assembly (suite did not run)::"; check "zero tests: its own error title" $?
! has "fails tests with no mutant active"; check "zero tests: not the failing-tests message" $?
[[ ! -f "$out/.instrumented-check-ok" ]]; check "zero tests: no stamp" $?

new_case; EXTRA=()
echo "The test source file buddy.IntegrationTests.dll was not found" > "$d/stub/test.out"; echo 1 > "$d/stub/test.exit"
run_check
[[ "$status" -eq 1 ]] && has "did not run the suite: no test summary in the output of dotnet test (exit status 1)"; check "no summary at all: the suite did not run" $?

new_case; EXTRA=()
echo "Stryker could not start" > "$d/stub/stryker.out"; echo 1 > "$d/stub/stryker.exit"
run_check
[[ "$status" -eq 1 ]] && has "did not run the suite: Stryker stopped before it created the instrumented assembly: Stryker could not start"; check "Stryker stopping early: the suite did not run" $?
! calls | grep -q '^test '; check "...and dotnet test is not started" $?
grep -q '^build ' "$d/stub/calls"; check "...but bin/ is still restored" $?

new_case; EXTRA=(CHECK_INSTRUMENT_TIMEOUT=1)
echo "starting" > "$d/stub/stryker.out"
run_check
[[ "$status" -eq 1 ]] && has "did not create the instrumented assembly within 1s"; check "a Stryker that never creates mutants times out" $?
! kill -0 "$(cat "$d/stub/stryker.pid")" 2>/dev/null; check "...and is stopped" $?

new_case; EXTRA=()
echo 1 > "$d/stub/test.exit"
run_check
[[ "$status" -eq 1 ]] && has "exited with status 1 although no test failed"; check "a failing test host without failed tests is not a pass" $?

new_case; EXTRA=()
echo 1 > "$d/stub/infra.exit"
run_check
[[ "$status" -eq 1 ]] && has "the containers did not start"; check "containers that do not start: the suite did not run" $?
! calls | grep -q '^stryker'; check "...and Stryker is not started" $?

# ---------------------------------------------------------------------------------------------------
# the caller's containers
new_case; EXTRA=()
printf 'BUDDY_TEST_INFRA_POSTGRES=Host=caller;Port=2\n' > "$d/caller.env"
EXTRA=(INFRA_ENV_FILE="$d/caller.env")
env_run() { # INFRA_ENV_FILE is unset by run_check, so call the script directly
  text="$(
    cd "$d" || exit 99
    env "${EXTRA[@]}" PATH="$root/bin:$PATH" STUB_DIR="$d/stub" CHECK_BACKEND_ROOT="$b" CHECK_OUTPUT_DIR="$out" \
      CHECK_INFRA_SCRIPT="$root/infra.sh" CHECK_POLL_SECONDS=0.1 TMPDIR="$d/tmp" bash "$script" "$@" 2>&1
  )"
  status=$?
}
env_run
[[ "$status" -eq 0 ]]; check "with INFRA_ENV_FILE a passing run exits 0" $?
[[ ! -f "$d/stub/infra-calls" ]]; check "INFRA_ENV_FILE: infra.sh is not called, neither up nor down" $?
grep -q 'postgres=Host=caller' "$d/stub/test-env" && grep -q 'postgres=Host=caller' "$d/stub/stryker-env"; check "INFRA_ENV_FILE: Stryker and the suite use the caller's containers" $?
[[ -f "$d/caller.env" ]]; check "INFRA_ENV_FILE: the caller's file is left alone" $?
EXTRA=(INFRA_ENV_FILE="$d/missing.env")
env_run
[[ "$status" -eq 2 ]] && has "does not exist"; check "a missing INFRA_ENV_FILE exits 2" $?

# ---------------------------------------------------------------------------------------------------
# never alongside Stryker in the same project directory
new_case; EXTRA=()
( cd "$b/buddy.IntegrationTests" && exec -a "dotnet stryker --concurrency 2" sleep 60 ) &
other=$!
sleep 0.3
run_check
kill "$other" 2>/dev/null; wait "$other" 2>/dev/null
[[ "$status" -eq 2 ]] && has "a Stryker process (pid $other) runs in"; check "it refuses to run while Stryker runs in the project directory" $?
[[ -z "$(calls)" ]]; check "...and starts nothing" $?

# usage
new_case; EXTRA=()
run_check --bogus
[[ "$status" -eq 2 ]] && has "unknown argument: --bogus"; check "an unknown argument exits 2" $?

if [[ "$failures" -ne 0 ]]; then
  echo "$failures check(s) failed" >&2
  exit 1
fi
echo "all checks passed"
