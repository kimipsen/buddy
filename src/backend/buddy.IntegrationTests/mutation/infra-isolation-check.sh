#!/usr/bin/env bash
# Proves the isolation of BuddyApiFixture's external-infrastructure mode: two `dotnet test` processes run at
# once against one infra (mutation/infra.sh up), both must pass, and no test database, realm or admin
# client may be left behind. Usage: bash infra-isolation-check.sh [FILTER]
# FILTER is a `dotnet test --filter` expression; the default is the MCP tests, which list and delete every
# dynamically registered client of the realm and so fail if two processes ever shared one.
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
env_file="${INFRA_ENV_FILE:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}/buddy-mutation-infra.env}"
filter="${1:-FullyQualifiedName~Features.Mcp.}"
[ -f "$env_file" ] || { echo "no $env_file: run infra.sh up first" >&2; exit 2; }
while IFS= read -r line; do export "$line"; done < "$env_file"

logs="$(mktemp -d)"
trap 'rm -rf "$logs"' EXIT
cd "$here/.." || exit 2

dotnet test --no-build --filter "$filter" > "$logs/a.log" 2>&1 &
pid_a=$!
dotnet test --no-build --filter "$filter" > "$logs/b.log" 2>&1 &
pid_b=$!
wait "$pid_a"; code_a=$?
wait "$pid_b"; code_b=$?
tail -n 3 "$logs/a.log" "$logs/b.log"

status=0
[ "$code_a" -eq 0 ] && [ "$code_b" -eq 0 ] || { echo "FAIL: a test process failed ($code_a, $code_b)"; status=1; }

dbs="$(docker exec "${INFRA_PREFIX:-buddy-mutation-infra}-postgres" psql -U postgres -Atc "select datname from pg_database where datname like 'buddy_test_%'" 2>/dev/null || true)"
[ -z "$dbs" ] || { echo "FAIL: databases left behind: $dbs"; status=1; }

token="$(curl -fsS -d grant_type=password -d client_id=admin-cli -d username=admin -d password=admin \
  "$BUDDY_TEST_INFRA_KEYCLOAK/realms/master/protocol/openid-connect/token" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')"
realms="$(curl -fsS -H "Authorization: Bearer $token" "$BUDDY_TEST_INFRA_KEYCLOAK/admin/realms" | grep -o '"realm":"buddy-test-[^"]*"' || true)"
[ -z "$realms" ] || { echo "FAIL: realms left behind: $realms"; status=1; }
clients="$(curl -fsS -H "Authorization: Bearer $token" "$BUDDY_TEST_INFRA_KEYCLOAK/admin/realms/master/clients?search=true&clientId=buddy-admin-cli-" | grep -o '"clientId":"buddy-admin-cli-[^"]*"' || true)"
[ -z "$clients" ] || { echo "FAIL: admin clients left behind: $clients"; status=1; }

[ "$status" -eq 0 ] && echo "isolation check passed: two processes, one infra, nothing left behind"
exit "$status"
