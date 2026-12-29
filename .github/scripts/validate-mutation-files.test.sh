#!/usr/bin/env bash
# Drives the real validate-mutation-files.sh under `bash -e` (as GitHub runs it) with EVENT_NAME,
# FILES and temporary GITHUB_ENV / GITHUB_STEP_SUMMARY files. Usage:
#   bash .github/scripts/validate-mutation-files.test.sh
#
# Passing rows assert the exact BACKEND_FILES= line (one line, normalised, deduplicated). Failing
# rows assert exit status 1, an ::error:: line naming the entry, and an empty GITHUB_ENV.
#
# The validator is stricter than scoped-config.mjs on backslashes on purpose: scoped-config.mjs
# turns `\` into `/`, the validator rejects it. It is a fast pre-check, not the authority.
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$here/validate-mutation-files.sh"
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT
cd "$here/../../src/backend/buddy" || exit 2

default='Features/Guardians/CreateChild/**/*.cs'
failures=0
n=0

# pass_case <name> <event> <files> <expected BACKEND_FILES value>
pass_case() {
  local name="$1" event="$2" files="$3" expected="$4" d status
  n=$((n + 1)); d="$root/$n"; mkdir -p "$d"; : > "$d/env"; : > "$d/summary"
  EVENT_NAME="$event" FILES="$files" GITHUB_ENV="$d/env" GITHUB_STEP_SUMMARY="$d/summary" \
    bash -e "$script" > "$d/out" 2>&1
  status=$?
  if [[ "$status" -eq 0 && "$(cat "$d/env")" == "BACKEND_FILES=$expected" ]] &&
    grep -q '^### Validate backend scope$' "$d/summary"; then
    echo "ok   $name"
  else
    echo "FAIL $name: status $status, env: $(cat "$d/env")"; sed 's/^/     /' "$d/out"
    failures=$((failures + 1))
  fi
}

# fail_case <name> <event> <files> <text the ::error:: line must contain>
fail_case() {
  local name="$1" event="$2" files="$3" needle="$4" d status
  n=$((n + 1)); d="$root/$n"; mkdir -p "$d"; : > "$d/env"; : > "$d/summary"
  EVENT_NAME="$event" FILES="$files" GITHUB_ENV="$d/env" GITHUB_STEP_SUMMARY="$d/summary" \
    bash -e "$script" > "$d/out" 2>&1
  status=$?
  if [[ "$status" -eq 1 && ! -s "$d/env" ]] && grep '^::error::' "$d/out" | grep -qF -- "$needle"; then
    echo "ok   $name"
  else
    echo "FAIL $name: status $status, env: $(cat "$d/env")"; sed 's/^/     /' "$d/out"
    failures=$((failures + 1))
  fi
}

d=workflow_dispatch
fail_case 'dispatch empty' $d '' 'backend_files is empty'
fail_case 'dispatch blank' $d '  ' 'backend_files is empty'
fail_case 'dispatch only a comma' $d ',' 'empty after skipping empty'
fail_case 'dispatch ..' $d '../x.cs' '../x.cs'
fail_case 'dispatch absolute' $d '/etc/x.cs' '/etc/x.cs'
fail_case 'dispatch no match' $d 'Features/Nope/**/*.cs' 'Features/Nope/**/*.cs'
fail_case 'dispatch space' $d 'a b.cs' 'a b.cs'
fail_case 'dispatch backslash' $d 'Features\Guardians\X.cs' 'Features\Guardians\X.cs'
pass_case 'dispatch default glob' $d "$default" "$default"
pass_case 'dispatch two entries' $d "$default,Features/Guardians/DeleteChild/*.cs" "$default,Features/Guardians/DeleteChild/*.cs"
pass_case 'schedule empty' schedule '' "$default"
pass_case 'dispatch trailing comma' $d "$default," "$default"
pass_case 'dispatch duplicate' $d "$default, $default" "$default"
fail_case 'dispatch braces' $d 'Features/{A,B}/*.cs' 'braces'
fail_case 'dispatch stray brace' $d 'a,b}' "entry 'a'"
pass_case 'dispatch buddy/ prefix' $d "buddy/$default" "$default"
pass_case 'dispatch full prefix and ./' $d "./src/backend/buddy/$default" "$default"
fail_case 'dispatch not .cs' $d 'Features/Guardians/CreateChild/**' 'must end in .cs'
fail_case 'dispatch leading !' $d "!$default" "!$default"
pass_case 'dispatch carriage return' $d "$default"$'\r' "$default"

echo
if [[ "$failures" -eq 0 ]]; then echo "All $n cases passed"; else echo "$failures of $n cases failed"; exit 1; fi
