#!/usr/bin/env bash
# Starts (up) or removes (down) the one Postgres, Keycloak and Mailpit that every Stryker test process of
# a backend mutation run shares. BuddyApiFixture then runs in its external-infrastructure mode and creates
# its own database, realm and admin client inside them (see Fixtures/ExternalInfraSettings.cs).
#
# Usage: infra.sh up [--concurrency N] [--env-file FILE]
#        infra.sh down [--env-file FILE]
#        infra.sh check [--env-file FILE]
#
# `check` exits 0 when the three containers run (Keycloak not OOMKilled) and Postgres, Keycloak and
# Mailpit answer; otherwise it exits 1 and names the failing part on stderr. It never calls `down`.
#
# `up` writes the four BUDDY_TEST_INFRA_* variables to FILE as KEY=value lines (the format of
# $GITHUB_ENV; a connection string has `;`, so to load them into a shell use
# `while IFS= read -r l; do export "$l"; done < FILE`). `down` is idempotent: a second call, or one after
# a killed run, exits 0.
#
# Environment: INFRA_ENV_FILE (default ${RUNNER_TEMP:-${TMPDIR:-/tmp}}/buddy-mutation-infra.env),
# INFRA_PREFIX (container name prefix), INFRA_WAIT_SECONDS (health wait per container, default 300).
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fixture="$here/../Fixtures/BuddyApiFixture.cs"
prefix="${INFRA_PREFIX:-buddy-mutation-infra}"
env_file="${INFRA_ENV_FILE:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}/buddy-mutation-infra.env}"
wait_seconds="${INFRA_WAIT_SECONDS:-300}"
concurrency=4

# Same heap and memory limit as the per-process fixture, raised for a Keycloak that hosts one realm per
# test process (it held 1.2 GiB after about 30 realms; batch.mjs starts fresh containers per batch).
keycloak_heap="-Xms128m -Xmx1g"
keycloak_memory="2g"
postgres_image="postgres:18"
mailpit_image="axllent/mailpit:latest"
pool_size=10 # Maximum Pool Size per test process, ExternalInfraSettings.MaximumPoolSize

die() { echo "infra.sh: $*" >&2; exit 2; }

command="${1:-}"
[ -n "$command" ] || die "usage: infra.sh up|down|check [--concurrency N] [--env-file FILE]"
shift
while [ $# -gt 0 ]; do
  case "$1" in
    --concurrency) concurrency="${2:-}"; shift 2 ;;
    --env-file) env_file="${2:-}"; shift 2 ;;
    *) die "unknown argument: $1" ;;
  esac
done
case "$concurrency" in ''|*[!0-9]*|0) die "--concurrency must be a positive integer" ;; esac

names=("$prefix-postgres" "$prefix-keycloak" "$prefix-mailpit")

down() {
  docker rm -f -v "${names[@]}" >/dev/null 2>&1 || true
  rm -f "$env_file"
}

wait_for() { # <name> <command...>
  local name="$1" waited=0
  shift
  until "$@" >/dev/null 2>&1; do
    if [ "$waited" -ge "$wait_seconds" ]; then
      echo "infra.sh: $name was not healthy after ${wait_seconds}s" >&2
      docker logs --tail 40 "$prefix-${name}" >&2 2>&1 || true
      down
      exit 1
    fi
    sleep 2
    waited=$((waited + 2))
  done
}

host_port() { # <container> <container port>
  docker port "$1" "$2/tcp" | head -n 1 | sed 's/.*://'
}

up() {
  local keycloak_image
  keycloak_image="$(sed -n 's/.*KeycloakImage = "\([^"]*\)".*/\1/p' "$fixture" | head -n 1)"
  [ -n "$keycloak_image" ] || die "cannot read BuddyApiFixture.KeycloakImage from $fixture"

  down # a leftover of an earlier run would clash on the container names

  # Each test process hosts its own Marten pool (capped at $pool_size); several hosts per process can add
  # more, so leave room for four times the cap and never go below Postgres' default of 100.
  local max_connections=$((concurrency * pool_size * 4))
  [ "$max_connections" -ge 100 ] || max_connections=100

  docker run -d --name "${names[0]}" --label buddy-mutation-infra=1 \
    -e POSTGRES_PASSWORD=postgres -p 127.0.0.1::5432 \
    "$postgres_image" -c "max_connections=$max_connections" >/dev/null || die "cannot start Postgres"

  # Like the fixture's Keycloak: start-dev, the bootstrap admin that GetAdminTokenAsync logs in with, a capped heap.
  docker run -d --name "${names[1]}" --label buddy-mutation-infra=1 \
    -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin \
    -e "JAVA_OPTS_KC_HEAP=$keycloak_heap" --memory "$keycloak_memory" -p 127.0.0.1::8080 \
    "$keycloak_image" start-dev >/dev/null || { down; die "cannot start Keycloak"; }

  docker run -d --name "${names[2]}" --label buddy-mutation-infra=1 \
    -p 127.0.0.1::1025 -p 127.0.0.1::8025 \
    "$mailpit_image" >/dev/null || { down; die "cannot start Mailpit"; }

  local pg_port kc_port mp_smtp mp_http
  pg_port="$(host_port "${names[0]}" 5432)"
  kc_port="$(host_port "${names[1]}" 8080)"
  mp_smtp="$(host_port "${names[2]}" 1025)"
  mp_http="$(host_port "${names[2]}" 8025)"

  wait_for postgres docker exec "${names[0]}" pg_isready -U postgres
  wait_for keycloak curl -fsS "http://127.0.0.1:$kc_port/realms/master"
  wait_for mailpit curl -fsS "http://127.0.0.1:$mp_http/api/v1/info"

  mkdir -p "$(dirname "$env_file")"
  {
    echo "BUDDY_TEST_INFRA_POSTGRES=Host=127.0.0.1;Port=$pg_port;Username=postgres;Password=postgres;Database=postgres"
    echo "BUDDY_TEST_INFRA_KEYCLOAK=http://127.0.0.1:$kc_port"
    echo "BUDDY_TEST_INFRA_MAILPIT_HTTP=http://127.0.0.1:$mp_http"
    echo "BUDDY_TEST_INFRA_MAILPIT_SMTP=127.0.0.1:$mp_smtp"
  } > "$env_file"

  echo "infra up: postgres max_connections=$max_connections (pool cap $pool_size per process, concurrency $concurrency)," \
    "keycloak heap '$keycloak_heap' in $keycloak_memory, image $keycloak_image; variables in $env_file"
}

# One retry after 5 s (INFRA_CHECK_RETRY_SECONDS) so a briefly slow Keycloak does not discard a good batch.
check_once() {
  local n running oom
  for n in "${names[@]}"; do
    running="$(docker inspect -f '{{.State.Running}}' "$n" 2>/dev/null)" || running=""
    [ "$running" = "true" ] || { echo "infra.sh: $n is not running" >&2; return 1; }
  done
  oom="$(docker inspect -f '{{.State.OOMKilled}}' "${names[1]}" 2>/dev/null)"
  [ "$oom" != "true" ] || { echo "infra.sh: ${names[1]} was OOMKilled" >&2; return 1; }
  docker exec "${names[0]}" pg_isready -U postgres >/dev/null 2>&1 || { echo "infra.sh: postgres does not accept connections" >&2; return 1; }
  # pg_isready also succeeds when every connection is taken, so look for refused connections in the log
  if docker logs "${names[0]}" 2>&1 | grep -E 'too many clients|remaining connection slots are reserved' >/dev/null; then
    echo "infra.sh: postgres ran out of connections" >&2
    return 1
  fi
  [ -f "$env_file" ] || { echo "infra.sh: env file $env_file is missing" >&2; return 1; }
  local kc mp
  kc="$(sed -n 's/^BUDDY_TEST_INFRA_KEYCLOAK=//p' "$env_file")"
  mp="$(sed -n 's/^BUDDY_TEST_INFRA_MAILPIT_HTTP=//p' "$env_file")"
  curl -fsS --max-time 10 "$kc/realms/master" >/dev/null 2>&1 || { echo "infra.sh: keycloak does not answer at $kc" >&2; return 1; }
  curl -fsS --max-time 10 "$mp/api/v1/info" >/dev/null 2>&1 || { echo "infra.sh: mailpit does not answer at $mp" >&2; return 1; }
}

check() {
  check_once && return 0
  sleep "${INFRA_CHECK_RETRY_SECONDS:-5}"
  check_once
}

case "$command" in
  up) up ;;
  down) down ;;
  check) check || exit 1 ;;
  *) die "unknown command: $command (up|down|check)" ;;
esac
