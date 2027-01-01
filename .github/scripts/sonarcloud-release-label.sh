#!/usr/bin/env bash
# Adds the version of a release tag (v1.9.0 -> 1.9.0) to a SonarCloud analysis of the project, so
# "new code" starts at the release and the activity list shows which analysis is which release.
# Run it from a checkout that has the tag and the full history (fetch-depth: 0).
#
# Which analysis: the one of branch master whose revision is the tagged commit, waited for up to
# WAIT_SECONDS. If it has not appeared by the last poll, the oldest analysis of a later commit that
# contains the tagged commit (`git merge-base --is-ancestor`). If there is neither, the run fails
# and says how to add the label by hand. A VERSION event with the same name on any analysis of the
# branch means "already labelled": exit 0 and no second label. Pre-releases (v1.9.0-rc.1) are skipped.
#
# An analysis holds one VERSION event. SonarCloud puts one named "not provided" on the newest analysis,
# which at a release is usually the release itself: that event is renamed (update_event). Without one
# the label is added (create_event). An analysis that already has another real version is left alone.
#
# Environment (the workflow sets only the first three):
#   TAG             the pushed tag                              default $GITHUB_REF_NAME
#   SONAR_TOKEN     user token with Administer on the project   none; never printed, never in argv
#   FETCH_MISSING   1: `git fetch origin <branch>` once when an analysed commit is not local
#                                                               default 0
#   SONAR_HOST_URL  https://... (or http://127.0.0.1|localhost for tests)
#                                                               default https://sonarcloud.io
#   SONAR_PROJECT   project key                                 default kimipsen_buddy
#   SONAR_BRANCH    branch whose analyses count                 default master
#   WAIT_SECONDS    wait for the analysis of the tagged commit  default 900
#   POLL_SECONDS    pause between polls                         default 30
#   RETRY_SECONDS   pause before a request that must succeed is tried again (4 tries)
#                                                               default 15
#   MAX_PAGES       upper bound on search pages per fetch       default 50
#   GITHUB_STEP_SUMMARY  the usual GitHub Actions file          default /dev/null
#
# Exit 0: labelled, already labelled, or pre-release skipped. Exit 1: anything else, as ::error::.
# SonarCloud's answers are never printed raw, only the HTTP status and errors[].msg, masked.
#
# Test it by hand with: bash .github/scripts/sonarcloud-release-label.test.sh
set -euo pipefail

# A runner's or developer's git config must not change which commits count as "later".
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null GIT_TERMINAL_PROMPT=0

tag="${TAG:-${GITHUB_REF_NAME:-}}"
token="${SONAR_TOKEN-}"
# The token lives in a shell variable only, so git, curl and jq do not inherit it.
unset SONAR_TOKEN
fetch_missing="${FETCH_MISSING:-0}"
host="${SONAR_HOST_URL:-https://sonarcloud.io}"
host="${host%/}"
project="${SONAR_PROJECT:-kimipsen_buddy}"
branch="${SONAR_BRANCH:-master}"
wait_seconds="${WAIT_SECONDS:-900}"
poll_seconds="${POLL_SECONDS:-30}"
retry_seconds="${RETRY_SECONDS:-15}"
max_pages="${MAX_PAGES:-50}"
summary_file="${GITHUB_STEP_SUMMARY:-/dev/null}"

# Workflow commands are read line by line; keep a hostile value from breaking out of the line.
escape() {
  local s="$1"
  s="${s//'%'/'%25'}"
  s="${s//$'\r'/'%0D'}"
  s="${s//$'\n'/'%0A'}"
  printf '%s' "$s"
}

summary() {
  printf '%s\n' "$1" >> "$summary_file" 2> /dev/null || true
}

fail() {
  summary "SonarCloud release label: failed. $1"
  echo "::error::$(escape "$1")"
  exit 1
}

warn() {
  echo "::warning::$(escape "$1")"
}

# Replaces every occurrence of the token, so an echoed credential cannot reach the log.
mask() {
  local s="$1"
  if [[ -n "$token" ]]; then
    s="${s//"$token"/***}"
  fi
  printf '%s' "$s"
}

# ---------------------------------------------------------------------------------------------
# 1. Tag shape and pre-release skip (D7). Before the token check: a skip needs no token.
# ---------------------------------------------------------------------------------------------
tag_re='^v([0-9]+\.[0-9]+\.[0-9]+)(-[0-9A-Za-z.-]+)?$'
if [[ ! "$tag" =~ $tag_re ]]; then
  fail "TAG '${tag:0:80}' is not a release tag of the form vMAJOR.MINOR.PATCH (for example v1.9.0)"
fi
version="${BASH_REMATCH[1]}"
if [[ -n "${BASH_REMATCH[2]}" ]]; then
  echo "skipped pre-release $tag"
  summary "SonarCloud release label: skipped pre-release $tag."
  exit 0
fi

# ---------------------------------------------------------------------------------------------
# 2. Token, host, settings, tag (D6, D7). All of it before the first request.
# ---------------------------------------------------------------------------------------------
if [[ -z "$token" ]]; then
  fail "SONAR_TOKEN is not set. Create a SonarCloud user token with the Administer permission on $project and store it as the repository secret SONAR_TOKEN."
fi
if [[ ! "$token" =~ ^[A-Za-z0-9_.-]+$ ]]; then
  fail "SONAR_TOKEN has characters a SonarCloud token does not have (only letters, digits, _, . and - are allowed). Check the secret."
fi

host_re='^(https://.+|http://(127\.0\.0\.1|localhost)(:[0-9]+)?(/.*)?)$'
if [[ ! "$host" =~ $host_re ]]; then
  fail "SONAR_HOST_URL must start with https:// (or be http://127.0.0.1 or http://localhost for tests): '${host:0:80}'"
fi

[[ "$wait_seconds" =~ ^[0-9]+$ ]] || fail "WAIT_SECONDS must be a whole number"
[[ "$poll_seconds" =~ ^[0-9]+$ ]] || fail "POLL_SECONDS must be a whole number"
[[ "$retry_seconds" =~ ^[0-9]+$ ]] || fail "RETRY_SECONDS must be a whole number"
[[ "$max_pages" =~ ^[0-9]+$ ]] || fail "MAX_PAGES must be a whole number"
((poll_seconds >= 1)) || fail "POLL_SECONDS must be at least 1"
((max_pages >= 1)) || fail "MAX_PAGES must be at least 1"

tag_sha="$(git rev-parse --verify --quiet "refs/tags/$tag^{commit}" || true)"
if [[ -z "$tag_sha" ]]; then
  fail "The tag $tag does not exist in this checkout. Fetch the tag and the full history (fetch-depth: 0) and run again."
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
body_file="$work/body"
err_file="$work/err"

# ---------------------------------------------------------------------------------------------
# HTTP. The token goes in a curl config on stdin: printf is a builtin and `--config -` keeps the
# value out of argv (process list, curl traces) and out of every URL, query and body.
# ---------------------------------------------------------------------------------------------
http_code=""

# http <GET|POST> <path> [curl args...]: sets http_code (000 = no answer) and writes $body_file.
http() {
  local method="$1" path="$2"
  shift 2
  local args=(-sS --max-time 30 -o "$body_file" -w '%{http_code}')
  if [[ "$method" == GET ]]; then
    args+=(-G)
  fi
  : > "$body_file"
  http_code="$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
    curl --config - "${args[@]}" "$@" "$host$path" 2> "$err_file")" || http_code=000
  [[ "$http_code" =~ ^[0-9]{3}$ ]] || http_code=000
}

# The HTTP status and the API's own error messages, never the raw body.
describe() {
  local msgs=""
  if [[ "$http_code" == 000 ]]; then
    msgs="$(head -c 300 "$err_file" 2> /dev/null | tr '\r\n' '  ' || true)"
  else
    msgs="$(jq -r 'try ([.errors[]?.msg | tostring] | join("; ")) catch ""' "$body_file" 2> /dev/null || true)"
  fi
  msgs="$(mask "$msgs")"
  msgs="${msgs:0:300}"
  if [[ "$http_code" == 000 ]]; then
    printf 'no answer from SonarCloud%s' "${msgs:+ ($msgs)}"
  else
    printf 'HTTP %s%s' "$http_code" "${msgs:+: $msgs}"
  fi
}

is_success() { [[ "$http_code" =~ ^2[0-9][0-9]$ ]]; }
max_tries=4
is_retryable() { [[ "$http_code" == 000 || "$http_code" == 429 || "$http_code" =~ ^5[0-9][0-9]$ ]]; }

# ---------------------------------------------------------------------------------------------
# Everything that depends on SonarCloud's response shape lives in these functions (D3).
# ---------------------------------------------------------------------------------------------
valid_revision='test("^[0-9a-f]{7,64}$")'

# One page of api/project_analyses/search, reduced to what the script reads.
parse_page() {
  jq -c '[.analyses[]? | {
    key: (.key // ""),
    revision: (.revision // ""),
    events: [.events[]? | {key: (.key // ""), category: (.category // ""), name: (.name // "")}]
  }]' "$body_file"
}

parse_paging() {
  jq -r '[(.paging.pageSize // 0), (.paging.total // 0)] | @tsv' "$body_file"
}

# The key of the analysis that carries a VERSION event named $1, or nothing.
labelled_key() {
  jq -r --arg v "$1" \
    'first(.[] | select(any(.events[]; .category == "VERSION" and .name == $v)) | .key) // empty' \
    <<< "$analyses"
}

# "<event key><tab><name>" of the VERSION event on the analysis with key $1, or nothing.
version_event_of() {
  jq -r --arg k "$1" \
    'first(.[] | select(.key == $k) | .events[] | select(.category == "VERSION") | "\(.key)\t\(.name)") // empty' \
    <<< "$analyses"
}

# The key of the analysis of the revision $1, or nothing.
exact_key() {
  jq -r --arg sha "$1" 'first(.[] | select(.revision == $sha) | .key) // empty' <<< "$analyses"
}

# "<key> <revision>" of every analysis with a usable revision, oldest first (the API is newest first).
revisions_oldest_first() {
  jq -r "[.[] | select(.revision | $valid_revision)] | reverse | .[] | \"\\(.key) \\(.revision)\"" <<< "$analyses"
}

count_analyses() { jq 'length' <<< "$analyses"; }
count_with_revision() { jq "[.[] | select(.revision | $valid_revision)] | length" <<< "$analyses"; }
short_revisions() {
  jq -r "[.[] | select(.revision | $valid_revision) | .revision[0:7]] | unique | .[0:10] | join(\", \")" <<< "$analyses"
}

# ---------------------------------------------------------------------------------------------
# Token check before any wait (D6): project_analyses/search is public, so it proves nothing.
# ---------------------------------------------------------------------------------------------
for ((try = 1; try <= max_tries; try++)); do
  http GET /api/authentication/validate
  if ! is_retryable; then
    break
  fi
  if ((try == max_tries)); then
    fail "SonarCloud could not be reached to check SONAR_TOKEN ($(describe)). The token itself may be fine; run the workflow again later."
  fi
  echo "token check failed ($(describe)); trying again in ${retry_seconds}s"
  sleep "$retry_seconds"
done
if ! is_success || ! jq -e '.valid == true' "$body_file" > /dev/null 2>&1; then
  fail "SonarCloud did not accept SONAR_TOKEN ($(describe)). Check that the secret holds a valid user token."
fi

# ---------------------------------------------------------------------------------------------
# Search (D3, D5). Sets $analyses (a JSON array, newest first). Returns 1 on a retryable error.
# ---------------------------------------------------------------------------------------------
analyses="[]"
last_error=""

fetch_analyses() {
  local p=1 page n paging page_size total
  local all="[]"
  while :; do
    http GET /api/project_analyses/search \
      --data-urlencode "project=$project" --data-urlencode "branch=$branch" \
      --data-urlencode "ps=500" --data-urlencode "p=$p"
    if ! is_success; then
      last_error="search: $(describe)"
      if is_retryable; then
        return 1
      fi
      fail "SonarCloud refused the analysis search ($(describe))."
    fi
    if ! page="$(parse_page)"; then
      fail "SonarCloud answered the analysis search with something that is not the expected JSON."
    fi
    # Through stdin: one argument can hold 128 KiB, which about 1,300 analyses fill.
    if ! all="$(printf '%s\n%s\n' "$all" "$page" | jq -c -s 'add')"; then
      fail "Could not combine the pages of the analysis search."
    fi
    n="$(jq 'length' <<< "$page")"
    if ((n == 0)); then
      break
    fi
    paging="$(parse_paging)"
    page_size="${paging%%$'\t'*}"
    total="${paging##*$'\t'}"
    if ((page_size <= 0 || p * page_size >= total)); then
      break
    fi
    if ((p >= max_pages)); then
      warn "Stopped after $max_pages pages of analyses (total reported: $total); using what was fetched."
      break
    fi
    p=$((p + 1))
  done
  analyses="$all"
}

# fetch_analyses for the moments with no later poll to fall back on: retries a passing error.
fetch_analyses_now() {
  local try
  for ((try = 1; try <= max_tries; try++)); do
    if fetch_analyses; then
      return 0
    fi
    if ((try < max_tries)); then
      echo "search failed ($last_error); trying again in ${retry_seconds}s"
      sleep "$retry_seconds"
    fi
  done
  return 1
}

fetched_branch=0
# Best effort: a later master commit can be newer than the checkout.
fetch_branch() {
  fetched_branch=1
  echo "fetching $branch from origin to look for analysed commits that are not in this checkout"
  git fetch --no-tags --quiet origin "$branch" > /dev/null 2>&1 ||
    echo "git fetch origin $branch failed; continuing without it"
}

has_commit() { git cat-file -e "$1^{commit}" 2> /dev/null; }

chosen_key=""
chosen_revision=""

# The oldest analysis of a commit that is not the tagged one but descends from it (D2).
find_fallback() {
  local key revision
  while read -r key revision; do
    [[ -n "$revision" && "$revision" != "$tag_sha" ]] || continue
    if ! has_commit "$revision"; then
      if [[ "$fetch_missing" == 1 && "$fetched_branch" == 0 ]]; then
        fetch_branch
      fi
      has_commit "$revision" || continue
    fi
    if git merge-base --is-ancestor "$tag_sha" "$revision" 2> /dev/null; then
      chosen_key="$key"
      chosen_revision="$revision"
      return 0
    fi
  done < <(revisions_oldest_first)
  return 1
}

already_labelled() {
  echo "$version is already a version label on analysis $1"
  summary "SonarCloud release label: $version is already a version label on analysis $1."
  exit 0
}

# ---------------------------------------------------------------------------------------------
# Poll (D5): attempts, not seconds. The fallback is looked for only in the last attempt.
# ---------------------------------------------------------------------------------------------
attempts=$((wait_seconds / poll_seconds + 1))
searched=0
considered=""
existing=""
exact=""

for ((attempt = 1; attempt <= attempts; attempt++)); do
  fetch=fetch_analyses
  if ((attempt == attempts)); then
    fetch=fetch_analyses_now
  fi
  if "$fetch"; then
    searched="$(count_analyses)"
    considered="$(short_revisions)"
    exact="$(exact_key "$tag_sha")"
    echo "searched $searched analyses on $branch, $(count_with_revision) with a revision, analysis of ${tag_sha:0:7} found: $([[ -n "$exact" ]] && echo yes || echo no)"

    existing="$(labelled_key "$version")"
    if [[ -n "$existing" ]]; then
      already_labelled "$existing"
    fi
    if [[ -n "$exact" ]]; then
      chosen_key="$exact"
      chosen_revision="$tag_sha"
      break
    fi
    if ((attempt == attempts)) && find_fallback; then
      echo "no analysis of ${tag_sha:0:7}; using the first later analysis $chosen_key (${chosen_revision:0:7}) that contains it"
      break
    fi
  else
    if ((attempt == attempts)); then
      fail "The last attempt to search SonarCloud analyses failed ($last_error). Run the workflow again, or add the label by hand: SonarCloud -> Activity -> the analysis of ${tag_sha:0:7} -> its menu -> Add version $version."
    fi
    echo "search failed ($last_error); trying again in ${poll_seconds}s"
  fi
  if ((attempt < attempts)); then
    echo "waiting for the analysis of ${tag_sha:0:7} (attempt $attempt of $attempts)"
    sleep "$poll_seconds"
  fi
done

if [[ -z "$chosen_key" ]]; then
  fail "No SonarCloud analysis of $tag's commit ${tag_sha:0:7} on $branch, and no later analysis that contains it, after waiting ${wait_seconds}s. Searched $searched analyses; revisions considered: ${considered:-none}. Add the label by hand: SonarCloud -> Activity -> the analysis of ${tag_sha:0:7} (or the first one after it) -> its menu -> Add version $version."
fi

# ---------------------------------------------------------------------------------------------
# Label (D4): look again right before writing, so a concurrent run cannot add it twice.
# ---------------------------------------------------------------------------------------------
if ! fetch_analyses_now; then
  fail "Could not check for an existing label before writing it ($last_error). Run the workflow again."
fi
existing="$(labelled_key "$version")"
if [[ -n "$existing" ]]; then
  already_labelled "$existing"
fi

# The name SonarCloud gives the version of an analysis that was sent without one.
placeholder="not provided"
event="$(version_event_of "$chosen_key")"
event_key="${event%%$'\t'*}"
event_name="${event#*$'\t'}"
if [[ -z "$event" ]]; then
  http POST /api/project_analyses/create_event \
    --data-urlencode "analysis=$chosen_key" --data-urlencode "category=VERSION" \
    --data-urlencode "name=$version"
elif [[ "$event_name" == "$placeholder" ]]; then
  http POST /api/project_analyses/update_event \
    --data-urlencode "event=$event_key" --data-urlencode "name=$version"
else
  fail "The analysis of ${chosen_revision:0:7} already has the version label ${event_name:0:80}, and an analysis can only have one. $version was not added."
fi
if ! is_success; then
  fail "SonarCloud did not add the version label ($(describe)). The token needs the Administer permission on $project. Add the label by hand: SonarCloud -> Activity -> the analysis of ${chosen_revision:0:7} -> its menu -> Add version $version."
fi

echo "labelled analysis $chosen_key (${chosen_revision:0:7}) as version $version"
summary "SonarCloud release label: labelled analysis $chosen_key (${chosen_revision:0:7}) as version $version."
