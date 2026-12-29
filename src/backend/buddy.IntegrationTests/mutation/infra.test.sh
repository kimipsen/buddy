#!/usr/bin/env bash
# Tests infra.sh against a stub `docker` and `curl` (no containers). Usage: bash infra.test.sh
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$here/infra.sh"
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT

mkdir -p "$root/bin"
cat > "$root/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$STUB_DIR/docker.log"
case "$1" in
  port)
    case "$2" in
      *postgres) echo "127.0.0.1:41001" ;;
      *keycloak) echo "127.0.0.1:41002" ;;
      *mailpit) case "$3" in 1025/tcp) echo "127.0.0.1:41003" ;; *) echo "127.0.0.1:41004" ;; esac ;;
    esac ;;
  inspect)
    case "$*" in
      *OOMKilled*) [ "${STUB_OOM:-false}" = "true" ] && echo true || echo false ;;
      *) case "$STUB_STOPPED" in *"${@: -1}"*) echo false ;; *) echo true ;; esac ;;
    esac ;;
  exec) exit "${STUB_PG_READY:-0}" ;;
  logs) echo "${STUB_PG_LOG:-ready}" ;;
esac
exit 0
STUB
cat > "$root/bin/curl" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$STUB_DIR/curl.log"
exit "${STUB_CURL_EXIT:-0}"
STUB
chmod +x "$root/bin/docker" "$root/bin/curl"

failures=0
n=0
fail() { echo "FAIL: $1"; failures=$((failures + 1)); }
expect_contains() { # <name> <file> <text>
  grep -qF -- "$3" "$2" 2>/dev/null || fail "$1: '$3' not found in $2"
}

# run <name> <expected exit> <args...>; leaves $d (the case dir) and $out set
run() {
  local name="$1" expected="$2"
  shift 2
  n=$((n + 1))
  d="$root/case$n"
  mkdir -p "$d"
  : > "$d/docker.log"
  env PATH="$root/bin:$PATH" STUB_DIR="$d" INFRA_ENV_FILE="${INFRA_ENV_FILE_OVERRIDE:-$d/infra.env}" \
    INFRA_WAIT_SECONDS=2 "$@" > "$d/out" 2>&1
  local actual=$?
  [ "$actual" -eq "$expected" ] || fail "$name: exit $actual, expected $expected ($(cat "$d/out"))"
}

# up: starts the three containers and writes the four variables
run "up" 0 bash "$script" up --concurrency 4
log="$d/docker.log"
env_file="$d/infra.env"
expect_contains "up" "$log" "run -d --name buddy-mutation-infra-postgres"
expect_contains "up" "$log" "run -d --name buddy-mutation-infra-keycloak"
expect_contains "up" "$log" "run -d --name buddy-mutation-infra-mailpit"
# Keycloak starts like the fixture: start-dev, the bootstrap admin GetAdminTokenAsync uses, a capped heap
expect_contains "up keycloak" "$log" "KC_BOOTSTRAP_ADMIN_USERNAME=admin"
expect_contains "up keycloak" "$log" "KC_BOOTSTRAP_ADMIN_PASSWORD=admin"
expect_contains "up keycloak" "$log" "JAVA_OPTS_KC_HEAP=-Xms128m -Xmx1g"
expect_contains "up keycloak" "$log" "--memory 2g"
expect_contains "up keycloak" "$log" "start-dev"
# the image comes from BuddyApiFixture.KeycloakImage, the single source of truth
image="$(sed -n 's/.*KeycloakImage = "\([^"]*\)".*/\1/p' "$here/../Fixtures/BuddyApiFixture.cs" | head -n 1)"
[ -n "$image" ] || fail "the fixture has no KeycloakImage"
expect_contains "up keycloak image" "$log" "$image start-dev"
# max_connections follows the concurrency: 4 x 10 x 4 = 160
expect_contains "up postgres" "$log" "max_connections=160"
expect_contains "up output" "$d/out" "max_connections=160"
expect_contains "env file" "$env_file" "BUDDY_TEST_INFRA_POSTGRES=Host=127.0.0.1;Port=41001;Username=postgres;Password=postgres;Database=postgres"
expect_contains "env file" "$env_file" "BUDDY_TEST_INFRA_KEYCLOAK=http://127.0.0.1:41002"
expect_contains "env file" "$env_file" "BUDDY_TEST_INFRA_MAILPIT_HTTP=http://127.0.0.1:41004"
expect_contains "env file" "$env_file" "BUDDY_TEST_INFRA_MAILPIT_SMTP=127.0.0.1:41003"
[ "$(wc -l < "$env_file")" -eq 4 ] || fail "env file: expected exactly four variables"

# a low concurrency never goes under Postgres' default of 100
run "up low concurrency" 0 bash "$script" up --concurrency 1
expect_contains "up low" "$d/docker.log" "max_connections=100"

# down removes the containers and the file; a second down, with nothing left, exits 0 as well
run "down" 0 bash "$script" down
expect_contains "down" "$d/docker.log" "rm -f -v buddy-mutation-infra-postgres buddy-mutation-infra-keycloak buddy-mutation-infra-mailpit"
[ ! -e "$d/infra.env" ] || fail "down: the env file is still there"
run "second down" 0 bash "$script" down

# down after a killed run: the env file is gone but docker rm -f of missing containers fails; still 0
run "down with nothing running" 0 env PATH="$root/bin:$PATH" bash "$script" down

# a container that never gets healthy fails the run and cleans up
run "unhealthy keycloak" 1 env STUB_CURL_EXIT=22 bash "$script" up
expect_contains "unhealthy" "$d/out" "keycloak was not healthy"
expect_contains "unhealthy cleanup" "$d/docker.log" "rm -f -v"
[ ! -e "$d/infra.env" ] || fail "unhealthy: an env file was left behind"

# check: healthy, then each failing part (INFRA_CHECK_RETRY_SECONDS=0 skips the 5 s retry)
run "up for check" 0 bash "$script" up
chk() { # <name> <expected exit> <env assignments...>
  local name="$1" expected="$2"
  shift 2
  n=$((n + 1))
  local cd="$d"
  env PATH="$root/bin:$PATH" STUB_DIR="$cd" INFRA_ENV_FILE="$cd/infra.env" INFRA_CHECK_RETRY_SECONDS=0 "$@" \
    bash "$script" check > "$cd/check.out" 2>&1
  local actual=$?
  [ "$actual" -eq "$expected" ] || fail "$name: exit $actual, expected $expected ($(cat "$cd/check.out"))"
}
: > "$d/docker.log" # the up above removed leftovers; only the checks count for the no-down rule
chk "check healthy" 0 STUB_X=1
chk "check stopped container" 1 STUB_STOPPED=buddy-mutation-infra-mailpit
expect_contains "check stopped" "$d/check.out" "buddy-mutation-infra-mailpit is not running"
chk "check oom" 1 STUB_OOM=true
expect_contains "check oom" "$d/check.out" "OOMKilled"
chk "check pg_isready" 1 STUB_PG_READY=1
expect_contains "check pg" "$d/check.out" "postgres does not accept"
chk "check out of connections" 1 STUB_PG_LOG="FATAL:  sorry, too many clients already"
expect_contains "check connections" "$d/check.out" "ran out of connections"
chk "check curl" 1 STUB_CURL_EXIT=22
expect_contains "check curl" "$d/check.out" "keycloak does not answer"
if grep -q "rm -f" "$d/docker.log"; then fail "check must not call down"; fi

# bad arguments
run "no command" 2 bash "$script"
run "unknown command" 2 bash "$script" sideways
run "bad concurrency" 2 bash "$script" up --concurrency zero

if [ "$failures" -ne 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "infra.test.sh: all $n cases passed"
