#!/usr/bin/env bash
# A licensed build, packed as the image lays it out, for company.sh (its
# licence: test/support/licensed-build.mjs).
#
#   test/release/build.sh <build.tgz>              the checkout in the current folder
#   test/release/build.sh <build.tgz> <version>    that release, to compare with

set -euo pipefail
out="$1"
if [ -n "${2:-}" ]; then
  git fetch -q --depth 1 origin "refs/tags/v$2:refs/tags/v$2"
  before="$(mktemp -d)/before"
  git worktree add -q --detach "$before" "v$2"
  # A release from before these were there gets them from here.
  [ -f "$before/test/support/licensed-build.mjs" ] || cp -r test/support/licensed-build.mjs test/support/licensed-edition "$before/test/support/"
  cd "$before"
fi
npm ci
node test/support/licensed-build.mjs edition
COMPASSDOCS_EE=1 npm run build
node test/support/licensed-build.mjs licence .next/standalone/test-licence
cp -r .next/static .next/standalone/.next/
mkdir -p .next/standalone/public && cp -r public/* .next/standalone/public/
cp scripts/start.cjs .next/standalone/start.cjs
tar -czf "$out" .next/standalone
ls -lh "$out"
