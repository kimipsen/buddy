#!/usr/bin/env bash
# Downloads the slices the shards of this run uploaded (artifacts
# frontend-mutation-shard-*) into DIR, one folder per artifact, for
# scripts/mutation-merge.mjs.
#
# Usage: scripts/mutation-download-slices.sh DIR
#
# Having no slices at all is fine (every shard failed before its export). Any other
# problem fails after 3 attempts: merging what happened to arrive would save progress
# without the rest of the night's results, in a job that looks fine. After a failure
# "Re-run failed jobs" repeats only the merge.
#
# Env vars: GH_TOKEN (needs actions: read), GITHUB_REPOSITORY, GITHUB_RUN_ID and
# optionally RETRY_SECONDS (wait between attempts, default 30).
set -euo pipefail

dir="${1:?usage: mutation-download-slices.sh DIR}"
prefix="frontend-mutation-shard-"

download() {
  local names count got
  names="$(gh api --paginate "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/artifacts?per_page=100" \
    --jq '.artifacts[] | select(.expired | not) | .name')" || return 1
  count="$(grep -c "^$prefix" <<< "$names" || true)"
  # A partial download of an earlier attempt must not be mixed in.
  rm -rf "$dir"
  mkdir -p "$dir"
  if [[ "$count" -eq 0 ]]; then
    echo "No shard uploaded results."
    return 0
  fi
  gh run download "$GITHUB_RUN_ID" --repo "$GITHUB_REPOSITORY" --pattern "$prefix*" --dir "$dir" || return 1
  got="$(find "$dir" -name mutation-shard.json | wc -l)"
  if [[ "$got" -ne "$count" ]]; then
    echo "Got $got of $count slice(s)." >&2
    return 1
  fi
  echo "Downloaded $count slice(s)."
}

for attempt in 1 2 3; do
  if download; then exit 0; fi
  echo "Downloading the slices failed (attempt $attempt of 3)." >&2
  [[ "$attempt" -eq 3 ]] || sleep "${RETRY_SECONDS:-30}"
done
echo "::error::Could not download the shards' results, so nothing was merged or saved. Use 'Re-run failed jobs' to merge them."
exit 1
