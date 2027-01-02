#!/usr/bin/env bash
# The sample company (test/sample) in a server of its own, from a build's
# folder: what the checks of screens and speed look at (RELEASE-TESTING.md 13, 14).
#
#   test/release/company.sh start <folder of the build> <port> [the company's --now]
#   test/release/company.sh errors <port>     fails when the server logged any
#   test/release/company.sh stop <port>
#
# The folder is .next/standalone as e2e.yml packs it: start.cjs beside
# server.js, and test-licence in it when it is a licensed build. The database
# is company_<port> on the server DATABASE_SERVER names. Files, the log and the
# process id are in $RUN/company-<port> (RUN: RUNNER_TEMP, or .next/company).

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
server="${DATABASE_SERVER:-postgresql://postgres:postgres@127.0.0.1:5432}"
run() { echo "${RUN:-${RUNNER_TEMP:-$PWD/.next/company}}/company-$1"; }

stop() {
  local at; at="$(run "$1")"
  [ -f "$at/pid" ] || return 0
  kill "$(cat "$at/pid")" 2>/dev/null || true
  while kill -0 "$(cat "$at/pid")" 2>/dev/null; do sleep 0.2; done
  rm "$at/pid"
}

start() {
  local build="$1" port="$2" at; at="$(run "$2")"
  [ ! -f "$build/test-licence" ] || export COMPASSDOCS_LICENSE_KEY="$(cat "$build/test-licence")"
  # Nothing goes out (offline.cjs), through a proxy neither. The rest as for the browser tests: nothing from the
  # website, and checks are quicker than people are.
  unset HTTPS_PROXY https_proxy HTTP_PROXY http_proxy
  DATABASE_URL="$server/company_$port" COMPASSDOCS_UPLOAD_DIR="$at/uploads" PORT="$port" HOSTNAME=127.0.0.1 \
    COMPASSDOCS_ADMIN_USER=check_admin COMPASSDOCS_ADMIN_PASSWORD='Check-Admin!2468' \
    COMPASSDOCS_WHATS_NEW_URL=off COMPASSDOCS_TEST_REQUEST_LIMIT_SCALE=100 COMPASSDOCS_LOG_FORMAT=json \
    node --require "$PWD/test/release/offline.cjs" "$build/start.cjs" >> "$at/server.log" 2>&1 &
  echo $! > "$at/pid"
  for _ in $(seq 1 120); do
    curl -sf -o /dev/null "http://127.0.0.1:$port/readyz" && return 0
    kill -0 "$(cat "$at/pid")" 2>/dev/null || break
    sleep 0.5
  done
  tail -n 50 "$at/server.log"
  echo "::error::The server of $build did not start."
  exit 1
}

case "${1:-}" in
  stop) stop "$2" ;;
  errors)
    found="$(grep '"level":"error"' "$(run "$2")/server.log" || true)"
    [ -z "$found" ] || { echo "$found" | head -n 40; echo "::error::The server logged errors."; exit 1; }
    echo "The server logged no errors."
    ;;
  start)
    build="$2" port="$3" at="$(run "$3")"
    stop "$port"
    rm -rf "${at:?}/uploads" "$at/server.log"
    mkdir -p "$at/uploads"
    psql -q "$server/postgres" -c "DROP DATABASE IF EXISTS company_$port WITH (FORCE)" -c "CREATE DATABASE company_$port" 2> /dev/null
    start "$build" "$port" # makes its tables
    stop "$port"
    npx tsx --tsconfig ./tsconfig.test.json test/sample/load.ts --older --db "$server/company_$port" --uploads "$at/uploads" ${4:+--now "$4"} > "$at/loaded.json"
    start "$build" "$port"
    echo "The sample company is at http://127.0.0.1:$port, its database at $server/company_$port"
    ;;
  *) echo "Use: company.sh start <build> <port> [now] | errors <port> | stop <port>"; exit 2 ;;
esac
