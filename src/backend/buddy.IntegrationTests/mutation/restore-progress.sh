#!/usr/bin/env bash
# Restores the nightly backend mutation run's progress (the list of tested files and the slim
# results store) from the artifact an earlier run uploaded. Used by
# .github/workflows/mutation-testing.yml. A copy of the frontend's
# src/frontend/buddy/scripts/mutation-restore-progress.sh with other files and artifact name.
#
# Takes the newest artifact from this branch, or else from the default branch.
# Artifacts uploaded by a fork's workflow run are ignored: a fork can use the
# same artifact and branch names.
#
# With no artifact (first run, or expired) both files are created empty and the run starts from
# scratch. Any other problem fails, rather than quietly starting over and then saving that as the
# newest progress.
#
# Usage: restore-progress.sh <shard> <shards>   (artifact backend-mutation-progress-<shard>-<shards>)
# Env vars: GH_TOKEN (needs actions: read), DEFAULT_BRANCH, and GitHub's own
# GITHUB_REPOSITORY, GITHUB_REPOSITORY_ID and GITHUB_REF_NAME.
# Writes the files into the current directory, or into $PROGRESS_DIR when set.
set -euo pipefail

if [[ $# -ne 2 || ! "$1" =~ ^[1-9][0-9]*$ || ! "$2" =~ ^[1-9][0-9]*$ ]]; then
  echo "usage: restore-progress.sh <shard> <shards> (positive integers)" >&2
  exit 2
fi

cd "${PROGRESS_DIR:-.}"

ARTIFACT="backend-mutation-progress-$1-$2"
PROGRESS_FILE=.backend-mutation-progress
RESULTS_FILE=backend-mutation-results.json
FILES=("$PROGRESS_FILE" "$RESULTS_FILE")
# Batches that were cut off (only the order of the next run). Optional: it exists only after a cut-off.
CUT_OFF_FILE=.backend-mutation-cut-off.json

artifacts="$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$ARTIFACT&per_page=100")"
run_id="$(jq -r \
  --argjson repo "$GITHUB_REPOSITORY_ID" \
  --arg branch "$GITHUB_REF_NAME" \
  --arg default "$DEFAULT_BRANCH" '
    [.artifacts[] | select((.expired | not) and .workflow_run.head_repository_id == $repo)]
    | sort_by(.created_at) | reverse
    | (map(select(.workflow_run.head_branch == $branch))
       + map(select(.workflow_run.head_branch == $default)))
    | .[0].workflow_run.id // empty
  ' <<< "$artifacts")"

if [[ -z "$run_id" ]]; then
  # Both files must exist from here on: a run stopped before its first batch still uploads them,
  # and later runs fail on an artifact that has only one.
  touch "$PROGRESS_FILE"
  [[ -f "$RESULTS_FILE" ]] || echo '{}' > "$RESULTS_FILE"
  echo "No saved progress found; starting from scratch."
  exit 0
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
gh run download "$run_id" --repo "$GITHUB_REPOSITORY" --name "$ARTIFACT" --dir "$tmp"
for f in "${FILES[@]}"; do
  [[ -f "$tmp/$f" ]] || { echo "$f is missing from the progress of run $run_id" >&2; exit 1; }
done
for f in "${FILES[@]}"; do cp "$tmp/$f" "$f"; done
if [[ -f "$tmp/$CUT_OFF_FILE" ]]; then cp "$tmp/$CUT_OFF_FILE" "$CUT_OFF_FILE"; fi
echo "Restored progress from run $run_id ($(wc -l < "$PROGRESS_FILE") file(s) covered)."
