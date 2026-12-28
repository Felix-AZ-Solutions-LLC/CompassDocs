# CompassDocs — working notes for Claude

- **UI work must follow [STYLEGUIDE.md](STYLEGUIDE.md)** — page skeleton
  (PageContainer + icon title + subtitle), tooltips via `data-tt` (never
  native `title` on controls; icon-only controls also need `aria-label`),
  empty-state tiers, chip/button/print/dark-mode rules, lucide-only icons.
  If a new pattern is needed, add it to the guide in the same PR.
  **The guide is a release gate:** `npm run check:style`
  (`scripts/check-styleguide.mjs` + the `test/style-*` guard tests) must
  pass before a release PR, and the script also runs in the e2e job and
  release.yml. Never grow `scripts/styleguide-baseline.json`; fix the code
  or document the exception in the guide and the rule's allow list.
- **Releases follow [RELEASING.md](RELEASING.md)** — version bump in both
  package files, PR titled "X.Y.Z: summary", squash-merge, docker-publish,
  release.yml, then the enterprise image build.
- **Every release needs a What's new entry** in `whats-new.json`, in plain
  words for users, agents and admins, or `"nothing"` with a reason
  (RELEASING.md step 1; `npm run check:whats-new`). People see it once after
  the update, and the website shows it.
- Accent/theming: `--compass-*`/`--slate-*` CSS vars are raw "R G B"
  triplets — always `rgb(var(--…))` in hand-written CSS; a bare var fails
  silently.
- Enterprise (`ee/`) feature-list changes ship from the **compassdocs-ee
  overlay repo**, not core — the image build overlays that repo's `ee/`
  over core's.
- **Simple to manage, one click where possible (owner's standing rule).**
  Anything built must be as simple as possible for the owner to set up
  and run. Prefer a one-click or one-button path (sign in and Allow, Set
  up with Microsoft/Google, Connect) over keys, JSON files, roles or
  manual steps. If a vendor offers a one-click or one-button deploy or
  connect option, tell the owner and build it. When some manual step
  can't be avoided, keep it to the fewest fields, with copy buttons and
  deep links on the page itself.
