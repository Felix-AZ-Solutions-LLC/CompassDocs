#!/usr/bin/env bash
# The data tests on another date (RELEASE-TESTING.md, "Building it", 4).
#
#   test/release/clock.sh "2028-02-29 11:00" [test:integration arguments…]
#
# PostgreSQL and the tests are moved by the same amount (clock.c), so they agree
# with each other the whole run, and the date goes on from there: a run that
# starts ten minutes to midnight sees midnight. The database server is a private
# one on port 5544, made for the run and removed after it. Needs PostgreSQL 16
# and a C compiler; GitHub's machines have both.
set -euo pipefail

when="$1"; shift
port="${CLOCK_PORT:-5544}"
bin="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -n1)}"
# A server won't run as root; GitHub's runner isn't.
as=(); [ "$(id -u)" = 0 ] && as=(setpriv --reuid postgres --regid postgres --init-groups)

dir="$(mktemp -d /tmp/compass-clock.XXXXXX)"
chmod 755 "$dir"
azurite=""
stop() { [ -z "$azurite" ] || kill "$azurite" 2>/dev/null || true; "${as[@]}" env -u LD_PRELOAD "$bin/pg_ctl" -D "$dir/pg/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"; }
trap stop EXIT
cc -shared -fPIC -O2 -o "$dir/clock.so" "$(dirname "$0")/clock.c" -ldl
mkdir "$dir/pg"
# With a password: tests of sign-in to the database need one to get wrong.
echo compass > "$dir/pg/password"
[ "$(id -u)" = 0 ] && chown -R postgres "$dir/pg"

# The blob file store's tests need Azurite (see e2e.yml). Fetched while the date is right: on another, npm's certificate has expired.
[ "${CI:-}" = true ] && npm install --silent --no-save --no-audit --no-fund --prefix "$dir/azurite" azurite@3.37.0

export CLOCK_MOVE="$(( $(date -u -d "$when UTC" +%s) - $(date +%s) ))" LD_PRELOAD="$dir/clock.so"
"${as[@]}" "$bin/initdb" -D "$dir/pg/data" -U compass --auth=scram-sha-256 --pwfile="$dir/pg/password" -E UTF8 --locale=C.UTF-8 >/dev/null
# Nothing here outlives the run, so the server needn't wait for the disk.
"${as[@]}" "$bin/pg_ctl" -D "$dir/pg/data" -l "$dir/pg/log" -w \
  -o "-p $port -k $dir/pg -c listen_addresses=127.0.0.1 -c fsync=off -c full_page_writes=off -c max_connections=300" start >/dev/null || { cat "$dir/pg/log"; exit 1; }
export DATABASE_URL="postgresql://compass:compass@127.0.0.1:$port/postgres"

there="$("$bin/psql" "$DATABASE_URL" -Atc "SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI')")"
here="$(node -p "new Date().toISOString().slice(0, 16).replace('T', ' ')")"
echo "The clock says $here here and $there in the database."
[ "${here:0:10}" = "${when:0:10}" ] && [ "${there:0:10}" = "${when:0:10}" ] || { echo "The clock did not move to $when."; exit 1; }

# On the same clock as the tests: requests are signed with the time.
if [ "${CI:-}" = true ]; then
  "$dir/azurite/node_modules/.bin/azurite-blob" --silent --disableTelemetry --skipApiVersionCheck --loose --location "$dir/azurite/data" --blobHost 127.0.0.1 --blobPort 10000 &
  azurite=$!
  for i in $(seq 1 60); do (echo > /dev/tcp/127.0.0.1/10000) 2>/dev/null && break; [ "$i" = 60 ] && { echo "Azurite did not start."; exit 1; }; sleep 1; done
fi

node test/support/run.mjs "$@"
