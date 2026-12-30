#!/usr/bin/env bash
# Restores the nightly mutation run's progress (the cumulative report and the
# list of covered files) from the artifact an earlier run uploaded. Used by
# .github/workflows/mutation-testing.yml.
#
# Takes the newest artifact from this branch, or else from the default branch.
# Artifacts uploaded by a fork's workflow run are ignored: a fork can use the
# same artifact and branch names.
#
# With no artifact (first run, or expired) the run starts from the committed
# report, with an empty list of covered files. Any other problem fails, rather than
# quietly starting over and then saving that as the newest progress.
#
# When an artifact was restored, writes `progress_id=<artifact id>` to $GITHUB_OUTPUT;
# nothing is written when none was found. The artifact id and not the run id, because a
# re-run replaces its run's artifact: every save has its own artifact id. The lineage
# file (see scripts/mutation-merge.mjs) is restored too when the artifact has one.
#
# Env vars: GH_TOKEN (needs actions: read), DEFAULT_BRANCH, and GitHub's own
# GITHUB_REPOSITORY, GITHUB_REPOSITORY_ID and GITHUB_REF_NAME (GITHUB_OUTPUT is optional).
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

ARTIFACT="stryker-progress"
FILES=(reports/stryker-incremental.json .mutation-batch-progress)
LINEAGE=".mutation-batch-lineage"
rm -f "$LINEAGE"

artifacts="$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$ARTIFACT&per_page=100")"
found="$(jq -r \
  --argjson repo "$GITHUB_REPOSITORY_ID" \
  --arg branch "$GITHUB_REF_NAME" \
  --arg default "$DEFAULT_BRANCH" '
    [.artifacts[] | select((.expired | not) and .workflow_run.head_repository_id == $repo)]
    | sort_by(.created_at) | reverse
    | (map(select(.workflow_run.head_branch == $branch))
       + map(select(.workflow_run.head_branch == $default)))
    | .[0] // empty | "\(.workflow_run.id) \(.id)"
  ' <<< "$artifacts")"

read -r run_id progress_id <<< "$found" || true

if [[ -z "$run_id" ]]; then
  # Both files must exist from here on: a run stopped before its first batch still
  # uploads them, and later runs fail on an artifact that has only the report.
  touch .mutation-batch-progress
  echo "No saved progress found; starting from the committed report."
  exit 0
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
gh run download "$run_id" --repo "$GITHUB_REPOSITORY" --name "$ARTIFACT" --dir "$tmp"
for f in "${FILES[@]}"; do
  [[ -f "$tmp/$f" ]] || { echo "$f is missing from the progress of run $run_id" >&2; exit 1; }
done
for f in "${FILES[@]}"; do cp "$tmp/$f" "$f"; done
if [[ -f "$tmp/$LINEAGE" ]]; then cp "$tmp/$LINEAGE" "$LINEAGE"; fi
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then echo "progress_id=$progress_id" >> "$GITHUB_OUTPUT"; fi
echo "Restored progress from run $run_id ($(wc -l < .mutation-batch-progress) file(s) covered)."
