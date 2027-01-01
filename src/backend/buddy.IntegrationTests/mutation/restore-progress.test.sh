#!/usr/bin/env bash
# Tests restore-progress.sh against a stub `gh` (no network). Usage: bash restore-progress.test.sh
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$here/restore-progress.sh"
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT

command -v jq > /dev/null || { echo "jq is required" >&2; exit 1; }

mkdir -p "$root/bin"
# `gh api ...` prints $STUB_ARTIFACTS (and records the call); `gh run download <id> ... --dir D`
# copies $STUB_DOWNLOAD/* into D unless STUB_DOWNLOAD_FAIL is set, and records the call.
cat > "$root/bin/gh" <<'STUB'
#!/usr/bin/env bash
case "$1" in
  api)
    echo "$*" >> "$STUB_DIR/api-calls"
    cat "$STUB_ARTIFACTS"
    ;;
  run)
    echo "$*" >> "$STUB_DIR/download-calls"
    [[ -z "${STUB_DOWNLOAD_FAIL:-}" ]] || { echo "gh: download failed" >&2; exit 1; }
    dir=""
    while [[ $# -gt 0 ]]; do [[ "$1" == "--dir" ]] && dir="$2"; shift; done
    cp -r "$STUB_DOWNLOAD"/. "$dir"/
    ;;
  *) echo "unexpected gh call: $*" >&2; exit 99 ;;
esac
STUB
chmod +x "$root/bin/gh"

REPO_ID=100
failures=0
n=0

# artifact <run id> <branch> <repo id> <created_at> [expired]
artifact() {
  jq -n --argjson run "$1" --arg branch "$2" --argjson repo "$3" --arg created "$4" --argjson expired "${5:-false}" \
    '{id: $run, expired: $expired, created_at: $created, workflow_run: {id: $run, head_branch: $branch, head_repository_id: $repo}}'
}
list() { jq -s '{artifacts: .}'; }

check() { # check <name> <condition result>
  if [[ "$2" -ne 0 ]]; then echo "FAIL: $1"; failures=$((failures + 1)); else echo "ok:   $1"; fi
}

# Always runs as shard 2 of 8: the workflow job sets SHARD and SHARDS to its own numbers, so don't read those.
# run_case <name> <expected exit> <artifacts json> [download dir contents: progress|results|both|none] [env...]
run_case() {
  local name="$1" expected="$2" arts="$3" content="${4:-both}"
  shift 4 2> /dev/null || shift $#
  n=$((n + 1))
  local d="$root/case$n"
  mkdir -p "$d/work" "$d/download"
  printf '%s' "$arts" > "$d/artifacts.json"
  case "$content" in progress | both) echo 'Features/A.cs abc123' > "$d/download/.backend-mutation-progress" ;; esac
  case "$content" in results | both) echo '{"Features/A.cs":{}}' > "$d/download/backend-mutation-results.json" ;; esac
  (
    cd "$d/work" || exit 99
    env "$@" PATH="$root/bin:$PATH" STUB_DIR="$d" STUB_ARTIFACTS="$d/artifacts.json" STUB_DOWNLOAD="$d/download" \
      GITHUB_REPOSITORY=owner/repo GITHUB_REPOSITORY_ID=$REPO_ID GITHUB_REF_NAME=feature DEFAULT_BRANCH=master \
      bash "$script" 2 8 > "$d/out" 2>&1
  )
  local actual=$?
  CASE_DIR="$d"
  if [[ "$actual" -ne "$expected" ]]; then
    echo "FAIL: $name: exit $actual, expected $expected"
    sed 's/^/      /' "$d/out"
    failures=$((failures + 1))
  else
    echo "ok:   $name"
  fi
}

downloaded_run() { sed -n 's/^run download \([0-9]*\) .*/\1/p' "$CASE_DIR/download-calls" 2> /dev/null; }

# --- none found ---
run_case "none found: exits 0 and creates both files empty" 0 "$(list < /dev/null)" none
d="$CASE_DIR"
[[ -f "$d/work/.backend-mutation-progress" && ! -s "$d/work/.backend-mutation-progress" ]]; check "none found: empty progress file" $?
[[ "$(cat "$d/work/backend-mutation-results.json")" == '{}' ]]; check "none found: empty results store" $?
[[ ! -e "$d/download-calls" ]]; check "none found: nothing downloaded" $?
grep -q 'name=backend-mutation-progress-2-8' "$d/api-calls"; check "artifact name carries shard and shard count" $?

# --- fork only ---
run_case "fork-only: treated as none found" 0 "$({ artifact 11 feature 999 2026-12-01T00:00:00Z; artifact 12 master 999 2026-12-02T00:00:00Z; } | list)" both
d="$CASE_DIR"
[[ ! -e "$d/download-calls" ]]; check "fork-only: nothing downloaded" $?
[[ ! -s "$d/work/.backend-mutation-progress" ]]; check "fork-only: starts empty" $?

# --- branch before default ---
run_case "branch artifact wins over a newer default-branch one" 0 \
  "$({ artifact 21 master $REPO_ID 2026-12-05T00:00:00Z; artifact 22 feature $REPO_ID 2026-12-01T00:00:00Z; } | list)" both
[[ "$(downloaded_run)" == "22" ]]; check "branch before default: downloads run 22" $?
grep -q 'abc123' "$CASE_DIR/work/.backend-mutation-progress"; check "branch before default: progress restored" $?
grep -q 'Features/A.cs' "$CASE_DIR/work/backend-mutation-results.json"; check "branch before default: results restored" $?
grep -q -- '--name backend-mutation-progress-2-8' "$CASE_DIR/download-calls"; check "downloads the shard's artifact" $?
grep -q -- '--repo owner/repo' "$CASE_DIR/download-calls"; check "downloads from this repository" $?

run_case "newest of several branch artifacts" 0 \
  "$({ artifact 31 feature $REPO_ID 2026-12-01T00:00:00Z; artifact 32 feature $REPO_ID 2026-12-03T00:00:00Z; artifact 33 feature $REPO_ID 2026-12-02T00:00:00Z; } | list)" both
[[ "$(downloaded_run)" == "32" ]]; check "newest: downloads run 32" $?

run_case "default branch is the fallback, newest first" 0 \
  "$({ artifact 41 master $REPO_ID 2026-12-01T00:00:00Z; artifact 42 master $REPO_ID 2026-12-04T00:00:00Z; artifact 43 other $REPO_ID 2026-12-09T00:00:00Z; } | list)" both
[[ "$(downloaded_run)" == "42" ]]; check "default fallback: downloads run 42, not another branch's" $?

run_case "a fork's newer branch artifact is skipped for ours" 0 \
  "$({ artifact 51 feature 999 2026-12-09T00:00:00Z; artifact 52 feature $REPO_ID 2026-12-01T00:00:00Z; } | list)" both
[[ "$(downloaded_run)" == "52" ]]; check "fork skipped: downloads run 52" $?

# --- expired ---
run_case "expired artifacts are ignored: exits 0 and starts empty" 0 \
  "$({ artifact 61 feature $REPO_ID 2026-12-05T00:00:00Z true; artifact 62 master $REPO_ID 2026-12-05T00:00:00Z true; } | list)" both
[[ ! -e "$CASE_DIR/download-calls" ]]; check "expired: nothing downloaded" $?

run_case "expired newest, older still valid" 0 \
  "$({ artifact 71 feature $REPO_ID 2026-12-05T00:00:00Z true; artifact 72 feature $REPO_ID 2026-12-01T00:00:00Z; } | list)" both
[[ "$(downloaded_run)" == "72" ]]; check "expired newest: downloads run 72" $?

# --- old-format results (written before "notVerified" existed) ---
old='{"Features/A.cs":{"fingerprint":"f","testedAt":"t","counts":{"killed":1,"timeout":0,"survived":0,"noCoverage":2,"compileError":0,"ignored":0},"survivors":[]}}'
n=$((n + 1)); d="$root/case$n"; mkdir -p "$d/work" "$d/download"
printf '%s' "$({ artifact 91 feature $REPO_ID 2026-12-01T00:00:00Z; } | list)" > "$d/artifacts.json"
echo 'Features/A.cs abc123' > "$d/download/.backend-mutation-progress"
printf '%s' "$old" > "$d/download/backend-mutation-results.json"
(cd "$d/work" && env PATH="$root/bin:$PATH" STUB_DIR="$d" STUB_ARTIFACTS="$d/artifacts.json" STUB_DOWNLOAD="$d/download" \
  GITHUB_REPOSITORY=owner/repo GITHUB_REPOSITORY_ID=$REPO_ID GITHUB_REF_NAME=feature DEFAULT_BRANCH=master \
  bash "$script" 2 8 > "$d/out" 2>&1)
check "old-format results: restore exits 0" $?
[[ "$(cat "$d/work/backend-mutation-results.json")" == "$old" ]]; check "old-format results: restored unchanged (no notVerified key added)" $?

# --- cut-off list (optional: artifacts from before it existed, and shards without a cut-off, have none) ---
[[ ! -e "$d/work/.backend-mutation-cut-off.json" ]]; check "no cut-off list in the artifact: none is created" $?
echo '["Features/A"]' > "$d/download/.backend-mutation-cut-off.json"
(cd "$d/work" && env PATH="$root/bin:$PATH" STUB_DIR="$d" STUB_ARTIFACTS="$d/artifacts.json" STUB_DOWNLOAD="$d/download" \
  GITHUB_REPOSITORY=owner/repo GITHUB_REPOSITORY_ID=$REPO_ID GITHUB_REF_NAME=feature DEFAULT_BRANCH=master \
  bash "$script" 2 8 > "$d/out" 2>&1)
check "cut-off list: restore exits 0" $?
[[ "$(cat "$d/work/.backend-mutation-cut-off.json" 2> /dev/null)" == '["Features/A"]' ]]; check "cut-off list: restored" $?

# --- missing file ---
one="$({ artifact 81 feature $REPO_ID 2026-12-01T00:00:00Z; } | list)"
run_case "progress file missing from the artifact exits non-zero" 1 "$one" results
[[ ! -e "$CASE_DIR/work/backend-mutation-results.json" ]]; check "missing file: nothing is copied" $?
run_case "results file missing from the artifact exits non-zero" 1 "$one" progress
grep -q 'backend-mutation-results.json is missing' "$CASE_DIR/out"; check "missing file: names the file" $?
run_case "empty artifact exits non-zero" 1 "$one" none

# --- download failure ---
run_case "download failure exits non-zero" 1 "$one" both STUB_DOWNLOAD_FAIL=1
[[ ! -e "$CASE_DIR/work/.backend-mutation-progress" ]]; check "download failure: no file is written" $?

# --- other failures and arguments ---
n=$((n + 1)); d="$root/case$n"; mkdir -p "$d/work"
(cd "$d/work" && PATH="$root/bin:$PATH" STUB_DIR="$d" STUB_ARTIFACTS=/nonexistent GITHUB_REPOSITORY=o/r GITHUB_REPOSITORY_ID=1 \
  GITHUB_REF_NAME=f DEFAULT_BRANCH=master bash "$script" 1 1 > "$d/out" 2>&1)
[[ $? -ne 0 && ! -e "$d/work/.backend-mutation-progress" ]]; check "failing gh api exits non-zero and writes nothing" $?

(cd "$root" && bash "$script" > /dev/null 2>&1); [[ $? -eq 2 ]]; check "no arguments exits 2" $?
(cd "$root" && bash "$script" 0 8 > /dev/null 2>&1); [[ $? -eq 2 ]]; check "shard 0 exits 2" $?
(cd "$root" && bash "$script" a 8 > /dev/null 2>&1); [[ $? -eq 2 ]]; check "non-numeric shard exits 2" $?

# an existing results store is not overwritten when nothing is found
n=$((n + 1)); d="$root/case$n"; mkdir -p "$d/work" "$d/download"; echo '{"keep":1}' > "$d/work/backend-mutation-results.json"
printf '%s' "$(list < /dev/null)" > "$d/artifacts.json"
(cd "$d/work" && PATH="$root/bin:$PATH" STUB_DIR="$d" STUB_ARTIFACTS="$d/artifacts.json" GITHUB_REPOSITORY=o/r GITHUB_REPOSITORY_ID=1 \
  GITHUB_REF_NAME=f DEFAULT_BRANCH=master bash "$script" 1 1 > /dev/null 2>&1)
grep -q keep "$d/work/backend-mutation-results.json"; check "none found: an existing results file is kept" $?

if [[ "$failures" -ne 0 ]]; then
  echo "$failures check(s) failed" >&2
  exit 1
fi
echo "all checks passed"
