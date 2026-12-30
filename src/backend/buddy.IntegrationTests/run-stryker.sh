#!/usr/bin/env bash
# Runs Stryker.NET (the dotnet-stryker local tool, args passed through) and fails loudly when it
# didn't actually test any mutants. See docs/backend/analysis/mutation-testing-strategy.md.
#
# dotnet-stryker 5.2.0 bundles Roslyn 5.12, which compiles this codebase's C# preview features
# (the `union` Result<T>), so the tool runs as shipped: no Roslyn overlay, no tool copy.
#
# Roll-forward: the tool targets .NET 10 while the SDK and test projects are .NET 11. Without
# DOTNET_ROLL_FORWARD the tool loads Microsoft.NETCore.App 10 and mismatches the .NET 11 projects,
# so it defaults to LatestMajor. A value set by the caller (e.g. Major) is kept.
#
# Log guard: Stryker.NET can exit 0 when test discovery found no tests, the initial test run
# failed, or the mutated build failed (it even prints "final mutation score is 0.00 %"), so its
# exit code alone can't be trusted: the log is checked as well.
#
# Instrumented-assembly check (#366): before Stryker starts, mutation/check-instrumented.sh --if-stale runs
# the whole suite once on the instrumented assembly with no mutant active, and a failing check exits 1 here
# (never 3) without starting Stryker. It is skipped when STRYKER_SKIP_INSTRUMENTED_CHECK=1 (batch.mjs sets
# it for its runs, after checking once itself). STRYKER_INSTRUMENTED_CHECK replaces the command (tests).
#
# Usage (from src/backend/buddy.IntegrationTests): ./run-stryker.sh [stryker args...]
# The full log is kept at $STRYKER_LOG (default StrykerOutput/stryker-run.log).
# Test it by hand with: bash run-stryker.test.sh (stub dotnet, no Stryker run, no Docker).
set -uo pipefail

log="${STRYKER_LOG:-StrykerOutput/stryker-run.log}"
mkdir -p "$(dirname "$log")"

# Exit 3 means only this: the run was fine, but no mutant was in scope (e.g. an interface file).
# mutation/batch.mjs records such files as covered. Every other failure exits 1.
fail() { # <message> [exit code]
  echo "" >&2
  echo "ERROR: Stryker.NET did not test any mutants: $1" >&2
  echo "Full log: $log. See docs/backend/analysis/mutation-testing-strategy.md." >&2
  if [[ -n "${GITHUB_ACTIONS:-}" ]]; then echo "::error title=Stryker.NET::$1" >&2; fi
  exit "${2:-1}"
}

if [[ "${STRYKER_SKIP_INSTRUMENTED_CHECK:-}" != "1" ]]; then
  here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  if [[ -n "${STRYKER_INSTRUMENTED_CHECK:-}" ]]; then
    bash -c "$STRYKER_INSTRUMENTED_CHECK"
  else
    bash "$here/mutation/check-instrumented.sh" --if-stale
  fi
  check_status=$?
  if [[ "$check_status" -ne 0 ]]; then
    echo "" >&2
    echo "ERROR: Stryker.NET was not started: the instrumented assembly check failed (exit $check_status), see above." >&2
    exit 1
  fi
fi

export DOTNET_ROLL_FORWARD="${DOTNET_ROLL_FORWARD:-LatestMajor}"
echo "Running dotnet stryker (DOTNET_ROLL_FORWARD=$DOTNET_ROLL_FORWARD)"
dotnet stryker "$@" 2>&1 | tee "$log"
status=${PIPESTATUS[0]}

# Known failure lines: 4.x test discovery, initial test run failure, 5.x compile crash/rollback
# failure ("Failed to restore the project to a buildable state" + FTL), unhandled exceptions.
failures='Test discovery has been aborted|did not report any test|No test result reported|Number of tests found: 0 |failed to mutate your project|initial test ?run (failed|has more than)|Failed to restore the project to a buildable state|can not proceed further|\] FTL\]|FTL\] |Unhandled exception'
if grep -Eiq "$failures" "$log"; then
  fail "$(grep -Eim1 "$failures" "$log" | sed 's/^\[[^]]*\] //' | cut -c1-200)"
fi
[[ "$status" -eq 0 ]] || fail "Stryker exited with status $status"
grep -Eq '\] +0 +total mutants will be tested|^0 +total mutants will be tested' "$log" && fail "no mutants in scope" 3
# A run that tested mutants logs "<N> total mutants will be tested" (N > 0) and a final score.
grep -Eq '\b[1-9][0-9]* +total mutants will be tested' "$log" || fail "no mutants were tested (none in scope, or the run stopped early)"
grep -q 'The final mutation score is' "$log" || fail "no final mutation score in the log"
