#!/usr/bin/env bash
# Drives the real sonarcloud-release-label.sh under `bash -e` (as GitHub runs it) against a fake
# SonarCloud API (sonarcloud-release-label.fake-api.mjs, Node, no dependencies) and a throw-away git
# repository. No network, no Docker. Usage:
#   bash .github/scripts/sonarcloud-release-label.test.sh
#
# Every case asserts the exit status, a line of output and the stub's request log. Every run also
# asserts that the fake token is in none of stdout, stderr, the step summary and the curl argv
# (a curl shim records it), and in no URL or body the stub saw.
#
# Fixtures are generated below. Each carries a first line saying where it comes from: the stub's
# JSON shapes follow the issue and SonarCloud's documented responses but were not compared with the
# live API, so they are all marked "hand-written, unverified" (the smoke run in docs/versioning.md
# is the check).
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$here/sonarcloud-release-label.sh"
stub="$here/sonarcloud-release-label.fake-api.mjs"
root="$(mktemp -d)"
cleanup() {
  jobs -p | xargs -r kill 2> /dev/null || true
  rm -rf "$root"
}
trap cleanup EXIT

export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
FAKE_TOKEN="squ_fake0123456789abcdef"
MISSING_SHA="1234567890abcdef1234567890abcdef12345678"
failures=0
n=0

# --- hermetic git fixture -----------------------------------------------------------------------
g() { git -c user.name=t -c user.email=t@example.com -c commit.gpgsign=false -c tag.gpgsign=false "$@"; }
commit() { g -C "$1" commit -q --allow-empty -m "$2" && g -C "$1" rev-parse HEAD; }

seed="$root/seed"
g init -q -b master "$seed"
C1="$(commit "$seed" c1)"
C2="$(commit "$seed" c2)"
g -C "$seed" tag -a v1.9.0 -m "release 1.9.0"
g -C "$seed" tag v1.9.1
C3="$(commit "$seed" c3)"
C4="$(commit "$seed" c4)"
g -C "$seed" checkout -q -b side "$C1"
S1="$(commit "$seed" s1)"
g -C "$seed" checkout -q master
g clone -q --bare "$seed" "$root/origin.git"
for name in repo repo2 repo3 repo4; do g clone -q "$root/origin.git" "$root/$name"; done
g -C "$root/repo2" remote set-url origin "$root/does-not-exist.git"
C5="$(commit "$seed" c5)"
g -C "$seed" push -q "$root/origin.git" master

# --- fixture builders ---------------------------------------------------------------------------
# an <key> <revision or ""> [events json] [fromRound]
an() {
  jq -nc --arg k "$1" --arg r "$2" --argjson e "${3:-[]}" --argjson f "${4:-0}" \
    '{key: $k, date: "2026-12-30T10:00:00+0100", events: $e}
     + (if $r == "" then {} else {revision: $r} end)
     + (if $f > 0 then {fromRound: $f} else {} end)'
}
# ver <name> [fromRound]: a VERSION event
ver() {
  jq -nc --arg n "$1" --argjson f "${2:-0}" \
    '[{key: ("EV-" + $n), category: "VERSION", name: $n} + (if $f > 0 then {fromRound: $f} else {} end)]'
}
arr() { printf '%s\n' "$@" | jq -sc .; }
# scen <file> <analyses json> [extra json merged over the defaults]
scen() {
  local f="$1" analyses="$2" extra="${3:-}"
  [[ -n "$extra" ]] || extra='{}'
  {
    echo '# hand-written, unverified: every field below (see the PR description)'
    jq -n --argjson a "$analyses" --argjson x "$extra" --arg t "$FAKE_TOKEN" \
      '{token: $t, project: "kimipsen_buddy", branch: "master",
        validate: {status: 200, body: {valid: true}},
        analyses: $a} * $x'
  } > "$f"
}

# The usual history, newest first, for the cases that only vary one thing.
history="$(arr "$(an A4 "$C4")" "$(an A3 "$C3")" "$(an A2 "$C2")" "$(an A1 "$C1")")"
scen "$root/exact.json" "$history"

# --- curl shim: records argv, then runs the real curl (stdin, the config, passes through) -------
mkdir "$root/shim"
real_curl="$(command -v curl)"
cat > "$root/shim/curl" << EOF
#!/usr/bin/env bash
printf '%s\n' "\$*" >> "\$CURL_ARGV_FILE"
exec "$real_curl" "\$@"
EOF
chmod +x "$root/shim/curl"

# --- runner -------------------------------------------------------------------------------------
repo_dir="$root/repo"
rd=""
status=0
leaked=""

# run <tag> <scenario file> [VAR=value ...]   NO_TOKEN=1 leaves SONAR_TOKEN unset
run() {
  local tag="$1" scen="$2" pid i arg
  shift 2
  n=$((n + 1))
  rd="$root/run$n"
  mkdir -p "$rd"
  : > "$rd/log"; : > "$rd/summary"; : > "$rd/argv"
  node "$stub" "$scen" "$rd/port" "$rd/log" 2> "$rd/stub.err" &
  pid=$!
  for i in $(seq 1 200); do
    [[ -s "$rd/port" ]] && break
    kill -0 "$pid" 2> /dev/null || break
    sleep 0.05
  done
  if [[ ! -s "$rd/port" ]]; then
    echo "FATAL: the fake API did not start:"
    cat "$rd/stub.err"
    exit 2
  fi

  local run_token="$FAKE_TOKEN" with_token=1
  local vars=(
    "PATH=$root/shim:$PATH" "HOME=$rd" "GIT_CONFIG_GLOBAL=/dev/null" "GIT_CONFIG_SYSTEM=/dev/null"
    "CURL_ARGV_FILE=$rd/argv" "GITHUB_STEP_SUMMARY=$rd/summary"
    "SONAR_HOST_URL=http://127.0.0.1:$(cat "$rd/port")" "WAIT_SECONDS=2" "POLL_SECONDS=1" "RETRY_SECONDS=0" "TAG=$tag"
  )
  local extra=()
  for arg in "$@"; do
    case "$arg" in
      NO_TOKEN=1) with_token=0 ;;
      SONAR_TOKEN=*) with_token=0; extra+=("$arg"); run_token="${arg#SONAR_TOKEN=}" ;;
      *) extra+=("$arg") ;;
    esac
  done
  if [[ "$with_token" -eq 1 ]]; then
    vars+=("SONAR_TOKEN=$FAKE_TOKEN")
  fi
  (cd "$repo_dir" && timeout 60 env -i "${vars[@]}" "${extra[@]}" bash -e "$script" > "$rd/stdout" 2> "$rd/stderr")
  status=$?
  kill "$pid" 2> /dev/null
  wait "$pid" 2> /dev/null
  cat "$rd/stdout" "$rd/stderr" > "$rd/out"

  leaked=""
  if [[ -n "$run_token" ]]; then
    for f in stdout stderr summary argv; do
      if grep -qF -- "$run_token" "$rd/$f"; then leaked+="token leaked into $f; "; fi
    done
  fi
  if jq -e -s 'any(.[]; .leak == true)' "$rd/log" > /dev/null 2>&1; then
    leaked+="token leaked into a URL or body; "
  fi
  repo_dir="$root/repo"
}

cname=""
cfail=""
begin() { cname="$1"; cfail=""; }
# expect <description> <command...>: the command must succeed
expect() {
  local d="$1"
  shift
  "$@" > /dev/null 2>&1 || cfail+="$d; "
}
finish() {
  [[ -z "$leaked" ]] || cfail+="$leaked"
  if [[ -z "$cfail" ]]; then
    echo "ok   $cname"
  else
    echo "FAIL $cname: $cfail"
    echo "     status $status; output:"
    sed 's/^/     | /' "$rd/out"
    echo "     stub log:"
    sed 's/^/     | /' "$rd/log"
    failures=$((failures + 1))
  fi
}

# assertions on the last run
st() { [[ "$status" -eq "$1" ]]; }
has() { grep -qF -- "$1" "$rd/out"; }
hasnt() { ! grep -qF -- "$1" "$rd/out"; }
error_has() { grep '^::error::' "$rd/out" | grep -qF -- "$1"; }
log_empty() { [[ ! -s "$rd/log" ]]; }
calls() { jq -s --arg p "$1" '[.[] | select(.path == $p)] | length' "$rd/log"; }
calls_is() { [[ "$(calls "$1")" -eq "$2" ]]; }
fetch_rounds() { jq -s '[.[] | select(.path == "/api/project_analyses/search" and .query.p == "1")] | length' "$rd/log"; }
rounds_ge() { [[ "$(fetch_rounds)" -ge "$1" ]]; }
logq() { jq -e -s "$1" "$rd/log"; }
created() { # created <analysis> <name>: exactly one create_event with these values and the token
  jq -e -s --arg a "$1" --arg v "$2" '
      [.[] | select(.path == "/api/project_analyses/create_event")]
      | length == 1 and .[0].method == "POST" and .[0].auth == true
        and .[0].form.analysis == $a and .[0].form.category == "VERSION" and .[0].form.name == $v' "$rd/log"
}
updated() { # updated <event key> <name>: exactly one update_event with these values, and no create_event
  jq -e -s --arg e "$1" --arg v "$2" '
      ([.[] | select(.path == "/api/project_analyses/create_event")] | length == 0)
      and ([.[] | select(.path == "/api/project_analyses/update_event")]
           | length == 1 and .[0].method == "POST" and .[0].auth == true
             and .[0].form.event == $e and .[0].form.name == $v)' "$rd/log"
}
validated_first() {
  jq -e -s '[.[].path] | .[0] == "/api/authentication/validate"
            and ([.[] | select(. == "/api/authentication/validate")] | length == 1)' "$rd/log"
}
diag_line() { grep -Eq '^searched [0-9]+ analyses on master, [0-9]+ with a revision, analysis of [0-9a-f]{7} found: (yes|no)$' "$rd/out"; }
all_authed() { jq -e -s 'length > 0 and all(.[]; .auth == true)' "$rd/log"; }
search_scoped() {
  jq -e -s '[.[] | select(.path == "/api/project_analyses/search")] | length > 0
            and all(.[]; .query.project == "kimipsen_buddy" and .query.branch == "master")' "$rd/log"
}

# === 1. exact commit =========================================================================
begin "1  exact commit: labels the analysis of the tagged commit"
run v1.9.0 "$root/exact.json"
expect "exit 0" st 0
expect "labelled line" has "labelled analysis A2 (${C2:0:7}) as version 1.9.0"
expect "one create_event with analysis A2, VERSION, 1.9.0, bearer token" created A2 1.9.0
expect "one validate, before the first search" validated_first
expect "every request carried the token" all_authed
expect "search scoped to project and branch" search_scoped
expect "step summary written" grep -q 'labelled analysis A2' "$rd/summary"
finish

begin "1  exact commit: lightweight tag v1.9.1 on the same commit"
run v1.9.1 "$root/exact.json"
expect "exit 0" st 0
expect "create_event name 1.9.1 on A2" created A2 1.9.1
finish

# === 2. waiting ==============================================================================
begin "2  waiting: the analysis appears in the 2nd fetch round"
scen "$root/wait.json" "$(arr "$(an A2 "$C2" '[]' 2)" "$(an A1 "$C1")")"
run v1.9.0 "$root/wait.json"
expect "exit 0" st 0
expect "created on A2" created A2 1.9.0
expect "at least two fetch rounds" rounds_ge 2
finish

begin "2  waiting: a later analysis present from the start does not pre-empt the exact one"
scen "$root/wait2.json" "$(arr "$(an A3 "$C3")" "$(an A2 "$C2" '[]' 2)" "$(an A1 "$C1")")"
run v1.9.0 "$root/wait2.json"
expect "exit 0" st 0
expect "created on A2, not A3" created A2 1.9.0
finish

begin "2  waiting: the exact analysis appears in the last attempt (3rd round) only"
scen "$root/wait3.json" "$(arr "$(an A3 "$C3")" "$(an A2 "$C2" '[]' 3)" "$(an A1 "$C1")")"
run v1.9.0 "$root/wait3.json"
expect "exit 0" st 0
expect "created on A2, not the fallback A3" created A2 1.9.0
expect "three fetch rounds before writing" rounds_ge 3
finish

# === 3. fallback =============================================================================
begin "3  fallback: first later analysis that contains the commit"
scen "$root/fallback.json" "$(arr "$(an A4 "$C4")" "$(an A3 "$C3")" "$(an ANOREV "")" \
  "$(an AJUNK "--upload-pack=evil")" "$(an AS1 "$S1")" "$(an A1 "$C1")")"
run v1.9.0 "$root/fallback.json"
expect "exit 0" st 0
expect "created on A3 (not A1 older, AS1 side branch, A4 later, ANOREV, AJUNK)" created A3 1.9.0
expect "says which one it used" has "using the first later analysis A3"
finish

# === 4. no analysis ==========================================================================
begin "4  no analysis: only older and side-branch analyses"
scen "$root/none.json" "$(arr "$(an AS1 "$S1")" "$(an A1 "$C1")")"
run v1.9.0 "$root/none.json"
expect "exit 1" st 1
expect "names the commit" error_has "${C2:0:7}"
expect "number of analyses searched" error_has "Searched 2 analyses"
expect "revisions considered" error_has "${C1:0:7}"
expect "manual route" error_has "Activity"
expect "no create_event" calls_is /api/project_analyses/create_event 0
finish

begin "4  no analysis: the only later analysis is of a commit that is not in the repo"
scen "$root/none2.json" "$(arr "$(an AX "$MISSING_SHA")" "$(an A1 "$C1")")"
run v1.9.0 "$root/none2.json"
expect "exit 1" st 1
expect "manual route" error_has "Activity"
expect "no create_event" calls_is /api/project_analyses/create_event 0
finish

# === 4b. FETCH_MISSING =======================================================================
begin "4b FETCH_MISSING=1: fetches master and labels the later commit"
scen "$root/fetch.json" "$(arr "$(an A5 "$C5")" "$(an A1 "$C1")")"
repo_dir="$root/repo3"
run v1.9.0 "$root/fetch.json" FETCH_MISSING=1
expect "exit 0" st 0
expect "created on A5" created A5 1.9.0
finish

begin "4b FETCH_MISSING unset: the later commit stays unknown, the run fails"
repo_dir="$root/repo4"
run v1.9.0 "$root/fetch.json"
expect "exit 1" st 1
expect "no create_event" calls_is /api/project_analyses/create_event 0
finish

begin "4b FETCH_MISSING=1 with a broken origin: not an error by itself, ends in the no-analysis failure"
repo_dir="$root/repo2"
run v1.9.0 "$root/fetch.json" FETCH_MISSING=1
expect "exit 1" st 1
expect "fetch failure noted" has "git fetch origin master failed"
expect "manual route" error_has "Activity"
expect "no create_event" calls_is /api/project_analyses/create_event 0
finish

# === 5. already labelled =====================================================================
begin "5  already labelled: on the analysis of the tagged commit"
scen "$root/labelled.json" "$(arr "$(an A4 "$C4")" "$(an A3 "$C3")" "$(an A2 "$C2" "$(ver 1.9.0)")" "$(an A1 "$C1")")"
run v1.9.0 "$root/labelled.json"
expect "exit 0" st 0
expect "says already" has "1.9.0 is already a version label on analysis A2"
expect "no create_event" calls_is /api/project_analyses/create_event 0
expect "diagnostic line" diag_line
expect "no wait" hasnt "waiting for the analysis"
finish

begin "5  already labelled: the label is on a different, later analysis"
scen "$root/labelled2.json" "$(arr "$(an A4 "$C4" "$(ver 1.9.0)")" "$(an A2 "$C2")" "$(an A1 "$C1")")"
run v1.9.0 "$root/labelled2.json"
expect "exit 0" st 0
expect "says already, on A4" has "already a version label on analysis A4"
expect "no create_event" calls_is /api/project_analyses/create_event 0
expect "diagnostic line" diag_line
finish

begin "5  already labelled: an older release's label on another analysis does not block"
scen "$root/labelled3.json" "$(arr "$(an A2 "$C2")" "$(an A1 "$C1" "$(ver 1.8.2)")")"
run v1.9.0 "$root/labelled3.json"
expect "exit 0" st 0
expect "created on A2" created A2 1.9.0
finish

begin "5b placeholder: the release is the newest analysis, its \"not provided\" is renamed"
scen "$root/placeholder.json" "$(arr "$(an A2 "$C2" "$(ver "not provided")")" "$(an A1 "$C1" "$(ver 1.8.2)")")"
run v1.9.0 "$root/placeholder.json"
expect "exit 0" st 0
expect "update_event on the placeholder, no create_event" updated "EV-not provided" 1.9.0
expect "labelled line" has "labelled analysis A2 (${C2:0:7}) as version 1.9.0"
finish

begin "5b placeholder: on a newer analysis it is left alone"
scen "$root/placeholder2.json" "$(arr "$(an A3 "$C3" "$(ver "not provided")")" "$(an A2 "$C2")" "$(an A1 "$C1")")"
run v1.9.0 "$root/placeholder2.json"
expect "exit 0" st 0
expect "created on A2" created A2 1.9.0
expect "no update_event" calls_is /api/project_analyses/update_event 0
finish

begin "5b placeholder: it moves to a newer analysis between the first fetch and the write"
scen "$root/placeholder3.json" "$(arr "$(an A3 "$C3" "$(ver "not provided")" 2)" "$(an A2 "$C2")" "$(an A1 "$C1")")"
run v1.9.0 "$root/placeholder3.json"
expect "exit 0" st 0
expect "created on A2" created A2 1.9.0
finish

begin "5b placeholder: update_event rejected with 403"
scen "$root/placeholder4.json" "$(arr "$(an A2 "$C2" "$(ver "not provided")")")" '{"updateEvent": {"status": 403, "body": {"errors": [{"msg": "Insufficient privileges"}]}}}'
run v1.9.0 "$root/placeholder4.json"
expect "exit 1" st 1
expect "status and API message" error_has "HTTP 403: Insufficient privileges"
finish

begin "5c another release's label on the same analysis is never overwritten"
scen "$root/other.json" "$(arr "$(an A2 "$C2" "$(ver 1.8.2)")" "$(an A1 "$C1")")"
run v1.9.0 "$root/other.json"
expect "exit 1" st 1
expect "names the label that is there" error_has "already has the version label 1.8.2"
expect "no create_event" calls_is /api/project_analyses/create_event 0
expect "no update_event" calls_is /api/project_analyses/update_event 0
finish

begin "5  already labelled: appears between the first fetch and the write (re-check)"
scen "$root/labelled4.json" "$(arr "$(an A2 "$C2" "$(ver 1.9.0 2)")" "$(an A1 "$C1")")"
run v1.9.0 "$root/labelled4.json"
expect "exit 0" st 0
expect "says already" has "already a version label on analysis A2"
expect "no create_event" calls_is /api/project_analyses/create_event 0
expect "two fetch rounds" rounds_ge 2
expect "diagnostic line" diag_line
finish

# === 6. pre-release ==========================================================================
begin "6  pre-release without a token: skipped, no request"
run v1.9.0-rc.1 "$root/exact.json" NO_TOKEN=1
expect "exit 0" st 0
expect "skipped line" has "skipped pre-release v1.9.0-rc.1"
expect "stub log empty" log_empty
finish

begin "6  pre-release with a token: skipped, no request, nothing printed"
run v1.9.0-rc.1 "$root/exact.json"
expect "exit 0" st 0
expect "skipped line" has "skipped pre-release v1.9.0-rc.1"
expect "stub log empty" log_empty
finish

# === 7. missing / invalid token ==============================================================
begin "7  missing token: unset"
run v1.9.0 "$root/exact.json" NO_TOKEN=1
expect "exit 1" st 1
expect "names SONAR_TOKEN" error_has "SONAR_TOKEN"
expect "stub log empty" log_empty
finish

begin "7  missing token: empty"
run v1.9.0 "$root/exact.json" SONAR_TOKEN=
expect "exit 1" st 1
expect "names SONAR_TOKEN" error_has "SONAR_TOKEN"
expect "stub log empty" log_empty
finish

begin "7b invalid token: validate answers valid:false"
scen "$root/invalid.json" "$history" '{"validate": {"status": 200, "body": {"valid": false}}}'
run v1.9.0 "$root/invalid.json"
expect "exit 1" st 1
expect "says not accepted" error_has "did not accept SONAR_TOKEN"
expect "only validate was called" logq '[.[].path] | unique == ["/api/authentication/validate"]'
expect "no wait" hasnt "waiting for the analysis"
finish

begin "7b invalid token: validate answers 401"
scen "$root/invalid2.json" "$history" '{"validate": {"status": 401, "body": {"errors": [{"msg": "Unauthorized"}]}}}'
run v1.9.0 "$root/invalid2.json"
expect "exit 1" st 1
expect "says not accepted, with the status" error_has "HTTP 401"
expect "only validate was called" logq '[.[].path] | unique == ["/api/authentication/validate"]'
finish

# === 8. the token is never printed ===========================================================
begin "8  token never printed: create_event fails with 401 and echoes the header"
scen "$root/echo.json" "$history" '{"createEvent": {"status": 401, "echoAuth": true, "body": {}}}'
run v1.9.0 "$root/echo.json"
expect "exit 1" st 1
expect "status shown" error_has "HTTP 401"
expect "echoed credential masked" has "***"
finish

begin "8  token never printed: search fails with 500 (no wait left)"
scen "$root/search500.json" "$history" '{"search": {"alwaysStatus": 500}}'
run v1.9.0 "$root/search500.json" WAIT_SECONDS=0
expect "exit 1" st 1
expect "status shown" error_has "HTTP 500"
finish

begin "8  token never printed: success path, token only in the Authorization header"
run v1.9.0 "$root/exact.json"
expect "exit 0" st 0
expect "curl was called through the shim" test -s "$rd/argv"
expect "every request carried the bearer token" all_authed
finish

begin "8  token never printed: a token with a space is refused without echo"
run v1.9.0 "$root/exact.json" "SONAR_TOKEN=bad token"
expect "exit 1" st 1
expect "names SONAR_TOKEN" error_has "SONAR_TOKEN"
expect "stub log empty" log_empty
finish

# === 9. paging ===============================================================================
begin "9  paging: the analysis of the tagged commit is on page 3"
scen "$root/paging.json" "$(arr "$(an A4 "$C4")" "$(an A3 "$C3")" "$(an AS1 "$S1")" "$(an A1 "$C1")" "$(an A2 "$C2")")" \
  '{"search": {"pageSize": 2}}'
run v1.9.0 "$root/paging.json"
expect "exit 0" st 0
expect "created on A2" created A2 1.9.0
expect "every search scoped to project and branch" search_scoped
expect "page 3 requested" logq 'any(.[]; .query.p == "3")'
finish

begin "9  paging: the existing label is on page 2"
scen "$root/paging2.json" "$(arr "$(an A4 "$C4")" "$(an A3 "$C3")" "$(an AS1 "$S1" "$(ver 1.9.0)")" "$(an A1 "$C1")" "$(an A2 "$C2")")" \
  '{"search": {"pageSize": 2}}'
run v1.9.0 "$root/paging2.json"
expect "exit 0" st 0
expect "says already, on AS1" has "already a version label on analysis AS1"
expect "no create_event" calls_is /api/project_analyses/create_event 0
finish

begin "9  paging: an overstated total and a server that ignores p end in a finite outcome"
scen "$root/cap.json" "$(arr "$(an A1 "$C1")")" '{"search": {"pageSize": 1, "overstateTotal": 1000, "ignorePage": true}}'
run v1.9.0 "$root/cap.json" MAX_PAGES=3
expect "exit 1, not a timeout" st 1
expect "cap warning" has "::warning::Stopped after 3 pages"
expect "manual route" error_has "Activity"
expect "never past page 3" logq 'all(.[] | select(.path == "/api/project_analyses/search"); (.query.p | tonumber) <= 3)'
finish

begin "9  paging: 2,000 analyses, more than one argument can hold"
jq -n --arg t "$FAKE_TOKEN" --arg c2 "$C2" '{token: $t, search: {pageSize: 500}, analyses:
  ([range(1999) | {key: "00000000-0000-0000-0000-\(. + 100000)", revision: "1234567890abcdef1234567890abcdef12345678", events: []}]
   + [{key: "A2", revision: $c2, events: []}])}' > "$root/many.json"
run v1.9.0 "$root/many.json" WAIT_SECONDS=0
expect "exit 0" st 0
expect "created on A2" created A2 1.9.0
finish

# === 10. tag shape ===========================================================================
begin "10 tag shape: latest"
run latest "$root/exact.json"
expect "exit 1" st 1
expect "says what a release tag looks like" error_has "vMAJOR.MINOR.PATCH"
expect "stub log empty" log_empty
finish

begin "10 tag shape: v1.9"
run v1.9 "$root/exact.json"
expect "exit 1" st 1
expect "stub log empty" log_empty
finish

begin "10b unknown tag: well-formed but not in the repository"
run v9.9.9 "$root/exact.json"
expect "exit 1" st 1
expect "names the tag" error_has "v9.9.9"
expect "stub log empty" log_empty
finish

# === 11. host guard ==========================================================================
begin "11 host guard: a non-loopback http host is refused before any request"
run v1.9.0 "$root/exact.json" SONAR_HOST_URL=http://example.com
expect "exit 1" st 1
expect "names SONAR_HOST_URL" error_has "SONAR_HOST_URL"
expect "curl was never called" test ! -s "$rd/argv"
finish

begin "11 host guard: a look-alike of localhost is refused"
run v1.9.0 "$root/exact.json" SONAR_HOST_URL=http://localhost.example.com
expect "exit 1" st 1
expect "curl was never called" test ! -s "$rd/argv"
finish

# === 12. create_event rejected ===============================================================
begin "12 create_event rejected with 403"
scen "$root/forbidden.json" "$history" '{"createEvent": {"status": 403, "body": {"errors": [{"msg": "Insufficient privileges"}]}}}'
run v1.9.0 "$root/forbidden.json"
expect "exit 1" st 1
expect "status in the message" error_has "HTTP 403"
expect "API message shown" error_has "Insufficient privileges"
finish

# === 13. search errors =======================================================================
begin "13 search errors: a 500 in the first round is retried"
scen "$root/retry.json" "$history" '{"search": {"failRounds": [1], "failStatus": 500}}'
run v1.9.0 "$root/retry.json"
expect "exit 0" st 0
expect "created on A2" created A2 1.9.0
expect "the failure was reported" has "search failed"
finish

begin "13 search errors: a 500 in the only attempt is retried"
scen "$root/retry2.json" "$history" '{"search": {"failRounds": [1, 2], "failStatus": 500}}'
run v1.9.0 "$root/retry2.json" WAIT_SECONDS=0
expect "exit 0" st 0
expect "created on A2" created A2 1.9.0
finish

begin "13 search errors: a 502 in the check right before writing is retried"
scen "$root/retry3.json" "$history" '{"search": {"failRounds": [2], "failStatus": 502}}'
run v1.9.0 "$root/retry3.json"
expect "exit 0" st 0
expect "created on A2" created A2 1.9.0
finish

begin "13 token check: a 503 is retried"
scen "$root/validate503.json" "$history" '{"validate": {"failTimes": 2}}'
run v1.9.0 "$root/validate503.json"
expect "exit 0" st 0
expect "created on A2" created A2 1.9.0
finish

begin "13 token check: a lasting 503 does not blame the token"
scen "$root/validate503b.json" "$history" '{"validate": {"failTimes": 99}}'
run v1.9.0 "$root/validate503b.json"
expect "exit 1" st 1
expect "says it could not be reached" error_has "could not be reached"
expect "does not say the token was refused" hasnt "did not accept"
expect "gives up after four tries" calls_is /api/authentication/validate 4
finish

for code in 401 403; do
  begin "13 search errors: $code fails at once"
  scen "$root/search$code.json" "$history" "{\"search\": {\"alwaysStatus\": $code}}"
  run v1.9.0 "$root/search$code.json"
  expect "exit 1" st 1
  expect "status in the message" error_has "HTTP $code"
  expect "one search only" logq '[.[] | select(.path == "/api/project_analyses/search")] | length == 1'
  expect "no wait" hasnt "waiting for the analysis"
  finish
done

echo
if [[ "$failures" -gt 0 ]]; then
  echo "$failures case(s) failed"
  exit 1
fi
echo "all cases passed"
