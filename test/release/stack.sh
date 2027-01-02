# CompassDocs installed in Docker the way a customer does it: the one-line
# installer, then `docker compose`. Sourced by fresh.sh and update.sh.
#
# What to install comes from the environment:
#   EDITION   community (default) or enterprise
#   IMAGE     an image to run in place of the published one (a PR's own build)
#   SOURCE    where the installer and the compose files come from (default:
#             this checkout's commit on GitHub; "main" is what customers get)
#
# Every stack gets what the smallest server we recommend has, 2 cores and 4 GB
# for everything (docs: self-hosting/docker), so what passes, passes on that.

set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
EDITION="${EDITION:-community}"
SOURCE="${SOURCE:-$(git -C "$HERE" rev-parse HEAD)}"
RAW="https://raw.githubusercontent.com/Felix-AZ-Solutions-LLC/CompassDocs/$SOURCE"
ADMIN=check_admin
ADMIN_PASSWORD='Check-Admin!2468'
STACKS=()

step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
fail() { echo "::error::$*"; exit 1; }

# A failing check says what the server said.
trap 'code=$?; if [ $code != 0 ]; then for d in "${STACKS[@]}"; do echo "::group::$d: the last of its log"; (cd "$d" && docker compose ps -a && docker compose logs --no-color --tail 200); echo "::endgroup::"; done; fi' EXIT

# install <folder> <port> <version> [image]: runs the installer there and waits until it is ready.
install() {
  local dir="$1" port="$2" version="$3" image="${4:-}"
  mkdir -p "$dir"
  STACKS+=("$(cd "$dir" && pwd)")
  cat > "$dir/docker-compose.override.yml" <<EOF
services:
  db:
    ports: ["127.0.0.1:$((port + 2100)):5432"]
    mem_limit: 1g
  app:
    ${image:+image: $image}
    mem_limit: 2560m
    cpus: 2
EOF
  # FILES_DISK: how big the disk for uploaded files is (gone with the container, so for one run only).
  [ -z "${FILES_DISK:-}" ] || printf 'volumes:\n  compassdocs_uploads:\n    driver: local\n    driver_opts: {type: tmpfs, device: tmpfs, o: "size=%s,uid=1001,gid=1001"}\n' "$FILES_DISK" >> "$dir/docker-compose.override.yml"
  curl -fsSL "$RAW/install.sh" | sed "s|^REPO_RAW=.*|REPO_RAW=\"$RAW\"|" > "$dir/install.sh"
  # The installer writes PORT=3000 once; a second stack on this machine needs its own.
  (cd "$(dirname "$dir")" && COMPASSDOCS_DIR="$(basename "$dir")" PORT="$port" COMPASSDOCS_EDITION="$EDITION" \
    COMPASSDOCS_VERSION="$version" COMPASSDOCS_EE_VERSION="$version" bash "$dir/install.sh")
  printf 'PORT=%s\nCOMPASSDOCS_VERSION=%s\nCOMPASSDOCS_EE_VERSION=%s\n' "$port" "$version" "$version" > "$dir/.env.new"
  grep -vE '^(PORT|COMPASSDOCS_VERSION|COMPASSDOCS_EE_VERSION)=' "$dir/.env" >> "$dir/.env.new" && mv "$dir/.env.new" "$dir/.env"
  ready "$dir" "$port"
  is_version "$port" "$version"
}

# is_version <port> <version>: the server says it is that release; a build of main, and "latest" after
# publishing, is this checkout's. Without it an old download could pass for the new one.
is_version() {
  local want="$2" got
  [[ "$want" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || want="$(node -p "require('$HERE/package.json').version")"
  got="$(curl -sf "http://localhost:$1/healthz" | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).version')"
  [ "$got" = "$want" ] || fail "This should be $want ($2), and it says it is $got."
  echo "✓ It is $got"
}

# ready <folder> <port>: until /readyz says so; a server that gave up fails at once.
ready() {
  local i
  for i in $(seq 1 90); do
    curl -sf "http://localhost:$2/readyz" > /dev/null && return 0
    [ "$(cd "$1" && docker compose ps -a --format '{{.State}}' app)" = exited ] && fail "The server in $1 stopped while it was starting."
    sleep 2
  done
  fail "The server in $1 was not ready after three minutes: $(curl -s "http://localhost:$2/readyz")"
}

# errors <folder>: what the server logged as an error, which is a failure whatever the pages say.
errors() {
  local found
  found="$(cd "$1" && docker compose logs --no-color app | grep -E '"level":"error"|^app-[0-9]+ +\| *(Error|TypeError|ReferenceError|error:)|Unhandled|ECONNREFUSED' || true)"
  [ -z "$found" ] || { echo "$found" | head -40; fail "The server logged errors."; }
}

database() { echo "postgresql://compass:$(grep '^POSTGRES_PASSWORD=' "$1/.env" | cut -d= -f2)@127.0.0.1:$(($2 + 2100))/compassdocs"; }
