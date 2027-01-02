#!/usr/bin/env bash
# An existing customer, with the sample company inside (RELEASE-TESTING.md 3.1 to 3.7, 15.3).
#
#   test/release/update.sh <folder> <from version> <to version>      environment: see stack.sh
#
# Installs <from>, loads the company, makes a backup, updates to <to>, and
# compares what is there before and after. Then once more <from> on the updated
# data (going back is safe), <to> again, and the backup on a clean server.
source "$(dirname "$0")/stack.sh"
dir="$1"; from="$2"; to="$3"; port=3000
export COMPASSDOCS_ADMIN_USER="$ADMIN" COMPASSDOCS_ADMIN_PASSWORD="$ADMIN_PASSWORD"
tsx=(npx tsx --tsconfig ./tsconfig.test.json)
url="http://localhost:$port"

# counts <folder> <port> <file>: what is there, files on disk included.
counts() {
  rm -rf "$1.files" && mkdir "$1.files"
  (cd "$1" && docker compose cp app:/uploads/. "$1.files")
  "${tsx[@]}" test/sample/counts.ts --db "$(database "$1" "$2")" --uploads "$1.files" > "$3"
}
# version <folder> <port> <version>: the documented update, docker compose pull and up.
version() {
  sed -i -E "s/^(COMPASSDOCS(_EE)?_VERSION)=.*/\1=$3/" "$1/.env"
  if [ "$3" = "$to" ] && [ -n "${IMAGE:-}" ]; then sed -i "s|^  app:|&\n    image: $IMAGE|" "$1/docker-compose.override.yml"; else sed -i '/^    image: /d' "$1/docker-compose.override.yml"; fi
  (cd "$1" && docker compose pull -q app && docker compose up -d app)
  ready "$1" "$2"
  is_version "$2" "$3"
}

step "$from, with the sample company"
install "$dir" "$port" "$from"
cd "$HERE"
mkdir -p "$dir.sample"
"${tsx[@]}" test/sample/load.ts --older --db "$(database "$dir" "$port")" --uploads "$dir.sample"
(cd "$dir" && docker compose cp "$dir.sample/." app:/uploads && docker compose exec -T -u root app chown -R nextjs:nodejs /uploads && docker compose restart app)
ready "$dir" "$port"
counts "$dir" "$port" before.json
cat before.json

step "A backup, made by $from"
node test/release/workspace.mjs backup "$url" "$ADMIN" "$ADMIN_PASSWORD" > backup-name.txt
backup="$(tail -n1 backup-name.txt)"
mkdir -p "$dir.backup"
(cd "$dir" && docker compose cp app:/backups/. "$dir.backup" && docker compose exec -T app cat /uploads/.secret.key > "$dir.backup.key")
ls -l "$dir.backup"

step "Updated to $to: everything is there, and every page opens"
version "$dir" "$port" "$to"
counts "$dir" "$port" after.json
node test/release/workspace.mjs same before.json after.json
node test/release/workspace.mjs work "$url" "$ADMIN" "$ADMIN_PASSWORD"
node test/release/walk.mjs "$url" "$ADMIN" "$ADMIN_PASSWORD" --fresh

step "Starting again changes nothing more"
counts "$dir" "$port" before-restart.json
(cd "$dir" && docker compose restart app)
ready "$dir" "$port"
counts "$dir" "$port" after-restart.json
node test/release/workspace.mjs same before-restart.json after-restart.json
errors "$dir"

step "Going back to $from still works, and forward again"
version "$dir" "$port" "$from"
node test/release/workspace.mjs work "$url" "$ADMIN" "$ADMIN_PASSWORD"
version "$dir" "$port" "$to"
node test/release/workspace.mjs work "$url" "$ADMIN" "$ADMIN_PASSWORD"
(cd "$dir" && docker compose stop)

step "The backup from $from on a clean server with $to"
clean="$dir-clean"
install "$clean" 3100 "$to" "${IMAGE:-}"
# The key goes in first, as the docs say: without it no backup can be read.
(cd "$clean" && docker compose cp "$dir.backup.key" app:/uploads/.secret.key && docker compose cp "$dir.backup/." app:/backups \
  && docker compose exec -T -u root app chown -R nextjs:nodejs /uploads /backups && docker compose restart app)
ready "$clean" 3100
node test/release/workspace.mjs restore http://localhost:3100 "$ADMIN" "$ADMIN_PASSWORD" "$backup"
counts "$clean" 3100 restored.json
node test/release/workspace.mjs same before.json restored.json
node test/release/workspace.mjs work http://localhost:3100 "$ADMIN" "$ADMIN_PASSWORD"
errors "$clean"
