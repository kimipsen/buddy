#!/usr/bin/env bash
# Runs the whole integration suite once against the Stryker-instrumented assembly with NO mutant active,
# and fails when any test fails (#366). Stryker's own initial test run uses the unmodified assembly, so a
# Marten query that Stryker's `IsActive(n) ? mutated : original` switch breaks (an expression tree Marten
# cannot translate) fails nothing there and only shows up later as false "Killed" mutants. The fix for a
# failure is a `// Stryker disable ...` / `// Stryker restore ...` pair around the query (see
# docs/backend/analysis/mutation-testing-strategy.md, "Marten queries"); mutation/check-marten-queries.mjs
# is the static scan for the same thing, this is the dynamic proof.
#
# How (the spike's option 2, "Findings of the instrumented-assembly spike (#366)" in that doc):
#  1. `dotnet stryker` with the repo's default stryker-config.json (mutate `**/*.cs`, coverage-analysis
#     `perTest`, NOT the nightly batches' scoped config with coverage `off`) and a one-test filter is
#     started, and stopped (SIGTERM to its process tree only, never `pkill`) as soon as it logs
#     "mutants created". The instrumented dll (every file, whatever `mutate` says) stays in bin/.
#  2. `dotnet test --no-build` runs the whole suite on it. Takes about 13 minutes.
#  3. Tests that failed are run once more; a second failure fails the check, a pass is reported as
#     FLAKY and does not.
#  4. `dotnet build backend.slnx` puts the original dll back, so bin/ stays buildable.
#
# Usage (from anywhere): mutation/check-instrumented.sh [--if-stale]
#   --if-stale   exit 0 at once when the stamp of the last successful check equals the current one
# Exit: 0 passed (or up to date), 1 failed (failing tests, or the suite did not run), 2 misuse/setup.
#
# Output (in $CHECK_OUTPUT_DIR, default StrykerOutput/ of the test project, which is git-ignored and which
# nothing in the repo deletes between batches):
#   instrumented-check.log             the Stryker, test and re-run output in one file
#   instrumented-check-failures.txt    one fully qualified name per line, the tests that failed twice
#   .instrumented-check-ok             the stamp, written only when the check passed
# Console: `FAILED: <name>` (at most $CHECK_MAX_NAMES, then an "and N more" line), `FLAKY: <name>`,
# `ERROR: ...` and, under GitHub Actions, `::error title=...::...`.
#
# Containers: with INFRA_ENV_FILE set (batch.mjs / the nightly job pass theirs) the suite uses those
# containers; otherwise infra.sh up starts its own set (prefix buddy-instrumented-check-<pid>) and infra.sh down
# removes it on exit. It refuses to run while a Stryker process runs in the same test project directory.
#
# The stamp is a sha1 over the sources and build inputs (lib/instrumented-stamp.mjs; bump CHECK_VERSION
# there when this script changes in a way that makes an earlier "ok" untrustworthy).
#
# Test seams (check-instrumented.test.sh): CHECK_BACKEND_ROOT, CHECK_OUTPUT_DIR, CHECK_INFRA_SCRIPT,
# CHECK_INSTRUMENT_FILTER, CHECK_INSTRUMENT_TIMEOUT (seconds, default 1800), CHECK_POLL_SECONDS (1, may be fractional).
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
backend="$(cd "${CHECK_BACKEND_ROOT:-$here/../..}" && pwd)"
project="$backend/buddy.IntegrationTests"
infra_script="${CHECK_INFRA_SCRIPT:-$here/infra.sh}"
instrument_filter="${CHECK_INSTRUMENT_FILTER:-FullyQualifiedName~buddy.IntegrationTests.Features.Guardians.ListMyGuardians.}"
instrument_timeout="${CHECK_INSTRUMENT_TIMEOUT:-1800}"
poll="${CHECK_POLL_SECONDS:-1}"
max_names="${CHECK_MAX_NAMES:-20}"

die() { echo "check-instrumented.sh: $*" >&2; exit 2; }

if_stale=0
for arg in "$@"; do
  case "$arg" in
    --if-stale) if_stale=1 ;;
    *) die "unknown argument: $arg (usage: check-instrumented.sh [--if-stale])" ;;
  esac
done

[[ -d "$project" ]] || die "no test project at $project"
cd "$project" || exit 2
out="${CHECK_OUTPUT_DIR:-$project/StrykerOutput}"
mkdir -p "$out" || die "cannot create $out"
out="$(cd "$out" && pwd)"
stamp_file="$out/.instrumented-check-ok"
failures_file="$out/instrumented-check-failures.txt"
log="$out/instrumented-check.log"
stryker_log="$out/instrumented-check-stryker.log"
test_log="$out/instrumented-check-tests.log"
rerun_log="$out/instrumented-check-rerun.log"
trx="$out/instrumented-check.trx"

current_stamp="$(node "$here/lib/instrumented-stamp.mjs" --backend-root "$backend")" || die "cannot compute the stamp (is node installed?)"
if [[ "$if_stale" -eq 1 && -f "$stamp_file" && "$(cat "$stamp_file")" == "$current_stamp" ]]; then
  echo "instrumented check: up to date (stamp $current_stamp), not run again"
  exit 0
fi
rm -f "$stamp_file" "$failures_file"

# --- never alongside Stryker -------------------------------------------------------------------------
project_real="$(pwd -P)"
for pid in $(pgrep -f 'Stryker\.CLI|dotnet-stryker|dotnet stryker' 2>/dev/null); do
  [[ "$pid" == "$$" || "$pid" == "$PPID" ]] && continue
  if [[ "$(readlink "/proc/$pid/cwd" 2>/dev/null)" == "$project_real" ]]; then
    die "a Stryker process (pid $pid) runs in $project_real; the check builds the same bin/, wait for it"
  fi
done

# --- cleanup, on every exit --------------------------------------------------------------------------
began=$SECONDS
spid=""
own_infra=0
own_env_file=""
# Unique per run: infra.sh up first removes containers with its prefix, so a check in another worktree
# would otherwise lose its containers halfway.
own_prefix="buddy-instrumented-check-$$"
instrumented=0

cleanup() {
  local status=$?
  if [[ -n "$spid" ]] && kill -0 "$spid" 2>/dev/null; then stop_tree "$spid"; fi
  if [[ "$instrumented" -eq 1 ]]; then
    echo "restoring bin/: dotnet build backend.slnx" >&2
    dotnet build "$backend/backend.slnx" --nologo -v q > "$out/instrumented-check-restore.log" 2>&1 \
      || echo "WARNING: dotnet build backend.slnx failed, bin/ may still hold the instrumented assembly (see $out/instrumented-check-restore.log)" >&2
  fi
  if [[ "$own_infra" -eq 1 ]]; then INFRA_PREFIX="$own_prefix" bash "$infra_script" down --env-file "$own_env_file" >/dev/null 2>&1; fi
  {
    for part in "instrument:$stryker_log" "suite:$test_log" "re-run of failed tests:$rerun_log"; do
      [[ -f "${part#*:}" ]] || continue
      echo "=== ${part%%:*} ==="
      cat "${part#*:}"
    done
  } > "$log" 2>/dev/null
  rm -f "$stryker_log" "$test_log" "$rerun_log"
  echo "instrumented check: wall time $(( (SECONDS - began) / 60 )) min $(( (SECONDS - began) % 60 )) s, log $log" >&2
  return "$status"
}
trap cleanup EXIT

stop_tree() { # <pid>: SIGTERM to the process and its children only (a pkill would stop another worker's run)
  local pid="$1"
  # shellcheck disable=SC2046
  kill -TERM $(pgrep -P "$pid" 2>/dev/null) "$pid" 2>/dev/null
  local waited=0
  while kill -0 "$pid" 2>/dev/null && [[ "$waited" -lt 30 ]]; do sleep 1; waited=$((waited + 1)); done
  kill -KILL "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null
}

# --- error reporting ---------------------------------------------------------------------------------
fail() { # <title> <message>
  echo "" >&2
  echo "ERROR: $2" >&2
  echo "Full log: $log" >&2
  if [[ -n "${GITHUB_ACTIONS:-}" ]]; then echo "::error title=$1::$2" >&2; fi
  exit 1
}
not_run() { fail "Instrumented assembly (suite did not run)" "the instrumented assembly check did not run the suite: $1"; }

# --- containers --------------------------------------------------------------------------------------
if [[ -n "${INFRA_ENV_FILE:-}" ]]; then
  [[ -f "$INFRA_ENV_FILE" ]] || die "INFRA_ENV_FILE=$INFRA_ENV_FILE does not exist"
  env_file="$INFRA_ENV_FILE"
else
  own_env_file="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/buddy-instrumented-check-$$.env"
  own_infra=1
  INFRA_PREFIX="$own_prefix" bash "$infra_script" up --concurrency 1 --env-file "$own_env_file" || not_run "the containers did not start (infra.sh up failed)"
  env_file="$own_env_file"
fi
while IFS= read -r line; do [[ -n "$line" && "$line" != \#* ]] && export "$line"; done < "$env_file"
export STRYKER_SKIP_INSTRUMENTED_CHECK=1

# --- 1. instrument -----------------------------------------------------------------------------------
echo "instrumented check: instrumenting every file (coverage-analysis perTest, the repo default config)"
instrumented=1
DOTNET_ROLL_FORWARD="${DOTNET_ROLL_FORWARD:-LatestMajor}" dotnet stryker --concurrency 1 \
  --test-case-filter "$instrument_filter" -O "$out/instrumented-check-stryker" > "$stryker_log" 2>&1 &
spid=$!
wait_began=$SECONDS
until grep -q 'mutants created' "$stryker_log"; do
  if ! kill -0 "$spid" 2>/dev/null; then
    spid=""
    not_run "Stryker stopped before it created the instrumented assembly: $(tail -n 3 "$stryker_log" | tr '\n' ' ' | cut -c1-300)"
  fi
  if [[ $((SECONDS - wait_began)) -ge "$instrument_timeout" ]]; then
    not_run "Stryker did not create the instrumented assembly within ${instrument_timeout}s"
  fi
  sleep "$poll"
done
stop_tree "$spid"
spid=""

# --- 2. the suite, no mutant active ------------------------------------------------------------------
summary_of() { grep -E '^(Passed|Failed)! +- Failed: ' "$1" | tail -n 1; }
# dotnet test still prints a summary (of the tests that did run) when the test host crashed halfway
aborted() { grep -qiE 'test run was aborted|Test Run Aborted' "$1"; }
number_in() { sed -n "s/.*$2: *\\([0-9][0-9]*\\).*/\\1/p" <<< "$1"; }
failed_names() { sed -n 's/^  Failed \(.*\) \[[^]]*\]$/\1/p' "$1" | LC_ALL=C sort -u; }
run_suite() { # <log> [filter]
  local filter=()
  [[ -n "${2:-}" ]] && filter=(--filter "$2")
  dotnet test buddy.IntegrationTests.csproj --no-build "${filter[@]}" \
    --logger "trx;LogFileName=$trx" --logger "console;verbosity=minimal" > "$1" 2>&1
}

echo "instrumented check: running the whole suite on the instrumented assembly (no mutant active)"
run_suite "$test_log"
test_status=$?
summary="$(summary_of "$test_log")"
[[ -n "$summary" ]] || not_run "no test summary in the output of dotnet test (exit status $test_status); see $test_log's part of the log"
total="$(number_in "$summary" Total)"
nfailed="$(number_in "$summary" Failed)"
[[ "${total:-0}" -gt 0 ]] || not_run "dotnet test found zero tests"
aborted "$test_log" && not_run "the test run was aborted halfway (a crashed test host?): $summary"

if [[ "${nfailed:-0}" -eq 0 ]]; then
  [[ "$test_status" -eq 0 ]] || not_run "dotnet test exited with status $test_status although no test failed (a crashed test host?)"
  echo "$current_stamp" > "$stamp_file"
  echo "instrumented check passed: $summary"
  exit 0
fi

# --- 3. failed tests: once more ----------------------------------------------------------------------
first_failures="$(failed_names "$test_log")"
[[ -n "$first_failures" ]] || fail "Instrumented assembly" "the instrumented assembly fails tests with no mutant active: $nfailed test(s) failed, but their names are not in the log"
filter="$(while IFS= read -r name; do printf 'FullyQualifiedName~%s|' "${name%%(*}"; done <<< "$first_failures")"
filter="${filter%|}"
echo "instrumented check: $nfailed test(s) failed; running them once more"
run_suite "$rerun_log" "$filter"
rerun_status=$?
rerun_summary="$(summary_of "$rerun_log")"
# A theory case's display name can hold random data (GUIDs), so the same failing case has another name on
# the re-run: tests are matched by their name up to the first "(", and a method that fails again in the re-run
# fails the check for every case of it that failed the first time.
declare -A failed_again=()
rerun_failed="$(number_in "$rerun_summary" Failed)"
if [[ -n "$rerun_summary" && "$(number_in "$rerun_summary" Total)" -gt 0 ]] && ! aborted "$rerun_log" \
  && [[ "$rerun_status" -eq 0 || "${rerun_failed:-0}" -gt 0 ]]; then
  while IFS= read -r name; do [[ -n "$name" ]] && failed_again["${name%%(*}"]=1; done < <(failed_names "$rerun_log")
else
  while IFS= read -r name; do failed_again["${name%%(*}"]=1; done <<< "$first_failures" # nothing to prove they passed
fi
hard=""
flaky=""
while IFS= read -r name; do
  if [[ -n "${failed_again["${name%%(*}"]:-}" ]]; then hard+="$name"$'\n'; else flaky+="$name"$'\n'; fi
done <<< "$first_failures"
hard="${hard%$'\n'}"
flaky="${flaky%$'\n'}"

print_names() { # <prefix> <names>
  local shown=0 count
  count="$(grep -c . <<< "$2")"
  while IFS= read -r name; do
    [[ -n "$name" ]] || continue
    if [[ "$shown" -lt "$max_names" ]]; then echo "$1: $name"; fi
    shown=$((shown + 1))
  done <<< "$2"
  if [[ "$count" -gt "$max_names" ]]; then echo "$1: and $((count - max_names)) more"; fi
}

[[ -n "$flaky" ]] && print_names FLAKY "$flaky"
if [[ -z "$hard" ]]; then
  echo "$current_stamp" > "$stamp_file"
  echo "instrumented check passed after re-running the failed tests: $summary"
  exit 0
fi
printf '%s\n' "$hard" > "$failures_file"
print_names FAILED "$hard"
count="$(grep -c . <<< "$hard")"
fail "Instrumented assembly" "the instrumented assembly fails tests with no mutant active: $count test(s) failed twice, first: $(head -n 1 <<< "$hard"). A Marten query in an instrumented file probably needs a Stryker disable/restore comment pair; all names are in $failures_file"
