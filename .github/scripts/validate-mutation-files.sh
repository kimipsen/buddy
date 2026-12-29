#!/usr/bin/env bash
# Validates the `backend_files` input of the mutation-testing workflow before the slow Stryker.NET
# build starts, and exports the cleaned list as BACKEND_FILES.
#
# Run it from src/backend/buddy (the glob root), with:
#   EVENT_NAME  github.event_name
#   FILES       inputs.backend_files, comma-separated globs relative to src/backend/buddy
#   GITHUB_ENV, GITHUB_STEP_SUMMARY  the usual GitHub Actions files
#
# Rules: `schedule` (or an empty value on any event except workflow_dispatch) means the default
# scope. A blank dispatch value fails. Entries are comma-split, trimmed of whitespace and \r,
# stripped of a leading ./, buddy/ or src/backend/buddy/ (as scoped-config.mjs does), deduplicated,
# and must be plain globs (A-Za-z0-9_./*-, no braces, no .., no leading / or !) ending in .cs
# that match at least one file. Only when every entry passed is one BACKEND_FILES= line written.
# This is a fast pre-check; run-stryker.sh's log guard stays the backstop.
#
# Test it by hand with: bash .github/scripts/validate-mutation-files.test.sh
set -euo pipefail

default_files='Features/Guardians/CreateChild/**/*.cs'
event="${EVENT_NAME:-}"
raw="${FILES-}"
env_file="${GITHUB_ENV:-/dev/null}"
summary_file="${GITHUB_STEP_SUMMARY:-/dev/null}"

# Workflow commands are read line by line; keep a hostile value from breaking out of the line.
escape() {
  local s="$1"
  s="${s//'%'/'%25'}"
  s="${s//$'\r'/'%0D'}"
  s="${s//$'\n'/'%0A'}"
  printf '%s' "$s"
}

fail() {
  echo "::error::$(escape "$1")"
  exit 1
}

blank=0
[[ "$raw" =~ ^[[:space:]]*$ ]] && blank=1

if [[ "$event" == "schedule" ]]; then
  raw="$default_files"
elif [[ "$blank" -eq 1 ]]; then
  if [[ "$event" == "workflow_dispatch" ]]; then
    fail "backend_files is empty. Give comma-separated globs relative to src/backend/buddy, for example $default_files"
  fi
  raw="$default_files"
fi

shopt -s globstar nullglob

entries=()
counts=()
IFS=',' read -r -d '' -a segments < <(printf '%s\0' "$raw") || true
for segment in "${segments[@]}"; do
  entry="${segment#"${segment%%[![:space:]]*}"}"
  entry="${entry%"${entry##*[![:space:]]}"}"
  [[ -n "$entry" ]] || continue

  # Same normalisation as scoped-config.mjs.
  entry="${entry#./}"
  if [[ "$entry" == src/backend/buddy/* ]]; then
    entry="${entry#src/backend/buddy/}"
  elif [[ "$entry" == buddy/* ]]; then
    entry="${entry#buddy/}"
  fi

  if [[ "$entry" == *'{'* || "$entry" == *'}'* ]]; then
    fail "backend_files entry '$entry' uses braces, which are not supported. List each glob separately, comma-separated"
  fi
  [[ "$entry" != *..* ]] || fail "backend_files entry '$entry' must not contain '..'"
  [[ "$entry" != /* ]] || fail "backend_files entry '$entry' must be relative to src/backend/buddy, not start with '/'"
  [[ "$entry" != '!'* ]] || fail "backend_files entry '$entry' must not start with '!' (exclusions are not supported)"
  [[ "$entry" =~ ^[A-Za-z0-9_./*-]+$ ]] ||
    fail "backend_files entry '$entry' has characters outside A-Za-z0-9_./*- (no spaces, backslashes or braces)"
  [[ "$entry" == *.cs ]] || fail "backend_files entry '$entry' must end in .cs"

  # Drop duplicates, keep the first occurrence.
  duplicate=0
  for seen in "${entries[@]+"${entries[@]}"}"; do
    [[ "$seen" != "$entry" ]] || duplicate=1
  done
  [[ "$duplicate" -eq 0 ]] || continue

  # The pattern is validated above, so expanding it unquoted only globs.
  # shellcheck disable=SC2206
  matches=( $entry )
  found=0
  for m in "${matches[@]+"${matches[@]}"}"; do
    [[ -f "$m" ]] && found=$((found + 1))
  done
  [[ "$found" -gt 0 ]] || fail "backend_files entry '$entry' matches no file under src/backend/buddy"

  entries+=("$entry")
  counts+=("$found")
done

[[ "${#entries[@]}" -gt 0 ]] ||
  fail "backend_files is empty after skipping empty entries. Give comma-separated globs relative to src/backend/buddy, for example $default_files"

joined="$(IFS=','; printf '%s' "${entries[*]}")"

# Everything passed: write the outputs once.
echo "BACKEND_FILES=$joined" >> "$env_file"
{
  echo "### Validate backend scope"
  echo
  for i in "${!entries[@]}"; do
    echo "- \`${entries[$i]}\` (${counts[$i]} files)"
  done
} >> "$summary_file"
echo "Validated backend scope: $joined"
