#!/usr/bin/env bash
# Tests run-stryker.sh against a stub `dotnet` (no Stryker run). Usage: bash run-stryker.test.sh
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$here/run-stryker.sh"
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT

mkdir -p "$root/bin"
cat > "$root/bin/dotnet" <<'STUB'
#!/usr/bin/env bash
echo "ARGS: $*" > "$STUB_DIR/args"
echo "ROLL_FORWARD: ${DOTNET_ROLL_FORWARD-<unset>}" > "$STUB_DIR/roll"
cat "$STUB_LOG_CONTENT"
exit "${STUB_EXIT:-0}"
STUB
chmod +x "$root/bin/dotnet"

good_log=$'info\n12 total mutants will be tested\nThe final mutation score is 75.00 %\n'
failures=0
n=0

# run_case <name> <log content> <stub exit> <expected exit> [env assignments...]
run_case() {
  local name="$1" content="$2" stub_exit="$3" expected="$4"
  shift 4
  n=$((n + 1))
  local d="$root/case$n"
  mkdir -p "$d/work" "$d/tmp" "$d/runner"
  printf '%s' "$content" > "$d/content"
  local actual
  (
    cd "$d/work" || exit 99
    env -u DOTNET_ROLL_FORWARD STRYKER_SKIP_INSTRUMENTED_CHECK=1 "$@" \
      PATH="$root/bin:$PATH" STUB_DIR="$d" STUB_LOG_CONTENT="$d/content" STUB_EXIT="$stub_exit" \
      STRYKER_LOG="$d/stryker.log" TMPDIR="$d/tmp" RUNNER_TEMP="$d/runner" \
      bash "$script" -f c.json > "$d/out" 2>&1
  )
  actual=$?
  CASE_DIR="$d"
  if [[ "$actual" -ne "$expected" ]]; then
    echo "FAIL: $name: exit $actual, expected $expected"
    failures=$((failures + 1))
  else
    echo "ok:   $name"
  fi
}

check() { # check <name> <condition result>
  if [[ "$2" -ne 0 ]]; then echo "FAIL: $1"; failures=$((failures + 1)); else echo "ok:   $1"; fi
}

run_case "normal log exits 0" "$good_log" 0 0
d="$CASE_DIR"
grep -q '^ARGS: stryker -f c.json$' "$d/args"; check "invoked as 'dotnet stryker ...'" $?
grep -q '^ROLL_FORWARD: LatestMajor$' "$d/roll"; check "unset DOTNET_ROLL_FORWARD becomes LatestMajor" $?
[[ -z "$(find "$d" -name 'buddy-stryker-*' 2>/dev/null)" ]]; check "no buddy-stryker-* directory" $?

run_case "caller DOTNET_ROLL_FORWARD=Major is kept" "$good_log" 0 0 DOTNET_ROLL_FORWARD=Major
grep -q '^ROLL_FORWARD: Major$' "$CASE_DIR/roll"; check "caller value Major arrives unchanged" $?

run_case "Unhandled exception exits 1" $'Unhandled exception. System.Exception: boom\n12 total mutants will be tested\nThe final mutation score is 75.00 %\n' 0 1
run_case "zero mutants exits 3" $'0 total mutants will be tested\nThe final mutation score is 0.00 %\n' 0 3
run_case "zero mutants after a failure exits 1" $'Unhandled exception. boom\n0 total mutants will be tested\n' 0 1
run_case "no final score exits 1" $'12 total mutants will be tested\n' 0 1
run_case "non-zero Stryker exit exits 1 with a passing log" "$good_log" 3 1

# The instrumented-assembly check (#366): STRYKER_INSTRUMENTED_CHECK is a stub command that records its call.
cat > "$root/check-stub.sh" <<'STUB'
#!/usr/bin/env bash
echo "called" >> "$STUB_DIR/check-calls"
echo "$*" >> "$STUB_DIR/check-args"
exit "${STUB_CHECK_EXIT:-0}"
STUB
chmod +x "$root/check-stub.sh"
check_env() { echo "STRYKER_INSTRUMENTED_CHECK=bash $root/check-stub.sh"; }

run_case "check passes: Stryker runs and exits 0" "$good_log" 0 0 STRYKER_SKIP_INSTRUMENTED_CHECK=0 "$(check_env)"
[[ "$(cat "$CASE_DIR/check-calls")" == "called" ]]; check "check passes: the check command ran once before Stryker" $?
run_case "check fails: exits 1" "$good_log" 0 1 STRYKER_SKIP_INSTRUMENTED_CHECK=0 STUB_CHECK_EXIT=1 "$(check_env)"
d="$CASE_DIR"
[[ ! -e "$d/args" ]]; check "check fails: Stryker is not started" $?
grep -q 'Stryker.NET was not started: the instrumented assembly check failed' "$d/out"; check "check fails: says why" $?
run_case "check exits 2 or 3: still exits 1, never 3" "$good_log" 0 1 STRYKER_SKIP_INSTRUMENTED_CHECK=0 STUB_CHECK_EXIT=3 "$(check_env)"
run_case "check exits 2: exits 1" "$good_log" 0 1 STRYKER_SKIP_INSTRUMENTED_CHECK=0 STUB_CHECK_EXIT=2 "$(check_env)"
run_case "skip variable: the check is not run, even a failing one" "$good_log" 0 0 STRYKER_SKIP_INSTRUMENTED_CHECK=1 STUB_CHECK_EXIT=1 "$(check_env)"
[[ ! -e "$CASE_DIR/check-calls" ]]; check "skip variable: the check command is not called" $?
# without the seam run-stryker.sh calls mutation/check-instrumented.sh --if-stale (its own test covers the stamp)
run_case "default command: mutation/check-instrumented.sh" "$good_log" 0 1 STRYKER_SKIP_INSTRUMENTED_CHECK=0 CHECK_BACKEND_ROOT="$root/no-such-backend"
grep -q 'no test project at' "$CASE_DIR/out"; check "default command is the check script (here: refuses a missing project, exit 2 becomes 1)" $?

if [[ "$failures" -ne 0 ]]; then
  echo "$failures check(s) failed" >&2
  exit 1
fi
echo "all checks passed"
