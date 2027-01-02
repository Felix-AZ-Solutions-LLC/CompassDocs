#!/usr/bin/env bash
# A new customer, from nothing to a first document (RELEASE-TESTING.md 2.1, 2.3, 2.4, 2.5, 2.6, 6.3).
#
#   test/release/fresh.sh <folder> <version>      environment: see stack.sh
source "$(dirname "$0")/stack.sh"
dir="$1"; version="$2"; port=3000

step "The installer, $EDITION edition, version $version"
install "$dir" "$port" "$version" "${IMAGE:-}"
cd "$HERE"

step "Setup in the browser: administrator, sign in, space, document"
token="$(cd "$dir" && docker compose logs --no-color app | grep -oiE '[A-Z0-9]{5}(-[A-Z0-9]{5}){3}' | tail -n1)"
[ -n "$token" ] || fail "The setup token is not in the log, where the installer says it is."
node test/release/first-day.mjs "http://localhost:$port" "$ADMIN" "$ADMIN_PASSWORD" "$token" "$EDITION"

step "Every page, with next to nothing in it"
node test/release/walk.mjs "http://localhost:$port" "$ADMIN" "$ADMIN_PASSWORD" --fresh

step "Running the installer again changes nothing, and the document is still there"
before="$(cat "$dir/.env")"
install "$dir" "$port" "$version" "${IMAGE:-}"
[ "$(sort <<< "$before")" = "$(sort "$dir/.env")" ] || fail "The second run changed .env."
node test/release/first-day.mjs "http://localhost:$port" "$ADMIN" "$ADMIN_PASSWORD" still-there "$EDITION"

step "A full disk: an upload is refused in words, and writing goes on"
# A second install beside it whose files are on an 8 MB disk (a new server takes files of up to 10 MB).
small="$dir-small"
(cd "$dir" && docker compose stop)
COMPASSDOCS_ADMIN_USER="$ADMIN" COMPASSDOCS_ADMIN_PASSWORD="$ADMIN_PASSWORD" FILES_DISK=8m install "$small" 3100 "$version" "${IMAGE:-}"
node test/release/first-day.mjs http://localhost:3100 "$ADMIN" "$ADMIN_PASSWORD" full-disk "$EDITION"
