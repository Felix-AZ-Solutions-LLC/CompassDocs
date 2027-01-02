# CompassDocs UI Style Guide

The canonical patterns for every page and component in the app. When adding
or touching UI, match these exactly — consistency across pages is a feature.
If a new need doesn't fit a pattern here, extend this guide in the same PR.

The rules that can be checked mechanically are checked by
`scripts/check-styleguide.mjs` (each rule names its section; `--list-rules`
prints them) and by the guard tests in `test/style-*.test.ts`. `npm run check:style` runs both, and it is a
release step (RELEASING.md). A documented exception goes in the guide and in
the rule's allow list in the same PR, never in
`scripts/styleguide-baseline.json`, which only shrinks.

## Page skeleton

Every top-level page:

```tsx
<PageContainer>                       {/* honors the Normal/Wide/Full account setting */}
  <PageHeader icon={<SomeIcon />} title="Page title" subtitle="One-sentence subtitle."
              back={{ href, label }} actions={<Button …/>} />
  …content…
</PageContainer>
```

`components/PageHeader` renders the h1 (`text-2xl font-bold` with the 24px
icon), the subtitle, an optional back link above and an actions slot to the
right. `SettingsPage` and `AccountPage` render it for you. Never hand-write
a page title; a guard test fails the build on an `<h1` outside the
documented exceptions.

**The heading ladder** — one size per level, so readers get a size-to-level
mapping as they move from Dashboard to Space to Document to Settings:

| Level | Element | Recipe | Where |
| --- | --- | --- | --- |
| Page title | `h1` via PageHeader | `text-2xl font-bold` + 24px icon | every top-level page, settings and account sections |
| Document title | `h1` | `text-3xl font-bold tracking-tight`, no icon | the document page, share page, public document — the document is the thing itself |
| Section heading | `h2` via `SectionHeading` | `text-lg font-semibold` | a group of cards within a page |
| Card title | `h3` via `CardTitle` | `text-base font-semibold text-slate-900` | one card |
| Sub-heading | `h4` via `SubHeading` | `text-sm font-semibold text-slate-800` | a block inside a card |
| Eyebrow | `Eyebrow` / `EYEBROW_TEXT` | `text-xs font-semibold uppercase tracking-wider text-slate-500` | a label over a list, table headers |
| Group label | `RAIL_GROUP_TEXT` | `text-2xs font-semibold uppercase tracking-wider text-slate-500` | rail groups, the Settings and Account eyebrows |

Documented exceptions: the dashboard greeting (an `h1` with no icon,
because it is a greeting), the editor's sticky bar (the document title is
the editable field), and the two mastheads — a space (its 48px icon tile;
on its front page `text-3xl` in one of four looks, §A space's page) and a
person (their photo) — where the tile or photo stands in for the 24px lucide
icon. Standalone surfaces outside the shell (setup, OAuth
consent, error pages, the public site, [What's new](#whats-new-the-page-after-an-update))
keep their own titles. Sign-in, its
admin preview and the forced password change (1.16.0) title themselves
with `AuthHeading`, the one h1 of `AuthShell` (§Sign-in surfaces), and
none of those pages writes an `<h1>` of its own.

- **Never hard-code a page width** (`max-w-*` on the page wrapper) — that
  breaks the user's width preference. Narrow *content columns* inside a page
  (e.g. a reading column) are fine when deliberate. The presets themselves
  are `56rem` / `72rem` / `112rem` (Full is bounded, so on an ultrawide it is a
  wide centered page rather than edge-to-edge) and grow with the interface
  scale.
- **A document being read has a shell of its own** (1.37.0): it lies on
  `ReadingDesk` instead of in `PageContainer`, with a width and a text size
  that are only for documents. See
  [A document being read](#a-document-being-read).
- The document editor has a side column (1.9.1): at Wide and Full its
  properties sit in a sticky 18rem column beside the editor card, placed by a
  CSS grid (`lg:grid-cols-[minmax(0,1fr)_18rem]`) so each field is rendered
  once, and above it otherwise. The column is a `div`, not an `aside` — the
  sidebar stays the one aside the specs locate. The formatting toolbar is
  described in [The editor's tools](#the-editors-tools).
- The one such column is the **document reading measure**: put `doc-read` on
  the element wrapping the rendered document body, and `globals.css` caps the
  direct children of `.doc-read .doc-prose` at `var(--doc-measure)`, which
  scales with the Normal/Wide/Full setting — see
  [Reading measure](#reading-measure-rendered-documents) for the values, which
  blocks opt out, and why the cap is on the children rather than the container. Only the
  document page, the share page and the public document page set `doc-read` —
  `.doc-prose` is shared with the tiptap editor and every other `MarkdownView`
  (editor preview, newsletter, training player, version history, review queue,
  AI answers), and those must stay uncapped, so the cap lives on the scoping
  class, never on `.doc-prose` itself.
- **Document title.** Every page exports `metadata` (or `generateMetadata`)
  with a page-specific title; the root layout's template appends the
  workspace name, so the tab reads "Users — Acme". Admin pages use
  `settingsMetadata(href)` from `lib/settings-sections` with the same href
  they hand `SettingsPage`; dynamic pages read the entity through
  `lib/page-data` (per-request `cache()`) so the title and the body share
  one query, with a plain fallback ("Document") when it is missing. Auth
  surfaces add `robots: { index: false, follow: false }`. Never set
  `document.title` from a client component. `e2e/smoke.spec.ts` asserts the
  pattern.
- **Every page title carries a lucide icon**, `h-6 w-6 text-compass-600`,
  before the text. Pick the icon once and keep it stable (it may also appear
  in navigation).
- **Phone gutters** (1.20.27): `PageContainer` is `px-4 py-5 sm:px-8
  sm:py-8`, a 16px gutter on a phone like the desk's ticket, queue and
  workflow panes and the desk settings bar (`px-4`). At 32px a settings
  card's text started 57px in and ran 275px wide on a 390px phone. A pane
  that draws its own padding (the workflow builder's steps) uses the
  same `py-5 sm:py-8` so its title sits where every page puts it.
- Subtitles: `mt-1 text-sm text-slate-500` (plus `mb-6` when the next block
  needs the gap). Card/section sub-descriptions use the smaller tier:
  `mt-0.5 text-xs text-slate-500`.
- **Header actions wrap; callers never fork them** (1.18.0). PageHeader's
  title block and actions share a row while both fit (since 1.20.27 the
  title block is `min-w-0 flex-1 basis-80`: it keeps a 20rem basis and
  its long subtitle wraps beside the actions, rather than pushing them
  under it on Reports, Desk departments or the workflow builder);
  otherwise the actions drop to a row of their own under the
  subtitle, where the slot (`min-w-0 max-w-full flex-wrap`) shrinks to the
  row and wraps its buttons rather than pushing the page sideways — three
  buttons fit a 375px phone. Pass the actions **once, at their full
  labels**: never a `hidden sm:flex` copy beside a phone-only row, never
  `max-sm:sr-only` to trim "Publish handbook" to "Publish". A status chip
  in the slot (the handbook editor's Published / Draft) wraps with the
  buttons; `print:hidden` goes on each control.
- **A page under a section layout that owns the h1** (Compliance, Training,
  My to-dos) never gets a second `PageHeader`: the layout's h1 is the page
  title, and a second one breaks the heading ladder. The lit tab says which
  page it is; one that needs more than that titles itself with a
  `SectionHeading` (h2, its lucide icon) and one `text-sm text-slate-500`
  sentence under it.
- **A sub-page that must not inherit its section's header** lives in its
  own route group, as `(home)` does: the person record is
  `(record)/compliance/person/[id]` (1.14.0), so it renders its own
  `PageHeader` with a back link instead of the Compliance section's header
  and tab row.
- **A page that must not have the app shell at all** lives in a route
  group beside `(app)`, not under it: the printed handbook is
  `(print)/handbooks/[id]/print` (1.18.0, §Print), with no sidebar,
  palette or skip link. It repeats what `(app)/layout.tsx` does first
  (sign-in, the forced password change) before its own read check.
- **A policy in a handbook is the page** (1.39.0). Its title is the h1, on
  the sheet, as on its own page; the handbook's name is in the breadcrumb and
  over its contents. Only the printed handbook keeps the handbook's title as
  h1 and lowers each document (§Reading measure, Heading offset).

### Standalone link pages (the one exception)

Pages reached by an unauthenticated tokenized link — the share page
(`/share/<token>`) and the file drop page (`/upload/<token>`) — sit outside
the app shell and **do** hard-code a column — `mx-auto max-w-standalone` (a
`clamp(56rem, 52vw, 76rem)` token, so it grows with the screen) for the header
and for a list, `max-w-2xl` for a form — with a `<Brand>` header instead of the
sidebar. The public site (`/public`) uses the same column (`PublicPage`). A
document there is not in that column but on its sheet, as in the app
(`StandaloneDoc`, §A document being read, 1.39.0), and the page is a
`standalone-page`, so the desk fills what the header and footer leave. That is not a violation of the
rule above: the rule protects a *preference*, and the person opening one of
these links may have no account at all, so there is nothing to honor. They also
skip the lucide page-title icon — the h1 is the thing itself (a document title,
"Add an image to X", "Add quote.pdf to ticket #4127"), not a navigation label.

Keep this list closed. A page that a signed-in user reaches from the product is
a top-level page and uses `PageContainer`, however standalone it feels. The
one page that looks like an exception is not: the sign-in preview
(`/login/preview`, 1.16.0), which an admin opens from Settings → Workspace →
Sign-in page, is the sign-in page itself rendered with scripted answers, so
it wears `AuthShell` like `/login` (§Sign-in surfaces), not a page shell of
its own. The one page that is an exception stands between signing in and the
app: What's new, below.

### What's new (the page after an update)

`/whats-new` (`components/whats-new/WhatsNewView`; `/desk/whats-new` is the
same page inside the installed desk's scope) opens once by itself, on the
first visit to the dashboard or the desk's queue after an update, and says
what changed for the person reading it. Its words are `whats-new.json`
(RELEASING.md step 1).

- **No app shell**: a header strip with `Brand`, then a `max-w-standalone`
  column. One `lg` primary button on ("Continue to CompassDocs", "Continue
  to the desk", or "Back to your account" when it was opened from there),
  beside the title and full width under `sm`. No close icon, no "Don't show
  again": it never comes back by itself.
- **The h1 is the announcement** ("What's new in CompassDocs"), so it has no
  icon and is a step larger than a document title: `text-3xl sm:text-4xl
  font-bold tracking-tight`. A documented exception to `PageHeader`.
- **One card per audience** (`CARD_CLASS p-5 sm:p-8`), only the ones the
  person belongs to, in the order admins, helpdesk agents, everyone. The
  audience is the `h2` (`text-sm font-semibold text-compass-700`); the lead
  item is `text-xl font-bold` over `text-base`; the others are the card-title
  size over `text-sm`, two columns from `sm`.
- **A drawing** (`NewsPicture`) only beside the lead of the newest release: a
  few lines of the app redrawn with its own tokens on `bg-compass-50`,
  `aria-hidden`, never a screenshot (it would be one theme, one accent and
  out of date) and never the only place something is said. Not printed.
- **Reopening it.** "What's new" with lucide's `Gift`, everywhere: the last
  row of the account rail, a row in the desk's own menu, and the command
  palette. Opened by hand it adds "Earlier updates" (a `SectionHeading` over
  one card per release). The closing line names the way back for where the
  person is.
- Not the desk settings rail's **New** chip (§Rails and navigation rows),
  which marks single pages; `Sparkles` stays with that and with AI.

## Sections and cards

- Card: `<Card title description actions icon padding>` from
  `components/Card` (`rounded-xl border border-slate-200 bg-surface
  shadow-xs`; `p-5` for forms and settings, `p-4` for dense content,
  `padding="none"` when the children own it — a table — which gives the
  header an inner `border-b border-slate-100 px-4 py-3` row). The bare
  recipe is `CARD_CLASS` for the rare wrapper that cannot be a `Card`.
- **A card that holds a popup menu is `CARD_CLASS`, not `<Card
  padding="none">`** (1.18.0). `padding="none"` adds `overflow-hidden` (so
  a table's corners stay round), which also clips any `Popover` hanging
  from a row inside it. The handbook editor's Contents card is the worked
  example: a `<section className={CARD_CLASS} aria-labelledby>` whose rows
  each carry a "Where people find it" menu; it draws the header row
  (`border-b border-slate-100 px-4 py-3`) itself. A card that only clips
  its own decoration (the reader's policy page, with its accent wash) may
  add `overflow-hidden` because nothing floats out of it.
- Headings below the page title come from `components/Heading` and step
  down one size per tier: `SectionHeading` (h2, `text-lg font-semibold`, a
  group of cards — "Users (2)"), `CardTitle` (h3, `text-base font-semibold`,
  one card), `SubHeading` (h4, `text-sm font-semibold text-slate-800`, a
  block inside a card), `Eyebrow` (`text-xs font-semibold uppercase
  tracking-wider text-slate-500`, a label over a list or a table header).
  Rail group labels are the smaller tier (`RAIL_GROUP_TEXT`). Levels follow
  the document outline; sizes follow the tier — never make a card title
  `text-lg` or an eyebrow `text-sm`. Icons sit before the text at 20px
  (section), 16px (card, sub-heading) or 14px (eyebrow), in `text-compass-600`.
- **End-of-article action card** (1.10.0). When a document asks the reader
  for one thing once they have read it — a read confirmation today — the
  control lives in a card **after the article**, between `</article>` and
  the feedback row, never only in the strip above it (a reader who finishes
  a long policy should not have to scroll back up). The recipe is the
  `TrainingPlayer` gate panel: a `<section id tabIndex={-1}
  aria-labelledby>` with `scroll-mt-20` (5rem, the sticky-bar clearance
  `DocToc` gives headings), a 48px `bg-compass-50` circle holding the lucide
  icon, a `CardTitle` carrying the `aria-labelledby` id, **one statement
  sentence** (the confirmation statement, see §Vocabulary) and nothing
  else, an optional meta line (`text-xs text-slate-500`: "Version 12 ·
  published {date} by {author}"), and **one `lg` primary `Button`**
  (`busy`, wired through `useAction()`, full width under `sm`). A
  re-confirmation (1.11.0) adds, above the statement, **one reason line**
  (`text-sm font-medium text-slate-700`: the change note, the manager's
  reason or the annual cycle) and, only when the text changed, a native
  `<details>` disclosure (the `DocBlocksStatic` accordion recipe:
  `rounded-lg border border-slate-200 bg-surface text-left`, a `summary`
  in `text-sm font-semibold`) listing the versions since the confirmed one
  above `DocDiff` with a "+{added} / −{removed} lines" header and an
  "Open in version history" link; a re-ask that changed no text shows the
  reason line and no disclosure. The sticky control reads **Re-confirm
  needed** when an earlier confirmation lapsed. A policy that requires a
  typed signature (1.12.0) has the **Sign to confirm** block between the
  statement and the button (§One confirmation). The statement itself renders through
  `MarkdownView` at the card's size. The done
  state is plain text inside the same card — the emerald `CircleCheckBig`
  and "You confirmed version 12 on {date}" (", signed as {name}" on a
  signed confirmation) — never a second card or an
  inline flash; the toast is the announcement, and focus moves to the
  section after success. The done state carries one `link`, **View your
  record** (1.14.0, `/compliance/person/me`), beside the confirmed line;
  My to-dos (1.29.10) links the other way, from its rows to this card
  (a policy asked through a handbook, 1.18.3, to that policy in the
  handbook), and to the same record as
  **Your record**. Right after confirming, the card offers the next one
  (§What waits on you). The strip at the top keeps **one
  sentence and one action**: a `secondary` `sm` `<Button
  href={`#${CONFIRM_SECTION_ID}`}>` (a real anchor so it works without JS;
  `onClick` adds `scrollIntoView` unless reduced motion, then focuses the
  section). Change notes, reasons and diffs belong in the card, not the
  strip. A `hidden print:block text-xs` line after the article states the
  reader's standing, so a printed policy carries it. `AckCard`
  is the first.
- **A triage queue** (1.14.0; the compliance Overview's Needs attention in
  `PortalOverview` is the worked example): a `padding="none"` `Card` whose description is
  the count line ("showing 12 of 19 · 7 snoozed"), rows in a `divide-y`
  list: the person (a link to their record), the subject (a link), one
  `sm` chip for the reason (tone by severity: `error`, `warn`, `neutral`)
  and the actions as `secondary` `sm` Buttons with `data-tt`; policy-level
  rows lead; a `SectionEmpty` "Nothing needs attention."; after an action
  removes a row, focus moves to the neighboring row, else the card.
- **An invitation strip** (1.14.0): one
  sentence and one `link` in the bulk bar's tint (`rounded-lg border
  border-compass-200 bg-compass-50/70 px-3 py-2 text-sm text-slate-700`),
  `print:hidden`, above the page's content; never a `notice-*` class
  (those are state, not an invitation) and never a second card. Where a tab
  can carry the invitation it does (a lead's My team, 1.29.10), and there is
  no strip. In the desk (1.20.27) the strip and the
  bulk bars that share its tint pair the border for dark mode
  (`dark:border-compass-500/40`: compass-200 does not flip), and
  `test/style-drift-desk.test.ts` fails on a helpdesk compass-200 or -300
  border or ring without a pair.

### Number tiles

A section's numbers above its work are `<StatTiles stats>`
(`components/StatTiles`, 1.29.10): a description list, icon, number, label,
and under the label one more line (`sub`) when the number needs it ("5
people"). At least two to a row, on a phone too.

- **A number opens the list behind it.** `href` is the list's page with its
  filter in the address (`/compliance/policies?only=overdue`,
  `/training/decks?only=overdue`), and the whole tile is that one link, named
  by its label. The list it opens shows the filter as an ordinary control
  that is set, so the way back is there. A number with no list behind it has
  no `href` and no hover.
- `alert` (red ink) is for a number above zero that needs someone, one tile
  in the row. Four to seven tiles; more is a report.

### What waits on you

Policies, training and requests to decide are one job to the person who has
to do them, so they are one list: **My to-dos** (`/todo`, 1.29.10), with
**To do**, **Done** and, for someone who follows a group, **My team**. The
program pages (Compliance, Training) are for who runs them.

- **A row** is the kind's icon, the title, one line of what it is ("Training
  · slide 4 of 9"), when it is due as a chip that counts days ("2 days late",
  "Tomorrow", "9 days"; the date is its tooltip) and one button that says
  what happens (Read, Start, Continue, Decide). The first row's button is the
  page's primary. Late ones come first, then what someone else waits for,
  then by date.
- **The next one is offered where the last was finished**: `<NextTodo kind
  id>` under the done state, "3 left. Next: Remote work" with its button, or
  "That was the last one. You're up to date." It appears for something
  finished on this visit, never for something finished before, and says
  nothing when it can't be read. A handbook keeps its own Continue and never
  gets this one.
- **A new kind of thing that waits on a person** is a new `TodoKind` in
  `lib/todo`, following its own rights, never a page of its own; the old
  address then passes through (`lib/todo-redirects`).
- **Its count is one number**: the sidebar's badge, the To do tab (`SubNav`'s
  `count`) and the list agree.

### Reminding many people at once

`<RemindOverdue kinds scope>` (`components/todo/RemindOverdue`, 1.29.10):
one button, **Remind everyone overdue**, that first shows who gets a reminder
and for what, then who is left out and why ("Reminded 2 days ago (again from
Jan 3)"), and only then sends. The confirming button carries the number
("Remind 12 people"). The server counts again when it sends, so two people
pressing it send one reminder. With nobody to remind the dialog says why and
has no button but Close. A lead reaches their own people; whoever runs the
program reaches everyone (`lib/remind-overdue`).

### One confirmation

Saying "I have read this" looks and reads the same wherever it is asked
(1.39.0): a policy on its own page, the same policy in a handbook, and a whole
handbook. It is `components/confirm/ConfirmCard`; don't build another.

- **Top to bottom**: a round `ShieldCheck`, "Confirm you've read this
  document" (or "handbook"), when it is due, why it is asked again, the
  sentence that is recorded, what it covers in `text-xs`, what belongs to it
  (what changed, other policies' own sentences), the signature, one `primary`
  button "**I've read and understood this**", and at most one line under it.
- **The button is the act.** No tick box before it and no other label: the
  sentence above is what is recorded, and the small line says how much ("Confirms
  5 policies, each at the version you can read now.").
- **Sign to confirm** (`SignToConfirm`, the training player's too): a panel
  with `PenLine`, "Type your full name to sign" and, for a local account,
  "Re-enter your account password". The button is `aria-disabled` (never
  `disabled`, so it stays focusable) with `aria-describedby` on a visible
  "Sign above to confirm", and a click does nothing, until the name matches.
- **Done**, the same card says "Confirmation recorded", when, and **View your
  record**. Never a second card.
- **It comes after the text.** Read, then confirm.
- **What asks somebody to read opens the text at its start** (1.39.0): a
  notification, an email, a to-do, the dashboard, a chat message, a
  handbook's reminder. Never put the card's id in such a link. Only the
  controls on the page itself go to the card (`CONFIRM_SECTION_ID`: "Jump to
  confirmation", "Confirm now"). The id changed with 1.39.0, so an old link
  that still says `#confirm-reading` opens at the start too.

## Dashboard tiles

The home dashboard (1.17.0, `app/(app)/(home)/page.tsx`) is a set of
sections, and **every section but the status strip is one
`DashboardTile`** from
`components/dashboard/DashboardTile`: `<DashboardTile id title actions
footer flush className>`.

- **The title is inside the tile.** The tile is the card (`rounded-xl
  border border-slate-200 bg-surface shadow-xs`); its first row holds the
  `h2` (`text-lg font-semibold`, the section tier, named by
  `aria-labelledby` so the tile is a findable region) and, on the right,
  `actions`: one small control or link ("New space", "Directory →", the
  Following | Everything `Segmented size="sm"`, a 28px
  `iconButtonClass("bordered")` with `data-tt` and `aria-label`) or a
  `text-sm text-slate-500` meta ("Most read in your spaces", "2 of 3
  due"). The row wraps: in a narrow tile the actions drop under the title
  instead of squeezing it. Never a heading above a bare card, which was the
  pre-1.17.0 dashboard. Meta a phone can do without is `hidden @md:inline`
  (the page's container, below).
- **`id` is the section key** from `lib/dashboard-sections`
  (`status`, `latest`, `popular`, `spaces`, `training`, `compliance`,
  `quick_links`, `my_team`, `people`); it becomes `data-dashboard-section`
  and the heading's id stem, and specs locate tiles by it.
- **Body**: inset (`px-2 pb-2`, rows with their own `px-2` padding) by
  default; `flush` for a table or a divided list that runs edge to edge
  (cells `px-4`, so they line up with the title). Labels inside a tile are
  `TileLabel` (the group-label tier with a 14px lucide icon: "Pinned by
  you"). **`footer`**: one or two links under a hairline ("Add a quick
  link" · "All links →", "Open the directory"); a footer with nothing to
  link is a `text-slate-500` sentence ("Updated in the spaces you follow")
  or absent. A tile whose last row has a hover band and no footer passes
  `className="overflow-hidden"` (only when nothing in it has a `data-tt`,
  which would clip).
- **A compact table in a tile** (Latest): `table-fixed`, a `bg-slate-50`
  header row in the eyebrow tier, fixed widths for the side columns
  (Space 12.5rem, Updated by 10rem, the time 5.5rem with an `sr-only`
  header), the primary column truncating. It **folds under a ~40rem
  tile** (`@container` around the table, `@min-[40rem]:` on the side
  columns): the type badge, the space and the person move to a line under
  the title. An initials avatar in a cell is a 22px `bg-compass-100
  text-compass-700` circle; times are `RelativeTime`.
- **Layout** (1.29.2: what needs you comes before the news): the greeting
  and the search box (a real text box: Enter or its magnifier only searches,
  **Ask** asks; 1.29.6, §Search or ask), a **critical**
  announcement if there is one, Needs your attention, the status strip, the
  other announcements and newsletters, Pick up where you left off (three
  drafts, then "All N drafts"), then the tiles in two columns inside an `@container`: from
  `@4xl` (a 56rem content column, where the old grid split; Wide and Full
  at a desktop, never Normal) a `minmax(0,1fr)` left column and a 19rem
  right one, as a flex row (`@4xl:flex-row`, right column
  `@4xl:w-[19rem] @4xl:shrink-0`); below it one column, the right column's
  tiles after the left's. **24px between tiles** in both directions
  (`gap-6`), never a margin on a tile. Two tiles that pair up (My training
  and Team compliance) sit in an `auto-fit` grid
  (`minmax(min(100%,18rem),1fr)`), so one alone takes the row.
- **Hide when empty.** A tile that has nothing for this person (no
  training assigned, no reports, nothing read this week, no directory
  link) is not rendered at all: its component returns `null`, never an
  empty card. A column (and the pair row) is `empty:hidden`, so a column
  with no tiles takes no gap. A tile whose list is merely empty for now
  but that the person can fill (Quick links, Latest in Following) keeps
  the tile and shows a `SectionEmpty` with its action.
- **Data**: each tile is an async server component that fetches its own
  data (taking `user`, and the `scope` / drafts flag the page resolved,
  never a scope of its own), so the tiles render in parallel; work two
  places need (the pick-up cards and Latest's exclusions) is started once
  in the page and handed down as a promise. A tile's client parts live in
  a sibling `…Client.tsx`. Overlays a tile opens are `Modal`s (portalled):
  the tile columns are a container, and a container is a containing block
  for fixed descendants (§Overlays).
- **Edit dashboard** (`EditDashboardButton`): a `link`-weight text button
  with a 14px `Pencil`, on the date's line under the greeting, opening a
  `Modal` with one `Toggle` per section (label and a one-sentence help) in
  dashboard order, Cancel and Save. Save `PUT`s the whole hidden set to
  `/api/account/dashboard` (stored in `users.dashboard_hidden`) and
  refreshes; **a hidden section is neither rendered nor fetched**. The
  dialog offers only what the workspace has (no My training without the
  training feature, no Team compliance without read confirmations). The
  pinned blocks above the tiles are not sections and cannot be hidden: they
  are things waiting on the person.
- **The status strip** (`StatusStrip`, key `status`) is the one full-width
  row that is not a tile: a slim card (`px-4 py-2.5 text-sm`) with an
  `sr-only` h2 "System status", a summary with a dot ("All systems normal",
  "1 service degraded", red dot when any is down), every tracked service as
  an 8px dot and its name (problems first, the problem in its ink:
  `ink-warn`, `text-red-600`, sky for maintenance; operational ones carry
  an `sr-only` status), at most eight then "+N more", and "Status →" to
  `/status`. A phone shows the summary and the link only. Left out when no
  service is tracked. It replaces the pre-1.17.0 problems banner.

## Empty states

Two tiers, and both come from `components/form` — never hand-roll a "nothing
here" box. (Sixteen pages once shipped eleven different ones: dashed and solid
borders, four paddings, three grays, two of them with an emoji.)

- **Page-level** (the whole page, or its whole content region, has no content
  yet): `<EmptyState icon title body action?>`.

  ```tsx
  <EmptyState
    icon={<Trash2 />}
    title="Trash is empty"
    body="Deleted documents wait here before they're removed for good."
    action={{ href: "/search", label: "Search documents", icon: <Search /> }}
  />
  ```

  It renders the card the page skeleton implies — `rounded-xl border
  border-slate-200 bg-surface px-4 py-10 text-center shadow-xs` — with three
  tiers inside it that mirror the page header: a lucide icon (`h-8 w-8
  text-slate-400`, applied by the component), a headline (`text-base
  font-semibold text-slate-800`), and a sentence (`text-sm text-slate-500`,
  capped at `max-w-md`). **The border is solid** — a dashed border is a
  drop-zone idiom this app uses nowhere else, and it was the loudest source of
  drift.
  - Pass the icon as an **element**, `icon={<Inbox />}` — never an emoji, and
    never a size of your own. Emoji ignore the workspace accent, so a re-skinned
    workspace is left with yellow sparkles.
  - **Fill `action` whenever a real destination exists.** An empty state that
    names a place in prose ("…under Settings → Directory") and doesn't link it
    is a dead end; `action` takes `{ href }` (safe from server components) or
    `{ onClick }` for a handler already on the page. Rare extras — search tips,
    a second link — go in `children`, under the body.
  - Say what *will* appear here, not just that nothing is. Keep it to a
    headline plus one or two sentences.

- **Section-level** (a list inside a card is empty): `<SectionEmpty>` — plain
  `text-sm text-slate-500` in the flow of the card, **no box-in-box**. It takes
  the same optional `action` (rendered as an inline accent link) and a
  `className` for the padding when the surrounding list owns it
  (`<SectionEmpty className="px-4 py-6">`).

**`slate-400` never carries words.** It measures 2.56:1 on the canvas, below
the AA floor, so it is the **icon/decorative tone** only — icons, chevrons,
dividers, input placeholders. Any run of text, however small (help lines,
timestamps, captions, rail group labels, "Saved" states, empty lines, the
label before a chip row), is `text-slate-500` or darker. Don't darken the
token itself; that would collapse it into `slate-500` for icons too.
`test/style-drift.test.ts` fails on `text-slate-400` next to a text size.

## Buttons

Every text button comes from `components/Button`: `<Button variant size
busy icon href>` (a `<button>`, or a `<Link>` when `href` is set), or
`buttonClass(variant, size, extra)` where the element must stay bare (a
form `<button>` with a ref, a menu item). The review that produced it
measured 41 distinct primary recipes across 79 sites; a guard test now fails
the build on a primary recipe written outside the module.

- Variants: `primary` (`bg-compass-600 text-white font-semibold`),
  `secondary` (bordered, `font-medium`), `ghost` (text only, tinted hover),
  `danger` (red border and ink, `hover-danger`). Destructive hover is always
  `hover-danger` — never a bare `hover:bg-red-50`, which paints a pale slab
  in dark mode.
- Sizes have **fixed heights** so adjacent controls line up: `sm` (h-7,
  `text-xs`, row actions in tables), `md` (h-9, the default), `lg` (h-10,
  hero and sign-in actions). **On a touch screen** (1.20.27,
  `pointer-coarse:`) `sm` is h-9, and so is `iconButtonClass(…, "sm")`
  (36px square): a queue toolbar, a row's pencil and bin, Set up on a
  card were 28px targets on a phone. A hand-made control that sits beside
  them (the queue's Sort pill, a reports filter chip, the calendar's layer
  chips) takes the same `pointer-coarse:h-9`.
- `busy` shows a spinner before the label, keeps the label and disables the
  control; `icon` takes a lucide element and sizes it.
- Radius scale: cards `rounded-xl`, controls `rounded-lg`, small controls
  `rounded-md`, chips `rounded-full`.
- **Icon-only controls** use `iconButtonClass("quiet" | "bordered", "sm" |
  "md")`: a square box of at least 28px (WCAG 2.5.8 and a 2560 panel), the
  icon centered, `data-tt` plus `aria-label` from the caller. Never a bare
  `p-0.5` / `p-1` around a 14px glyph. The `Toggle` is 44×24 with a visible
  off track.
- Prefer **icon buttons with tooltips** where the action is obvious from the
  icon (toolbars, table row actions, dense UI); keep icon + text where the
  action is rare or destructive.
- **An alternate-path action** on a sign-in surface (1.16.0: "Use a password
  instead" on a hand-off, "Use single sign-on instead", "Use a recovery code", "Use your
  authenticator app", "Back") is `<button type="button" className="link
  text-sm font-medium">`, or `<a className="link …">` when it goes to
  another address. It is the one link-styled text button in the product,
  and it sits flush left in a column under the form (`mt-6 flex flex-col
  items-start gap-3`), never in a row beside the submit and never as a
  `ghost` button: it is a way round the form, not a second action of it.
- **On sign-in surfaces** the submit is a bare `<button type="submit"
  className={buttonClass("primary", "lg", "w-full")}>`, whose busy state is
  `aria-disabled` rather than `busy` (§Sign-in surfaces), and a single
  sign-on hand-off is an `<a href>` styled with `buttonClass`, never
  `<Button href>`: next/link can prefetch the GET that starts an identity
  provider's flow.

## Tooltips

- **Relative times** ("3d ago") are `<RelativeTime value>` from
  `components/RelativeTime`: a real `<time dateTime>` whose house tooltip
  is the exact time in the viewer's zone with the zone's short name
  (§Forms, Zone labels), shown on hover and on keyboard focus. Never a
  native `title` holding the raw database string.

Use the custom tooltip, never the native `title` attribute on interactive
elements (browsers show `title` slowly, unstyled, and never on keyboard
focus):

```tsx
<button data-tt="Download CSV" aria-label="Download CSV" …>
  <Download className="h-4 w-4" />
</button>
```

- Where nothing hovers a tooltip isn't drawn (1.37.0), so it can't make a
  phone's page wider than its screen. Never put anything in one that a
  touch screen has no other way to.
- The bubble needs a positioned control, so `[data-tt]` makes one
  `relative`, in a `:where()` that any class placing the control itself
  beats (1.39.1). Keep it that way: stronger, it moved the desk calendar's
  events to midnight.
- A hidden bubble takes no room (1.38.0: `scale: 0` until it shows), so a
  long label near the right edge can't widen the page either. A new
  `[data-tt]` variant must not set `scale` or `transform-origin`.
- `data-tt="Label"` on the element itself; `data-tt-pos="bottom"` when the
  element sits near the top of the viewport or under a sticky bar (the
  sidebar panel's header, the editor toolbar); `data-tt-pos="right"` on the
  icon-only controls of the sidebar's rail and the desk's, where the bubble
  is the only label and must escape the rail (it is `position: fixed`
  there); `data-tt-align="start"` on an element flush with the left edge of
  the viewport so a long label grows rightwards instead of running
  off-screen; `data-tt-wrap`
  on a label longer than a few words so it wraps instead of becoming a
  450px pill. One tooltip per control: never add a hand-rolled hover span
  beside `data-tt`. A control with `aria-expanded="true"` shows no tooltip
  (the open panel is the label), so a popup trigger keeps `data-tt` and
  sets `aria-expanded` rather than toggling the attribute.
- **Placement is automatic** (1.20.2, `components/TooltipPlacer`, mounted
  once in the root layout). The bubble opens above its control, centered.
  Just before it shows, the placer measures the room inside the viewport
  and inside every ancestor that clips (a scrolling pane, an
  `overflow-hidden` card): with no room above and more below it opens
  **below** (`data-tt-auto="bottom"`), and one that would cross a side
  edge **slides back inside** (`--tt-shift` on the control). So the
  buttons at the top of a pane (the ticket pane's Status, Follow, Solve
  and More), a list header and a top bar need no attribute.
  `data-tt-pos` is the explicit override and always wins: write it only
  for a reason the placer cannot see (a sticky bar that covers the space
  above without clipping it), never by habit. The CSS transforms carry
  `var(--tt-shift, 0px)`: a new `[data-tt]` variant must keep it.
  `e2e/helpdesk-tooltips.spec.ts` hovers the top controls of the ticket
  pane, the queue, the desk's top bar, settings headers and the main
  app's page headers and fails on a bubble outside what can be seen.
- **A control flush with a card's right edge** (a Contents row's Remove
  `X`, 1.18.0) keeps its tooltip to one word ("Remove"): the bubble is
  centered on the control, so a long one hangs past the edge. The `aria-label`
  keeps the whole sentence ("Remove {title} from the handbook"). There is
  no end-aligned variant; `data-tt-align="start"` is for the left edge.
- **Icon-only on a phone only** (a row action whose words are
  `max-sm:sr-only`, the editor's "Rename section"): it carries `data-tt`
  with the same words and `sm:after:hidden!`, so the bubble labels the
  bare pencil under `sm` and never repeats the visible words beside it.
  (`!`: the `[data-tt]` rules are unlayered.)
- **Icon-only controls must also carry `aria-label`** (matching the tooltip
  text) — `data-tt` is presentation, not an accessible name. Elements with
  visible text must NOT get `aria-label` (it would override the text).
- The `<Tooltip>` wrapper (`components/Tooltip.tsx`) exists for disabled
  buttons and third-party children that can't carry the attribute.
- Inside `overflow-auto/hidden` containers the placer keeps the bubble
  within the container's box (below the control when there is no room
  above, slid inside its side edges). A container smaller than the bubble
  in both directions still clips it: inside dense scrolling tables keep
  labels short or keep native `title`.
- Plain-text truncation previews (full title on a truncated cell) may keep
  native `title` — that's content, not a control label.

## Settings pages

- Every `/admin/*` page wraps its content in `<SettingsPage href="/admin/…">`
  — the header (icon + label + description) comes from
  `lib/settings-sections.ts`, the same source the nav uses. Never hand-write
  a settings page header. **The section is the page's `h1`** at the page-title
  size (`text-2xl font-bold`, 24px icon); the console layout above it renders
  only a small "Settings" eyebrow (1.29.14: a link to the front page), never a
  second heading, so a page has one
  `h1` and the first control sits near the top. A routed page that lives
  under a section without the `SettingsPage` header (email templates) renders
  that `h1` itself.
- The settings rail is sticky and self-scrolling (`sm:sticky sm:top-6
  sm:max-h-[calc(var(--pane-h,100vh)-3rem)] sm:self-start sm:overflow-y-auto` on its
  wrapper in `admin/layout.tsx`): it stays put while a long page scrolls and
  fits a 900px-tall laptop by scrolling inside its own box. Its rows are the
  shared rail recipe below, in the dense size.
- New sections register in `settings-sections.ts` (pick the group:
  Platform / Content / People & access / AI / Operations) — that's the only
  place a section's identity lives.
- Sub-section headings inside a settings page:
  `mb-3 text-lg font-semibold text-slate-900`.
- Save/action feedback is a toast — `toast("ok", "Thing saved.")` /
  `toast("error", msg)` from `components/Toasts` (a single ToastHost is
  mounted in the app layout). No transient inline "Saved" flashes. Inline
  red text stays only for field-level validation; persistent status banners
  (license expiry, TLS state, import results) stay inline — they're state,
  not feedback.
- **Form controls come from `components/form`** — see §Forms. `<Field label
  help error size>` wrapping `<TextInput/>`, `<Select/>`, or `<Textarea/>`;
  boolean settings use `<Toggle label help checked onChange/>`. Never
  hand-roll an input class (the guard fails the build).
- Settings pages honor the account width preference like every other page —
  `SettingsPage` adds **no** width cap of its own. A readable column here
  would silently override Normal/Wide/Full (this shipped once, in 0.85.0);
  the "never hard-code a page width" rule has no settings exception.
- Destructive page-level actions live in a **danger zone** —
  `<DangerZone><DangerAction label description>…</DangerAction></DangerZone>`
  (red-bordered card, one per page, at the bottom). Per-row destructive
  buttons in lists ask with `confirmDialog({ danger: true })` instead.
- **Sub-pages are declared once.** A section's routed pages live in its
  `pages` entry in `lib/settings-sections.ts` and its in-page cards in
  `topics` (an `#anchor` on the card: `id="trash" className="scroll-mt-6 …"`).
  The section's layout renders `<SubNav label items={settingsPages(href)}>`
  (`components/SubNav`) under `SettingsPage`; the rail search indexes
  sections, pages and topics as "Section › Topic" rows (`SETTINGS_INDEX`),
  gated by the section's reachability. A new card worth finding gets an
  id and a topic in the same PR; never a hand-rolled tab row.
- **One settings rail, two settings areas** (1.20.13). The rail's body is
  `components/SettingsRail`: the "Search settings…" box (`aria-label`
  "Search settings", a live `sr-only` count), then the groups
  (`RailGroupLabel` + dense `RailLink`s), which give way to the results
  while a query is typed. A section result is a `RailLink`; a page or
  setting result is its name over a `text-2xs text-slate-500` trail
  joined by `ChevronRight` ("Email › setting"), so its accessible name
  reads "Microsoft 365 mailboxes Email setting". No match is a
  `SectionEmpty`: No settings match “…”. Keyboard: Enter opens the first
  result, Arrow Down moves into the results and Arrow Up and Down walk
  them (Arrow Up from the first returns to the box), Escape clears and
  returns to the box. Matching is `lib/settings-search`: every word of the
  query must appear in the row's label or keywords, in any order, and
  results rank whole words before word starts, the row's own label before
  its keywords ("SLA" lists Reply targets before Slack). CompassDocs
  settings (`SettingsNav`) and the desk (`DeskSettingsNav`) only decide
  what the rows are and who may see them; neither draws its own.
- **The front page of Settings** (1.29.14, `/admin`, `components/SettingsHome`,
  `lib/settings-home`). Top to bottom: the title, one search box over every
  setting ("What do you want to change?"; the rail keeps "Search settings"),
  **Needs attention**, **You use these most**, **Recent changes**. While a
  query is typed the results take the place of all three. An attention row is
  an icon (`CircleAlert` in `text-red-600` for what has stopped working, the
  subject's own icon in `text-amber-600` otherwise), a title, one line, and
  **one button** that names the act ("Connect Microsoft", "Renew"), never
  "Fix" or "Open settings"; the first row's button is the page's primary.
  Something a workspace can do without also has a quiet ✕ ("Don't show this
  again", for that person only, with Undo). A row is only asked for when the
  person may open the page it leads to, comes from a check that already
  exists, and calls nobody. With nothing waiting: "Nothing needs you right
  now." in one line. A new state worth a row is one entry in `CHECKS`; a new
  audited settings action is one entry in `lib/settings-changes`.
- **One search over both areas** (1.29.14, `lib/settings-find`). The front
  page, both rails and Ctrl K rank the same rows: workspace and desk
  settings, only what the person may open, the area they are in first when
  two match alike. A result of the other area says so first in its trail
  ("Desk settings › Email › setting"). Never a second search box, and never
  a filter of one area's rows.
- **A result lands on its setting.** A result or link whose address ends
  in `#anchor` scrolls the card with that id into view once it renders
  (cards that load after the first paint included) and flashes it:
  `components/SettingsJumpHighlight`, mounted once in each settings layout,
  sets `data-settings-flash`, a 2px `compass-500` outline 3px out that
  fades over 2.4s (globals.css); with reduced motion the outline stays
  still until it goes. Never color the card's background for this.
- **A tab inside a section's chrome** (1.20.13). Where a section's header
  and `SubNav` are drawn by a layout over pages that were written to stand
  alone, the layout wraps the page in `<SettingsSubPage>`: the page's
  `PageContainer` then passes its children through, and its `PageHeader`
  becomes the tab's intro row: the title as an `sr-only` `h2`, the
  subtitle in `text-sm text-slate-500`, and the actions (its one Create
  button) on the right. The section stays the page's one `h1`. A page with
  a `back` link (a detail page under a tab) is not a tab and keeps its own
  header. `SubNav` lights one tab: the longest that the address is, or is
  under, so nested tabs (`/calendars`, `/calendars/holidays`) never both
  light. The first tab lights on its exact address only; a page under it
  that is no tab of its own names the first tab's prefix in the item's
  `also` (1.20.27: Templates stays lit on a template's page at
  `…/templates/event/<key>`, where no tab was lit).
- **A tab row that scrolls says so** (1.20.27): on a phone `SubNav`
  scrolls sideways with `snap-x` (each tab `snap-start`), brings the
  current tab in at a tab boundary (the tab before it stays whole when
  both fit, never sliced to "Rol" or "Custo"), and fades out over 2rem at
  an edge with more tabs past it (`components/edge-fade`). Nothing changes
  while every tab fits.
- **A section with several jobs gets pages, not a longer page.** When one
  settings section holds distinct tasks (the directory: people, fields,
  offices, export, sync), each task is a route under the section
  (`/admin/directory/fields`) sharing a `layout.tsx` that renders the
  `SettingsPage` header and a **sub-navigation row** — underline tabs
  (`border-b-2`, active `border-compass-600 text-compass-700`, inactive
  `border-transparent text-slate-500`), each with its lucide icon, in a
  `<nav aria-label="…">` of `<Link aria-current="page">`s (they navigate, so
  they are links, not `role="tab"`). The rail entry stays lit for every page
  under the section. The signal that a page needs splitting: more than one
  primary Save button visible at once, or a card the reader has to scroll to
  find. See `components/directory-admin/DirectorySubnav.tsx`.
- **One primary action per card, at its bottom-left**, `mt-4 flex
  items-center gap-3`: the button, then the state (`Unsaved changes` in
  `text-xs ink-warn`, or `Saved` in `text-xs text-slate-500`). A page
  whose cards are one document (office fields + office values) has one Save
  below the cards, not one per card.
- **A per-document settings tab** (1.12.0): the Read confirmation page's
  Settings tab is a routed page under the record's layout
  (`doc/[id]/acknowledgements/settings`, guarded like the record), its cards
  stacked and sharing one `{ s, set, errors }` model, with one `SaveRow`
  "Save settings" (`useUnsavedChanges`) as the page's only primary action.
  A card's own action (Retire policy…, Un-retire) is a `secondary` or
  `danger` button that opens `formDialog` / `confirmDialog`, or (1.13.0) a
  `secondary` button that tells with Undo ("Also move existing
  deadlines"), never a second Save. The cards are six (1.13.0):
  Confirmation statement, Who must confirm, Deadline, Reminders,
  Re-confirmation, Lifecycle. `PolicySettingsPanel` is the worked example.
- **A card whose values live behind a second route** (the Program settings
  page's Compliance report card, 1.14.0) still saves through the page's
  one Save: the Save sends the page's PUT, then the card's PUT only when
  that block changed, and a refusal of the second is toasted with the
  server's sentence and leaves the page dirty. `ProgramSettingsPanel` is
  the worked example.
- **An optional group of fields a form rarely needs** ("Policy defaults"
  on a space, 1.13.0) is a native `<details>` with a `summary` in `text-sm
  font-semibold` (the DocBlocksStatic accordion recipe), closed by
  default.
- **A settings list with one editable item at a time (export presets) is a
  two-pane layout** (1.11.2): a rail-row list on the left (chips for state),
  the selected item's editor on the right in grouped cards with one Save row
  for the page. The list is a `padding="none"` `Card` whose rows are
  `<button>`s in `railRowClass(active, { dense: true })` with
  `aria-current="true"` on the lit one (they change what the editor shows,
  not the page, so they are not links), each carrying `chipClass(tone,
  "sm")` chips for the states worth seeing before opening it (**Default**
  `info`, **ZIP** `neutral`, **Scheduled** `accent`), and one secondary
  **New …** button in a footer row. The schedule sentence is not a tooltip
  (the chip sits inside the row button, which cannot hold a focusable, and
  the card clips its overflow) but a `text-2xs text-slate-500` truncated
  line under the chips, so it reads on keyboard, touch and hover alike; the
  chips carry `sr-only` commas and expansions so the row's accessible name
  is a sentence ("Phone list, Default, ZIP, one file per value, Scheduled,
  Every Friday at 07:00 UTC"). The editor is a header row (the item's name
  as a plain `CardTitle`, an `h3` like the cards under it so the outline
  stays flat: the lit row and its chip already say which item is open; its
  actions: Make default, Duplicate, Download, Delete in `danger`) over
  stacked `Card`s, each a `CardTitle` plus a one-line description and an
  `id` with `scroll-mt-6` registered as a `topics` entry ("Export › Page"),
  and the `SaveRow` sits below both panes. Download is a link with
  `download` while the page is clean (the leave guard lets it through) and
  a disabled `Button` inside `Tooltip` ("Save first to download this
  preset") while anything on the page is unsaved, the item's own rows or a
  definitions card's; Delete is wrapped in `Tooltip` ("Keep at least one
  preset") only while it is disabled. The panes are
  `lg:grid-cols-[18rem_minmax(0,1fr)]` and stack under `lg`, list first;
  the editor wrapper is a `@container` and its cards' grids use `@sm:` /
  `@md:` / `@2xl:` variants, because the pane, 18rem narrower than the
  column, is the width they share (§Scaling). `PresetList` /
  `PresetEditor` (`components/directory-admin/export/`) are the worked
  example. A set inside a card that is only put in order, never added to
  or taken from (the Order and filter card's **Section order**, 1.13.0),
  is the same `OrderedKeyList` with `removable={false}` in a fieldset with
  a legend, one row per item with a `text-2xs text-slate-500` count as its
  `extra` (a second `text-2xs` line under the count for a fact about the
  row, such as "Head: Jane Smith"), a `LoadingRow` while its route answers,
  a `SectionEmpty` when it has no rows, and one secondary **Reset …**
  button under the help. A `Toggle` that only means something once the
  data allows it (the card's **Section heads first**, 1.13.0, shown only
  when the chosen Sections by field has a head) sits under the control it
  qualifies and is left out, not disabled, until then.
- **An ordered pick from a large pool** (a policy set's members, 1.14.0)
  is a single-mode `EntityPicker` that appends ("Add policies in order…")
  over the same `OrderedKeyList`, labels numbered from the current order
  ("1. Acceptable Use"), `minimum={0}`, `available` = the chosen items so
  no add menu renders, and the item's facts as the row's `text-2xs
  text-slate-500` `extra`. `PolicySets` is the worked example.
- **A short table of definitions edited in place** (export markers, 1.11.2)
  is a `padding="none"` `Card` holding a `Table` whose rows are dense
  controls (`TextInput` / `Select` with `dense` and an `aria-label` naming
  the row: "Symbol for Public notary"), an icon-only Remove
  (`iconButtonClass`, `data-tt` plus `aria-label`), and a footer row with
  the card's own non-sticky `SaveRow` and a secondary **Add …** button as
  its child. The shared help, or the first touched row's problem, is one
  line under the table with `hasError` on the offending control only (the
  OrderedKeyList rule). The card keeps its own Save because its rows are
  definitions the page's other Save refers to by id (a preset can only
  tick a saved marker), and the page's sticky row belongs to the presets:
  the card's `SaveRow` passes `shortcut={false}`, so Ctrl/⌘+S saves the
  presets alone (two rows answering one keystroke would fire two saves)
  and the row's keycap hides with it. Focus never falls to `<body>`: Add
  focuses the new row's first input, Remove the next row's Remove (the
  previous row's when the last went, the Add button when the table is
  empty), and a choice that reveals an input ("Other…") focuses it. The
  input whose value is the row's label is named by position ("Name of
  marker 2"), since a name that changed on every keystroke would chatter;
  the row's other controls take the typed label. Add is wrapped in
  `Tooltip` ("Up to 24 markers.") once the limit is reached.
  `MarkersCard` is the worked example.
- **Settings → Sign-in security** (1.20.27, `SignInSecuritySettings`) is
  stacked cards sharing one `SaveRow`: **Require two-step sign-in** is a
  `RadioCards` group of four scopes (Nobody / Administrators /
  Administrators and desk agents / Everyone) with one `text-xs` sentence
  under it once a scope is chosen; **Session lifetime** is one `xs`
  number `Field` with `rangeError`. **API tokens and app connections** is
  a `padding="none"` `Card` holding a `Table` (Person, Token or app with
  its `KeyRound` / `Plug` icon and prefix, Last used as `RelativeTime`,
  Expires as a date, `warn` chip **No expiry**, or `neutral` chip
  **Expired**), a `ListFilter` strip past eight rows, and one icon-only
  quiet **Revoke** (`Ban`, `data-tt` "Revoke", the `aria-label` naming the
  token and its owner) that asks with `confirmDialog({ danger: true })`
  and acts at once, outside the Save row.
- **A break-glass list** (the Duo bypass list, 1.20.5; the SSO only
  break-glass accounts, 1.20.27) is an `EntityPicker` of people under an
  `h4` and one `text-xs text-slate-500` sentence saying what being on it
  allows and that each use is audited, with a `notice-warn`
  (`ShieldAlert`) while it is empty. A one-off destructive action that
  goes with it (**Remove local passwords…**, `UserX`) is a `danger` `sm`
  `Button` beside a sentence counting what it would change, shown only
  while the page is saved and there is something to change, and asks
  with `confirmDialog({ danger: true, typeToConfirm })`. Under the
  picker, a `notice-warn` (`ShieldAlert`) tells the viewer when they are
  not on the list themselves, and one `text-xs text-slate-500` sentence
  names the administrators the rule keeps out (1.20.27 second review).
- **A server emergency switch** (`COMPASSDOCS_DUO_DISABLED`, 1.20.5;
  `COMPASSDOCS_SSO_ONLY_DISABLED`, 1.20.27) is one `notice-warn` on every
  settings page (the admin layout), above the license notice, naming the
  variable in `font-mono text-xs` and saying how to undo it ("Remove it
  and restart…"), shown only while the rule it holds off is saved as on.
- **Settings a lapsed license still enforces** (Single sign-on, 1.20.27
  second review): the form stays, with a `notice-warn` (`ShieldAlert`)
  above it listing the only changes that save; every other control is
  `disabled` (a toggle that may only be turned off is disabled while
  off), and the one-click setup is hidden.
- **An area the platform manages** (1.21.0, cloud mode, `lib/cloud`;
  `components/CloudManaged`). In a CompassDocs Cloud workspace the parts
  that manage hosting or install software (Domain & HTTPS, the update
  check, Backups) are the platform's. A whole section leaves the rail, its
  search and the palette; a page reached by an old link keeps its
  `SettingsPage` header, without the Docs button (its docs are for
  self-hosting), over the page-level `EmptyState` (`CloudManagedPage`:
  lucide `Cloud`, "Managed by CompassDocs Cloud", one sentence on what the
  platform does and where to ask, and no action, since there is nothing in
  the workspace to go to; the one exception (1.21.4) is Backups, whose
  `action` is **Export your workspace** (`PackageOpen`, to Import & export's
  Workspace export card), the copy the customer can take themselves). A
  card's worth inside a page (System's Version &
  updates; the backup rows of its Storage card) is the section tier,
  `CloudManagedNote`: a `SectionEmpty` whose first words, "Managed by
  CompassDocs Cloud.", are `font-medium text-slate-700`, in the card that
  held the controls (Version & updates keeps its title and a `neutral`
  version chip). Never a disabled form: nothing there is the admin's to
  change.
- **Support access** (1.21.4, cloud mode with a support key; Settings →
  Support access, `components/support/SupportAccessPanel`). Stacked cards
  in the order an administrator acts: first, one `notice-warn` card per
  unreviewed emergency access (`rounded-xl border p-4`, `role="note"`, a
  bold first line with `ShieldAlert` naming who and when, their reason in
  quotes, a `text-xs` facts line, then **Mark reviewed** (`secondary` `sm`,
  `Check`) and **See what they did** (`ghost` `sm`, the audit log filtered
  to support)); then **Requests waiting** (`Inbox`), **Active access**
  (`ShieldCheck`), **Settings** (`SlidersHorizontal`) and **Past access**
  (`History`, its header action **Open the audit log**), each with an `id`
  and `scroll-mt-6` registered as a topic. The three lists are
  `padding="none"` cards holding a `divide-y` `ul role="list"`; a row is
  the person (name in `font-semibold`, email in `text-slate-500`), a
  `text-xs` facts line of `sm` chips (level: **Read-only** `info`,
  **Administrator** `warn`; **Emergency** `error`; in Past access the state
  first: **Active** `ok`, **Revoked** `warn`, **Denied**, **Lapsed**,
  **Ended** `neutral`) and times as `RelativeTime`, the reason as a
  `text-sm` line, and the row's actions on the right: **Approve**
  (`primary` `sm`, asks with a plain `confirmDialog` saying what the level
  allows, for how long, that it is audited and revocable) and **Deny**
  (`secondary` `sm`, acts at once: the console can ask again), or
  **Revoke** (`danger` `sm`, `Ban`, behind a `danger` `confirmDialog`).
  Empty lists are `SectionEmpty` lines saying what would appear. Settings
  is a `Toggle` and a `Select` with one Save and the saved state beside it,
  then a two-row `dl` (`text-xs`) saying what each level may do.
- **A security event the administrators must see** (1.21.4, emergency
  support access) is one `notice-warn` line with `ShieldAlert` on every
  settings page (`admin/layout.tsx`, beside the server switches and the
  license notice), for whoever can open the page that clears it, with a
  link there ("Review it in Support access"), until one of them acts on
  it. Never a dismissible strip: it is state, not news.
- **Workspace export** (1.21.4, cloud mode, Settings → Import & export,
  `components/WorkspaceExport`) is the "work that runs in the background"
  card (below) for a file: a `Card` with `PackageOpen`, the export being
  made as one `role="status"` `aria-live` sentence of its stage ("Adding
  files: 120 of 400 (1.2 GB of 3.4 GB)…") over a `role="progressbar"`
  (`h-1.5 max-w-md`; a pulsing third, `motion-reduce:animate-none`, while
  the database stage has no total), then each export kept in a bordered
  `divide-y` list: a state chip (**Being made** `accent`, **Ready** `ok`,
  **Failed** `error`, **Expired** `neutral`), the file name, a `text-xs`
  facts line (who, when, size, available until, downloads), the SHA-256 in
  `font-mono text-2xs`, a failure's reason in `ink-warn` with
  `TriangleAlert`, and **Download** (a `secondary` `sm` link with
  `download`, never `Button href`: next/link could prefetch it) and
  **Delete** (`danger` `sm` behind a `danger` `confirmDialog`). The one
  primary **Export the workspace** sits at the bottom-left with the limits
  in a `text-xs` line, asks first (the archive is the whole workspace,
  unencrypted) and is disabled while one is made. The card reads itself
  again every 3 seconds while one is made and toasts when it is ready or
  failed.
- **A setting the platform supplies** (1.21.0: the license key, the
  Anthropic key, SMTP; cloud mode with the variable set) keeps its card and
  heading; its input gives way to `SetByPlatform`: an `info` chip with
  lucide `Cloud`, "Set by the platform", then one `text-xs text-slate-500`
  sentence (what it does for them, or the non-secret value worth seeing,
  such as the From address). The secret itself is never shown, and the
  card's Save and Remove are left out; a choice that stays the workspace's
  (the AI model, sending by Microsoft 365 instead) stays editable beside it.
- **A choice the platform makes for the workspace** (1.21.5: email through
  Azure Communication Services, `COMPASSDOCS_MAIL_TRANSPORT=acs`;
  `components/MailSettings` `AcsMail`). The card keeps its title, its
  description and its status chip (**Set up** `ok`, **Not set up**
  `neutral`); the `Segmented` and every option's form give way to one
  `SetByPlatform` line ("Email is sent by CompassDocs Cloud from
  noreply@…", or "…through Azure Communication Services…" on a self-hosted
  install that opted in), never a disabled picker. What stays the
  workspace's (where replies go) follows as an ordinary `Field` with a
  `help` line and its own `secondary` **Save**, enabled only once it
  changed, in a row with the card's `border-t` rhythm; the test row and the
  Outbox card below stay, their sentences naming the platform. The API
  refuses the choice itself with 409 code `cloud_managed`.
- **A setting the platform supplies and renews** (1.21.3: the license in
  cloud mode, `components/LicensePanel` `CloudLicense`). The card keeps its
  heading ("License key") and a `secondary` `sm` **Check now** (`RefreshCw`,
  `busy` while it runs, `print:hidden`) at the right of the heading row,
  shown only when the platform is asked for it. Under the heading,
  `SetByPlatform` with `label` "Managed by CompassDocs Cloud" (the value is
  the platform's *and* it keeps it current, so the chip says who manages it,
  not only who set it) and one sentence on what it does and how often. Then
  a `dl` in the page's `Row` recipe: **Expires** (the date, and "· Nd left"
  in `text-slate-500`; "Not installed yet" in the value's own ink when there
  is none, never a muted "No …" line, which is an empty state) and **Last
  checked** (`RelativeTime`). Under it, the platform's last answer as one
  `text-xs` `role="status"` sentence: `text-slate-500` when all is well,
  `ink-warn` when its answer was not used (refused, unreachable), saying
  that the license in force is kept. Toasts: `ok` "Installed the renewed
  license." or "The license is up to date."; `error` for anything else, and
  the server's sentence for a check refused as too soon. No paste box, no
  Remove.
- **A choice of how something works, with a configuration per choice**
  (1.20.31, Settings → Notifications → Email: SMTP or Microsoft 365,
  `components/MailSettings`) is one `Card` whose status chip is the
  chosen option's (**Not set up** `neutral`, **Set up** `ok`, **Needs
  attention** `warn`), one `text-sm` sentence saying which is in use
  ("Email goes out **by SMTP** from docs@acme.com"), a `Segmented` ("Show
  settings for") and, under it, the settings of the option on screen.
  1.25.0: **looking never switches.** The `Segmented` only shows an
  option's settings, and saving them only saves (its button is "Save").
  While the option on screen is not the one in use, a `notice-info` row
  under the `Segmented` says so ("These are the Microsoft 365 settings.
  Email goes out by SMTP until you use Microsoft 365 instead. Both
  settings are kept.") and holds the one way to switch: a `primary`
  **Use Microsoft 365 for all email** (disabled, with "Save the …
  settings first." in the sentence, until that option is set up). It
  always asks first (below), and the toast says what happened ("Email
  now goes out by SMTP."). Both configurations are kept. A one-click
  setup started while the other option is in use asks the same question
  before it starts ("Set up and use it"); when it saves before the
  outside service has activated what it made, the option's card holds a
  `notice-info` with `Clock` ("… Press Check connection in a minute: once
  it passes, email goes out through Microsoft 365 as …, as you asked.")
  and the first check that passes switches, with a toast ("The
  connection works. Email now goes out through Microsoft 365.").
  A test action ("Send test email") tests the option on screen, not the
  chosen one, so a new option can be tried before switching. A refusal
  from an outside service is a `FormError` in its plain sentence, never a
  toast: the admin has to act on it. Every switch asks first (1.25.0:
  every one changes something people notice, so the first sentence always
  says what: "All email from CompassDocs (…) goes out by SMTP from … instead
  of through Microsoft 365 as …"; then the From of every email, the
  helpdesk's send-from addresses, an attachment size limit, mail still
  waiting): the server answers 409 `code: "confirm"` with one plain
  sentence per change, the page shows them as a list in a `confirmDialog`
  titled with the question ("Use SMTP for all email?") whose confirm label
  is the button's own words, and only then sends the same request with
  `confirm: true`.
- **Where answers and bounces go** (1.25.0, `RepliesRow` under the test
  row, every method): **Replies go to** (the Reply-To of every email that
  names none of its own) and, unless the platform sends, **Bounces go to**
  (the SMTP envelope sender), each a `Field` with its `help` line saying
  what an empty one means ("Empty: each email's help address, else the
  reply address above; never the SMTP From address") and its own
  `secondary` **Save**, enabled once it changed. When the server refused
  one, an `ink-warn` `text-xs` line under it says so, with when, and what
  is used meanwhile.
- **Work that runs in the background after a button** (1.20.31, a
  newsletter sent through Microsoft 365, `components/NewsletterDelivery`)
  is a card under the page's action bar: an `h2` "Delivery" with its lucide
  icon, one `aria-live` sentence of where it stands ("125 of 400 sent, 3
  failed"; paused until when, and why), a thin `role="progressbar"` with an
  `aria-label`, one `text-xs` line on the pace and the outside limit, a
  `notice-warn` with the reason when it stopped, a closed `<details>`
  "Who it didn't reach, and why", and one `secondary` `sm` action that fits the
  state ("Try again", "Retry the N that failed"). The page reads it again
  every 10 seconds while it runs; the button that started it stays
  disabled meanwhile. "Sent to everyone" is said only when nobody failed.
  A recipient whose email may have gone out (no answer came, or the server
  stopped in between) is counted apart, "2 may or may not have gone out, and
  won't be sent again", and no button sends it again (1.29.11).
- **A queue an outside service paces** (1.20.32, Settings → Notifications
  → Email → Outbox, `components/MailOutbox`: the workspace's email through
  Microsoft 365; 1.25.0: every email, by every method, so the card is
  shown whatever is in use) is its own `Card` under the settings it belongs to (`id`
  for the bell notice's link, a lucide `Inbox` icon, the status chip
  **Sending** `ok`, **Needs attention** `warn`, **Paused** `warn` for a
  slow-down or `error` for a refusal). Inside: a three-cell `dl`
  (`rounded-lg border bg-canvas px-3 py-2`, a `text-xs` label over a
  `text-lg font-semibold tabular-nums` number) for what waits, what went
  in the last hour and the day's count against the outside limit ("1,234
  of 10,000", `ink-warn` once over the safe cap), with one `text-xs` line
  on what happens at the cap. A pause the service asked for is a
  `notice-warn` with `Clock` and when it ends (the time and "in 3
  minutes"); a refusal that every item would get is a `notice-error` with
  `TriangleAlert`, the service's reason in its own sentence, when it tries
  again by itself and one `secondary` `sm` **Try now**. Then a `SubHeading`
  "Didn't go out (N)" over a bordered `divide-y` list, a row per item: the
  subject, one `sm` chip (**Failed** `error`, **May have gone out** `warn`
  with `CircleHelp`), a `text-xs` line of what and to whom with a
  `RelativeTime`, the reason in `text-red-600` / `ink-warn`, and two `sm`
  actions with `data-tt`: **Retry** (`secondary`, `RotateCw`; on an item
  that may have gone out it asks first, saying it may arrive twice) and
  **Discard** (`danger`, `Trash2`, behind a `danger` `confirmDialog`).
  Empty: a `SectionEmpty` saying what would appear. While anything waits,
  a `SubHeading` "Waiting (N)" (`Hourglass`) sits above it with one
  `danger` `sm` **Discard all waiting** at its right (behind a `danger`
  `confirmDialog` that says how many and that one being sent this moment
  still goes), over the same bordered list: the first 50 in the order they
  go out, each with its priority as an `sm` chip (**Urgent** `accent`,
  else `neutral`; **Sending** while in flight), what and to whom with a
  `RelativeTime`, why its last try did not go in `ink-warn`, and a
  `danger` `sm` **Discard**; "Showing the first 50 of N" under a longer
  queue. The card reads itself again every 15 seconds (only for someone
  who may read the settings: a 403 stops it); a closing `text-xs` line says
  what is kept and for how long.
- **A log of what went out, beside the queue** (1.25.0, the Outbox's
  **Sent**): a `Segmented` ("Outbox view": **Queue** / **Sent**) at the top
  of the card switches between the queue above and the list. Sent is a
  search `TextInput` with a lucide `Search` inside it (`sr-only` label,
  placeholder "Recipient, subject or #ticket") and a `Select` (`w-auto`,
  `aria-label` "Show": Every email, Sent, Didn't go out, Waiting) on one
  wrapping row, then the bordered `divide-y` list, newest first, 50 at a
  time with a `secondary` `sm` **Show older**. A row: the subject
  (`truncate`), its status chip (**Sent** `ok`, **Failed** `error`, **May
  have gone out** `warn` with `CircleHelp`, **Held** `error`, **Waiting** /
  **Sending** / **Discarded** `neutral`) and a `neutral` chip naming what
  it went through (**SMTP**, **Microsoft 365**, **Desk's Microsoft 365**,
  **Azure Communication Services**); a `text-xs` facts line (kind to whom ·
  from … · `#1047` as a `link` to the ticket · `RelativeTime` · "3 tries");
  the error in `text-red-600` (`ink-warn` when it may have gone), a note in
  `text-slate-500`, and the Message-ID in `font-mono text-2xs
  text-slate-500 [overflow-wrap:anywhere]`. Actions, `secondary` `sm` with
  `data-tt`: **Retry** (`RotateCw`) on one that didn't go out (asks first
  when it may have), **Resend** (`Send`) on one that went, which always
  asks first (it arrives twice) and queues a new row. Empty: a
  `SectionEmpty` that says what would be listed, or, while a search is
  typed, how to search.
- **Sent, and it came back** (bounce handling, the Outbox's Sent and a
  reply's email below). An email the recipient's server returned later is
  still a sent email, so there is no new status: on its row the status
  chip reads **Bounced** (`error`) in place of **Sent**, or **Delayed**
  (`warn`) while the server is still trying, and one `text-xs` line under
  the facts says why and for whom in plain words, from one pure function
  (`lib/mail-outbox-shared` `bounceWords`: "Bounced: The address doesn't
  exist. (cara@…)"), in `text-red-600` (`ink-warn` for a delay), with a
  `RelativeTime`. The `Select` gains **Bounced** after Sent (it lists the
  delayed ones too; the chip says which). Resend stays. **Text a stranger
  wrote** (the mail server's own diagnostic line) is never part of the
  sentence: it sits under it in a closed native `<details>` (`text-xs
  text-slate-500`, the `summary` "What the mail server said" in
  `font-medium`), rendered as text (`{value}`, never markup, never
  Markdown), one line, `[overflow-wrap:anywhere]`. What the page can't
  know is said once, in a closing `text-xs text-slate-500` line under the
  list (which bounces the desk sees and which it can't).
- **Work held for a refusal another area must fix** (1.25.0, helpdesk
  replies held for the desk's Microsoft 365, shown in the workspace's
  Outbox): a `notice-error` at the top of the card (`TriangleAlert`, the
  bold lead "Helpdesk replies are waiting:", the service's reason, then
  one `text-xs` line saying how many wait, that none went another way, and
  where it is fixed), with a `secondary` `sm` **Fix** (a `Link` to that
  setting) and **Retry all** (`RotateCw`). The card's status chip is
  **Replies waiting** `error` meanwhile.
- **Commands an administrator runs elsewhere** (the Exchange Online
  PowerShell that limits an app to one mailbox; the desk's Limit access)
  are an `h4` naming what they do ("Limit the app to …"), one paragraph on
  why in plain words, a `text-xs font-medium text-slate-500` line naming
  the case they fit, the block in a `pre` (`font-mono text-xs`,
  `whitespace-pre-wrap`, `[overflow-wrap:anywhere]`, `bg-canvas`) with
  every value a single-quoted literal, a `CopyButton` "Copy commands"
  under it, and one `text-xs` sentence on how long it takes and how to see
  that it worked. An alternative way, or the commands for a later change,
  go in a closed `<details>` under it. When which commands apply depends on
  what the service reports, only the fitting block is shown.
- **Revoking someone else's credential** shows the icon-only Revoke only
  on rows the viewer may act on (their own, any as an administrator,
  else accounts with a lower role); the column stays for alignment.
- **Expiry on a personal token** (1.20.27, `ApiTokens`): a
  `Select` (`w-auto`, `aria-label` "Token expires after") beside the name
  input, 30 days / 90 days (the default) / 1 year, and "No expiry" only
  for administrators; each row says "expires {date}" in its facts line
  and carries a `warn` chip **No expiry** or a `neutral` chip **Expired**.
- **A backup set** (1.20.27, `BackupsClient`): each row's name is
  followed by an `ok` chip **With attachments** or a `neutral` chip
  **Database only** (made before 1.20.27); the size is the set's; and a
  second `secondary` `sm` link **Attachments** downloads the uploads
  archive beside **Download** (the database), each with a `data-tt`
  saying which.
- **An image upload on a settings page acts at once**, like the logo
  (1.16.0, the sign-in artwork): Upload and Replace store the file, toast
  and `router.refresh()`, and never dirty the page's `SaveRow`, so a typed
  but unsaved field survives them; Remove deletes files and cannot be
  undone, so it asks through `confirmDialog({ danger: true })`. The file
  input is `sr-only` with `tabIndex={-1}` behind a `secondary` button with
  `ImageUp`, and the accepted types, the size limit and the smallest
  useful size are one `text-xs text-slate-500` line under it.
- **The workspace logo** (1.29.14, `components/LogoField`) is one dashed
  drop area (`useFileIntake`, `DropVeil` "Drop to use as the logo"): the
  logo as it looks **On light** and **On dark** (`logo-on-light`,
  `logo-on-dark`: fixed surfaces that don't turn with the page's theme),
  beside them Upload logo… or Replace logo…, **Remove logo**, and the types,
  the limit and the best size in one line. A wrong file is refused with that
  sentence before anything is sent. Remove needs no question here: the file is
  kept an hour, so it has Undo. Other ways to set it are in a closed
  `details` under the area. The **word logo** (1.33.0, `WordLogoField`) is a
  second area with the same rules; uploading one shows it in the bar at once,
  on a white box when it would be lost without one, and the looks are radio
  cards (`LogoLookPicker`) saved with the page.
- **Finding in a long log** (1.29.14, the audit log): who (an `EntityPicker`
  that asks the server as one types, `onQuery`), words, category and dates
  narrow together, live in the address (`useListParam`), and the export
  button takes the same filters. The list says what it is looking at, never
  a count it would have to read the whole table for.
- **A focal-point picker** (1.16.0, "Keep in view" on the sign-in artwork)
  is a `fieldset` with a legend holding the **uncropped** picture
  (`object-contain` in a box at the image's own aspect ratio) and, over
  it, a `role="radiogroup"` of nine cells in a 3×3 grid: each a `<button
  role="radio" aria-checked>` named for its place ("Top left", "Center"),
  one tab stop (roving `tabIndex`), Left and Right moving within a row, Up
  and Down between rows, Home and End to the corners, the choice following
  focus. The chosen cell's dot is `h-4 w-4` accent with a white border and
  `shadow-float`; the others are small white dots that brighten on hover
  and keyboard focus (literal white and black: they sit on the picture,
  which does not follow the theme). One help sentence under it is the
  group's description. `FocusPicker` in `SignInPageSettings` is the worked
  example.
- **A settings list whose items each have a page: list, then detail**
  (1.20.2, Desk settings → Teams). When every item of a settings page
  carries several cards of its own (a team: its fields, people, hours and
  targets, delete), the page is a **list** and each item a **routed page
  under it** (`/desk/settings/teams/[id]`), never every item expanded on
  one page. The list is a `padding="none"` `Card` holding a `ul
  role="list"` with `divide-y divide-slate-100`; each row is one real
  `<Link>` (`flex items-center gap-3 px-4 py-3 hover:bg-slate-50
  outline-offset-[-2px]`, so Enter, middle-click and the focus ring are
  the browser's): an icon tile (`h-9 w-9 rounded-lg bg-compass-50
  text-compass-700`), the name in `text-sm font-semibold`, `chipClass(…,
  "sm")` chips for what is worth knowing before opening it (**No members**
  `warn`, a mapped help address `neutral`, with an `sr-only` prefix so the
  row's name reads as a sentence), one truncated `text-xs text-slate-500`
  facts line ("5 people · Leads: Ana, Sam"), a right-aligned count ("12
  open") and a `ChevronRight` in `text-slate-400`. No row actions: what
  changes an item lives on its page. A `ListFilter` sits in a
  `border-b px-4 py-3` strip above the rows once the list passes eight,
  and a filter that matches nothing is a `SectionEmpty` with "Clear the
  filter". The one primary **Add …** is in the `PageHeader` `actions`; it
  asks for the least it needs in a `formDialog` (a name, an icon),
  creates, and opens the new item's page. No items: `EmptyState` with the
  same Add as its `action`. The detail page is `PageHeader back={{ href,
  label: "Teams" }}` (the list's name, §Wayfinding) with the item's own
  icon and name as the `h1`, its cards stacked in `flex flex-col gap-4`
  each with an `id` and `scroll-mt-6`, one `SaveRow` for the item's own
  fields with `useUnsavedChanges` and `useLeaveGuard`, controls that
  always saved at once (membership, a calendar choice) left saving at
  once under a card that says so, and Delete in a `DangerZone` at the
  bottom, which returns to the list. An item that is gone is an
  `EmptyState` linking back, under the same header. The rail entry stays
  lit on the detail page (`DeskSettingsNav` matches the prefix), both
  routes sit behind the list's own capability, and an old in-page anchor
  (`#team-12`) is forwarded to the item's page by the list.
  `TeamsSettings` and `TeamDetail` are the worked example.
- **A preview of a whole page is the real page in an iframe at a real
  device size** (1.16.0, the sign-in page's Preview card;
  `components/auth/PreviewFrame`), never a component scaled down in place:
  rem, `clamp()`, `cqi` and breakpoints then resolve exactly as on the
  device. The iframe is laid out at the preset's viewport in px (Laptop
  1440×900, Ultrawide 3440×1440, Phone 390×844; §Scaling allows it) and
  scaled with a `transform` to the card's width (a phone to at most 32rem
  tall, centered), measured by a `ResizeObserver`. The wrapper is a leaf,
  `inert`, `overflow-hidden rounded-lg ring-1 ring-slate-200`, so nothing
  inside it takes focus or a click; the iframe has a `title`,
  `tabIndex={-1}` and `loading="lazy"`; its address carries the form's
  unsaved values and follows them 400ms behind, dimmed with `busyClass`
  until it loads; only the chosen preset is mounted. Size and theme are
  two `sm` `Segmented` controls with `flex-wrap` (§Segmented controls),
  and **Open full-size preview** opens the same page in a new tab. The
  previewed page must send nothing anywhere (the sign-in preview runs on
  a demo transport), and the card says so. The card sits beside the
  fields it previews, sticky (`@3xl:sticky @3xl:top-6`), from a 48rem
  container, so the default Wide column (53rem) keeps it in view while a
  field is typed in; narrower, it stacks above them in a
  `grid-cols-[minmax(0,1fr)]` track, so no card's content can widen the
  column on a phone.

- **The Connect button** (1.24.0, `components/ConnectButton`): every way of
  connecting CompassDocs to a vendor is one component, `<ConnectButton
  vendor strategy manualTarget>`, placed above the fields it fills in,
  which stay as the way to do it by hand (`manualTarget` is their wrapper's
  id). Three strategies, one look (a `rounded-lg border-compass-100
  bg-compass-50/50 p-3` panel, `dark:border-compass-500/40`):
  **`device_code`** is `MsDeviceSetup` unchanged (Microsoft: §Helpdesk: the
  Integrations hub, "One-click Microsoft setup"); **`checklist`** is bring
  your own: an `ol` of steps, each a 24px circle with its number (an
  emerald `CircleCheck` with an `sr-only` "Done:" once done), the title in
  `text-sm font-semibold`, a `text-xs` body, the values to paste as mono
  `code` with a `CopyButton` each, and the vendor's page as an external
  `link` (`ExternalLink`, `sr-only` "(opens in a new tab)"). **A step is
  ticked by an automatic check of what is filled in below** (a Google
  client ID's shape, a domain entered), never by a box the admin ticks;
  one `role="status"` line under the list counts what is done ("2 of 4
  steps done…", "Every step is done. Save, then use Test sign-in.").
  **`redirect`** (later releases: Google through Connect) is an `<a href>`
  in `buttonClass("primary")`, never `<Button href>` (next/link could
  prefetch the GET that starts the flow), with one `text-xs` sentence
  beside it; unavailable, a disabled button in `Tooltip` with the reason
  as that sentence. The Google OAuth client on Single sign-on and Google's
  custom SAML app (a closed `<details>`, open once the saved issuer is
  Google's) are the first checklists.
- **An identity provider picker** (1.24.0, Single sign-on's OIDC card):
  a `Segmented` "Identity provider" (Microsoft · Google · Other) at the
  top of the card, its label a `text-xs font-medium text-slate-500` span
  beside it. The card's title names the protocol ("OpenID Connect
  sign-in"), never a vendor. The choice swaps the connect strategy, the
  fields (Microsoft: tenant, client, secret; Google: client, secret and the
  Workspace domain, which is the allowed-domains field relabeled; Other:
  the issuer URL above the client), the domain field's label and help, and
  the enable toggle's words ("Enable “Sign in with Google”…"). Switching
  dirties the form; until it is saved, one `text-xs text-slate-500` line
  beside the picker says what keeps working ("Sign in with Microsoft keeps
  working until you save."). A value that belongs to another choice (a
  Google issuer typed under Other) gets a `notice-info` with a `secondary`
  `sm` **Use Google**, never a silent switch.
- **A fill-in for a known provider** (1.24.0: **Use Google Cloud Storage**
  on the S3 destination, **Use Google's SMTP relay** on SMTP): a
  `secondary` `sm` button above the fields that sets the provider's
  values (endpoint, region; host, port, encryption) and dirties nothing
  else; once they match, the button gives way to a `notice-info` with the
  provider's own steps (where to make the key, which console setting to
  turn on) and its console as an external `link`, and the fields take the
  provider's names ("HMAC access key"). Never a provider `Select` that
  hides the fields.
- **A test's answer that stays** (1.24.0, `components/TestResult`): a
  "Send test" to a webhook leaves its answer under the controls it tested,
  one `role="status"` `text-xs text-slate-600` line: an `sm` chip in words
  (**Delivered** `ok` with `CircleCheckBig`, **Not delivered** `error` with
  `CircleX`), then the service's answer as a sentence ("Delivered: Google
  Chat accepted the test (HTTP 200)."). It stays until the URL changes or
  the next test, and no toast repeats it. Account → Notifications' Chat
  webhook (which tests a Google Chat or Slack URL on screen before it is
  saved, and any other once saved: the server answers 409 `save_first`,
  shown as the field's error) and each row of
  Settings → Notifications → Webhooks use it; the desk's API webhooks keep
  their toast (§Helpdesk: API tokens and webhooks), as their delivery log
  holds every answer.
- **Connections** (1.24.0, Settings → Connections, `components/ConnectionsList`,
  `lib/connections`): every connection to Microsoft and Google on one
  read-only page. Two groups under a `SectionHeading` (Microsoft 365,
  `Building2`; Google Workspace, `Cable`), each with one `text-sm
  text-slate-500` line under the heading that counts them ("3 of 6
  connected. …") over a `padding="none"` `Card` holding a `divide-y`
  list. A row: the name in `text-sm font-semibold`, its status chip (`sm`:
  **Connected** `ok`, **Needs attention** `warn`, **Not connected**
  `neutral`, each after an `sr-only` comma), an expiry chip for the
  credential (**Expired 3 Nov 2026** `error` and **Expires in 12 days**
  `warn` with `TriangleAlert` from 30 days out, **Expires 14 Mar 2028**
  `ok`, **Expiry not recorded** and **Doesn't expire** `neutral` with
  `KeyRound`; "not recorded" carries the where-to-find-it sentence as its
  `data-tt`, focusable, and as a `text-xs` line under `sm`), then `text-xs`
  lines for the purpose (`text-slate-500`), the facts (tenant, client,
  counts) and a reason in `ink-warn`. On the right, one `sm` link to the
  page that manages it: **Renew** (`primary`, `RotateCw`) while the
  credential is expiring or expired, else **Open** or **Set up**
  (`secondary`), with an `sr-only` name; and, where the vendor has a page
  for the credential (Entra's Certificates & secrets), a bordered
  icon-only `ExternalLink` with `data-tt` "Entra" and an `aria-label`
  naming the row. A row the viewer can't open is absent (the hub rule).
  Above the groups, one `notice-warn` (`role="note"`, `TriangleAlert`)
  lists what expires within 30 days or has expired, most urgent first,
  each a `link` to its page. A closing `text-xs` line says it is
  read-only. No connection the viewer may see: the page-level
  `EmptyState` (`Cable`).

## Forms

One field recipe, one input recipe, one width scale. Everything lives in
`components/form`.

- **`<Field label help error size className>`** wraps one control. The
  label is the control's accessible name; the help or error line is its
  *description* — Field generates the ids and hands `aria-describedby` and
  `aria-invalid` to the control through context, so a call site writes
  nothing. An `error` replaces the help, turns the border red and is
  announced (`role="alert"`) the moment it appears. Validation is inline:
  bounded numbers use `rangeError(value, min, max)`; rule checks (a
  username pattern, a minimum length) run on the client with the same
  rules the API enforces, shown once a submit has been attempted
  (`tried`), and the first invalid control is focused. Never let the
  server clamp a value and then toast "saved".
- **`<FormError>`** is the banner for a failure that belongs to the whole
  form — a wrong password, a server refusal. It is an alert, renders
  nothing while empty (so it can sit in the markup unconditionally), and
  is the only inline error that is not a field's.
- **`<TextInput>`, `<Select>`, `<Textarea>`** are the controls (forwarding
  refs; every native attribute passes through — keep `autoComplete`,
  `inputMode`, `type`, `maxLength`, `spellCheck`). `dense` is the compact
  variant for table rows and toolbars (`px-2.5 py-1.5`). A search box with
  an icon inset or a control outside a Field (a filter in a toolbar) uses
  the same component with `aria-label` and padding extras, or
  `controlClass(hasError, extra, dense)` on a raw element when a component
  can't be used. Extras that set a width, padding, radius, text size or
  surface replace the recipe's own (`w-16`, `pl-8 pr-3`, `rounded-md`,
  `text-xs`, `bg-canvas`); `w-auto` keeps an inline select at its
  intrinsic width. Focus is the global outline (§Focus): the recipe paints
  `focus:border-compass-500` and nothing else — `focus:ring-*` and
  `focus:border-compass-400` are the retired recipe and fail the build.
- **16px text on a phone** (1.20.27): the recipe's size is `text-base
  sm:text-sm`, because iOS Safari zooms the page in on focus of any field
  under 16px (the installed desk's reply box and searches did). An extra
  that sets a size replaces it, so a control that must stay small passes
  `text-base sm:text-sm` itself (the composer) or accepts the zoom
  (`text-xs` in a dense toolbar).
- **A select draws lucide's chevron** (1.20.27): `Select` adds
  `SELECT_EXTRA` (`select-chevron pr-8`; globals.css sets `appearance:
  none` and a slate chevron-down, lighter in dark mode), so a select reads
  like the pill menus beside it instead of showing the browser's own
  arrow. A list box (`multiple`, `size` over 1) keeps the browser's look.
  A raw `<select>` with `controlClass` adds `SELECT_EXTRA` itself.
- **Width scale.** A single-line control is as wide as what goes in it:
  `size="xs"` (10rem — a number, a short code), `sm` (16rem — a label, a
  username), `md` (28rem — a name, an email, a password), `lg` (36rem — a
  URL, a key), `full` (the default: grid cells, textareas, anything in a
  narrow card). The size is a cap on the Field, so a grid cell or a flex
  row still governs. `<Toggle>` takes the same scale and defaults to `lg`
  so the switch sits near its label; pass `size="full"` only inside a
  bounded card. **Inside a settings `Card` a Toggle is always `size="full"`**
  (1.20.27): its switch sits at the card's right edge, as on Retention,
  Event calendar and Claude in the desk; at the default `lg` it floated
  mid-card on Satisfaction, Reply lock, Appearance and Asset settings. Never wrap a Field in a `max-w-*` div — that is what the
  prop is for.
- **Passwords** have one minimum, `PASSWORD_MIN` in `lib/password-policy`
  (12 since 1.20.27; a password set before keeps working until it is
  changed). Every form shows `PASSWORD_HELP` under the field and validates with
  `passwordProblem()`; every route refuses with the same function. Never a
  literal number in a form or a route.
- **On sign-in surfaces** (1.16.0, §Sign-in surfaces) inputs are
  `TextInput className="h-10 text-base sm:text-sm"`: 2.5rem, the height of
  the `lg` button under them, and 16px text on a phone so iOS does not zoom
  in on focus. The forced password change uses the same recipe; Account →
  Security keeps the house one.
- **Show password** is a checkbox under the field ("Show password", or
  "Show passwords" for the three fields of the forced change), `text-sm
  text-slate-600`, never an eye icon inside the input (a `Field` holds one
  control). Before the request it is switched off with `flushSync`, so the
  field is `type="password"` again when the browser decides whether to
  offer to save it.
- **The Caps Lock hint** goes through the password `Field`'s `help` ("Caps
  Lock is on."), read with `getModifierState("CapsLock")` on key down and
  up, cleared on blur, and announced once per change; never a tooltip or a
  second line of its own.
- **`Field describedBy`** (1.16.0) adds ids to the control's
  `aria-describedby` and **merges** with the Field's own help or error,
  never replaces them: the sign-in page points the identifier at the
  single sign-on error banner, so the banner is read with the autofocused
  field while its own help and error still describe it.
- **Labels** are `text-xs font-medium text-slate-500`, above the control;
  an optional field says so in the label (`(optional)`) rather than with a
  placeholder. Placeholders are examples, never the label: a control with
  no visible label needs `aria-label`.
- **Dates.** An instant (a `timestamptz`: when something happened) prints
  through `useFormatDate().date` / `.dateTime` (`formatDate` /
  `formatDateTime` over `settingsForUser(settings, user)` in a server
  component), in the **viewer's** time zone (`lib/zone`): the zone they
  chose in Preferences, else their browser's (Browser (automatic), the
  default; `BrowserZoneSync` keeps it on the account), else the
  workspace's. A calendar day (a `date` column, a chosen date on a
  `type="date"` input: an effective date, a next re-confirmation date)
  prints through `formatDay` / `useFormatDate().day`, never through the
  instant formatter — projected into a zone west of UTC, "2026-01-01"
  reads as the day before the one the person chose. A **deadline** stored
  as an instant (a due date, an exemption's or a snooze's end, a review
  date: a day the workspace set, ending in its zone) prints through
  `formatDue` / `useFormatDate().due`, its day in the workspace's zone, so
  every reader sees the same day. Chart buckets keep `.dayShort`.
- **Zone labels.** A time read away from the app or in a zone that may not
  be the reader's (an email, a printout, a shared page, a line other people
  read, the exact time behind `RelativeTime`) carries the zone's short name:
  `formatDateTime(iso, settings, { zone: true })` /
  `useFormatDate().dateTimeZone` ("Dec 1, 2026, 2:05 PM MST"). The event
  calendar keeps its own words ("Times are in Phoenix time",
  `zoneLabel`). Never a bare `toLocale*String` or `Intl.DateTimeFormat`
  without a `timeZone`: the server renders in UTC and the browser in its
  own zone, so the two disagree. The exceptions read the browser on
  purpose and render only there: the customer portal (`portalDate`; its
  contacts have no account to keep a zone on) and a `datetime-local`
  field's own value and help, which the browser reads in its zone. What is a workspace rule (business
  hours, SLA clocks, scheduled sends, the event calendar's business days,
  saved views' "last N days", exports and reports) keeps the workspace's
  or the team calendar's zone and says which.
- Checkbox *lists*, radio groups and composite pickers (EntityPicker,
  SpaceIconPicker) keep their own markup; their text inputs still use the
  recipe.
- **A stacked radio group in a card** (1.13.0) reuses the choice dialog's
  radio-card recipe (§Overlays): `role="radiogroup"` with `aria-label`, a
  label and one description sentence per card, the chosen card
  `border-compass-300 bg-compass-50/60`, with the card's own control (a
  number, a date) as a `Field` under the description while chosen, a
  sibling of the radio, never nested in its label. `RadioCards` in
  `PolicySettingsPanel` is the worked example.
- **A live count line under a picker** ("Applies to 412 people · 3 without
  access", 1.13.0) is `text-xs text-slate-500` with `aria-live="polite"`,
  debounced, never a spinner.
- A control inside a list row (OrderedKeyList `extra`) is a dense
  `TextInput`/`Select` with a visible caption and an `aria-label` that
  names the row ('Wrap Name after'); the shared help and the first error
  live on the list's own label, and only the offending row's control takes
  `hasError`.
- A composite picker that belongs to each row of a definitions table (the
  Fields page's per-option **Heads** EntityPicker, 1.13.0) is not put in
  the table, whose sideways scroll would clip its list, but in a fieldset
  with a legend right under it, one captioned picker per row in a
  two-column grid, each with an `aria-label` naming the row ("Heads of
  Engineering") and a sublabel per choice that says what tells them apart
  (the person's own value for the field); the shared help is one line
  under the grid and a refusal is a `FormError` under it, not a toast.
- **A captioned Select in a toolbar** (the Policies page's Sort, 1.14.0)
  is a `dense` `Select` with `className="w-auto"` whose visible caption is
  a span the control names through `aria-labelledby` (a wrapping `<label>`
  would fold the chosen option into the accessible name), so a spec finds
  `getByRole("combobox", { name: "Sort" })`.
- **The Save row.** A page or card with a Save button uses `<SaveRow dirty
  busy onSave label disabled allowPristine>` from `components/SaveRow`
  with `useUnsavedChanges(snapshot)` and `useLeaveGuard(dirty,
  hasUnsavedChanges)` from `lib/use-unsaved`: disabled while pristine,
  "Unsaved changes" + a Ctrl/⌘+S hint while dirty (the shortcut saves),
  "Saved" for a moment after, pinned to the bottom of the viewport only
  while dirty, and a leave prompt on any in-app link or reload. Call
  `markDirty()` from user-input handlers only — never from a mount or
  load effect — and `markClean()` once the server has accepted the save,
  before applying the state it returns. A row that is also a re-apply
  (Domain "Save & apply") passes `allowPristine`. Secondary controls
  (Test sign-in, Sync now) go in as children. Never a bare primary button
  that never changes state.
- **The Save row brings its own gap** (1.20.2). `SaveRow` carries `mt-4`,
  the gap between a page's cards, in both its resting and its
  pinned-while-dirty state, so it never sits flush against the last card
  or option. Never add a margin at the call site (`className="mt-4"` on a
  `SaveRow` is the retired recipe). In a block stack (`space-y-*`) the
  margins collapse into the stack's own gap; a row its container already
  spaces passes **`flush`**: a card footer's padded strip (`MarkersCard`,
  `TeamSlaTargets`), a `flex`/`grid` parent with `gap-*`
  (`CalendarsPanel`), an inline form row (`BackupsClient`). A page that
  wants a wider gap passes `flush className="mt-6"`. The pinned row is
  `sticky bottom-3` and in flow: at the end of the scroll it rests in its
  own place under the last card, never over it, so the page container
  keeps its bottom padding (`PageContainer`'s `py-5 sm:py-8`; at least
  `pb-3` anywhere else). A card whose own action is not a save (a
  preview's **See the list**) carries it as the card's `actions`, and
  the page's toggles save through the `SaveRow` below the cards, never a
  Save inside an unrelated card (Retention, 1.20.27).

### Kept drafts

"Nothing gets lost" (1.29.0). Wherever people write more than a line, what
they typed is kept in their browser until it is saved, sent or discarded:
`useDraft` (`components/drafts/use-draft`) over `lib/drafts`. Never a
screen's own `localStorage` draft.

- **On return, one quiet line** where the writing starts: `DraftNotice`,
  `text-sm text-slate-500` with `History`, "We kept what you wrote at
  10:42." and the links **Restore** and **Discard** (`role="status"`,
  never a dialog, never a toast). Neither asks again. Focus goes to the
  field afterwards (`focusRef`). Restoring over typed text swaps the two,
  so no choice loses anything.
- **Something newer was saved since**: the same choice in a `notice-warn`,
  which says that saving replaces the newer version and links to it
  (`latest`). Pass `base`: the saved version the text started from, as
  `updated_at`, or `versionMark(what is saved)` where other changes (a
  status) move `updated_at` too. The server still has the last word: a
  save sends its base and a 409 is shown, never overwritten.
- **Beside a Save button**: `DraftKept`, "Kept on this device 10 s ago",
  `text-xs text-slate-500` after "Unsaved changes". When storage is full or
  blocked it says so in `ink-warn`. The screen works the same.
- **It comes back by itself** (`auto`) only where the person never left the
  task: a dialog closed and opened again, the way back from signing in.
  Then the line is "We put back what you wrote at 10:42." with **Start
  over**.
- **Files are not kept.** Pass how many there were (`files`) and the line
  says to attach them again.
- **`draft.clear()` once the server has accepted it**, never before. Where
  the page stays open after saving (1.29.4), pass what was saved:
  `draft.clear(saved)` keeps the words typed since. When a
  session ended, `draft.flush()` first, then go to sign-in; if it answers
  false, stay and say to copy the text.
- **Whose, and for how long.** Per signed-in account and per thing
  (`doc:12`, `help:reply:1042`), 30 days. Signing out removes them all
  (`forgetOnSignOut`; every sign-out control calls it), and so does someone
  else signing in on the same browser. A session that ended by itself keeps
  them. A new shell wraps its page in `DraftOwner`.
- **Never a secret.** No password, key or one-time code goes into `value`;
  a form's answers pass through `keepableAnswers`. Settings pages with
  credentials keep no drafts.
- **Answers that belong to a record already on the server stay there**
  (1.29.10): a training quiz's half-given answers are kept with the person's
  own assignment, like the slide they were on, so they are there on another
  device too. Only that person gets them back, nobody running the program
  sees them, and they go once the training is confirmed.

### Attaching files

"Paste, drop, see" (1.29.0). Every box that takes files takes them three
ways, with the same pieces (`components/files`): never a hand-written
file input with its own chips.

- **Three ways in.** `AttachFilesButton` (the paperclip, a bordered icon
  button, "Attach files"), and `useFileIntake` on the card for paste and
  drop. While files are over the card, `DropVeil` covers it: dashed
  `compass-500`, "Drop to attach" with `Upload`. A file dropped beside the
  card is ignored, never opened in place of the page. A folder is
  answered with a sentence. A box that is read-only or sending takes none.
- **Text wins.** When the clipboard also carries text (cells from Excel, a
  paragraph from Word) the text is pasted and its picture is not attached.
  A screenshot attaches under a name with the time, "Screenshot
  2026-12-29 at 10.42.07.png" (`lib/incoming-files`, the one place that
  decides).
- **A chip per file** (`FileChips`, a list named "Attachments" unless the
  page already has one): 32px thumbnail for a picture (png, jpeg, gif,
  webp, bmp; never svg) or `FileText`, the name, then its size, or
  "Uploading… 40%" with a hairline bar, or its own error in red
  (`role="alert"`). **Remove** is a quiet `X`; **Try again** (`RotateCw`)
  shows only where trying again can work. One bad file never stops the
  rest. What belongs to no file ("Up to 10 files on one message.") is one
  red `text-xs` line under the chips.
- **Spoken once.** A `role="status"` line says "Uploading 2 files", then "2
  files attached", never the percents.
- **Limits are the server's.** `check` may refuse a file early with the
  same sentence; it never allows more. `useFileList` uploads as files
  arrive when given `send` (three at a time), and holds them until Send
  without it (the customer portal). Send waits for uploads (`files.busy`).
- **Large files go in parts** (`helpdesk/upload-file`, `uploadInParts`): a
  request body over 10 MB doesn't arrive whole, so any route that takes
  larger files takes 8 MB parts. The bar counts the bytes that arrived.

- **In a text, the place matters** (1.29.4). A long text (the document, a
  template, a newsletter) takes files where they are dropped, so the veil
  must not hide it: `DropVeil outline` draws the dashed edge and a small
  label, "Drop where it should go". The files go through `useTextFiles`
  (`components/editor/use-text-files`), which keeps each one's place while
  someone types on. A picture shows, anything else becomes a link with the
  file's name. The chips sit under the tools and go 1.5 s after a file is
  in; one that failed stays, with its reason.

### Opening a file

1.29.8. A click on a file opens it in a new tab; it no longer lands in the
download folder. `FileLink` and `DownloadFile` (`components/files/FileLink`)
wherever sent or attached files are listed, never a hand-written `<a>`.

- **The name opens it** in a new tab: PDF, text (plain text, CSV, logs,
  code), pictures, audio and video. **Download is always beside it**, a quiet
  icon (`Download`, "Download <name>") or the word where a row has the room,
  and it is the primary button of the preview too.
- **What a browser can't show downloads on the click**, as it always did:
  Office files, zips, and HTML, SVG and XML, which are never opened on our
  own address. No empty tab that only says so. When a file's name promised
  more than its bytes hold, the preview says so in one sentence, with
  Download.
- **The preview is a plain page** (`lib/file-preview`, `?preview=1` on the
  file's own address): the name, the size, Download, and the file. It has no
  script, so it follows the device's light or dark setting. What it shows is
  decided from the bytes, never the name, and never widened without reading
  the reasons at the top of that file. The plain address stays a download.
- **Pictures on a ticket open over it** (`PictureViewer`, on the house
  `Lightbox` with `steps`): every picture of the messages on screen, in their
  order, with ← and → or the two chevrons, "2 of 5" beside the name, zoom,
  **Open in a new tab** and **Download**. Esc closes it and focus goes back
  to the name that opened it. The name is still a link, so Ctrl, Shift or the
  middle button opens the tab.
- **Pictures in a document** (1.36.0, `DocImage`) open in the same `Lightbox`,
  which steps through every picture of that text in its order, hidden tabs
  included: ← and →, the chevrons, or a swipe. The line at the top is the
  picture's title, else its alt text, then "2 of 5". Two fingers zoom. A
  picture that is a link stays a link.
- **A PDF on the page** (1.36.0, `files/AttachedPdf`): a card after the text
  with the name, the size, Download and **Open**, and the PDF under it in the
  browser's own viewer. It shows by itself when the text is under 400
  characters and there is exactly one PDF; **Show on the page** / **Don't show
  on the page** in the attachment's menu decides otherwise
  (`lib/attached-pdf` has the rule). On a phone, and where the browser can't
  show a PDF in a page, the card alone. Never a viewer of our own, and never
  a file whose bytes don't start as a PDF.

### The editor's tools

1.29.4, "One calm row" (`components/editor`). The rich editor of documents,
templates and newsletters.

- **One row**: Undo, Redo, the text style, Bold, Italic, the three lists,
  Link, Picture or file, **More formatting** (`Type` with a chevron: the
  rest of the character formatting, alignment, indent, font, copy and clear
  formatting) and, at the right end, **Insert**. In a narrow box
  (`useRoom`, the row's own width) what is also in a menu leaves the row
  first; it is one row at 375px. No new button goes into the row.
- **Under it the tools for the current block** (heading, table, picture,
  panel), always at one height, so the text never shifts as the caret moves.
- **Insert is one list** (`insert-items.ts`): the menu, "/" and the
  Markdown tab's menu all show it. A new block is one entry with a name, a
  lucide icon, other words people look for it by, and what it does.
- **A new block is one entry in `insert-items` and one section in the
  writing guide** (`lib/mcp/writing-guide.ts`, 1.35.1): when to use it, an
  example exactly as the editor saves it, and its name for the tool
  descriptions. That list is what Claude reads before it writes here
  (`writing_guide`, `create_doc`, `update_doc`) and what Write with AI is
  told. A new formatting tool needs its place in the guide too.
  `test/writing-guide.test.ts` fails without one, or when an example shows
  as literal text or comes back changed from the editor. What Claude has no
  use for is named in `NOT_IN_GUIDE`, with the reason.
- **"/" inserts by name.** At the start of a line or after a space, not in
  code, not inside `[[`. The list narrows as you type and is gone when
  nothing matches, so a path or "and/or" is never in the way. ↑ ↓ choose,
  Enter or Tab inserts, Escape keeps the text.
- **Pasted Markdown becomes formatting**, and one Undo gives the plain text
  back. Never into code, never with Ctrl Shift V, and never when the
  clipboard has formatting of its own.
- **What nobody edited is saved back as it was.** Anything that touches
  how the editor reads or writes Markdown keeps `test/editor-roundtrip`
  and `test/editor-tools` as they are.
- **A document is written on the sheet it is read on** (1.38.0,
  `DocEditor`). The desk, the `Sheet`, the title, the cover and the facts
  box are the reader's own components, so a change to how a document looks
  is made once. The title is typed where the reader sees it, in all three
  tabs (`SheetTitle`: a field that looks like the words it becomes, with a
  line under it when it has the focus; Enter goes on to the text), and so is
  the summary when there is a cover: the details have no second field for it. What is
  only for writing is off the sheet: the tools in a box above it, which
  stays in reach while the page scrolls, and the details (space, type, tags,
  Cover …) beside it where there is room, or as one folded "Details" line
  over it, open for a new document (on a phone it starts folded and says the
  space and the type). **Aa** in the editor is the reader's
  Aa. Don't add a rule that only the editor's text has, except to take away
  what the editor puts inside a block (a paragraph in every cell).
- **What the rich editor can't edit is a card, never lost** (1.38.0,
  `TrainingBlockNode`): a quiz or a training rule keeps its text to the
  letter, says what it is and that it is edited in the Markdown tab, and can
  be moved or removed.

### Save and stay

- In the document editor **Ctrl S saves and stays**: "Saved" where "Unsaved
  changes" stood, no notice, the caret where it was. The button saves and
  closes, and says so in its tooltip. Cancel becomes **Close** once
  something was saved.
- Ctrl S never does more than save. It doesn't publish, and where a save
  goes to the reviewers it only keeps the text on this device and says that
  Submit for review sends it.
- A page that stays open after a save works from the server's answer
  (`becomeSaved` in `DocEditor`): its version, its rights, and what was
  typed meanwhile is still unsaved.

### Folded lines

What most people leave alone in a form is one line that shows what it is
set to: `FoldLine` ("Schedule · Not scheduled", "Change note · None"). It
opens by itself when something in it is wrong, has to be filled in, or says
something about the next save. Never fold a field without showing its value,
and never fold what most people fill in.

A whole **section of settings** folds the same way (1.29.13, Account →
Notifications): one row in a card with its icon, its name and what it is set
to in words (`notify-prefs/summary`: "Bell and email, daily"; "some email"
when part of the usual is off; "Off"), `aria-expanded`, `text-sm`. It counts
only what reaches the person: chat isn't named without an address. A link to
`#notify-documents` opens it.

### Tags

`TagInput` for every field that takes tags: one text field, the tags in use
under it, most used first. Only tags from documents the person can open.
A new one is allowed, and the line under the field says "“zebra” is a new
tag."

### When two people changed the same thing

- **Show both.** `ClashPanel`: every part that differs, **Mine** and
  **Theirs** side by side (stacked on a phone), with a radio each. What only
  one of the two changed is chosen already; what both changed waits, and the
  button waits with it. **Keep all mine**, **Take all theirs** and **Copy my
  text** are always there.
- **Nothing is replaced unasked, and choosing saves nothing.** The result
  goes back into the form to be read and saved.
- **What loses is kept**: theirs in the version history, mine as a draft on
  this device, offered above the title (§Kept drafts).

## Wayfinding: back links and breadcrumbs

- **Sub-pages get one back link**, `<BackLink href label>` from
  `components/BackLink`, above the page title: an arrow and the
  destination's own name ("Directory", the document's title), never "Back
  to X". Default `mb-4`; pass `className=""` inside a flex row. Hidden in
  print.
- **Nested places get one breadcrumb trail**, `<Breadcrumbs items trailing>`
  from `components/Breadcrumbs` (the document page, the public document
  page): a named landmark, separators hidden from readers, long titles
  truncated with a tooltip (`title`), an optional right-aligned control.
  Never hand-roll either.

## Segmented controls

A `Segmented` (1.9.3) is a radiogroup, so specs find it with
`getByRole("radiogroup", { name })` and its options with
`getByRole("radio")`. Never a hand-rolled `role="tablist"`. More choices
than five are a menu: a space's layouts (§A space's page) are one
**View: Cards** button (`PickMenu`, 1.37.0).

- A choice of two to five options where exactly one is on (theme, page
  width, interface scale, the text size and width in a document's Aa) is
  `<Segmented options value onChange label size>` from
  `components/Segmented`: a `radiogroup` with a roving tabindex, arrows
  move the choice, the current option is `bg-compass-50 text-compass-700`.
  `size="sm"` for toolbars. Options may carry an icon and a `hint`
  (tooltip). Never write a second recipe, filled or tinted.
- A group in a toolbar that must fit a phone passes `className="flex-wrap"`,
  so its options wrap inside the border instead of pushing the toolbar
  sideways (1.13.0: the roster's five-option Show control, which the
  portal's expand row shows in a box about 213px wide at 375px;
  `e2e/compliance-portal.spec.ts` asserts it). It changes nothing where the
  options fit on one line. Never shorten the labels or swap in a select to
  make room.

## Account pages

- Account settings sit inside the app shell under `(app)/account`, framed
  like the console: an "Account" eyebrow, the rail (`AccountNav`, rows from
  `components/RailLink`) and `<AccountPage href>` rendering the section's
  icon, label and description from `lib/account-sections.ts` as the page's
  `h1`. The forced password change (`/account/password`) stays outside the
  shell: it is the second half of signing in, so since 1.16.0 it wears the
  sign-in shell (`AuthShell` and `AuthHeading`, §Sign-in surfaces) with
  the account in an `IdentifierRow` ("Signed in as", with Sign out).
  The rail's last row, **What's new**, is not a section: it opens
  `/whats-new`, which comes back here.
  Changing a password from Account → Security is unchanged.
- **A change to how the account signs in asks for the current password
  first, in the card itself** (after 1.26.0: setting up two-factor auth on
  Account → Security). The card's button opens a one-field form in its
  place: `<Field label="Current password" size="md">` with a help line
  saying why, a `TextInput type="password" autoComplete="current-password"`,
  then **Continue** (`primary`) and **Cancel** (`secondary`) in a row.
  Never a dialog, and the password is cleared from state as soon as the
  request answers. An account with no password (single sign-on) is not
  asked, and neither is the forced set-up after sign-in
  (`/account/two-step`): its password was typed moments ago.

## Sign-in surfaces

The sign-in page (`/login`), its admin preview (`/login/preview`) and the
forced password change (`/account/password`) share one shell (1.16.0).
`/setup` and `/oauth/authorize` keep theirs for now; moving them is
mechanical and comes later.

- **The Duo step** (`/login/duo`, 1.20.5) is a sign-in surface too: the
  same `AuthShell` and `AuthHeading` ("Confirm it's you", with one sentence
  saying why), an `IdentifierRow` with **Sign out** so nobody is stuck on
  it, and one primary button, "Continue with Duo"
  (`components/auth/DuoStep`). A failure is a `notice-error` line above
  the button and the button reads "Try again"; Duo being down is a state
  of its own with its own heading, "Duo can't be reached". The step never
  starts by itself: a prompt on someone's phone always follows a click.
  Inside the desk the same step is offered by `DuoDeskPrompt`, a
  `notice-warn` bar fixed at the top with one button that opens the step in
  a **second tab**, so the screen the agent is working on is never
  navigated away.
- **The two-step set-up** (`/account/two-step`, 1.20.27, "Require
  two-step sign-in") is the forced password change's twin: `AuthShell`,
  `AuthHeading` ("Set up two-step sign-in", with one sentence saying the
  workspace asks for it), an `IdentifierRow` with **Sign out**, then one
  step at a time in the column (`components/auth/TwoStepEnrolForm`): one
  primary "Set up two-step sign-in"; the QR code (`ring-1
  ring-slate-200`, never `bg-white`: the PNG carries its own white) with
  the manual key in `text-xs text-slate-500` and a "6-digit code" `Field`
  (`autoComplete="one-time-code"`, the sign-in input recipe); the
  recovery codes in a `notice-warn` box with a `CopyButton`, and "I've
  saved them, continue". Every step's submit is the `lg` full-width
  primary with `aria-disabled` while busy; a failure is the `FormError`
  above it. `requireUser(…, { allowPending })` lets exactly this page (and
  the forced password change) render while its step is owed; every other
  page and API is refused until it is done.
- **The support sign-in** (`/login/support`, 1.21.4, cloud mode with
  support access) is a sign-in surface: `AuthShell`, `AuthHeading`
  ("CompassDocs support sign-in", one sentence saying it is for
  CompassDocs staff with access the workspace approved, and audited), then
  (`components/support/SupportSignIn`) what the link's token says about
  itself in a `dl` panel (`rounded-lg border bg-canvas`: Staff, Access,
  Reason; display only, the server checks everything), the `FormError`,
  one `lg` full-width primary **Sign in as CompassDocs support**
  (`aria-disabled` while busy) and one `text-xs text-slate-500` sentence on
  what happens to a session already in the browser and when this one ends.
  The token arrives in the address's fragment and the page removes it from
  the address bar at once (`history.replaceState`). Nothing happens without
  the click. Without a token the column is one sentence saying to open the
  page from the console.
- **The first-run setup token** (1.20.27): `/setup`'s first field is
  **Setup token**, a monospace `TextInput` whose help says where it is
  (`docker compose logs app`); `/setup?token=…` fills it. A wrong token
  is the form's `FormError` like any refusal.
- **`AuthShell` is the only auth shell** (`components/auth/AuthShell`,
  server-safe, styled by the `.auth-*` block in `globals.css`). From 64rem
  it is a **cover** beside a plain, card-less **form column**; below 64rem
  the cover becomes a **band** above the column, in normal flow, so
  nothing ever overlays an input. The column is `--auth-col: clamp(26rem,
  34vw, 38rem)` wide (416px at 1024, 490 at 1440, capped at 38rem), the
  form in it 24rem, text flush left and top-anchored (`clamp(5rem, 22vh,
  13rem)` from the top), so the h1 never moves between steps; below 64rem
  the form is centered in the 16px gutter. The band is 6rem tall on a phone
  (the lockup only), 10rem from 40rem, and 4rem when the viewport is under
  34rem tall (a landscape phone, the Outlook dialog), which wins by source
  order; the 6rem and 4rem bands grow by 3.5rem when they carry the quick
  links strip (below), and the 10rem band holds it as it is.
  The cover is a sticky, full-height `aside`. The grid uses
  `minmax(0, 1fr)`, so nothing scrolls sideways at 3440.
- **DOM order is `<main>` first**, then the cover. The grid puts the cover
  on the side the admin chose (**Artwork side**: `data-side="start"`, art
  on the left, the default; `"end"`, art on the right), so Tab and a
  screen reader reach the heading and the field before the art whichever
  side it is on. `<main id="main" tabIndex={-1}>` holds the form.
- **`AuthHeading` is the one h1** (`components/auth/AuthHeading`; the
  style-drift h1 allow-list names it, not the pages): `text-3xl font-bold
  tracking-[-0.02em] text-balance text-slate-900`, an optional `mt-2
  text-sm text-slate-500` subtitle, `id="auth-title"` (the form's
  `aria-labelledby`) and `tabIndex={-1}`, so a step without a field can
  focus its heading (the house focus rule leaves `tabindex="-1"` out, so
  never add `outline-none` to it). The page `metadata` title stays "Sign
  in" (the template adds the workspace name) with `robots` noindex.
- **The Card/Stage rule.** Nothing operable or essential ever sits on the
  art. The cover holds the logo tile, the workspace name, the headline,
  tagline and caption, and decoration; every control, error, help line
  and link is in the column. **The one deliberate exception** is the
  sign-in quick links (1.17.0, below): convenience links, never part of
  signing in, after the form in DOM and tab order. The first and password
  steps, and the
  forced password change, also name the workspace in the form's subtitle
  ("to continue to Acme"); a step with a sentence of its own (the
  break-glass, the choice of providers, two-factor) does not. The column
  starts with the lockup (`BrandTile` and the name, `mb-8`) whenever the
  cover does not carry the name: on screen when an admin turns the text
  off over a photo, and always in print (`hidden print:flex`), which
  hides the cover. With text, the cover is `<aside aria-label="About
  {Company}">`; with the text off it is a `div` with `aria-hidden`, unless
  it carries quick links: a control is never inside `aria-hidden`, so the
  `div` drops it and only `.auth-art-bg` stays hidden.
- **Default art** (no upload) is drawn from the accent and makes no
  request. Back to front: `.auth-art-mesh` (compass 600 → 800 → 900 at
  200°, plus two glows at the top right from 64rem, which fade out before
  any text), `CompassBezel` (an inline SVG dial in white strokes, anchored
  top-right with `xMaxYMin slice` on every aspect ratio and masked away
  from the lockup's left 30% and the display's bottom 38%; in the band,
  from the left 55%) and `.auth-art-grain` (a data-URI `feTurbulence` tile
  at opacity .08, soft-light, which stops banding on a large panel). The
  600 to 900 steps do not flip with the theme; dark mode dims
  `.auth-art-bg` with `brightness(0.8)`. The dial is abstract, so it suits
  a white-labelled workspace.
- **A photo** is an `<img>` with a `srcset` of three WebP widths (960, 1600,
  2560) and `sizes` written as a media list (`ART_SIZES`; never a
  `clamp()` in `sizes`), `alt=""` and `object-fit: cover`, preloaded from
  the server component with `fetchPriority="high"`. Under it, the
  picture's mean color (`--art-tone`) and a 20px blurred placeholder
  paint at once, and since band and cover heights never depend on the
  image nothing shifts and nothing fades. The **focus point** is one of
  nine positions (`FOCUS_POSITION`) that sets `object-position` and the
  placeholder's `background-position`. A missing file (a database-only
  restore) falls back to the default art. One image serves both themes;
  dark mode dims it as it dims the default art.
- **Text on art.** Ink on the cover is a literal pure white in both themes
  (the art is dark in both; §Color and theming), never translucent. Over
  a photo each text block (`.auth-art-top`, `.auth-art-foot`) draws its
  own scrim as a `::before` of `rgb(2 6 23 / var(--scrim))`, so the floor
  of **0.62** sits under every glyph whatever the crop, focus point or
  viewport; the foot's scrim deepens by 0.1 towards the bottom edge. From
  64rem the quick links bar, darker still over a photo, is the lockup's
  scrim, and the lockup draws none of its own. A
  scrim drawn by the text block is provable where an upload-time contrast
  solver is not (which pixels sit under the text changes with the screen).
  `prefers-contrast: more` raises the floor to 0.8 and drops the bezel and
  grain; `forced-colors: active` hides the art and its scrims and outlines
  the cover in `CanvasText`; print hides the cover and prints the form
  under the column's lockup.

  | Pair | Worst case | Ratio |
  | --- | --- | --- |
  | White text on a photo under the 0.62 scrim | a pure-white photo (rgb 98 101 111 under the text) | 5.84:1, AA for `text-xs` captions |
  | The same under `prefers-contrast: more` (0.8) | a pure-white photo | about 11:1 |
  | White on the default art | compass-600, the lightest step under text | 4.5:1 or more for any accent (`solidAccent`, `test/theme.test.ts`) |
  | Dark mode | `brightness(0.8)` dims the art only, never the scrims | only improves |
  | The form column | `slate-500` labels and help on `canvas`, `link` in accent ink | the house AA tokens |

- **Display type follows the cover, not the viewport.** `.auth-art` is a
  leaf `inline-size` container (`container: auth-art / inline-size`): a
  sibling of `<main>`, holding no overlay, so §Scaling's container rule
  allows it; band or cover is decided by viewport media queries in rem.
  The big line (the headline, else the workspace name) takes one of three
  tiers by length (`lenTier`: up to 18 characters `s`, up to 36 `m`,
  longer `l`), each a `clamp()` in `cqi` with a `ch` cap (13, 17, 22): the
  short tier is 45px at 1024, 67px at 1440 and 99px, its cap, at 2560. The
  tagline and caption scale the same way, the lockup name is capped at
  24ch, and the display hides the lockup's name when it is the name.
  Aileron 400, 600 and 700 only; no display font, no weight 800.
- **Sign-in quick links** (1.17.0, a bar across the top of the cover
  since 1.18.1; `components/auth/SignInLinksBar`, the `.auth-links`
  rules): the links an admin marks **Sign-in page** in Settings → Links,
  only links with no group restriction (the chip is disabled with a
  `data-tt` reason otherwise, the server refuses the flag, and
  restricting a link later clears it), at most 8, by position. The pages
  load them through `signInLinks()`, which returns none on an error, so
  the links can never stop anyone signing in; with none, nothing renders
  and the cover is exactly as it is without them. A `<nav
  aria-label="Quick links">` inside the cover, between the lockup and the
  words in the DOM, so after the form for Tab and a screen reader however
  high it sits on screen; no visible caption (the nav is already named).
  Each link is a button-shaped `<a>` to the link's own address
  (`TrackedLink`: the same-origin click beacon counts it, a signed-out
  click with no user; the admin preview passes `trackLinks={false}`),
  `target="_blank" rel="noopener noreferrer"` with an `sr-only` "(opens
  in a new tab)": a white icon tile (the favicon or custom icon from the
  public-safe icon route, else the letter in `compass-700`; 0.375rem
  radius, the button's height less 0.875rem, so it is inset evenly on
  three sides), the title (600, white, truncating at 12rem, 10rem below
  64rem, with a plain `title` once it is over 20 characters), then a
  0.875rem `ExternalLink` at 60% opacity; no dividers, a 0.5rem gap.
  Buttons are 0.625rem radius, `rgb(255 255 255 / .14)` on a `.22`
  hairline, raised to `.26` / `.42` on hover and focus; the focus ring on
  the art is a 2px **white** outline (the house accent ring does not show
  on the accent art).
  - **From 64rem, a frosted bar across the top of the cover**, edge to
    edge, `rgb(15 23 42 / .32)` with `backdrop-filter: blur(14px)
    saturate(1.2)` and a `rgb(255 255 255 / .16)` bottom hairline. The
    logo tile stays where it always is, at the cover's padding, and the
    bar is `2 × --art-pad` + the tile tall, so the tile sits on its
    middle. The buttons are **the tile's height**: both read
    `--art-tile` (`clamp(2.5rem, 2rem + 0.8cqi, 3.25rem)` on the cover,
    set on `.auth-art`), never a measured size; 14px text. The cover's
    content becomes a two-row grid (`auto minmax(0, 1fr)` columns): the
    lockup at its own width and the nav in the rest of the first row,
    right-aligned and inset by `--art-pad`, the words at the foot of the
    second. The glass is the content's `::before`, placed on the first
    row and pushed out by the padding, with `pointer-events: none`; the
    nav is `position: relative; z-index: 1`. Nothing is absolutely laid
    over the links, so nothing takes their clicks. A row that does not
    fit **scrolls sideways** (scroll-snap, no visible scrollbar) in the
    space right of the lockup, never over it: the scroller runs out to
    the cover's edge and fades over its first 1.5rem and last
    `--art-pad`, which at rest are the list's own padding, so a long row
    is cut at the edge of the art. It never wraps, so the bar never
    grows and the tile stays on its middle. The middle of the cover is
    clear; the words keep their place at the foot.
  - **Below 64rem, a strip along the top of the band**: 3.5rem tall,
    `rgb(15 23 42 / .38)` with `blur(12px)` and a bottom hairline, the
    same buttons at 2.25rem (13px text), one row that scrolls sideways
    (scroll-snap, no visible scrollbar), inset by the band's own padding
    and right-aligned when it fits. The lockup sits under it, centered in
    the band's own height: the 6rem (and 4rem) band grows by the strip,
    the 10rem band has room for both.
  - **Over a photo the glass is darker** (`rgb(2 6 23 / .7)`, buttons
    `/ .1`, `.2` on hover and focus), so the links stay readable on a
    bright picture. The glass is one variable (`--glass`,
    `--glass-filter` on `.auth-art[data-links]`) that the bar and the
    strip both read, so each fallback is one line:
    `prefers-reduced-transparency` and `prefers-contrast: more` swap it
    for solid slate (`rgb(15 23 42)`, buttons `rgb(51 65 85)`);
    `forced-colors` draws `Canvas` with a `CanvasText` border (the bar's
    lines up with the cover's outline) and `LinkText` buttons; print
    hides it with the cover. Nothing on it moves.

### Identifier-first steps

`SignInFlow` (`components/auth/SignInFlow`, client) is the form. Its mode
is decided on the server: with no usable single sign-on provider (the
community build, or nothing configured) it is **one combined form**, email
or username plus password, with today's DOM and **no lookup call, ever**;
`/login?local=1` gives the same form while SSO is on (the break-glass);
otherwise it asks for the email or username first and `POST
/api/auth/lookup` says where it goes (`lib/sign-in-routing`).

- **A local account never needs to know an address.** The first step
  carries a second full-width button under Continue, **Sign in with a
  password** (`secondary`, `lg`), with "SSO only" on too: it opens the
  password form in place, and the server still decides who may use it. A
  browser where an identifier last signed in with a password opens on that
  account's password step (**Change** goes back). That is remembered in the
  browser only; the lookup never answers that an account is local.

- **One form, fixed DOM positions.** The identifier input stays mounted
  for the whole flow and is the only `autocomplete="username"` element;
  once locked it is hidden and `IdentifierRow` shows the value in the same
  2.5rem box, and Continue becomes Sign in on the same button, so nothing
  jumps. The first step has **no password input** at all. At most one
  submit per step; a step without a field (a redirect, a choice) has none.
- **Uncontrolled inputs, read on submit.** The handler reads the values
  from the DOM, so whatever was typed or filled by a password manager
  before hydration is used; React state mirrors only what the UI needs
  (the locked value, Caps Lock, Show password).
- **No plain form post.** The submit is server-rendered `disabled` until
  hydration (implicit submission is a no-op while the default button is
  disabled, and Playwright's click waits for it to be enabled), and the
  form is `method="post"` as defense in depth, so credentials never reach a
  URL.
- **Busy is `aria-disabled` plus `aria-busy`**, never `disabled`, so focus
  never falls to `<body>`. A ref ignores repeats, the label never changes,
  and the `Spinner` appears only once busy has lasted 150ms, so a fast
  answer never flashes. On success it stays busy until the navigation
  commits.
- **A heading per step**, and focus on entering it:

  | Step | h1 | Focus |
  | --- | --- | --- |
  | First step | Sign in | the identifier (`autoFocus`, any value selected) |
  | Password (looked up, or chosen) | Enter your password / Sign in with a password | the password |
  | One provider | Redirecting to Microsoft (Google, single sign-on) | the status row (`role="status"`, `tabIndex={-1}`) |
  | One provider after an SSO error | Sign in with Microsoft (the provider's label) | the **Continue** anchor |
  | Two providers | Choose how to sign in | the h1 |
  | Two-factor | Two-factor authentication | the code |

  One polite `sr-only` live region (`role="status"`), mounted from the
  first render, announces "Checking how you sign in…", the step and Caps
  Lock; field errors and `FormError` are alerts. A form error moves focus
  to the field to fix, with a password or code cleared first. The
  `FormError` sits above the submit, so fields never jump.
- **`IdentifierRow`** (`components/auth/IdentifierRow`) is **not a
  `Field`**, because a `<label>` around Change would fire it on a click on
  the words: a label span, then a `role="group"` row named by it
  (`bg-slate-100`, the field's border and height, a `CircleUserRound`
  icon), the value with its part before the "@" truncating first (the
  domain decides the routing, so it stays in view; a native `title` on
  that plain text is allowed, §Tooltips) and an action. **Change** is
  `buttonClass("ghost", "sm")` with an `sr-only` " email or username"; it
  returns to the first step with the value kept and selected, and calls
  `window.stop()` if a hand-off is under way. The forced password change
  puts Sign out there.
- **SSO never sits beside a password field.** On every password step
  while a provider exists it is behind a closed native `<details>`
  **Other ways to sign in** (the `DocBlocksStatic` accordion recipe; the
  provider anchors inside), identical for an unknown account and a
  password account, so it reveals nothing. It opens by itself only after
  the lookup's 429. After a wrong password the only hint is a static
  `text-xs text-slate-500` line ("If your organization uses single
  sign-on, open Other ways to sign in below.") that never names an
  account.
- **The hand-off is a full navigation** to a same-origin `/api/ee/...`
  address the server built (the client checks the prefix and refuses
  anything else): an `<a href>` (`buttonClass("secondary", "lg",
  "w-full")` with a `ProviderMark`, or the primary Continue anchor) or
  `location.assign` after one paint. Never `<Button href>` (next/link
  prefetches) and never a form submit that ends in a redirect to the
  identity provider (CSP `form-action 'self'` covers the whole chain in
  Chromium). A plain click remembers the identifier and never calls
  `preventDefault`; a modified or middle click does nothing extra.
- **Never auto-continue after `?sso_error`.** The banner (`notice-error`,
  `role="alert"`, a `CircleAlert`, and in the identifier's
  `aria-describedby`) stays while the person is on the first step or the
  password step they chose from it, `history.replaceState` drops
  `sso_error` (keeping `next` and
  `local`) so a reload shows no stale banner, and a single provider waits
  behind **Continue**. Back from the identity provider (`pageshow` with
  `persisted`) resets to the first step with the value selected and
  nothing in flight. The steps push no history; Change is the in-page
  back.
- **The remembered identifier** (`lib/remembered-identifier`) lives in
  `localStorage` only, every access in try/catch, for 180 days, at most
  254 characters and no control characters. It is written after a
  successful sign-in and just before any SSO hand-off, prefilled only
  into an **empty** field, never moves focus and is never submitted, with
  "Not you? **Use another account**" under it to forget it. Never a
  cookie, and never a "Welcome back, {name}" (that would say the account
  exists).
- **Two-factor codes are never auto-submitted**: a mistyped code spends
  one of the five attempts. The authenticator field is `inputMode="numeric"
  autoComplete="one-time-code"`, centred `font-mono`; the recovery field is
  `inputMode="text"` with autocorrect and capitalization off, because
  recovery codes have letters. The input is keyed by mode, so the right
  keyboard mounts. Back returns to the password step with the password
  kept.
- **Help under the form** is one `mt-10 text-xs text-slate-500` line: the
  admin's text, or their link (`link`, its words the help text or "Get
  help signing in"; an https link opens in a new tab with a 0.75rem
  `ExternalLink`, a mailto link does not), on every step; without one,
  password steps say "Forgot your password? Ask your administrator to
  reset it."
- **Two transports.** `SignInFlow` talks to the server through
  `SignInTransport`: `realTransport` (`lib/sign-in-transport`) for the page
  and `demoTransport` (`lib/sign-in-demo`) for the admin preview, which
  answers from a script and sends nothing. A new step must work under
  both; the demo is how community CI exercises the identifier-first steps.

## Rails and navigation rows

The sidebar's panel, the settings rail and the account rail share one row recipe,
`components/RailLink`: `rounded-lg px-3 text-sm font-medium`, current page
`bg-compass-50 text-compass-700` with `aria-current="page"`, otherwise
`text-slate-600 hover:bg-slate-100 hover:text-slate-800`; the icon is
`h-4 w-4`, `text-compass-600` when current and `text-slate-400` otherwise; the
label truncates (`min-w-0 flex-1 truncate`); rows are `dense` (`py-1.5`). Group labels
(`RailGroupLabel`, or `RAIL_GROUP_TEXT` on a heading) are
`text-2xs font-semibold uppercase tracking-wider text-slate-500`.

- Settings and account rails render `<RailLink href icon label active>`; the
  sidebar's panel composes `railRowClass(active, { dense: true })` and
  `railIconClass(active)` because its rows also carry badges. Never write a
  fourth recipe.
- Shell widths are tokens in `globals.css` (`--container-nav-rail` 4.5rem,
  `--container-nav-panel` 15rem, `--spacing-app-bar` 3.5rem for the bar
  across the top (`h-app-bar`), `--container-sidebar-rail` 4rem for the
  sidebar's rail on a phone and the desk's rail, `--container-rail` 13rem →
  `w-nav-rail`, `w-nav-panel`, `w-sidebar-rail`, `w-rail`, or
  `var(--container-rail)` in a grid template), so the sidebar and the rails
  grow together with the interface scale. The right-placed tooltip's offset
  assumes a rail of 4 to 4.5rem.
- **A rail row's badge** (1.19.2) goes in `RailLink`'s `badge` slot, never
  in the label: it sits at the row's end and the label wraps beside it
  (no truncation while a badge shows). The desk settings rail's **New**
  chip is `chipClass("label", "sm")` ("New", violet, the product-label
  tone) on the pages of the release's list (`lib/helpdesk/whats-new-shared`
  `DESK_NEW_PAGES`); it goes, per person, the first time they open the
  page. Since 1.20.13 it sits on the section (its rail row and its
  overview row) that holds such a page. The release strip ("New in 1.19.3: Assets. The New badge goes
  once you've opened the page.") is `notice-info` (`Sparkles` in
  `text-compass-600`, `role="note"`) under the **settings overview's**
  header only (1.20.27: it once sat on Teams and above Claude in the
  desk's h1; never above a `PageHeader`, and
  `test/style-drift-desk.test.ts` fails on it anywhere else), with a quiet
  `X` icon button (`aria-label` "Dismiss what's new in 1.19.3", `data-tt`
  "Dismiss"); dismissed, it stays gone for that person. A release replaces
  the list and the version; nothing else changes. **A release that adds
  no desk settings page empties the list** (1.20.27 retired 1.20.0's,
  which still read "New in 1.20.0" at 1.20.26): no chip, no strip.
- **The desk bell's badge** (1.20.27, `DeskBell`) sits on the button's
  corner (`-right-1 -top-1`, `ring-2 ring-surface`), not over the bell,
  which "99+" hid; under `sm` it reads "9+" past 9. While this browser
  shows no desk notifications (1.27.0), the panel's first row says so on
  `bg-slate-50` with one primary `sm` **Turn on**, or, when the browser
  blocks them, a **How to allow** link to the settings page.
- The desk rail's badges (1.19.0, `DeskShell`): a `bg-compass-600` circle
  at the icon's top right, `text-3xs` white, "99+" past 99, `aria-hidden`
  while the link's `aria-label` says it in words ("Approvals, 2 approvals
  waiting for you"). The **Calendar** icon's (1.20.24) counts today's timed
  events that haven't ended ("Calendar, 3 events left today"); see
  §Helpdesk: the event calendar.
- Work waiting is never behind a fold: the sidebar's folded **Manage** group
  holds no page that carries a badge, and what waits under **My work** is
  counted on its icon while its panel isn't out (§The sidebar).

### The sidebar

One **bar** across the top, one slim **rail** of icons for the sections under
it and, beside the rail, one **panel** that slides out with what belongs to
the section you're in (`components/AppBar`, `components/SidebarClient`,
`components/nav/SidebarPanel`; the map is `lib/nav-sections`, held to
`NAV_ITEMS` by `test/nav-sections.test.ts`). The desk has its own shell.

- **The bar** (1.32.0, `h-app-bar`, 3.5rem) is `bg-compass-800`, the rail's
  color, in light and dark: whose workspace this is (`BarBrand`), leading
  to the Dashboard, the search box (Ctrl K) in the middle, and at the right
  **Directory, Links, News and Status** (1.34.0, `EssentialsLinks`), a
  hairline, **New**, the bell and the person's picture (1.33.0), always
  these and in this order. A page's own actions never go in it. It isn't printed. On a
  phone the **menu button** comes first (`MenuButton`, `md:hidden`, "Open the
  menu"), Search is its icon, New its plus, and the four are the rail's
  Essentials instead; under `lg` Search is shorter, without its key cap.
- **The four in the bar** are the `essentials` group of `lib/nav-sections`,
  a `nav` "Essentials" of `BAR_BUTTON` links. The one you're on is the
  rail's lit tile (`bg-surface text-compass-700`, `aria-current`). Status
  carries `.nav-dot` while a service has a problem, and its name says how
  many. No fifth: a new page there takes room from the company's name.
- **New** is the one button there with a color of its own (`.nav-new`, near
  white from the bar's color, the same in light and dark), since it is the
  one that starts something. The bell and the picture are `BAR_BUTTON`:
  icon-only, so `data-tt` with `data-tt-pos="bottom"` and an `aria-label`,
  and what they open hangs from their right edge (`align="end"`), over the
  page's own sticky bars. Something unread is an amber dot (`.nav-dot`),
  never a number: the number is in the bell's name and at the top of the
  list it opens. The picture opens one menu (`UserMenu`): who you are, Your
  account, What's new, the theme, Sign out. White ink and focus ring come
  from `.nav-rail` in `globals.css`; don't color them by hand.
- **The logo in the bar** has five looks (1.33.0, `lib/logo-look`): on a
  white box (the default), a soft one (`bg-white/15`) or none, each with the
  company's name beside it, or the full **word logo** in place of both, by
  itself or on white. The word logo's picture carries the name as its `alt`.
  Only the bar has looks: everywhere else (sign-in, email, the portal,
  print) the logo is the square one. Settings shows each look on a piece of
  the real bar and says "Your logo is hard to see here." where it would melt
  into what is behind it (`canBeSeen`).
- **The page is the window less the bar.** A full-height box on a page
  measures `var(--pane-h, 100vh)`, never `100vh` alone
  (`max-h-[calc(var(--pane-h,100vh)-3rem)]`), and code that asks "is this at
  the top" adds `paneTop()` (`lib/pane`).
- **The rail** (`nav` "Main") is `bg-compass-800` too. An entry is a 1.25rem
  lucide icon over its **visible** name (`text-2xs`, `text-3xs` on a phone),
  never an icon alone: Dashboard, Ask (its accessible name is "Ask
  {Company}"), Spaces, Handbooks, My work, Get help, Desk, and
  at the foot, under a hairline and never scrolled away, Settings (1.33.0;
  no line for someone without it). The current one is a `bg-surface text-compass-700` tile with
  `aria-current`; one whose panel is out while you're elsewhere is
  `bg-white/15`. Spaces and My work have no page of their own, so they are
  buttons with `aria-expanded`. Essentials is a third such button on a phone
  only (`md:hidden`); anywhere wider nothing on the rail is lit on its pages.
- **Nothing in the rail or the bar moves, appears or goes when the panel
  opens or closes** (1.32.0; `test/sidebar-screen.test.ts`). A control that
  is only there in one state belongs in the panel.
- **A badge on the rail** is a `bg-amber-400 text-black` circle at the icon's
  corner, "99+" past 99, with its noun for screen readers.
- **Opening and closing** the panel is one round handle on its edge
  (`.nav-handle`, `ChevronRight` that turns), half on the bar, which rides
  with the edge, over anything a page pins at its top (z 42). The corner
  inside the bar and the rail is rounded (0.75rem, `.nav-rail::after`),
  panel out or not. The section you're in and "[" do the same. The panel slides
  out from behind the rail and the page moves with it, 240ms on
  `cubic-bezier(0.22, 0.8, 0.24, 1)` (`.nav-slide`), the one layout motion
  longer than the usual 200ms; reduced motion collapses it. Shut, it is
  hidden, not only clipped, so nothing in it can be reached.
- **The panel** starts with **Favorites**, then the section's own list: on
  the Dashboard what the person opened last (**Recently opened**, at most
  six, no favorite twice), and the same on an Essentials page; **My work**
  (it starts with My to-dos) with **Manage** (Analytics, Trash) folded under
  it (1.34.0); on a phone **Essentials** (Directory, Links, News, Status);
  the spaces, each opening its page tree (inside one, that space alone, see
  below); the handbooks; or Get help's
  pages. Every list is a named `nav` with a `RAIL_GROUP_TEXT` heading. Ask
  is one box, and Settings and Account have a list of their own on the page,
  so they have no panel and no handle.
- **A new page** goes in `NAV_ITEMS` and in exactly one place of
  `lib/nav-sections`: Essentials (something anyone looks up), My work
  (something that waits on a person), or the rail when people open it every
  day. The rail has eight, nine on a phone, which is what fits in a 640px
  tall window.
  When its pages live under more than one address, or its address isn't the
  start of all of them, the item lists them in `at` (My to-dos also stands
  for the deck being taken); `currentNavHref` lights the longest that fits,
  so exactly one row is current.
- **What is remembered** (the panel open or closed, Manage unfolded) is one
  cookie the server reads (`compass-nav`), so the first paint is right; never
  read it in an effect. Only the handle, "[" and the section you're in change
  it. A panel opened from another section's button is there until the next
  page.
- **On a phone** (under `md`) the page has the whole width (1.37.0, the
  owner's choice; the rail was always there before): the rail is off screen,
  and the bar's menu button brings it in over the scrim with its panel
  beside it, one drawer (`role="dialog"`, "Main navigation",
  `useModalOverlay`). The keyboard goes in with it, to the section the
  person is in, and back to the menu button when it closes: on the panel's
  handle, on Escape, on the scrim and on arriving somewhere. An amber dot on
  the button while work waits in the drawer, where the rail's own numbers
  can't be seen. Which of the two is drawn is CSS (`.nav-side`,
  `.nav-slide`), never a script, and off screen it is `visibility: hidden`,
  so nothing in it is reached.
- **The aside says what it shows** (`data-panel`, the open panel's key), so a
  page can leave out what is already beside it (a document's sub-pages,
  `[data-without-tree]`).
- **Inside a space the panel is that space's own** (1.37.0, `SpacePanel`):
  on its page and on any of its documents it holds **All spaces** (a button
  with `ArrowLeft`), a hairline, the space's icon and name (the lit row on
  its own page), then its page tree and nothing else. All spaces gives the
  panel's list back, Favorites included, without leaving the page, until the
  next page; the space's own row there brings this back. The focus moves with
  it, to the space's row and back to the button.
  - The tree is open along the way to the document being read, its sub-pages
    included, and stays as it was when they go on to the next one: nothing
    folds because somebody read on.
  - Under the document's row are its **sections** (`nav/DocSections`): its
    top-level headings (the shallowest level with two or more), a line at
    their left, the one on screen in `compass-700` with
    `aria-current="location"`. Each is a link to the heading, with the ids of
    `lib/heading-slug`.
  - The first paint has all of it (`lib/space-panel`, the same checks as the
    page); a level read before is drawn at once and read again behind it. No
    spinner where there was a list a moment ago.
- **The page tree** reads one level when it is opened, at most 100 rows, with
  "See all in {space}" under a longer one (`GET /api/spaces/[id]/tree`); on
  that page itself, "The rest are on this page.".
  Never load a whole space for the sidebar. A document's pages render
  `<NavPlace>`, which opens its parents and marks its row; call
  `pagesChanged()` after moving, trashing or reordering pages.

- **Where you are, and what you left open** (1.29.5). The branch being read
  opens by itself and its row is brought into view. Its space's name is
  `text-compass-700` with `aria-current="true"` while the pages show, and
  the lit row while they're folded away. Spaces and pages opened by hand are
  kept in a second cookie the server reads (`compass-tree`, `lib/nav-tree`,
  the newest 30 of each); one shut by hand stays shut until the next reload.
- **New document starts where you are** (1.29.5): the sidebar, "c" and
  Ctrl K all ask `useNewDocumentHref(spaces)` (`components/nav/new-document`),
  so they agree. A bare `/doc/new` is for pages that belong to no space.

**An attachment** (1.29.3) keeps its address for good. Its row has Copy link
and a menu: Replace the file…, Rename…, Delete…. Replace swaps the file
behind the link, says so with Undo ("Its link stays."), and puts a line in
the version history, where a comparison names the file and opens both.
Where it isn't allowed (the page is confirmed, or edits go to review) the
item stays and says why. Rename keeps the ending. Anything that shows an
attachment's picture on a page where it can be replaced adds `?v=` from
`replaced`, so the page never shows the old one again.

### Favorites

A person's starred spaces and documents, and people (1.29.2; people since
1.29.12, one list on the account) (`components/nav/Favorites`,
`lib/favorites`): first in the sidebar's panel and in Ctrl K. The star is
`FavoriteButton`, an icon button beside a page's other actions
(`aria-pressed`, named "Favorite", `data-tt` "Add to favorites" / "Remove
from favorites", filled amber when on; `name` where several are on screen:
"Favorite: Ann Lee"). Removing one is `toastUndo`, which puts
it back in its place. With none, the panel says how to get one ("Star a page,
a space or a person to keep it here."). People come after the pages, five of
them and "All 12 people"; a person can carry a name of one's own (Rename on
their profile). The list is asked for again whenever it is
shown: a title someone can no longer open never appears. **Pin** is the other
word, for what everyone sees first: a link on the dashboard (`/links`, Quick
links) or a document on its space's page (§A space's page). A favorite is
one person's, a pin is the page's; don't mix them.

## Color and theming

- **All accent color comes from the `compass-*` palette** — never hard-code
  the brand blue. The palette is CSS-variable driven so the admin-chosen
  accent re-skins everything at runtime.
- The `--compass-*` / `--slate-*` variables hold raw `R G B` triplets: in
  hand-written CSS always wrap them — `rgb(var(--compass-600))`. A bare
  `var(--compass-600)` is not a valid color and fails **silently** (this bug
  shipped once, on `accent-color`).
- Native controls (checkbox/radio/range/progress) inherit the accent via the
  global `accent-color` rule — don't restyle them per-component.
- Dark mode flips through the variables plus targeted `dark:` classes; there
  is no `compass-950` (classes referencing it are no-ops — don't add them).
- Semantic colors stay semantic in both themes: emerald = success/complete,
  red = error/overdue, amber = warning, slate = neutral/disabled.
- **Only `compass-*`, `slate-*`, `surface` and `canvas` flip with the theme.**
  amber/red/green/sky are plain Tailwind, so `bg-amber-50` with no `dark:`
  counterpart stays cream on a dark page.
- **Accent ink in dark mode is the 600 / 700 steps or the ink tokens.**
  Only `text-compass-600` and `-700` (and their hover) are lifted in dark
  mode; `text-compass-800` measured 1.9:1 on the dark tint. A darker
  accent ink is `text-compass-ink-strong` (a "3 selected" label, a
  selected chip, a lock banner), never `text-compass-800` / `-900`
  (`test/style-drift-desk.test.ts` fails on either without a `dark:text-`
  pair, 1.20.27). The same goes for edges: compass-200 and -300 do not
  flip, so an info strip is `notice-info` and a selected chip is
  `border-compass-300 dark:border-compass-500`, one selected style
  everywhere (radio cards, reminder and layer chips, the CSAT preview).
- **Never put a `dark:` variant on a slate token.** The slate ramp *inverts*
  (`--slate-800` goes `30 41 59` → `221 227 236`), so `bg-slate-50
  dark:bg-slate-800/40` flips twice and paints a light slab, and
  `text-slate-900 dark:text-slate-100` paints near-black ink on a near-black
  page. A bare slate token is already correct in both themes — the fix for one
  of these is a **deletion**. Same for `bg-white`: use `bg-surface` (literal
  white is right only for brand tiles, QR codes, media stages, the toggle knob
  and email previews). `test/style-drift.test.ts` enforces all of this.
- Anything that must stay dark in both themes never uses the flipping
  slate ramp. Code blocks and their header bar are the always-dark panel
  tokens (`bg-dark-panel`, `bg-dark-panel-raised`; 1.20.35, so they turn
  neutral on Graphite and Black, §Dark styles), and so is the modal scrim
  (`--scrim-ink`); the sign-in cover's white ink and its `rgb(2 6 23 / …)`
  text scrims are **hard-coded literal**.
- **Accent AA.** `lib/theme.ts` derives the solid steps (600 and darker:
  buttons, links, focus rings) from `solidAccent(hex)`, which darkens a light
  accent until white text reaches 4.5:1; the tints (50–500) keep the chosen
  hue. Accent *text* in dark mode comes from the `--compass-ink` /
  `--compass-ink-strong` tokens (`text-compass-ink` is a utility), which the
  theme emits alongside the ramp — never hand-write a dark accent color.
- **Semantic ink.** Free-standing red/amber/green *text* (not a chip, not a
  notice): `text-red-600` lifts to red-400 in dark mode automatically;
  amber and emerald use `ink-warn` / `ink-ok` (700 light, 300 dark). A
  destructive control's hover is `hover-danger`, never a bare
  `hover:bg-red-50`. A link inside a sentence is `link` (underlined, in the
  accent ink, so it reads in dark mode too); nav
  links and table-cell links keep their own styling.

### Dark styles

Dark mode has three ramps (1.20.35, `lib/dark-style`): **Slate** (the
blue-grey ramp dark mode always had, and the default), **Graphite**
(neutral grays) and **Black** (a `#000` page with neutral surfaces stepping
up from it). Each is a dark-only token override set on `<html
data-dark-style="slate | graphite | black">`: `:root[data-theme="dark"]` is
Slate, and `:root[data-theme="dark"][data-dark-style="graphite"]` /
`"black"` (inside `@media screen`, so print stays light) re-declare every
variable it sets.

- **A new dark color goes in all three ramps.** Add the token to `:root`
  (its light value), to the Slate block if dark mode needs a different one,
  and to both the Graphite and the Black blocks. `test/dark-style.test.ts`
  fails when a style leaves a Slate variable undeclared, when a Graphite or
  Black neutral leans blue, and when a pair drops below its floor.
- **Never hard-code a dark background.** Not `bg-[#0f172a]`, not
  `dark:bg-zinc-900`, not a hex in a CSS rule under `[data-theme="dark"]`:
  it is one color in all three styles, so Graphite and Black keep a navy
  slab there. Use the themed tokens, or for something dark in **both**
  themes (code blocks, a token or command shown once, the media stage's
  controls) the always-dark panel: `bg-dark-panel`, `bg-dark-panel-raised`
  (its header bar), `hover:bg-dark-panel-hover`, `text-dark-panel-ink`,
  `text-dark-panel-muted` (navy in light mode and Slate, neutral in
  Graphite and Black). `test/style-drift.test.ts` fails on a literal color
  on a background, ring or border, and on a `dark:` literal background. The
  modal and palette scrim is `rgb(var(--scrim-ink) / …)` (slate-950, plain
  black on Graphite and Black: the navy washed their whole page blue);
  shadows read `--shadow-ink` the same way. The sign-in art's scrims and
  white ink stay literal: they sit on the art, which is the same on every
  style. A data URI that cannot read a token (the select chevron), and the
  desk background's measured inks (`desk-look.css`, which its contrast
  test pins as literals), carry one literal per style, checked against
  the ramps by `test/dark-style.test.ts`.
- **Form fields' edges are `--control-edge`** (`border-control-edge`, set by
  `controlClass`): slate-200 in light mode and Slate, 3:1 on the surface
  in Graphite and Black (WCAG 1.4.11). Over desk artwork it softens to 60%
  like `border-slate-200` (`desk-look.css`; the test follows whatever edge
  class `controlClass` paints). Slate's field edge is 1.48:1 and is
  left as it was, since changing it changes every dark page; it is held
  there by the test so it can only go up.
- **The floors** (`test/dark-style.test.ts` computes them from
  `globals.css` for all three): body text (slate-700 to -900), muted text
  (slate-500, -600), accent ink and red / amber / emerald ink 4.5:1 on
  `surface`, `canvas` and `slate-100`; placeholders (slate-400) 4.5:1 on
  `surface` and `canvas`; focus rings (compass-300) 3:1; field edges 3:1
  (Slate 1.45); `canvas` < `surface` < slate-100 < -200 < -300.
- **Accent tints follow the style.** compass-50 / -100 blend the accent
  toward the style's own canvas (`lib/theme` `darkAccentTints`; for a
  custom accent `accentCss` emits the Graphite and Black blocks too). The
  accent ink, the solid steps and light mode are the same on every style.
- **Who sees which.** A person's choice (Account → Preferences →
  Appearance: **Workspace default**, Slate, Graphite or Black) is stored on
  the account (`users.dark_style`). The root layout renders
  `data-dark-style` on the server, so there is no script and no flash: with
  a session it reads the account itself (`requestDarkStylePref`, one
  indexed read), so a single sign-on, a cleared browser or someone else's
  leftover cookie never decides; without one, the `compass-dark-style`
  cookie does. One helper writes that cookie (`setDarkStyleCookie` /
  `darkStyleSetCookieHeader` in `lib/auth`): every sign-in that opens a
  session, and a saved preference, only once it is saved (a request with
  any bad field saves nothing). Sign-out clears it
  (`clearDarkStyleCookie`). Without a choice, the workspace default
  (Settings → Workspace → **Default dark style**, audited as
  `settings.dark_style`). The customer portal, its Help Center, the public
  site, share and upload links, first-run setup, the OAuth consent screen
  and the sign-in surfaces always wear the workspace default
  (`workspaceOnlyPath`). Each shell mounts `DarkStyleSync` (those surfaces
  `WorkspaceDarkStyle`), which keeps the attribute right after a
  client-side navigation, writes the cookie when the account's choice came
  from another device, and (signed-in shells only) remembers the resolved
  style for the desk's offline page. The desk's PWA `theme-color` follows
  the same order. Only the proxy writes the page-path header the root
  layout reads; a client-sent one is dropped.
- **The choice is `DarkStylePicker`**: radio cards, each with a preview
  (`DarkStyleSwatch`: the style's page, a card with its edge, a line of body
  and of muted text, an accent dot), in a `card-grid` with the house
  selected style. The previews read `DARK_STYLE_SWATCH`, the one place
  outside `globals.css` that holds dark colors; the test keeps the two
  equal.

## Focus

Keyboard focus is one global `:focus-visible` rule in `globals.css`: a 2px
`compass-600` outline, offset 2px (0 on form controls), `compass-300` in
dark mode. It is unlayered, so it beats `outline-hidden`; never write
`outline-hidden` / `outline-none` on a control to "clean up" a ring, and
never add a per-control `focus:ring-*`. Two documented exceptions, where the
surrounding panel is the frame: the command-palette input (`.cmd-input`) and
the editor body (`.tiptap`). Form controls also tint their border on focus
(`focus:border-compass-500`) so a mouse click reads as active.

## Motion

Default `transition` (150ms) for hover and color; `duration-200` for layout
reveals (sticky bar); the side panel alone takes 240ms (§The sidebar);
hand-written CSS uses 120ms. Spinners are
the only looping animation. Reduced motion is handled globally — one
`prefers-reduced-motion` rule collapses every transition and animation except
`.animate-spin` — and any JS-driven motion (`scrollIntoView({ behavior:
"smooth" })`) checks `matchMedia("(prefers-reduced-motion: reduce)")`. Under
it a transition takes `0s`, never a tiny time (1.39.2): with any duration every
style change is a transition, and code that sets a style and measures at once
(Mermaid, a popover) reads the old one.

A block that appears as a step changes (1.16.0, the sign-in steps: the
password field, the redirect status row, the provider list, the code field)
fades and rises in with Tailwind's `starting:` variant (`@starting-style`)
on the layout-reveal tier: `transition-[opacity,translate] duration-200
ease-out starting:-translate-y-1 starting:opacity-0`. No keyframes, no JS
animation; the global reduced-motion rule collapses it. Headings change
their words without motion, and nothing on the sign-in cover moves.

### Live updates and motion

(1.20.19, the desk queue.) A list that changes under the reader because
someone else changed the data (a live update, not their own click) moves
like this, and nothing else in the app invents its own way:

- **Signal, then reload.** The page hears "your data changed" (the desk:
  `components/helpdesk/desk/live`, one stream per tab over
  `GET /api/helpdesk/live`, long poll and then a 30 s poll as fallbacks,
  the stream retried from them with a jittered back-off) and reloads
  through its ordinary API. A signal never carries content, so
  it can't show what the reader isn't allowed to read. One request at a
  time; a signal during one asks for one more after it.
- **Never move the reader's place.** If they have scrolled, focused a row
  (j / k), selected rows, or have a row open beside the list, that row stays
  exactly where it is on screen; whatever is added or removed above it goes
  in out of view. Focus is never taken; if the focused row leaves, focus
  goes to the row now in its place, without scrolling. The browser's own
  scroll anchoring is off on such a list (`[overflow-anchor:none]`) so only
  one thing adjusts it.
- **Above the place: a pill, not a jump.** New items put in above the
  reader's place show "N new tickets" with lucide `ArrowUp`, centered over
  the top of the list (`buttonClass("primary", "sm")` + `shadow-float`,
  inside an `aria-live="polite"` wrapper). A click scrolls up (smoothly
  unless reduced motion) and highlights them again; reaching the top
  dismisses it.
- **The motion itself** (`components/helpdesk/desk/queue/motion`, Web
  Animations API, no library): a new row grows from no height while it
  fades and rises 6px in, 260 ms `cubic-bezier(0.2, 0, 0, 1)`, pushing the
  rows below down; a row that left collapses and fades out in 220 ms
  `ease-in` (kept as an `inert`, `aria-hidden` ghost meanwhile); a row that
  changed place moves from its old spot (FLIP, 260 ms). Rows out of view
  are not animated.
- **New rows are highlighted** with `.hd-live-new` (globals.css): the
  card's background holds `compass-100`, then fades over 2 s. Never another
  hue, and never an outline (that is the settings jump).
- **A changing count** (`<LiveCount>`, the desk's view, team, review and
  saved-view counts) rolls in from below when it goes up and from above
  when it goes down (240 ms) and pulses `compass-600` for about a second.
  The first number shown never animates.
- **Reduced motion:** nothing grows, slides, rolls or pulses; the rows and
  numbers change at once, the place is kept the same way, and the new-row
  highlight shows as a still background that goes after 2.2 s.

**An open request** (1.29.7, `help/live-request`, Get help and the portal)
updates without a stream, since a whole company or its customers may have
one open: `useRequestVersion` asks one small question (`…/version`, a mark
that changes when what this reader sees changes) every 15 s, slower the
longer nothing happens up to 2 minutes, never in a hidden tab, and at once
when the tab is shown. Only a new mark loads the request. `KeepReplyPlace`
around the reply box holds it where it is when a message arrives above it,
and the text in it stays. `NewReply` says "New reply from Priya." to a
screen reader, and shows a `primary` `sm` pill with `ArrowDown` at the
bottom while that reply is out of sight.

## Notices (persistent inline state banners)

- **A license gate is `<LicenseGate feature entitlement canManage>`**
  (`components/LicenseGate`): one warning notice naming the feature and
  the entitlement, with an "Open License" button only when the viewer can
  open that page. Never a gray box with no way forward.
- **A license about to lapse** (1.20.27): from 30 days before it expires,
  every settings page opens with one `notice-warn` line under the
  "Settings" eyebrow (`notice-error` once it has expired) for whoever can
  open License, saying what keeps being enforced (single sign-on, SSO
  only, SCIM deprovisioning, Duo) and what stops, with an "Open License"
  link. Written by `admin/layout.tsx` only; never repeated on a page.
- **A workspace with no address** (1.20.27, `lib/workspace-origin`): mail
  links are built only from the configured address, so without one desk
  emails have no working links and the customer portal sends no sign-in
  links. One wording, from `components/helpdesk/desk/WorkspaceAddressNotice`,
  in four places: Setup's **first step**, "Workspace address" (done, with
  the address as its summary, once one is set; it counts in "n of m
  done" but not in the desk's five); a `notice-warn` (`TriangleAlert`,
  `role="note"`) at the top of Settings → Email; the same on Customer
  portal, `notice-error` while the portal is on; and, for desk admins on
  every desk page, a dismissible `notice-warn` strip under the top bar
  (`border-b`, a quiet `X` "Dismiss", gone for that person in that
  browser; the step and the notices keep saying it). Each names
  `COMPASSDOCS_BASE_URL` and links **Settings → Domain & HTTPS** only for
  someone who can open it; anyone else reads "A CompassDocs administrator
  sets it…".
- **SAML without an address** (1.28.1, Settings → Single sign-on): the same
  rule on the SAML card. A `notice-warn` note stands where the entity ID
  and ACS URL would be (and the Google steps, which copy them, are left
  out): never made-up URLs to paste into an identity provider.
- **A change that waits for a check** (1.20.29, Settings → Domain &
  HTTPS: a custom domain whose DNS doesn't reach the server yet). The save
  succeeds but nothing switches, so the field keeps what the admin typed
  and, under it, one `notice-warn` card (`rounded-lg border p-3 text-sm`,
  `data-testid="domain-pending"`) says so: a bold first line with a
  `Clock` icon ("docs.example.com isn't switched on yet"), the server's
  plain reason with the specifics as a `role="status"` line, then one
  `text-xs` line with what still serves, the evidence (the DNS answer),
  "Last checked" as a `RelativeTime`, and what happens next on its own
  (re-checked every 5 minutes until a time, or that automatic checks
  stopped). Three `sm` buttons: **Check again** (`secondary`, `RefreshCw`,
  `busy` while it runs), **Use it anyway** (`secondary`, behind a `danger`
  `confirmDialog` that names what stops working and when the override is
  right, and says it is audited), and **Keep {current address}** (`ghost`;
  reversible, so it tells and does not ask). The save's toast is an
  `error` pointing at the card ("…isn't switched on yet. The reason is
  under the domain."); when it goes live later, a bell notice says so.
  **While the switch is verified** (the check passed, HTTPS on the new
  name is being asked for up to two minutes) the same place holds a
  `notice-info` card instead (`data-testid="domain-verifying"`): a
  `role="status"` first line with a `sm` `Spinner` ("Switching to
  docs.example.com: checking HTTPS"), one `text-xs` line saying the
  current address keeps working and that a failure goes back to it, and
  no buttons. The page polls every five seconds and toasts the result
  (live, or the reason it went back); the setup wizard waits on the same
  state with its submit reading "Switching to docs.example.com…".
- **Also reachable at** (1.20.29): addresses that keep working beside the
  canonical one are a short list under the field, each a `link font-mono
  text-xs` with a `text-xs text-slate-500` note of where it comes from;
  one an admin can remove has a quiet icon button (`X`, `data-tt="Remove"`,
  `aria-label` naming the address) behind a `danger` `confirmDialog`
  ("Remove host?", **Remove address**: it stops being a way back in), and
  the server-set ones have none. The server refuses (409, a plain
  sentence) to remove the address the request came in on. A closing
  `text-xs` line says which address links in email use; links follow the
  live TLS mode, never the form's.
- **A support session** (1.21.4, `components/support/SupportBanner`):
  while a CompassDocs staff member works in a customer's workspace, every
  page says so. A `notice-warn` strip, `role="region"` named "CompassDocs
  support session": in the app shell it is the first thing in the content
  column, `sticky top-0` with a `border-b` and the page's gutters; in the
  desk it is `floating`, fixed above the bottom edge (`shadow-float`,
  centered and `max-w-3xl` from `sm`) so the desk's top bar keeps working.
  One sentence (LifeBuoy first): "CompassDocs support session", "(emergency
  access)" when it is one, the level ("Read-only: nothing here can be
  changed" / "Administrator"), the staff member's name and "ends in 2 h 05
  min" as a `time` whose `data-tt` is the exact end (`tabIndex={0}`), then
  one `secondary` `sm` **End session** (`LogOut`, `print:hidden`). It reads
  the clock every 30 seconds and goes to the sign-in page at the end. Never
  shown to the customer's own accounts, and never dismissible.
- **A page a session may not open** (1.21.4: a support session's own
  access, account security, exports): the request proxy shows
  `(app)/support/not-allowed` at the page's own address, a `PageHeader`
  (`ShieldOff`, "Not available in a support session") over an `EmptyState`
  saying what support can't open, with **Go to the dashboard**.
- **A page that isn't for this person** (1.44.6): a page's own guard
  (`lib/auth` `requirePermission`, `requireSettingsSection`,
  `requireSettingsArea`, or `noAccess` where a page asks by itself) sends
  them to `(app)/no-access`, a `PageHeader` (`ShieldOff`, "No access") over
  an `EmptyState` that names the permission the page needs, with **Back to
  dashboard**. Never to the dashboard without a word. Somebody who can't
  edit a document still gets the document, and a record that must not be
  confirmed stays "Page not found".
- **Plan notices** (1.22.0, CompassDocs Cloud with a plan;
  `components/plan/PlanBanner`, mounted by `PlanBannerSlot`). The plan's
  thresholds, for whoever can open Plan & usage
  (`workspace.settings_manage`) and nobody else: no banner, no meter, no
  price anywhere for anyone else, and self-hosted never fetches. Two places:
  under the greeting on the dashboard and under the "Settings" eyebrow on
  every settings page (not on Plan & usage itself, whose meters say it).
  **One banner** for every meter at a threshold this month, a `p` each
  (bold lead, then the rest; on the dashboard the notice's short form,
  design B2: "82% of Starter's active users this month. Nothing changes
  if you go over."), the most severe first; its tone is the
  highest: **80%** is `notice-info` (a fact, lucide `Info` in
  `text-compass-600`; `Sparkles` when it is only the AI allowance), **the
  limit** and **past the buffer** are `notice-warn` (`TriangleAlert`),
  **never** `notice-error`: nothing has gone wrong. Every sentence says that
  nothing stops ("Nothing changes if you go over", "Everyone keeps signing
  in", "Nobody is locked out"); storage says it is billed in 50 GB steps,
  never a buffer. The last sentence ends with one `link` ("Open Plan &
  usage"; "Set a spending cap" for the AI allowance used); only the
  past-the-buffer banner carries buttons, a `primary` `sm` **Upgrade to
  Shared** (to `/admin/plan#upgrade`, which opens the dialog) and a
  `secondary` `sm` **Open Plan & usage**. A quiet icon-only `X`
  (`data-tt` "Dismiss", `aria-label` saying until when) dismisses every
  threshold in it, **for that admin, until the next threshold or the next
  month** (`plan_banner_dismissals`); it is news, so it is dismissible,
  unlike a security notice. `role="note"`, `aria-label` "Plan usage",
  `print:hidden`. It reads again on every page and after a Plan & usage
  change (the `compass:plan-changed` event).
- **A trial** (1.24.0, `cloudPlan.trialEndsAt`; `TrialNotice` in
  `components/plan/PlanBanner`): in the same slot, for the same admins, on
  every settings page **including Plan & usage** (nothing else there says
  when it ends) and on the dashboard. `role="note"`, `aria-label` "Trial",
  lucide `Hourglass`: `notice-info` (the icon in `text-compass-600`), and
  `notice-warn` from 3 days before the end. The bold "Trial: 4 days left."
  ("Trial: 1 day left.", "Trial: ends today."), then on settings pages
  when it ends, that the workspace stops then unless it is converted, and
  that AI stops at the plan's allowance during the trial; on the dashboard
  only when it ends. It ends with one `link`, **Contact us to convert** (a
  `mailto:` to sales naming the workspace and its id), `print:hidden`.
  Never dismissible: it is the plan's state, not news. On Plan & usage the
  plan card's billing chip gives way to the trial's (`accent`, `warn` in
  the last 3 days) and "Renews" to "Trial ends"; Monthly AI spending opens
  with a `notice-info` (`Hourglass`) "During the trial, AI stops at the $15
  allowance." and keeps the choice below it, which applies after the
  trial. The settings pages' "license expires in N days" notice is not
  shown while a trial runs.
- **A license for another workspace** (1.22.0, design F): `notice-error`
  with `ShieldAlert`, never dismissible, in the same slot: the bold "This
  workspace's plan license is for a different workspace.", both workspace
  ids in `font-mono text-xs`, "This is a setup problem on our side, not
  something you did", what keeps working (the last matching license, named),
  who to write to and what to quote, then **Open License** (`secondary`
  `sm`) and **Copy details** (`CopyButton`). On the dashboard it is one line
  with a "See what to do" link. With no earlier matching license there is
  no plan to run on: the notice says so once ("…so Plan & usage has no plan
  to show yet, and nothing is billed until this is fixed."), and Plan &
  usage's empty state is its own variant (`ShieldAlert`, "Waiting for this
  workspace's plan license", both workspace ids, **Open License**), never
  "No CompassDocs Cloud plan".
- **Prerequisite states** ("SMTP is not set up", "this role is built in")
  are `notice-warn` banners with the action that clears them — never a
  bare amber sentence (it reads as a validation error and fails AA in
  dark mode). A hint sentence that must be amber uses `ink-warn`.

Four classes in `globals.css`, each carrying both themes:
`notice-warn` (amber), `notice-error` (red), `notice-ok` (green) and, since
1.20.27, `notice-info` (the info tint: `border-compass-200
bg-compass-50/70 text-slate-700`, `dark:border-compass-500/40`) for a note
that states a fact or a promise ("Business hours come from each team's
calendar", the merge and import explainers, the portal's "Customers only
ever see their own requests"). They supply border-color, background and
ink only — keep the element's own `border`, rounding, padding, `text-sm`
and margins. The classes are unlayered, so a utility beside one cannot
change its colors: an icon inside takes its own `text-compass-600`.
Invitation strips and bulk bars are not notes and keep their own recipe
(§Sections and cards):

```tsx
<div className="notice-warn rounded-lg border px-3 py-2 text-sm">…</div>
```

They are classes rather than a `<Notice>` component because the call sites
share nothing but color (`rounded-lg`/`rounded-xl`, `px-3 py-2`/`p-4`, `<p>`
vs `<div>`, with/without a leading icon, flex rows), and because server
components use them with no import. Don't add a per-instance `text-amber-*`
inside one — child ink overrides the class and re-breaks dark mode; let it
inherit. Toasts and per-field validation errors are unrelated (see Feedback).

## Usage meter

A count against an allowance the workspace pays for (the helpdesk's
agents on the license): `<UsageMeter value max label>` from
`components/UsageMeter`. Not for work in flight (that is a
`role="progressbar"`, §Loading) and not for a dashboard percentage
(a tile's gauge, §Dashboard tiles).

- **Where.** One card directly under the page header of the page where
  the counted things are managed (Settings → Agents), before the list,
  and only for the people who can change the allowance's use (there,
  whoever gives roles). Settings → License repeats the count as a
  Details row ("5 / 6 · 3 included, 3 bought"), without a bar.
- **Structure.** `rounded-xl border border-slate-200 bg-surface px-4 py-3
  shadow-xs`, a flex row that wraps: the thing's 16px icon in
  `text-slate-500`; the count in `font-semibold` ("5 of 6 agents") then
  the source in muted text ("on your license · 3 included, 3 bought",
  dropping a part that would read "0 bought"); the `h-1.5 max-w-md` bar
  under them; the way to raise the allowance as a link at the end ("Buy
  more agents", a 12px `ExternalLink`, a new tab with
  `rel="noopener noreferrer"` and an sr-only "(opens in a new tab)").
  No allowance (unlimited): no card and no bar, one muted line
  ("Unlimited agents on your license."; since 1.20.27 without a count,
  which the list's filter states right under it).
- **Over the allowance.** The bar fills to the end in `bg-amber-500`
  (within it, `bg-compass-600`), and a `notice-warn` sits above the card
  with a 16px `TriangleAlert`: a bold sentence with both numbers, that
  nobody loses anything, and the two ways out, counted for adding
  someone new (one more than the desk is over by: "To add someone new,
  buy 2 more agents or take 2 people off the desk"). A Details row puts
  the count in `ink-warn` with "· over by N". The meter only reports: a create action that would
  go past the allowance says so in its own dialog (a `notice-warn` with
  the same link, and a disabled submit), never by hiding the action.
- **Not enforced** (a license in grace): the number is still the key's,
  there is no warning and no amber, and the muted text adds "· not
  enforced while the license is in grace" (and "· over by N once
  renewed" when over). A Details row keeps "· over by N" muted and adds
  "· not enforced in grace".
- **Accessibility.** `role="meter"`, an `aria-label` naming what is
  counted ("Helpdesk agents in use"), `aria-valuemin` 0, `aria-valuemax`
  the allowance, `aria-valuenow` the count capped at the maximum (ARIA
  allows no value past it) and `aria-valuetext` with the real count ("7
  of 6, over by 1"). The visible sentence says the same, so color is
  never the only signal.

## Plan meter

A plan limit with a soft buffer (1.22.0, Settings → Plan & usage and
Desk settings → Agents in a CompassDocs Cloud workspace with a plan):
`<PlanMeter value limit end marks label valueText>` from
`components/plan/PlanMeter`, the usage meter's variant. Not for an
allowance without a buffer (that is `UsageMeter`, above).

- **The bar runs to the buffer's end** (`end`: the limit × 1.2, rounded
  down, for agents and active users; 120% of the limit for storage and the
  AI allowance, which have no buffer), so the buffer is the bar's hatched
  end (`.plan-buffer`: `rgb(var(--slate-300))` stripes on the track, from
  the limit's tick to the end). `h-2`, `rounded-full`, `bg-slate-100`.
  Within the limit the fill is `bg-compass-600`; past it `bg-amber-500`
  (the UsageMeter rule). **No maximum** (a Dedicated plan's agents, by
  contract: `soft={false}`): no buffer, no hatch, never amber; the
  accent fill only, the bar is simply how many.
- **Ticks**: a 2px `bg-slate-600` mark at the limit, and for agents one at
  the included count too ("3 included", "10 max"), each labeled under the
  bar in `text-2xs text-slate-500 tabular-nums`, with the start ("0",
  "$0") at the left. A tick at (or right by) the start takes the start's
  place, left-aligned ("0 included" alone, never "0" under it). Every
  label is `aria-hidden`; the meter's own values speak.
- **State is a chip with words**, in the card's header row, never color
  alone: `ok` **Within plan** / **Within allowance**, `warn` with a 12px
  `TriangleAlert` **82% of plan** / **8 of 10 max** / **Over by 21 · in
  buffer**, `error` **Past the buffer** / **At 12 · Starter's limit, new
  agents held**, `info` for what is simply billed (**1 extra 50 GB ·
  $25/mo**, **$2.40 beyond · billed $3.12**), `accent` for paid extras
  within the maximum (**1 extra · $9.99/mo**; without a price for someone
  who can't open Plan & usage: **1 extra**), `neutral` for the included
  agents (**All 3 included in use**), agents by contract (**31 agents · by
  contract**) and **Paused · cap reached** (`CirclePause`). The agents chip
  is one component, `components/plan/AgentsChip`, on Plan & usage's Agents
  card and the desk's Agents page alike.
- **The meter card** (`MeterCard` in `components/plan/PlanUsage`): a
  `section` with `aria-labelledby` on its `CardTitle` (16px lucide icon:
  `Headset`, `UsersRound`, `HardDrive`, `Sparkles`), the chip on the right;
  the number in `text-3xl font-bold tracking-tight tabular-nums` with "of
  250 this month" in `text-sm text-slate-500`; the meter; one `text-sm
  text-slate-600` sentence on what is billed past it and what doesn't
  count; then a footer row under a hairline: one link to the tab behind the
  number ("See who counted →") and the trend. Four cards in a `@2xl`
  two-column grid inside an `@container`.
- **The trend** (`components/plan/PlanTrend`, a chart, so on the
  `lucide-only` rule's allow list): six calendar months, one value each
  (the month's final count; agents the month's highest), drawn to scale
  from zero, a 2px `stroke-compass-500` line with a 10% wash, the plan's
  limit as a dashed `stroke-slate-400` hairline with its value at the
  right, 8px dots with a `ring-surface` ring, **the current month hollow**
  (the month isn't over), month labels under it, and an `sr-only` table
  with the numbers. One sentence under the cards says what the dashed line
  and the hollow point mean.
- **Accessibility.** `role="meter"`, `aria-label` naming what is counted,
  `aria-valuemin` 0, `aria-valuemax` the limit, `aria-valuenow` capped at
  it and `aria-valuetext` with the real count ("271 of 250, over by 21").
- **The Add agent price step** (Desk settings → Agents, design C). Within
  the included agents the dialog is unchanged. Past them, a `notice-info`
  price box under the fields (bold "Adds an extra agent: $9.99/mo,
  prorated.", then one `text-xs` line with the prorated amount to the
  renewal) and the submit says the price ("Add to desk · $9.99/mo"), so
  nobody adds a paid agent by habit; the server answers 409
  `confirm_price` to an add that didn't confirm it. Past the maximum, in
  the buffer, a `notice-warn` above it says which agent this is and how
  many more fit. At the buffer's end, a `notice-warn` (`role="note"`)
  explains the hold, two plan boxes compare the monthly price, the primary
  becomes **Upgrade to Shared** and **Add to desk** is `secondary` and
  `aria-disabled` with `aria-describedby` on the notice (never
  `disabled`); after a 402 the server's notice carries that id. The
  person picker stays while held, with a `text-xs` hint: someone already
  counted as an agent can still be given a role. When the next plan has
  no maximum (Shared → Dedicated), its box shows its price and "agents by
  contract", never a sum. The page's meter becomes the plan meter, with
  "12 agents · 3 included in Starter · $9.99/mo each beyond that · up to
  10", the agents chip beside it, and no "Buy more agents". **Prices and
  the upgrade only for whoever can open Plan & usage**: a desk Manager who
  can't sees the same rules without a price, and past the included agents
  a `notice-info` (`Info`, `role="note"`) "…Ask an admin to add this
  person." in place of the price box, with **Add to desk** `aria-disabled`
  and described by it (the server answers 403 `plan_admin_needed`). Agents
  by contract have no price step and no hold.
- **AI in use** (design D). Past the allowance, the AI entry points (the
  desk's Claude panel above its fixed line, Ask under the answer, the
  editor's Write menu at its foot) show **one** `text-xs text-slate-500`
  line with a 14px `Info`, "Beyond this month's allowance: billed at cost
  +30%.", only to people who can open Plan & usage: no color, no chip, no
  dismiss. With the cap reached everyone sees the pause in the same place,
  `text-xs text-slate-600` with `CirclePause`, naming no amount ("AI is
  paused until 1 Dec: this workspace reached its monthly AI limit."), then
  "Ask an admin if you need it sooner." or, for admins, a link to Plan &
  usage. **Said once** where it shows: Ask puts the line in place of the
  answer, then "Here are the keyword matches instead, which don't use
  AI." and the matches (the answer's `pausedUntil` says the pause even
  when the cap was reached after the page loaded). The AI controls stay
  where they are (nothing jumps), `aria-disabled` with `aria-describedby`
  on the reason (an `sr-only` sentence beside them) and the pause in
  their `data-tt`; never a bare `disabled` that hides why. **The Claude
  panel** (design D3) says it as its state: a `neutral` `sm` chip **Paused
  until 1 Dec** (`CirclePause`) in the header, and in place of the welcome
  (or after a chat's turns) a centred block: a 40px `bg-slate-100` circle
  with `CirclePause`, the bold "AI is paused for the rest of November",
  "{Workspace} reached its monthly AI limit. Everything else in the desk
  works as usual. It starts again on 1 December.", then the audience line;
  Send is `aria-disabled` (Enter sends nothing) and the footer's line gives
  way to it. `components/plan/AiPlan` (`AiPlanLine`, `AiPausedChip`,
  `AiPausedPanel`, `useAiPlan`) is the one source; the shell resolves it
  once per page, and a Plan & usage change refreshes it
  (`router.refresh()`). AI on an admin's own key is never the plan's: it
  is never paused or marked "beyond".
- **The billing contact** (Plan & usage's plan card): the address, with
  "(from the license)" when it is the license's, or "All admins". Change
  opens a `Modal` with `RadioCards`: **The license's contact** (only when
  the license names one), **Every admin**, **Another address** (with its
  field); the toast says who the emails go to now, from the server's
  answer.

## Status chips

`<Chip tone size>` / `chipClass(tone, size, extra)` from `components/Chip`:
`rounded-full px-2 py-0.5 text-xs font-medium` (`size="sm"` is
`text-2xs`) in one of a closed set of tones — `ok` (emerald, the single
success hue; green is retired), `warn` (amber), `error` (red), `neutral`
(slate), `accent` (compass), `info` (sky), `label` (violet, product tiers:
`<EnterpriseBadge />`). Every tone carries its dark-mode pair and a print
override, so never write a hue pair by hand. Status text is label-cased
(`labelCase("published")` → "Published"); `TypeBadge` and `StatusBadge`
wrap the chip for documents. Categories (audit log) are labels, not
states: they render `neutral`.

**Status is shown, not chosen** (1.9.0). An entity's state is a chip where
the person deciding what to do next can see it — the document editor shows
its saved status beside the title — and changing it is a named action
(Publish, Unpublish, Submit for review), never a `<select>` of states. The
destructive direction asks first (`confirmDialog`); the keyboard save keeps
the state as it is.

**Status chips are never links or pickers** (1.10.0). A chip shows where
something stands; it does not take the reader anywhere and it does not open
a menu. The document sticky bar is the worked example (B2): while a read
confirmation is pending the control is a `secondary` `sm` `<Button href>`
that jumps to the card at the end of the article, and once confirmed it
becomes `chipClass("ok", "sm")` with `CircleCheckBig` and "Confirmed
{date}" — a status, not a link (My to-dos links from its rows
to the card; the card's **View your record** link, 1.14.0, lives in the
card, never on the chip).
The read-confirmation chips are a closed set — **Confirmed** (`ok`),
**Pending** (`warn`), **Overdue** (`error`), **Exempt** (`neutral`) — and
nothing else for a confirmation's state (never "Acknowledged").
A reader's standing on a policy **inside a handbook** (1.18.0) adds three
words to that set, from the reader's side rather than the compliance
desk's: **To confirm** (`accent`), **Updated since you confirmed**
(`warn`: they confirmed an earlier version) and **For information**
(`neutral`: the policy does not ask them), beside **Confirmed** (`ok`,
with `Check`). One component renders all four, `StandingChip`
(`components/handbooks/confirm`, `sm`), on the confirm-the-handbook list;
never a second switch over the same words (on the policy itself its notice,
its card and its quiet line say it, as on its own page). The contents rail does not repeat the chip: it shows a
confirmed policy as an emerald `Check` with "(confirmed)" for screen
readers, and nothing for the others.

**"Handbook only"** (1.18.0) is a `neutral` `sm` chip with the `BookOpen`
icon, `HandbookOnlyChip` (`components/handbooks`): a document readers
find only through its handbooks. Where it stands alone (a space's table
view, the reader's masthead) it carries `data-tt` "Readers find it only
in {handbooks}." with `tabIndex={0}` and `data-tt-wrap`; inside a row or
card that is one big link it takes `inLink` and is plain text, because a
focusable tooltip cannot sit inside a link.

**"Through a handbook"** (1.18.3) is an `accent` `sm` chip with a
`ring-1 ring-inset ring-compass-200` outline (`dark:ring-compass-500/40`,
because compass-200 does not invert) and the `BookOpen` icon,
`ThroughHandbookTag` (`components/handbooks`): the person is asked to
confirm the policy through a published handbook because they can't open
its space, so their reminders link to the handbook reader. It sits after
the person's name on every roster of a policy's people (the Record tab's
`AckRoster`, which the portal's policy expand row mounts; the team page;
the person rows of the portal's Needs attention queue, where the row's
`gap` spaces it, so it takes `className=""` instead of its default
`ml-2`) and after the policy's title on a person's record. It carries `data-tt`
"Asked through {handbook}: they can't open this policy's space, so
reminders link to the handbook." with `tabIndex={0}` and `data-tt-wrap`,
and an `sr-only` ": {handbook}" so a screen reader hears where; `inLink`
drops both inside a row that is one big link. On the person's own record
(`self`) the tooltip says "you can't open". The handbook is named only to
a viewer in its audience or managing it: for anyone else the row carries
`asked_through_handbook` with a null title, the chip takes `asked` and
its tooltip reads "Asked through a handbook you can't open: they can't
open this policy's space, so reminders link to the handbook.", and the
CSVs' `asked_through` cell reads "a handbook". It is a status, never a
link, and prints as the chip print override's outlined text. One
component, never a hand-written pill.

**A choice is a pill menu button, not a chip** (1.18.0). When a row
carries a setting the editor changes in place (the handbook editor's
"Where people find it", `FindModeMenu`), the control is a `button` with
`aria-haspopup="menu"`, `aria-expanded`, a `data-tt` naming the setting
and an `aria-label` that says the row and the value ("Where people find
{title}: Handbook only"). It is pill-shaped (`h-7 rounded-full px-2.5
text-xs font-medium`, a `ChevronDown`) so it reads as the row's setting:
outlined (`border-slate-200 bg-surface`) for the default, filled
(`bg-slate-800 text-surface`, which inverts with the theme) for the
exceptional value. It opens a `Popover role="menu"` of the options, each
a `menuitemradio` (§Overlays and modals, picker menu) with a bold title
and **one sentence** saying what it does, the chosen one `aria-checked`
on `bg-compass-50` with a `Check`; the menu opens with focus on it. Under `sm` the panel hangs from the row (the wrapper is
`sm:relative`, the panel `max-sm:left-2 max-sm:right-2`) so it spans the
row instead of running off the screen. The chevron is what tells it from
a status chip; a status chip never has one.

- **The review queue's chip says what approving does** (1.11.0,
  `review/ChangePane` is the worked example). Beside the kind chip ("Edit" /
  "Publish request") a request on a document that requires read
  confirmation carries exactly one of a closed set: **Resets 42
  confirmations** (`warn`), **Keeps 42 confirmations (editorial)** (`info`),
  **Decision needed. 42 confirmations** (`warn`), **Metadata only.
  Confirmations unaffected** (`info`) or **Confirmations unaffected**
  (`info`). The two that need a sentence of explanation ("Decision needed",
  "Confirmations unaffected") carry it as `data-tt` with `tabIndex={0}`
  (§Accessibility); the others carry none. The number is the live count of
  confirmations the approval touches, never the audience.
- **A paused policy is an "Unpublished" chip, never an alert** (1.11.0,
  `CompliancePanel`): `neutral` `sm` with the `CirclePause` icon and the
  `data-tt` "Read confirmation is paused while the document is unpublished.
  Confirmations are kept." (`tabIndex={0}`), on a row inside the collapsed
  **Paused (unpublished) · 3** `<details>` group at the foot of the Policy
  progress card. The row offers no action (every row action needs a
  published document) and the tiles above leave the group out. The group's
  count follows the summary with a middle dot, not a second bracket. A
  retired policy (1.12.0, `PortalPolicies`) is a neutral **Retired {date}**
  chip with `Archive` and the retirer as its tooltip, in the collapsed
  **Retired · 3** group below Paused; its row keeps the record link and the
  CSV and offers Un-retire only.
- **An email its owner typed is an "Unconfirmed" chip** (1.16.0,
  `UsersClient`): `warn` `sm` beside the email under the username, with a
  `data-tt` (`tabIndex={0}`, `data-tt-wrap`) saying what confirming does
  and the check it stands for. Confirming is the row's named action
  (**Email…**), never the chip, and its dialog says what confirming grants
  and to whom (single sign-on gives the account to whoever signs in with
  the address), so nobody confirms by habit.
- **A directory mapping pattern the safe engine can't run is a "Rewrite
  pattern" chip** (Directory → Fields): `warn` `sm` beside the mapping in
  the fields table, outside the cell's button, with `data-tt`
  (`tabIndex={0}`, `data-tt-wrap`) saying it still works on the first
  1,024 characters of each value and how to rewrite it; the editor repeats
  the sentence as the Pattern field's help. Only patterns stored before
  RE2 was required get it: a new or edited pattern that RE2 refuses is the
  Pattern `Field`'s inline error (the engine's own reason), shown once Save
  is tried, never the mapping's generic "Incomplete" line.

**Attribute chips** (a directory field shown as chips, a tag list) are not
status: render them with `FieldChips`, which shows the option's **label**
(never a raw code — "Phoenix", not `PHX1`) in **neutral slate by default**.
The accent is opt-in per field (`highlight`) and a color is opt-in per
option; a certification or a team must never read as an alert. The one
place the *field's name* belongs next to its chips is a card, where the
chips would otherwise be a bare word: render `label` in `text-xs
text-slate-500` before them ("Notary · Phoenix").

## The Directory: a list and the one that is open

`components/DirectoryClient` and `components/directory/*` (1.29.12). The
search, one **Filter** button, the view switch (a `Segmented`) and one
**View** menu on top; the people on the left; the person on the right.

- **The open one is beside the list, never instead of it.** From `lg` it is
  an `aside` (`PersonPane`: sticky, its own scroll), named after what is in
  it. Under `lg` the same content is a `Modal layout="fill"` over the list
  (`lib/use-wide` says which). What the row already knows is there at once,
  the rest follows.
- **Rows stay links** to the page (`/directory/[id]`). A plain click opens
  the pane; a click with Ctrl, ⌘ or Shift, and "Open the full page"
  (`data-open-page`), is the page. The open row carries `aria-current`.
- **The address holds who is open** (`person`). Beside the list it replaces
  the entry like a filter; over the list on a phone it is an entry of its
  own, so Back closes it. Close and Back are the same step.
- **Keyboard**: Enter in the search opens the first row, once more goes on to
  the pane; ↓ goes to the rows, ↑ and ↓ walk them. Closing puts focus back on
  the row.
- **Several filters are one button and chips** (`FilterMenu`, `FilterChips`,
  `lib/directory-filters`): checkboxes by field, each with how many it would
  show. Two values of one field widen, two fields narrow. A chip is a button
  "Remove filter Office: Chicago"; **Clear all** from two.
- **What only a view needs is in the View menu**: sections, the grouping, the
  name order, the columns. Never another select in the toolbar.
- **A long list is drawn in parts** (`rows` in the address, 200 at a time,
  "Show more (250 left)", and by itself near the end).
- **Copy beside an address or a number** (`CopyButton iconOnly`, "Copy
  phone"); **Copy 12 emails** copies the list on screen, once each.
- **Suggest a correction** is for whoever can't edit, **Edit** for whoever
  can. The editor's list (`Corrections`) has one main button, **Put it in**;
  a detail that a sync writes says where to correct it and offers **Done**;
  a no carries a reason.

## Lists keep their place

Back brings you where you were (1.29.0). A tab, a filter, a sort, a page and
the row someone opened live in the **address**; how far they had scrolled is
kept per history entry. So Back, a reload and a shared link all show the same
list. Every list with one of these does it, with the shared pieces; never
with a `useState`, a hand-written `replaceState` or `localStorage` alone.

- **`useListParam(key, param, { clears, go })`** (`lib/use-list-state`) in
  place of `useState`:

  ```tsx
  const [tab, setTab] = useListParam("tab", oneOf(["queue", "sent"], "queue"), { clears: ["q", "page"] });
  const [q, setQ] = useListParam("q", text());
  const [page, setPage] = useListParam("page", whole());
  ```

  The parameters are `text()`, `oneOf(values, fallback)`, `matching(shape)`
  for a key the page can't list ahead, `day()`, `whole()`, `openRow()`,
  `flag()`, `ids()`, `someOf()` and `sortBy(keys, fallback)`
  (`lib/list-params`, pure: a server page reads its `searchParams` with the
  same ones). A value nobody knows reads as the default, never an error: an
  old bookmark still opens the page. A tag, a team or a set that is gone
  filters nothing, and never shows an empty list with no filter to clear.
- **The default stays out of the address**, so a plain list has a plain
  address.
- **Replace, never push.** A tab, a filter and a sort replace the history
  entry: Back leaves the list, it doesn't undo a filter. Only opening another
  page adds an entry. (The desk's queue is the one exception: its views are
  links.)
- **Typing never waits and never fetches the page.** The box is the
  component's own state; the address follows 300 ms after the last letter,
  or at the next click. A list the *server* filters (the Trash, the audit
  log) passes `go` (`router.replace(href, { scroll: false })`) and draws its
  rows from the page's props.
- **A tab starts its own filters over** (`clears`), and so does a filter the
  page number. A list inside another (the roster in an open policy) names its
  parameters its own (`who`, `person`, `people`), never a second `q`.
- **A remembered view** (the Directory's Cards or List, a space's layout) is
  still this browser's usual one on a plain address; picking one also writes
  it, and the address wins. The picked value's parameter starts at `""`, "not
  said". `useRememberedParam(key, param, storageKey)`
  (`lib/use-remembered-param`, 1.29.7) is both in one.
- **Load older** keeps how many rows were on screen (`rows`), and loads as
  many again, up to 500 (`NotificationsInbox`, `MailOutbox`).
- **Scrolling**: a pane a whole page scrolls in is `<ScrollPane>`
  (`components/ScrollPane`; the app's `<main>`, the desk's pages), never a
  bare `overflow-y-auto` div; a pane with a ref of its own calls
  `useScrollMemory(ref, name, list?)` (`lib/scroll-memory`). Back and a
  reload return to the same place and hold it while the rows load; the first
  scroll, tap or key ends that. A link to a new page still starts at its top,
  and a `#heading` where it is. Pages the window scrolls (the public site,
  the customer portal) need nothing.
- **What stays out of the address**: the text of a message, a note, a
  comment or a private view; a question typed in a box that starts a request
  ("Describe what you need"); a selection of rows; an open dialog and the
  filters inside it; a half-filled form (§Kept drafts). A filter someone
  typed is fine.
- `test/style-lists-keep-place.test.ts` fails on a `ListFilter`, a `Pager` or
  a desk page's scroll box that forgets this; a dialog's own filter goes in
  its list with the reason.

## A space's page

`components/space/SpaceScreen` (1.37.0) is the page: its **front page**, or
its list (`components/SpaceViews`) in the layout picked in the View menu. The
actions are one row, the same everywhere: Favorite, Subscribe, View, New,
More. The rights are the server's (`lib/space-front`, `lib/doc-tree`).

- **The front page** (`SpaceFront`) is what a space opens with: the top, the
  starting places, then "Everything in this space" beside "Changed this
  month" and "Who to ask". A search takes the place of all of it under the top.
- **The top has four looks, the space's own setting** (`FrontFrame`,
  `lib/space-front-shared` `FRONT_STYLES`; anything unknown is the first):
  **Blue card** (every space's until somebody chooses), **Open and white**,
  **Soft blue band**, **Two halves** (the starting places are its right half;
  with none the left one has the width). A look only places the same things:
  the name, what the space is for, the actions, the search. Everything under
  it is one component. Never put something in one look alone.
- **The blue card never touches the blue around it**: it is inset in the
  page's own padding on every side, panel open or closed, and on a phone. Its
  blue is the bar's (`bg-compass-800`, white ink on any accent, the same in
  light and dark); its buttons are `.on-accent` and New is `.nav-new`. The
  band (`.front-band`) runs to the page's edges but keeps a surface-colored
  edge beside the blue strip when there is no panel between them, and on a
  phone always.
- **On a phone** the actions are two rows: Favorite, Subscribe and More, then
  the View menu (without the word "View:", still its name) and New
  (`.space-actions`: 44px under a finger).
- **Choosing the look** (`FrontStylePicker`): radio cards, each a small
  drawing in the theme's own colors, two by two or four in a row, in the space's settings and behind
  "Front page style…" in the More menu and Ctrl K, for who may change the
  space's settings.
- **Everything in this space** (`SpaceIndex`): every title under its document,
  the ones without pages under "More", by category where the space uses them;
  two columns, one on a phone; eight pages of a document, then "Show all 12";
  a hundred lines, then Show more by hand, so what comes after it can be
  reached. A space of six documents or fewer shows them as tiles
  (`DocTiles`), so it doesn't look unfinished.
- **One View menu** (`SpaceViewMenu`, 1.37.0): a `secondary` button that
  says what is on ("View: Cards") and a menu of every layout with its icon,
  Front page first. What
  is picked is in the address (`view`) and is this browser's layout for that
  space from then on, in a cookie (`lib/space-view-pref`), so the server
  draws the right one at once. Never a row of six buttons.
- **A large space comes a page at a time** (`lib/space-list`, `SpaceList`,
  `useSpaceList`, 1.37.0): a hundred documents or fewer are sent whole. Of
  more, the server sends the first hundred rows of the layout it draws, in
  that layout's own order, and the rest as the end is scrolled to, with **Show
  more** (`MoreRows`) doing the same by hand. **Counts, filters, sorting and
  groups are the database's, never worked out from the rows that happen to be
  loaded.** The board's columns have their own rows (30) and their own Show
  more; the tree has every page's title and place and draws a hundred rows,
  branches folded. How far a list had grown is in the address (`rows`), so
  Back finds the same place.
- **Search in a space** (`SpaceSearch`): the search page's own rows
  (`ResultList`), "25 results" only when there are 25. With more:
  "Showing 25 of 60 results in Ops" and Show more.
- **One-click filters** (`SpaceFilters`, `lib/space-filter`): a `group` named
  "Filter documents" of toggle chips (`aria-pressed`, the filter-chip recipe)
  with their counts: All, Drafts, Mine, Review overdue, a hairline, the
  types. A chip that would leave nothing isn't there unless it is on; with
  nothing to choose between there is no group. One show filter and one type
  at a time, both `useListParam` (`show`, `type`), for every layout and, on
  the front page, for what is under "Everything in this space". Pressing
  the one that is on turns it off.
- **The front page keeps itself** (region "Front page"): Start here (the
  pinned documents, 8 at most, all shown) or, with nothing pinned, Most read
  (only once two documents have been read); Changed this month; Who to ask (4
  at most). **A part with nothing in it isn't drawn**, never an empty box
  asking for upkeep: only who can choose the starting places sees where they
  would be, with the button that chooses them. A space of six documents or
  fewer doesn't repeat them as read or changed. "Who to ask" is automatic
  until someone chooses people or "Don't show".
- **Looking after it**: whoever may edit and publish in the space, or manage
  spaces. A `Pin` icon button ("Pin {title}") on what is read most, a
  MoreMenu on what is pinned (Move earlier, Move later, Unpin), "Pin a
  document…" and "Who to ask…" in the header's More menu and in Ctrl K, "Pin
  to the space's page" in the document's own. All with Undo.
- **Ordering pages by hand** (`PageTree`, the Tree layout; `lib/page-order`)
  is the recipe for any tree people put in order. A `GripVertical` icon
  button per row, named "Move {title}": hold it to drag, press it for a menu
  with **Move up**, **Move down**, **Move under…** and **Move to the top
  level**, so nothing needs a pointer (and on a touch screen the menu is the
  way). While dragging, a `bg-compass-600` line is "before" or "after" and a
  `bg-compass-50` row with a `compass-600` outline is "under"; where a page can't go shows nothing and
  takes no drop. The list changes at once, goes back with the server's reason
  when refused, and the focus stays on the grip of the page moved. The grip
  is `aria-disabled`, never `disabled`, while a move is on its way: a
  disabled button drops the focus. No grips while a filter hides pages.
  Send the neighbor ("before 12"), never a number: two people moving at once
  then both get what they asked.

## The Trash

`components/TrashClient` (1.29.5). A row says what it is, its space, when it
was deleted and by whom ("by Ana"; a document deleted before 1.29.5 has
nobody recorded, and the row says nothing). The title is a button that opens the
**preview** (`TrashPreview`, a wide dialog: the document as it was, with
Restore and Delete permanently…) for whoever could read it as a draft there;
otherwise it is text. The bulk bar has **Restore {n}** and **Delete
permanently…**, and "Select all {n}" once the page is all checked and the
filter matches more. Deleting several for good is typed (`typeToConfirm:
"DELETE"`) and says how many have read confirmations.

## The review queue

`components/review/ReviewScreen` (1.29.13): `/review`, and `/due-for-review`
as the same screen with `only="due"`. **List and change together**: what
waits on the left in named groups (Changes, Suggestions, Due for review), the
open one on the right.

- **The open one is in the address** (`open`). Beside the list the first row
  opens by itself and stays out of the address; choosing another replaces the
  entry. Under `lg` the list is the page and a row opens as a page of its own
  (an entry is added, so Back is the list), with a `BackLink`. This is the one
  list where opening adds an entry only on a phone.
- **A pane is an `<article>` named by its title** (`review/pane` `PaneCard`):
  chips, the title, who and when, then **what changes, open, with how big it
  is, then the words, then the buttons**. Never a decision above what it is
  about, and never the change behind a disclosure.
- **What was shown is what is decided.** The detail carries `seen`
  (`lib/review-seen`) and the decision sends it back; the server compares it
  on the locked rows. A 409 with `changed` shows the change again with a
  `notice-info` and keeps the note. A screen that decides about something
  others can edit does the same.
- **Every no carries a reason**: Send back and Dismiss put the error under
  the field ("Say what needs to change, so Tom can fix it.") and the focus in
  it. The help line says where the words go ("by bell and email"). Closing
  one without telling anybody is an item in More that says so.
- **The primary is Approve, Mark done or Still correct** with `Check`;
  the other answer is `secondary`, never red: it deletes nothing.
- After a decision the row goes, the next one opens and its title takes the
  focus; on a phone the list comes back. **Still correct** offers Undo; an
  approval and an answer don't: they have been sent.
- What a person is shown, counted and told here is what they may review
  (`lib/review-queue`), on the sidebar's badge and the dashboard too: never a
  number over the whole workspace.

## Search or ask

`/search` (`SearchClient`, 1.29.6) is one box. Documents and files appear as
it is typed in; the AI answers when somebody asks.

- **Typing never spends anything.** While typing, the search runs 250 ms
  after the last letter, on words only (`typed=1`: the search by meaning is a
  paid call); arriving, a filter and Enter run the whole one. What was found
  stays on screen until the next answer is there.
- **Asking is a press**: Enter in this box, the **Ask row** under it
  (`rounded-xl border-compass-200 bg-compass-50/70`, `Sparkles`, Ask
  “vacation days”, a primary **Ask**), a starter question, **Ask** on the
  dashboard, or "Ask …" in Ctrl K. Never a link, a reload, a filter or Back.
- **Nobody presses twice, and nobody pays unasked.** An Ask pressed elsewhere
  arrives as `searchHref(q, true)` (`&ask=1`), which counts only when the
  browser came from this app (`lib/asked-here`) and leaves the address at
  once: the same address in an email shows what matches and offers Ask. Every
  other link to a search is `searchHref(q)`.
- **Without an AI key it is a search page**: "Search", no Ask row, no
  starters, and the dashboard's button says Search. Never an Ask that can't
  answer.
- **The answer stays with its history entry** (`lib/kept-answers`): coming
  back from a source or reloading shows it again without asking, and one that
  was being written has arrived. It lives in this tab's `sessionStorage` for
  the last ten, for the person who asked, and goes at sign-out; the server
  keeps no answer. It shows while the box holds the question it answers;
  asking anew is **Ask again**, on the answer.
- **An answer** (`AnswerCard`): the text, its sources, each with its number,
  which is also the small `sup` link where the text cites it (`MarkdownView
  citations`, drawn like the Help Center's), then one row: **Copy
  answer** (without the [Doc 1] markers, with the sources' addresses), **Ask
  again**, and "Was this right?" with two bordered icon buttons
  (`ThumbsUp`/`ThumbsDown`, `aria-pressed`; pressed again takes it back). One
  field under the last answer asks a follow-up; its question heads its own
  answer in the same card. A `role="status"` line says when an answer is
  ready; the text itself is not a live region.
- **Filters are words in the box.** The menus under it (Space, Type, Tag,
  Author, Updated: `FilterMenus`) write `type:sop` as somebody would type it
  (`withFilter`), so the box, the menus and the address can't disagree. A
  menu is a 28px pill (36px on touch): outlined with its name, tinted with
  "Type: SOP" and an `X` ("Remove type filter") beside it when it holds one.
  It opens a labelled dialog of choices (`aria-pressed`, arrow keys), with a
  box to find one from nine on. It offers only what this person finds
  (`/api/search/filters`).
- **One list** (`ResultList`): a card of rows, `FileText`, the title as the
  row's heading, then “vacation” also means “time off” when only another word
  matched, the snippet, where it is, and the type at the right. A file is a
  `Paperclip` row with two links: the file, and "in" its document.
  The line over it counts what was found, not what is listed; with more,
  "Showing 31 of 72" and Show more under it, as in a space's own search.
- **Nothing found is a next step**: Search without filters, Create this
  document (the name filled in), Report it as missing (to the reviewers) and
  Send a request, each only for who may.
- **A new source is filtered like the rest** (`documentFilterSql` in
  `lib/db`): the space, drafts per space, handbook-only and the Trash.
  `test/finding-things.test.ts` asks every source who finds which; add yours
  to it.

## Tables

- **Filtering a list already on the page is `<ListFilter value onChange
  label shown total noun>`** (`components/ListFilter`): a filter box with
  a live "3 of 89 users" count, Escape clears. The box keeps a floor of
  12rem under `sm` and 14rem from `sm`, so it fits a 375px phone's card
  (about 213px wide with the rail and the gutters) and never shrinks to
  nothing beside the count. Lookups that fetch keep "Search …"
  (EntityPicker, people search, settings search). `narrowed` shows the count
  as "3 of 89" when something besides the words narrows the list; `onKeyDown`
  is for keys the list answers from the box (the Directory's Enter and ↓).
- **Paging is `<Pager page limit total onPage busy>`** (`components/Pager`):
  "Showing 1–50 of 4,333" with Previous / Next, rendered above and below a
  long table. A list that can grow without bound (the Trash, the audit
  log) is paged by the server — never load every row to draw a page.
- **Cross-references to settings are `<SettingsLink href>`**
  (`components/SettingsLink`): a link when the viewer can open the
  section, plain text otherwise. Never a hand-written "Settings → X".

- **Tables in a document** (1.36.0, `DocTable`, from `MarkdownView`) are calm
  until used. A heading is a button: ascending, descending, then the order
  the author wrote, with `ArrowUpDown` on hover or focus and the arrow of the
  direction while sorted, and `aria-sort` on the cell. The filter box comes
  at ten rows (`FILTER_FROM`), not before. The heading row stays in view
  under the document bar, also in a table that scrolls sideways, so nothing
  around a document may use `overflow-hidden`: use `overflow-clip`. An edge
  with columns past it has a shadow (`data-fade`), never a fade to white. A
  table with joined cells, and a newsletter's borderless one, is left as it is.

- The header row is `TABLE_HEAD_ROW` from `components/Table` (the eyebrow
  tier at an AA gray, semibold, with a bottom hairline) on `<thead>` or the
  header `<tr>`; cells use `TH` / `TD`, body rows `TR`. A bare
  `<thead><tr>` (bold, centered, sentence case) shipped twice in the desk,
  so `test/style-drift-desk.test.ts` fails on one there (1.20.27). Every table gets
  tabular numerals from `globals.css`, so dates, counts and versions line
  up without opting in. Wrap a table that can outgrow its card in
  `<TableWrap>` so it scrolls sideways instead of breaking the page.
  **A table that scrolls says so** (1.20.27): `TableWrap` (and so `Table
  scroll`) fades out over 2rem at an edge with columns past it
  (`components/edge-fade`; `.edge-fade-frame` in globals.css), so a
  cut-off column reads as "scroll". The table's fade is an overlay drawn
  from a frame around the scroller, never a mask on it: a mask clips
  everything inside, including a row's ⋯ menu where it reaches past the
  table, and the page under it then takes the click. (A `SubNav` tab row,
  which holds no menus, keeps the mask.) A settings grid of controls a phone
  must use (Reply targets) is the stacked grid list instead
  (§Business-time counting: "A settings list that must stack on a phone").
- **A table that stacks on a phone** (1.20.28, Settings → Agents is the
  worked example): when each row is a person with a few short values, the
  same `<table>` stacks under `sm` instead of scrolling sideways. Cells are
  `align-top` at every width (a row centered against a tall wrapped cell
  leaves a gap above the name); under `sm` the head row is `max-sm:hidden`,
  the table and body `max-sm:block` (and `max-sm:min-w-0` over `Table`'s
  minimum width), each row a `max-sm:grid
  grid-cols-[minmax(0,1fr)_auto]` with `px-4 py-3`, and each cell
  `max-sm:p-0` placed by row and column: name with the row's actions at the
  right, then the role control with the status chip at the right, then the
  long cell (teams) across the width. One set of controls, so their
  `aria-label`s still name the row. A grid of settings controls keeps the
  grid list ("A settings list that must stack on a phone").
- `<Table scroll minWidth>` wraps a wide table in a sideways scroll
  container (the width rides on `--table-min` and is dropped under
  `print:`, with the wrapper's scroll released, so a wide record prints
  whole instead of clipping at its card); `<Table sticky>` keeps the header
  on screen while the page scrolls (never both: a sticky header inside a
  scroll wrapper sticks to the wrapper, not the page). `<Th sort={{ key,
  by, dir, onSort }}>` is a
  real button with `aria-sort` and a lucide icon (never a typed arrow);
  `<Th fit>` / `<Td fit>` shrink a column to its content (dates, counts,
  actions) so the primary column takes the slack; `TR` carries the hover
  band. Row actions: §One main action, the rest in More; a list whose
  whole job is one pair of actions (Trash: Restore, Delete permanently)
  keeps both as text buttons.
- **A measurement in a cell is ink, never a chip** (1.11.0, the Record
  tab's Read time in `doc/[id]/acknowledgements/page.tsx` is the worked
  example). A value that fails a threshold renders in `ink-warn` on a
  focusable span (`tabIndex={0}`) carrying its `data-tt`; a chip would make
  a number read as a status. Because the table scrolls sideways inside its
  card the bubble can clip (§Tooltips), so the rule is also spelled out in
  a footnote under the table (`text-xs text-slate-500`, the Record tab's
  `EVIDENCE_NOTE`), shown whenever a row carries such a value.
- **A bulk bar** (1.13.0) is `<BulkBar>` with `<BulkButton>`s
  (`components/BulkBar`, 1.29.5: a space's table and the Trash; `AckRoster`
  and the portal hold the same recipe by hand). It acts on the checked rows
  that are **on screen**: a row a filter hides is not counted and not
  changed. A table with a leading checkbox
  column (`<Th fit>` holding a header checkbox `aria-label="Select all
  people on this page"`, `<Td fit>` row checkboxes `aria-label="Select
  {name}"`, both inheriting the accent) shows, only while something is
  selected, one bar above the table: `rounded-lg border border-compass-200
  bg-compass-50/70 px-3 py-2`, "{n} selected" in `text-sm font-semibold
  text-compass-ink-strong`, a ghost `sm` **Clear selection**, a hairline, then the
  same actions the rows offer as `secondary` `sm` `Button`s with their
  lucide icons, disabled with `busy` while a request is in flight. One
  label per action on both surfaces (`AckRoster`: "Extend due date…",
  "Exempt…", "Remove exemption", "Snooze", "Unsnooze", "Ask to
  re-confirm…"); a row's icon button has the same words as its `data-tt`
  and `aria-label`, and a date the action sets (a snooze's end) goes in
  the toast and the row's own column, never in the label. The bar
  is `print:hidden`. A bulk action over more than the server's cap (200) is
  disabled inside `Tooltip("Up to 200 people at a time.")`. Selection is
  per page: the header checkbox selects the rows on the page, and a
  successful action clears it. The portal's Policies list and People
  table (1.14.0) select everything the filter and the sort show, across
  pages, labeled "Select all shown" and capped by the "Up to 200 ... at a
  time." tooltip; the roster keeps per-page selection.
- **A bulk change to people** (1.29.14, `UsersClient`) opens a dialog whose
  title and button carry the number ("Disable 12 people?"), says what happens
  to them, that the reader's own account is left as it is, and that an
  identity provider may change it back. The notice says how many it was done
  to, then who was left alone and why, a sentence per reason
  (`skippedInWords`), with Undo.
- **A stacked progress bar** (1.14.0, `PortalPolicies` is the worked
  example): a `role="img"` `div` carrying the numbers as its `aria-label`
  ("312 confirmed, 88 pending, 12 overdue, 4 exempt"), `flex h-1.5
  overflow-hidden rounded-full bg-slate-100`, segments as spans with
  percentage widths of the total of every segment (the accent
  `bg-compass-600` for done, `bg-slate-200` for open, `bg-red-500` for
  late), and a category outside the denominator hatched with an inline
  `repeating-linear-gradient(45deg, rgb(var(--slate-300)) 0 0.25rem,
  transparent 0.25rem 0.5rem)` so it reads in dark mode and on paper; the
  legend under it in `text-2xs text-slate-500` repeats the numbers for
  anyone who cannot read the colors. Never a hue for the exempt segment.
- **A hash in a cell** (1.14.0, `Evidence` is the worked example) is a
  12-character `code` prefix with an icon-only `CopyButton` ("Copy
  SHA-256") beside it, never the whole hash and never a tooltip holding it
  (the table scrolls); a server-side check of it (**Verify**) is a
  `secondary` `sm` button that toasts; the download is an
  `iconButtonClass("quiet")` anchor named for the row ("Download snapshot
  2026-09").
- **A row that stands for a member with nothing in the list** (the team
  page's "No policies to confirm", 1.14.0) keeps its Person cell and puts
  a `SectionEmpty` in one `Td` spanning the rest, so the member is still
  counted and found.

### One main action, the rest in More

Every row and every header shows **one clear button** and folds the rest
into **one named menu** (1.29.0). `<MoreMenu name items>` from
`components/MoreMenu` is the only ⋯ menu; `test/more-menu.test.ts` fails
on a private copy.

- **The one button** is what people come to the row for, as a text button
  (`buttonClass("secondary", "sm")`; an `iconButtonClass` pencil in a
  one-line list): Edit on a space, a link or a directory person, Reset
  password on a user, Members on a group, Edit on an announcement, Test
  on a webhook. Its label says what it does; when rows repeat it, the
  `aria-label` adds the name ("Edit Runbooks").
- **`name` is the thing**, so the trigger reads "More actions for
  Runbooks" (`data-tt` "More", one word as §Tooltips asks of a control at
  a card's right edge). `variant="bordered" size="md"` beside a header's
  buttons, `size="md"` beside 36px row buttons, the quiet `sm` default
  elsewhere.
- **Items** are `{ key, label, icon, tt, danger, disabled, separated,
  href, onClick }`; one that doesn't apply is left out by the caller
  (`mayDelete && {…}`), and a menu with nothing left renders nothing.
  `tt` only where the label can't say it all. An item that opens a dialog
  ends in "…".
  Where people hesitate over what a choice does to others (a policy's row,
  1.29.10) every item in the menu carries a `description`: a line under the
  label, read out as the item's description. All of a menu's items have one
  or none has; a disabled item's says why it is off.
- **Danger comes last**, behind a hairline, wherever the caller wrote it.
  `separated: true` starts any other group.
- **Keyboard**: Enter, Space or Down opens it on its first item; the
  arrows, Home and End walk it; Escape, Tab and a choice close it, and a
  choice gives focus back to the trigger before it acts, so a dialog
  returns there too. It opens upwards near the end of a scroll box: the
  `Popover` places it, never pass a direction.
- Items that come from hooks as `MenuItem`s (the ticket's share, incident
  and workflow items) use the function child: `{(close) => …}`.
- **What stays out of the menu**: a state the row shows and toggles in
  place (a link's Dashboard and Sign-in page chips), and halves of one job
  (a backup's Download and Attachments: a copy is both files).
- **A document's actions** (1.37.0, `DocActions`, in the row above the
  sheet): **Edit** in words (primary, for people who may), then four icons
  with a name and a tooltip: copy link, **Aa** (`ReadingOptions`), the star,
  and the menu. Everything else is an item of it: Print or save as PDF,
  Version history, Download as Markdown; New sub-page, Duplicate, Move to…,
  New draft branch, Save as template…; Share link…, Review schedule…, Read
  confirmation settings…; Move to Trash, last. The slim bar has Edit, copy
  link and the menu (`compact`), without the panels; on a phone the menu
  alone. A new document action is a new item, never a new icon.
- **An item that opens a panel** (Share link…) opens it where the menu was:
  a `Popover role="dialog"` beside the menu in one `relative` box, with the
  menu's `triggerRef`. Opening the menu again (`onOpen`) closes it.
- **Lists come first.** A settings list never opens with its create form:
  the form is behind the page's one primary button, top right ("New
  announcement", "Add a webhook", "Add a person"), opens above the list
  with focus in its first field, and closes on **Cancel** or success. The
  empty list's sentence carries the same action.

## Loading

- **One spinner**: `<Spinner size label>` from `components/Spinner`
  (lucide `LoaderCircle`, sm / md / lg, exempt from reduced motion because
  a frozen spinner reads as a hang). Inside a control that already says
  "Saving…" it needs no label; standing alone it carries one. A rotating
  `RefreshCw` on a Refresh button is the one other spinning glyph.
- **One loading row**: `<LoadingRow>` for a list or table still loading
  (centered, `role="status"`). A region that is *refreshing* keeps its
  content, dims with `busyClass(busy)` and carries `aria-busy`.
- **Pending navigation**: sidebar and rail rows render `<LinkPending />`
  inside their `<Link>`; it shows a small spinner after 150 ms while the
  router fetches, so a click never looks ignored and a fast navigation
  never flashes.
- **A submit that must keep focus while busy** (the sign-in steps, 1.16.0)
  is `aria-disabled` and `aria-busy` rather than `disabled`, keeps its
  label, and shows its `Spinner` after the same 150ms (§Sign-in surfaces).
  The sign-in page has no `loading.tsx`: the login helper and every spec
  wait on its real h1.
- **Route skeletons** (`loading.tsx`) exist for the dashboard (its tile
  columns, drawn in `(home)/loading.tsx` from the `Skeleton` primitive,
  1.17.0), a space, the directory, a directory download link's landing
  page (`DownloadSkeleton`, 1.15.0) and analytics (`components/Skeleton`):
  the page's shape, inside a `PageContainer` so nothing shifts, one
  `role="status"` with the
  message, **no real heading** (every spec and the login helper wait on
  the real `h1`). Never under `/admin`, where a permission redirect would
  replace the skeleton a moment later — which is why the dashboard page
  lives in its own `(home)` route group.

## Feedback

- Two live regions are always mounted by `ToastHost` — `role="status"`
  (polite) for successes and `role="alert"` (assertive) for errors — so the
  first toast is an announcement, not a region that appears with its text
  already inside. Errors stay longer; timers pause on hover and focus; each toast has
  an icon and a 28px dismiss target. No inline "✓ Saved" flashes: `toast()`.
- **Copying a value** is `<CopyButton text label iconOnly>` from
  `components/CopyButton`: Copy → Copied with a check and a polite
  announcement, back after two seconds. Never a hand-rolled copy handler.
  **A link to hand out** (1.15.0, the directory's download links) is the
  link as a read-only, select-on-focus `TextInput` in a `Field`, with
  **Copy link** and a bordered open-in-new-tab icon button *beside* the
  field, never inside it (a `Field` is a `<label>`, which holds one
  control): `components/ExportLinkFields`.
- **A page that does its job on arrival** (1.15.0, `/directory/download/
  <preset>`, the landing page a download link opens after sign-in) is an
  ordinary signed-in page: `PageContainer` and `PageHeader`, then one card
  that starts the work at once and is one `role="status"` region saying
  where it is (a `lg` spinner and "Preparing your PDF…", then a check and
  "Downloaded" with the file name, or a warning icon, the server's own
  `error` and **Try again**). **Back to home** is always there and becomes
  the primary once the work is done; a small direct link (`link`, "Nothing
  happening?" while it runs, "Not in your downloads?" after) is the
  fallback, and using it stops the page's own request and shows a neutral
  "in your browser" state, never a success the page cannot see. A retry
  moves focus to the status region (`tabIndex={-1}`) when the button that
  had it went with the work and focus fell to `<body>`. The history entry
  remembers that the job is done, so Back to the page shows the result
  instead of doing it again; a reload does it again. Whatever the page can tell
  before starting (no access, a link to something deleted) is an
  `EmptyState` with a way on, never a failed download. Its route has its
  own `loading.tsx` (`DownloadSkeleton`) so a parent's skeleton does not
  flash the wrong shape.
- **Something Claude added on a person's behalf says so and can be undone**
  (1.29.1, `components/ClaudeAddedLine`, the Attachments panel): a `text-xs
  text-slate-500` line under the item's own meta line, "Added by Claude for
  {person}, {RelativeTime}" ("for you" to that person), with an Undo as
  `link font-medium` (its sr-only tail names the file) for a day to whoever
  may delete the item. Undo does it at once and toasts; the row's ordinary
  Delete stays, with its question. This is the one Undo that is not on a
  notice (§Undo on the notice): the change was made in a chat, so there was
  no notice to put it on. What it takes back is the server's own record,
  never something the browser names. It follows the approval rule: text on
  a live page is not taken out by someone whose edits go to review, and a
  placement still waiting for an approver is withdrawn with the file.
- Action results use **toasts** (bottom-right, auto-dismiss, ok/error
  styling) — not top-of-page notices that scroll out of view.
- **A search or a question that failed says so where its answer would be**
  (1.29.0, `components/SearchClient`): a `FormError` holding the server's
  own sentence when it refused (a rate limit) or a plain one when it broke,
  and one `sm` secondary button: **Try again**, or **Sign in again** (back
  to the same search) once the session has ended. Never "nothing found",
  never a count of 0.
- **Reversible actions tell, they don't ask.** Moving to the Trash,
  discarding a branch, archiving: do it and offer Undo on the notice
  (§Undo on the notice). Only the genuinely irreversible
  gets a `confirmDialog`, and its body ends "This cannot be undone."
  Sending mail is that case (1.10.1): the compliance portal's **Remind**
  asks "Remind 88 people?" with **Send reminders**, and everyone overdue at
  once shows who first (§Reminding many people at once); switching a
  requirement on asks through the shared `requireAckDialog`
  (`components/RequireAckDialog`), a `confirmDialog` with a `secondary`
  "Require quietly" button, so the document's menu and the portal cannot
  drift. **Stop requiring** is reversible, so it tells and offers Undo.
- A toast constant written "Sentence · Undo" (`SET_DEACTIVATED_TOAST`,
  1.14.0) is rendered as the sentence and the Undo action, never as one
  string: the middle dot marks where the action goes.
- **An attestation whose statement is printed beside the button is the
  question; it does not open a dialog** (1.10.0). "I confirm that I have
  read and understood this document." next to **I've read and understood
  this** is already the sentence a `confirmDialog` would repeat, so the
  button records at once, toasts ("Confirmation recorded.") and moves
  focus to the done state; a dialog here would ask the same thing twice.
  The rule covers any signed statement, the training gate included. A
  dialog *is* right for the other party's decision — an editor choosing
  whether readers must re-confirm (the choice dialog in §Overlays).
- **Row actions go through `useAction()`** (`lib/use-action`): `run(key,
  () => fetch(…), { fallback, ok })` ignores a second click while the
  first is in flight, toasts the server's `error` or the specific
  `fallback`, toasts `ok`, and keeps `isBusy(key)` true until the
  refreshed page has committed. Disable the row's controls with
  `isBusy(key)`; never a bare fetch with a `setBusy` pair.
- Errors render in red (`text-red-600`); never show a failure in the
  success style.
- **Never fail silently.** Every `fetch` that can fail needs an `else` —
  `toast("error", …)` with the server's own `error` field when it sends one,
  falling back to a specific sentence ("Couldn't restore that document."),
  never a bare "Action failed." No `alert()`, `confirm()` or `prompt()` in
  the app: a question is `confirmDialog()` / `promptDialog()` from
  `components/Dialog` (see Overlays and modals). The one exception is the
  leave guard in `lib/use-unsaved`, which is the browser's own on purpose.
- `toast()` only shows where a `<ToastHost />` is mounted. One is in
  `(app)/layout.tsx` and one in `account/(settings)/layout.tsx` — a new shell
  outside those groups must mount its own or its toasts go nowhere.

### Undo on the notice

`toastUndo(text, undo, { done, fallback, after, refresh })` from
`components/toast-undo` is the only way to offer Undo (1.29.0;
`test/toast-undo.test.ts` fails on a hand-made one). It shows **Undo**,
runs the reverse call once ("Undoing…"), says how it went in plain words
(the server's own `error` when it refuses), and refreshes the page.

- **Only where the reverse is exact.** Undo puts back what was there, not
  something like it. When the ordinary reverse is not exact (publishing
  again tells subscribers and may re-ask people to confirm; enabling an
  account dates its confirmations afresh; a bulk change had many
  "befores"), the route answers the change with a signed `undo` token
  (`lib/undo-token`) and takes it back to restore exactly that
  (`lib/take-back`). No token, no Undo.
- **Same rights, same log.** The reverse goes through a permission-checked
  route and is audited like any change. A record someone changed since is
  left alone, and the notice names it.
- **No Undo on what can't come back**: a password or 2FA reset, a delete
  without a Trash, a revoked key or link, anything sent (mail, a chat
  message, a publish's notices, a reminder). Those ask first.
- **What is sent can wait a moment first** (1.29.8, `toastWaiting` from
  `components/toast-undo`): a reply and a solve on the desk go out a few
  seconds after the click, and the notice counts down with Undo ("#4127 ·
  Sending in 8 seconds"). Only where the server does the waiting
  (`lib/helpdesk/undo-send`): closing the page, a restart or a lost
  connection changes nothing, and nothing the customer can see happens
  before the time is up. Unlike other notices its clock doesn't stop under
  the pointer, because the server's doesn't. A screen reader hears the time
  once, not every second. What couldn't be sent comes back to its writer
  with the reason, on the ticket and in the bell.
- **Drop the question, keep it for many.** A single, low-risk change with
  an Undo has no `confirmDialog`; disabling a person, which cuts them off
  in the middle of something, asks all the same (1.29.14). A bulk change
  to live things, and one many readers notice (Unpublish, archiving a
  training deck), still asks and offers Undo as well.
- **The sentence says what happened** ("Ana is disabled and signed out."),
  `done` says what is true again ("Ana is active again and can sign in.").
- **In place, where the thing stays on screen** (1.29.7, `help/SortedRow`):
  "This is sorted" on a request turns into "You marked this as sorted." with
  **Undo** in the same row, for as long as the server allows it (15 minutes,
  a reload too), and says it through a `role="status"`. No notice as well.
  The portal has no notices, so this is its only form.
- **Reaching it**: an Undo notice stays 20 seconds, and its clock stops
  while the pointer or the focus is on it. **F8** moves focus to the
  newest notice with a button from anywhere, a text field included; F8
  again, or using the button, puts focus back. The notice is announced by
  the polite live region with "Press F8 to go to this notice.", and the
  host is the "Notices" region.

## Vocabulary

One word per thing, everywhere a person can read it (labels, buttons,
placeholders, toasts, empty states, dialog copy, audit rows). Code
identifiers (`docs`, `doc_count`) keep their names.

- **US English** (1.20.37). Every word a person reads is spelled the US
  way: UI text, `data-tt`, `aria-label`, toasts, errors, emails and their
  subjects, exports, MCP tool descriptions and answers, API error
  sentences, seeded content and the public pages. *color*, *center*
  (the customer portal's **Help Center** is a name: capital C, in a
  label or a sentence), *organization*, *behavior*, *favorite*,
  *license* (noun and verb), *-ize* / *-ization* (*recognize*,
  *summarize*, *anonymize*, *authorize*), *canceled* / *canceling*,
  *labeled*, *modeled*, *catalog*, *analyze*, *enroll* / *enrollment*,
  *program*, *gray*, *judgment*, *acknowledgment*. Dates keep their
  formats ("3 Mar"): only words changed. **What keeps its British
  spelling** is what a rename would break: code identifiers, file names,
  routes (`/desk/settings/portal/help-centre`), CSS classes, tables and
  columns (`acknowledgements`, `anonymised_at`), stored setting keys
  (`helpdesk_portal_hc`), JSON keys, enum and status values (the import
  job's `cancelled`, the retention action `anonymise`: only their
  display labels changed), event and audit action names
  (`helpdesk.workflow_run.cancelled`), MCP tool and parameter names, the
  API's `unauthorised` outcome, third-party text (an invite's "has been
  cancelled"), quoted standards and the CHANGELOG's history. Settings
  search keywords carry both spellings, so either finds the page.
  `test/style-drift-us-english.test.ts` reads every string and JSX text
  in `src` with the TypeScript parser and fails on the common British
  spellings; keys, SQL, comparisons, one-word tokens and its short
  ALLOW list (each entry with its reason) are left alone. Code comments
  are not checked.

- **Documents**, never "docs" in copy: "Export all documents", "12
  documents", "stale documents". "Doc" is fine only inside a proper noun
  that already has it (a URL, a DMS record label).
- **Users / people / accounts.** *Users* is the settings section
  (`/admin/users`) and its rows: an account someone signs in with, holding
  a role. *People* are directory entries (`/directory`): a person who may
  or may not have an account. *Accounts* is the word for the sign-in
  itself ("Match accounts to people", "signed in to their account"). The
  section is named "Users", not "Users & roles" — roles have their own
  section.
- **Search vs Filter.** A control that *fetches* says "Search …" (people
  search, document search, settings search, every `EntityPicker`). A
  control that *narrows a list already on the page* says "Filter …" and is
  `<ListFilter label="Filter users" noun="users">` from
  `components/ListFilter`, which also renders the live "3 of 89 users"
  count so the heading and the rows agree. An empty filter result says "No
  users match your filter.", never "…your search."
- **Trash.** "Move to Trash" (reversible, toasts with Undo), "Restore",
  "Delete permanently" (irreversible, `confirmDialog`). Never "remove",
  "purge" or "archive" for the same thing. The destination is "the Trash".
- **Space, Category, Page.** A *space* groups documents; a *category* is a
  section within a space; a *page* is a nested document under another
  document. "Folder", "section" and "sub-doc" are not product words.
- **Read confirmation** (1.10.0). The feature is *read confirmation*, and
  the product once said it four ways (confirm, acknowledge, attest, sign
  off). One glossary, every surface:
  - The reader **confirms** and **re-confirms**; never "acknowledges",
    "attests" or "signs off" in copy. The button is "I've read and
    understood this"; the toast is "Confirmation recorded."
  - The sentence a reader agrees to is the **confirmation statement**
    (default: "I confirm that I have read and understood this document.").
  - A manager **asks to re-confirm**: the controls are "Ask everyone to
    re-confirm…" for the audience and "Ask to re-confirm…" for one person
    (D4). Never "Re-request", "Re-attest" or "Reset confirmations" as a
    label — the reset is what happens, not what the person asks for.
  - The evidence row is the **attestation record**; the page that lists
    them is "the record" ("View record", "View your record").
  - One person's everything is their **compliance record** (1.14.0): the
    page title, the Users page's button ("Compliance record"), the
    erasure ("Anonymize compliance record…"); the reader's own links are
    "View your record" and "Your record".
  - Status chips read **Confirmed**, **Pending**, **Overdue** or
    **Exempt**, and nothing else (§Status chips has the tones).
  - The erasure action is "Anonymize compliance record…" (C5). The cycle
    is **annual re-confirmation**.
  - The number is **version 12**, shown as **v12** in chips, meta lines
    and labels. Never "revision" in UI copy; the CSV column
    `revision_as_of` keeps its name because exports never rename a column.
  - A **policy** is a document that requires read confirmation, and the
    word is used only on the compliance pages (the portal, the record) and in
    My to-dos. On
    the document page it is always "this document".
  - What waits on one person is a **to-do**, and the list is **My to-dos**
    with **To do** and **Done** (1.29.10): never "My policies", "My
    training", "To confirm", "Open" or "Assigned to me" as a page or its
    heading (the dashboard's tile keeps **My training**). The
    people someone leads are **My team**.
  - A setting that is on says what happens while it is on, beside a
    `Switch` ("Everyone who joins gets every deck in it"): never a button
    that names the other state ("Auto-assign off").
  - A group of policies is a **set** — never "pack" or "bundle", except
    inside an example name an admin types.
  - **People** wherever a count is shown ("42 of 50 people", "3 people
    notified"); **readers** only in prose without a number ("readers are
    notified").
  - "Acknowledgement" (the British spelling; "acknowledgment" in copy
    since 1.20.37) survives only where a rename would break something:
    API paths (`/api/documents/[id]/ack`, `…/acknowledgements`), audit keys
    (`document.acknowledge`, `ack.requested`), permission keys
    (`document.ack_submit`) and the license label ("Policy
    acknowledgments"). Nowhere a person reads.
- **The audit log never prints a raw key.** Action labels come from
  `lib/audit-labels` (`actionLabel("user.create")` → "Created user"); every
  `audit({ action })` the codebase emits has a verb-first label there, and
  `test/audit-labels.test.ts` fails when one is missing. The fallback
  humanizes ("Directory · Person updated") so an unmapped key is a dull
  row, not a code identifier; detail keys and target types go through
  `humanise()` the same way.
- **One primary create action per list page.** A settings page that lists
  things has exactly one primary button, top-right of its intro row (the
  row with the count or description): "Add user", "New space", "New
  group". It reveals the inline create form *above* the list it adds to;
  while the form is open the button hides, and the form's Cancel closes
  it. Other actions on that row are secondary. Nothing primary sits below
  the list.

## Not-found and error routes

Four boundary files cover the whole product; extend them rather than adding
per-route variants:

- `(app)/not-found.tsx` — every `notFound()` inside the shell. Standard page
  skeleton, page-level empty-state card, and both escape hatches ("Back to
  dashboard", "Search documents"). `app/not-found.tsx` is the same copy in a
  centered card for addresses outside the shell.
- `(app)/error.tsx` and `app/global-error.tsx` — client components with an
  honest sentence, the `error.digest` as a support reference, and a `reset()`
  retry button. `global-error.tsx` replaces the root layout, so it renders
  its own `<html>`/`<body>`, imports `globals.css`, and re-runs the pre-paint
  theme stamp itself — otherwise it is the one unstyled white slab left.

## Icons

- **lucide-react only** — no emoji in UI or marketing-site icons, no other
  icon sets, and **no typed glyphs** as control text: "＋ New" is
  `<Plus /> New`, "Copied ✓" is `<Check /> Copied`, "✨ Write" is
  `<Sparkles /> Write`. Typed characters sit off the baseline, ignore the
  accent and vary by OS; a guard test keeps them out. The exceptions are
  emoji that are content (space icons people chose) and the keycap map.
- **The provider-mark exception** (1.16.0, `components/auth/ProviderMark`):
  on a single sign-on button, Microsoft's four squares and Google's
  four-colour G are inline SVGs in their own literal colors, because
  people look for those marks. They are the only non-lucide icons in the
  product, always `aria-hidden` (the button's words name the provider) and
  drawn only for the vendor actually configured. A generic OIDC provider
  takes lucide `KeyRound` and SAML takes `Building2`, both in
  `text-compass-600`. Never draw a vendor's mark for a provider that is
  not that vendor.
- Sizes: page title `h-6 w-6`, section heading `h-4 w-4`, inline/button
  `h-4 w-4`, chip/tiny `h-3 w-3` or `h-3.5 w-3.5`.
- **Vocabulary:** a control that opens an editor or a new screen says
  **New …** ("New document", "New role", "New newsletter"); a control that
  appends a row or item in place says **Add …** ("Add link", "Add file",
  "Add user"). Never "＋ Link".

## Overlays and modals

- Overlays mount as a **direct child of the app shell's root flex div**
  (`(app)/layout.tsx`), not inside the component that owns them. That div
  creates no stacking context, so a `fixed` child is not clamped — which is
  why the notifications dropdown clips today and the palette doesn't. No
  portals exist in this codebase; if a `transform` ever lands on the shell,
  add one rather than escalating z-index.
- **A modal is `<Modal open onClose label|labelledBy layout scrim
  closeOnBackdrop className>`** from `components/Modal`: a portal to
  `<body>`, a layer on the LIFO overlay stack (Escape reaches only the
  top-most one), `inert` + `aria-hidden` on the background, a scroll lock,
  a Tab trap, initial focus on `[data-autofocus]` (else the first focusable
  element), and focus handed back to whatever opened it. The dialogs, the
  lightbox (`layout="fill"`), the video theater, the insert-video dialog
  and the analytics drill-down are all this component. Never a hand-rolled
  `fixed inset-0` layer with its own Escape listener or `body.style.overflow`
  poke. `useModalOverlay` (`components/overlay`) is what Modal is built on;
  reach for it directly only for a drawer that is not a dialog.
- **Floating panels** (a menu, a column picker, a QR card, the bell) are
  `<Popover open onClose triggerRef role label align side width>` from
  `components/Popover`, with `MenuItem` / `MenuSeparator` for menus: one
  radius and padding, the float tier, outside-click, Escape through the
  overlay stack, focus back to the trigger. The trigger carries
  `aria-expanded` and `aria-haspopup`. Never hand-roll an `absolute …
  shadow-lg` panel (a guard test fails the build).
  An open panel always shows whole beside its trigger (1.20.12,
  `placePanel`): one that would run past the bottom of what clips it (a
  scrolling pane, the viewport) opens upward when there is more room there;
  one that crosses a side edge slides back inside and is never wider than
  that box (the same measure as §Tooltips' bubbles). When the parent is not
  `relative` (a row's actions in a table) or the panel cannot show whole in
  its pane (a short table's sideways-scroll wrapper), it floats: `position:
  fixed` at its trigger, flipped or capped to the viewport, following the
  trigger as anything scrolls. Never count on the page scrolling to reach a
  menu: in the desk the page does not scroll.
- **A picker menu** (one choice among a few, 1.18.0: `FindModeMenu`) is a
  `Popover role="menu"` whose rows are `role="menuitemradio"` with
  `aria-checked` on the chosen one, never `menuitem` plus an sr-only
  "(current)". The Popover opens on the checked row (a plain menu opens on
  its first item), and its arrows, Home and End walk `menuitem`,
  `menuitemradio` and `menuitemcheckbox` rows alike.
- **The lightbox by touch** (1.36.0): pinch to zoom, drag to move while
  zoomed, swipe for the next one, controls 44px on a coarse pointer, and the
  hint names the gestures of the device in hand. What is enlarged stands on
  `bg-surface`, never on white: a diagram drawn for a dark page is light ink.
- **The waiting file tray** (1.29.1, `components/WaitingFileTray`): the one
  thing that may ask a person for something on a page they did not open for
  it, because they just asked for it themselves in a chat. A `section`
  (`aria-label` "Claude is waiting for a file", never a dialog: no scrim, no
  focus taken, Escape does nothing) fixed at the bottom right (`right-4
  bottom-4 sm:w-96`), the full width less `inset-x-3` under `sm`, on
  `z-40 shadow-modal` with a `border-compass-300 dark:border-compass-500`
  edge; toasts pass over it. Inside, in order: a 16px `Sparkles` and the
  heading, a quiet `X` (Dismiss, which tells the assistant no); the file name
  and where it goes as a `link`; the words that go with it, when there are
  any; a dashed `bg-compass-50` box with `FileUp`, "Drop it here, or paste
  it" (on a touch screen the size limit instead: there is nothing to drop)
  and a secondary `sm` **Choose a file**; the file's chip while it goes up
  or was refused; one `text-xs` line with what happens to the file and
  "Closes by itself in 52 minutes." It takes files as every box does
  (§Attaching files): `useFileIntake` on the whole card with `DropVeil`,
  `useFileList` for one file, `FileChips`. The one addition: a paste counts
  anywhere on the page but in a field, an editor or another box that took
  it, because the person has just come from the chat. A pasted screenshot
  takes the name that was asked for (`askedName`). One file at a time,
  oldest first, with "2 more after this one." How it ended is a notice:
  `toastUndo` when the file went to a document and the person may take it
  off again, a plain toast on a ticket (a note that was posted has no exact
  reverse). An always-mounted `role="status"` line announces the request.
  In the desk the service status alerts stand above it
  (`--waiting-file-tray`, its height). It is mounted once by the app layout
  and once by the desk shell (never the reply pop-out), and **adds no
  poll**: the first list comes with the page, the bell's minute carries the
  next, a tab that comes back into view asks once, and only while something
  waits does it ask every 15 seconds. A new thing that needs a person's
  attention uses the bell, not this.
- **A popover holds a handful of controls, never a settings page**
  (1.10.0). The Read confirmation popover in the document's More menu
  (`AckSettings`, A5) holds **four controls** under its heading — the
  "Require readers to confirm" Toggle, the status line with its "View
  record" link, the "When the text changes" Select, and the "Ask everyone
  to re-confirm…" button — plus one link, **All settings**, to that page
  (1.13.0), and nothing else is ever added to it. Further
  per-policy settings (audience, deadline, reminders, the re-confirmation
  interval, the statement, signature) go to the document's Read
  confirmation **Settings** page (`/doc/[id]/acknowledgements/settings`,
  with the house `SubNav`: Record · History · Settings), reached from the
  record. A popover wanting a fifth control is the signal to make the
  page.
- **An action over one of several rows on a page without a table of its
  own** (the person record's Exempt from…, 1.14.0) is a `secondary` menu
  button opening a `Popover role="menu"` of the rows it applies to,
  disabled inside a `Tooltip` saying why when there is nothing to pick;
  the question that follows is the roster's dialog.
- **Questions are dialogs**: `confirmDialog({ title, body, confirmLabel,
  danger, typeToConfirm, secondary })` and `promptDialog({ title, label,
  type, initial, validate, min, max })` from `components/Dialog`, one
  `<DialogHost />` beside the ToastHost. Themed, focus-trapped, Escape
  through the overlay stack, focus back to the trigger; the button says
  what it does ("Delete user", never "OK"); a destructive dialog is
  `danger` (red button, warning icon, focus starts on Cancel); an
  irreversible one adds `typeToConfirm` (RESTORE, PUBLIC, the space's
  name). A prompt validates inline (`validate`, or `min`/`max` for a
  number) instead of letting the server refuse. Chained questions are one
  dialog. Never `window.confirm` / `window.prompt` (the leave guard
  excepted) and never a hand-rolled modal for a yes/no.
- **Choice dialog** (1.10.0). A question with two or three named outcomes
  that share one extra input is one bespoke dialog on `components/Modal`,
  never a `confirmDialog` chained into a `promptDialog`. The recipe: a
  title that is the question ("How should readers see this change?"), a
  one-sentence lede with the numbers that matter ("42 of 50 people have
  confirmed version 12 of …"), a `role="radiogroup"` of **stacked radio
  cards** — a label plus one description sentence each, arrows moving the
  choice — **one hint sentence** that pre-selects a card ("Looks
  editorial: 14 words in one paragraph changed.") and may carry a
  disclosure for the evidence ("Show changes"), **one inline field** (a
  `Textarea` in a `Field`, required for every choice, its help changing
  with the selection), and Cancel plus **one primary whose label follows
  the selection** ("Save. Keep confirmations" / "Save and ask 42 people to
  re-confirm"), so the button always says what will happen. The same
  dialog serves Submit, Approve, Restore and Merge (1.11.0) with the verb
  in the primary ("Restore. Keep confirmations", "Merge and ask 42 people
  to re-confirm") and the question in the title ("Restore version 9 of a
  confirmed document?"); no second recipe. Enter submits,
  Escape cancels. It exposes a promise (`reconfirmDialog(opts) → result |
  null`) that the caller awaits **before** setting any busy state, so
  Cancel leaves the form dirty and the Save button idle; being on the
  overlay stack, `overlayOpen()` keeps the keyboard shortcut from opening a
  second one. `ReconfirmModal` (A3) is the first.
- **Three elevation tiers**, as tokens: `shadow-card` (`shadow-xs`, a
  resting card), `shadow-float` (menus, popovers, dropdowns, toasts),
  `shadow-modal` (dialogs, the palette). Nothing else casts a shadow.
- **Escape belongs to the top-most layer only.** Anything that binds Escape
  globally must check `overlayOpen()` from `lib/overlay-stack` first.
- Every overlay carries `role="dialog"`, `aria-modal="true"`, and an
  accessible name. The scrim's color is never the slate ramp (it inverts
  and would paint a near-white wash in dark mode): it is `.cmd-scrim`,
  near-black from its own `--scrim-ink` token, which only the dark styles
  change (§Dark styles).

## Keyboard shortcuts

- **Single-key shortcuts can be turned off** (WCAG 2.1.4): the account
  preference `single_key_shortcuts` (Account → Preferences → Keyboard),
  mirrored in localStorage by `components/palette/single-key`. With it
  off the bare keys (/ @ > # ? c and the g-chords) do nothing and the
  shortcut sheet hides them; Ctrl/⌘+K always works. Any new bare-key
  shortcut must go through the palette's hotkey layer so the switch
  covers it.

- **Ctrl K knows the page you're on** (1.29.2). A page registers what can be
  done there with `usePageCommands(key, commands)`
  (`components/nav/DocPageCommands` for a document and a space); they are the
  first group, "On this page", with their own icons, and Copy link and Print
  come after them on every page. Register only what the server said the
  person may do, and let the action ask the server again. A question it needs
  is `promptDialog` (its `options` make a list to choose from).
- **Ctrl K never ends in nothing** (1.29.2): "All" always closes with "Keep
  looking" (Search everything for “…”, Ask {Company}: “…”), and a mode shows
  the two when it found nothing. Never add a source whose empty state is a
  dead end. Settings pages and handbooks are found only by people who may
  open them.
- Bindings live in `lib/nav-items` (`g` chords) and `lib/palette-commands`;
  guards live in `lib/hotkeys`. Never add a bare `keydown` listener without
  `blockBareKey`/`blockModKey`.
- **Match on the character produced (`e.key`), never a key code**, so every
  keyboard layout reaches the shortcut. AltGr (Ctrl+Alt on Windows/Linux)
  is how `@ > # ?` are typed on many layouts — the guards treat it as
  typing, not as a modifier.
- Mod means ⌘ *or* Ctrl in handlers, always both. For labels use
  `modLabel()` — never hard-code a glyph, or Windows users read "⌘K".
- **F8 goes to the newest notice** (§Undo on the notice). It is not a
  bare character key, so the single-key switch leaves it on, and it types
  nothing, so it works from a text field.
- A shortcut must never fire while the user is typing or while an overlay
  is open. Gate every binding on capability too: a shortcut for something
  the user can't reach must not be bound at all.

## A document being read

A sheet of paper on a desk (1.37.0), and nothing beside the text. The pieces
are in `components/doc/`, each its own, so another page can use one:

- **`ReadingDesk`** fills the page under the bar and carries how this person
  reads: `data-read-width` and `data-read-size` (`lib/reading-prefs`, kept on
  the account by **Aa**, apart from the app's own page width). Everything
  else is `globals.css`, from those two and from the width of the **page
  area**, never the window's: beside an open side panel the sheet's margins
  give way (`clamp(…, 7.5%, …)`), not the text. Don't write a `lg:` for a
  layout inside the page; the side panel takes 18rem of it.
- **`ReadingColumn`** is the middle of the desk and the reading area
  (`data-reading-area`). What follows the reader (Contents, "3 of 9", the
  line at the top, "the end was on screen") asks `lib/reading-area`, which
  takes every `article.doc-read` in there in order, so a page may have
  several sheets.
- **A page break starts a new sheet** (1.38.0, `::page-break`, or
  `::page-break[Name]`; `lib/page-breaks` reads the text, `lib/md-pages`
  the page). The next sheet lies a small gap under this one, and its name is
  its first heading: in Contents, in "3 of 9", with a link of its own. An
  empty sheet is never drawn. Only on the top level; inside a callout, a tab
  or a list it does nothing and is not shown as text. A handbook's
  policy and a shared or public page have the same sheets (1.39.0). What
  shows a document as one piece (a document opened beside, a handbook's
  introduction) has a thin line there and the name as a heading. Whoever
  reads the Markdown itself (email, exports to other forms, search, Ask,
  training) takes `withoutPageBreaks(md)` first. The divider (`---`) is
  still a line, and in training still the next slide.
- **The row above the sheet**: the breadcrumb left, without "Home"; the
  actions right (§One main action, "A document's actions"). On a phone it is
  two lines when it has to be, never a row that scrolls.
- **`Sheet`** is the surface, its margins and its width, and knows nothing
  about documents: `above` (edge to edge over the title), `title`,
  `between` (after the title, before the text) and the text.
- **`DocTitle`**: the title and **one quiet line** under it: what it is,
  "Updated 2 days ago by Maya Lindt", "4 min read", and **Last reviewed 3 Mar
  2026** for every reader when somebody has reviewed it (1.37.0; before, only
  staff saw it). Never "never reviewed", never who reviewed it or that it is
  overdue: those stay with the people who look after it. A status chip comes
  first only when the page isn't simply published. A reader's own
  confirmation ends the line ("You confirmed it on 3 Mar", `AckByline`).
  Tags, the versions and who wrote it first come after the text
  (`DocAbout`). Don't add to the line; it is one line.
- **The cover** (1.38.0, `DocTitle cover`, `.doc-cover`): a switch of the
  document, off unless somebody turns it on. The top of the sheet, edge to
  edge, in the accent's own tint (`compass-100`), with the title, the summary
  and the quiet line, on the text's edge. Nothing in it is said again under
  it. It stays short: on a 900px screen the first sentence is in sight. No
  picture and no color to choose. Never a second colored band on a sheet.
- **The facts box** (1.38.0, `DocFacts`, `lib/doc-facts`): a policy's and a
  procedure's first thing under the title or the cover. Applies to, Owner,
  Last reviewed and In short, filled in from what is already kept, with no
  setting. Only what is known has a place in it, and with nothing known there
  is no box. Last reviewed then isn't in the quiet line. The owner is only
  who the product already calls so; never a guess such as who wrote it.
- **Notices are one box or nothing** (`DocNotices`, a compact row each):
  please confirm, retired, changed since you last read it, your own change
  sent back (who, when, their words, and **Open your text**, 1.44.6: the
  editor at `?change=12`, with that text not saved yet and the same words in
  a `notice-warn` above it), a draft, branches, a review that is due, changes
  waiting. An ordinary page has none, and
  what is done (a confirmation) is never one.
- **After the text**, always in this order (`DocEnd`): files, related
  documents, "Linked from", sub-pages, the confirmation card, **Previous and
  Next**, then feedback and comments: what the page asks for comes before
  the way on, as in a handbook. Other documents are
  `DocLinkCard`s (title, two lines of summary, how they belong together) in
  a `card-grid`, with `data-doc-link` naming the document. Nothing is listed
  twice: a page related by hand isn't under "Linked from" too, and the
  sub-pages show only where the side panel's tree doesn't
  (`data-without-tree`).
- **Previous and Next** follow the side panel's tree from top to bottom
  (`lib/reading-order`, a page before the pages under it), with only what
  this reader may open.
- **Two bars, both light.** The slim one (`StickyDocBar`) comes in at the top
  once the row above the sheet has scrolled away: the title and the compact
  actions, 2.75rem, hidden for the keyboard too while it is out. While a
  confirmation is asked for, `AckStickyControl` comes **first**, so it
  survives truncation, and on a phone the bar is that control, the title and
  the menu; it never scrolls sideways (`e2e/acknowledgements.spec.ts`). The
  one at the bottom (`ReadingBar`, the dark panel's color in both themes)
  has **Contents**, **Aa** and "3 of 9". It is in the flow and sticks, so at
  the end it rests in its own place under the sheet and covers nothing.
  Under two headings there is no bar. Neither is printed.
- **Contents** is a dialog over that bar: the headings of levels 1 to 3, the
  one being read marked (`aria-current="location"`) and focused. A choice
  closes it and the keyboard goes to the heading; Escape and the cross
  return to the button.
- **Aa** has the text size (Small, Normal, Large) and the width (Normal,
  Wide, Full); on a phone the size alone, since the sheet is as wide as the
  screen. The size redefines Tailwind's `--text-*` inside `.doc-read`, so a
  callout, a table and the text change together: write text in a block with
  those utilities, never with a size of its own.
- **The text is in the middle of its sheet** at every width, with the title,
  the notices and what comes after it (`.doc-sheet-page > *`). Only what is
  wide by nature goes past it, to both sides alike; a picture on its own
  starts where the text does and grows past it when it is larger. At Full on
  a large screen, text against the left edge leaves half a sheet of nothing.
- **The same sheet everywhere it is read** (1.39.0). A handbook's policy
  (`PolicyPage`) and a document anybody may read (`StandaloneDoc`: a share
  link, the public site) are made of these pieces, not of copies, with the
  same title, line, width, size and bar. What is different is only what the
  place needs: a handbook has its contents beside the sheet (§Handbooks), and
  a page that isn't about one document starts with `SheetTitle` (a handbook's
  introduction).
- **On a page anybody may read**, nobody is named and nothing is listed:
  type, "Updated 2 Oct 2026" and the minutes, its cover when it has one (else
  the summary over the text), a policy's facts box **without its owner**
  (`publicFacts`), the text, its tags (plain) and its files. **Aa** is kept in the browser (`compass-reading`, a cookie, so
  the page comes as they chose it; `WidthProvider account={false}`). **A link
  in the text** goes to another document only when that one is public, at its
  public address; any other link into the workspace is the author's words as
  plain text, a `<span>`, never an `<a>` without an address and never the
  sign-in page. `lib/public-doc` decides that on the server, with the one rule
  `/public` itself asks (`isPublicDocument`); don't write it again. Nothing a
  visitor can't see goes to the browser either: not in a prop, not in an
  attribute.
- **Headings inside a document** have a look at all six levels. 4 to 6 are
  the text's own size, so weight, ink and the room above make them headings:
  bold `slate-900`, semibold `slate-800`, and `text-sm` semibold `slate-600`.

## Reading measure (rendered documents)

Document-reading surfaces — the document page, the share page, the public
document page — set `.doc-read`. Inside it, **direct children of `.doc-prose`
are capped at `var(--doc-measure)`** — the measure for body text, deliberately
narrower than the page.

The measure **scales with the width this person reads at**. A document being
read, and the one being written, have `data-read-width` (1.37.0,
[A document being read](#a-document-being-read)):

| Aa, Width | text | sheet |
| --- | --- | --- |
| Normal | `40rem`, about 650px | fits the text |
| Wide | `48rem`, about 780px | `62rem` |
| Full | `48rem` | the page, at most `112rem` |

Text size multiplies it (`--read-scale`, 0.9375 / 1 / 1.125), so a line keeps
its length in words. A document's text on any other page takes the app's own
width, via `data-page-width` on `PageContainer`:

| setting | cap | ≈ characters |
| --- | --- | --- |
| Normal | `65ch` | ~82 |
| Wide | `75ch` | ~98 |
| Full | `90ch` | ~117 |

One number could not serve all three. Pinned at `60ch`, someone who chose Full
got text using 41% of the column with the rest empty — a control that visibly
did nothing to what they were reading. Choosing a wider page *is* a request for
density, so the measure widens with it, while staying bounded: uncapped, that
column is ~190 characters at 2000px.

The share page and the public document page render `components/StandaloneDoc`
(1.9.2; on the sheet since 1.39.0) and pass the title as `dropTitle` to `MarkdownView`, as the document
page and a handbook do, so a body that opens with "# Title" is not shown twice
(`lib/drop-title`: the first block only, an H1 only, loosely matched).

**Heading offset** (1.18.0). A host whose own title already holds a place
in the outline passes `headingOffset` to `MarkdownView`, and the body's
headings are re-tagged that many levels down (capped at h6), so the page
keeps one h1 and an unbroken ladder. The printed handbook passes `2`: each
document's title (or "Introduction") is an h2 there, so an authored `# Heading` is an h3 there. The
tag is the outline; the look stays the level the author wrote: each
shifted heading carries `data-md-level` and that level's `.doc-prose`
look as `!`-utilities (the prose rules are unlayered), so a reader sees
the same document as on its own page. Anything that reads a body's
headings (a contents rail) queries h1-h6 and takes the shallowest levels
present, never a fixed `h1, h2, h3`. A page that shows one document (its
own, a handbook's policy since 1.39.0, a shared or public one) passes nothing:
that title is the page's h1.

**A host that is read** (1.36.0) passes `reading` to `MarkdownView`: the
document page, the share and public pages, a handbook's policy and its
introduction. A preview, a comparison, a comment and a printed handbook do
not. It brings three things:

- **The link to one section** (`DocHeading`): a `Link2` button beside each
  heading, seen on hover and focus, and always where nothing hovers. It
  copies the address with the heading's anchor, turns into a check and says
  "Link copied". It is not part of the heading's name, of the contents list
  or of paper.
- **A link into a tab or an accordion opens it** (`ReadingAnchors`), from the
  contents, from the text and from the address. Code that scrolls to a
  place in a document calls `openHeading` or `reveal` (`lib/open-heading`)
  and never `scrollIntoView` alone: a closed tab has no place to scroll to.
- **Search opens at the words** (`FoundWords`). A result's link is
  `foundHref(query, hit)` (`lib/find-in-doc`): the words go after the `#`
  (`#find=`), so the server and its logs never get them. The matches are
  marked with the CSS Custom Highlight API (`::highlight(found-words)`, the
  current one `found-word-current`), never with elements of our own inside
  rendered text. The control is at the top right of the text, under the
  document bar: "1 of 3 matches", previous, next, close. Escape closes it.
  Where nothing matches, the document opens at its top and there is no
  control.

**Comparing versions** (1.36.0, `DocDiff` `RenderedDiff`). In the readable
view a changed passage stands twice, under "Removed" and "Added", and the
words that changed are `<del class="word-del">` (a line through) and
`<ins class="word-ins">` (a line under). The color only helps. Passages with
little in common are not compared word by word.

**Checklists** (1.29.3, `components/Checklist`). A `- [ ]` is a box the
reader ticks, in the bullet's place (a numbered step keeps its number). A tick belongs to the step's words (`lib/checklist-steps`), is
kept in the browser and never in the document. Above the first list one
quiet line says "3 of 8 done, kept on this device" (`ListChecks`, at two
steps or more) with **Start over** (ghost, small, `toastUndo`) once
something is ticked. A host that shows a text in pieces or on a slide (a
comparison, a training deck, a printed handbook) passes
`checklistProgress={false}`. A host outside the app's shell mounts
`<ToastHost />` for the Undo.

**What changed since the last visit** (1.29.3; a row of `DocNotices` since
1.37.0). "2 versions since you last read it. See what changed". Only when
somebody else changed the page, and never beside a card that already offers
the comparison (Re-confirm). It stays for as long as the page is open.

**Tags** on a document are links to the search for that tag
(`<Tag href={tagSearchHref(tag)}>`). Where the reader has no search (the
public pages, a share link), or the row is itself a link, a tag is plain.

**Comments** (1.29.3). One box writes and edits (`DocComments` CommentBox).
"@" lists people **under** the box, in the page and never over it, so the
comment being answered stays in sight.
A person's own comment has a pencil; it opens the box in the comment's
place, Escape closes it while nothing was changed, and focus returns to the
pencil. An edited one says "edited 2 hours ago" beside its date. Admins can
remove another person's comment, never rewrite it. A new comment is told
to the people in the thread and, since 1.39.0, to the author of the newest
version and whoever wrote the document first, each once, as **Comments** in
a person's notification settings.

**Model output** (1.26.0). Text a model wrote (the Ask answer, Claude's
text and Claude's draft in the desk) passes `modelOutput` to
`MarkdownView`, and every new surface that renders a model's words does
too. Nothing in such a body loads from another site by itself: an image,
video or embed is kept only when its address stays on the workspace's own
origin (`lib/md-url-rewrite` `modelOutputUrl`), an outside link is a plain
link with no site-icon chip (the chip would have the server fetch that
site), and ```` ```mermaid ```` / ```` ```plantuml ```` fences show as
code. Links stay links. A document or anything else a person wrote never
passes it.

A `.doc-read` with neither attribute above it falls back to `60ch` / ~78
characters.

Note `1ch` is the advance of "0", but the average prose glyph is narrower, so a
`ch` value renders about 1.26x more characters than it names. Quote the
character count, not the `ch`, when reasoning about legibility.

The cap is on the children, not on `.doc-prose` itself. Capping the container
also caps everything in it, which is what made a ten-column table scroll
sideways inside a 60ch column while the rest of the page sat empty — and made
the Wide and Full page settings render the body identically.

Blocks that are **wide by nature** opt out with `doc-wide` on their outermost
element:

```tsx
<div className="doc-wide md-filter-table">…</div>
```

Carried by what has a **shape of its own**: the table wrapper
(`DocTable`'s
`FilterTable`), rendered diagrams (`MermaidBlock`, `PlantUmlBlock`), the
decision tree (`DecisionTreeBlock`), video (`VideoPlayer`) and embeds
(`SiteEmbed`). A paragraph whose only child is an image gets the same
treatment via `:has()` — markdown has nowhere else to put a figure.

**GitHub's `> [!WARNING]`** (note, tip, important, warning, caution) is the
matching callout, on the page and in the editor, which saves it as one
(`lib/doc-blocks calloutInQuote`).

**Callouts, accordions, tabs and code have the width of the text** (1.37.0;
they spanned the column before). They are read as part of it, and on a wide
sheet a tinted box twice as long as the line above it was the loudest thing
on the page. A wide table belongs beside them, not in them.

Rules:

- Opt out at the **call site**, not by matching shape in CSS. A new block type
  has to ask for the width deliberately.
- `doc-wide` removes the measure, not the column: a wide block still can't
  exceed the sheet or the column. Keep the block's own
  `overflow-x-auto` for the case where even that isn't enough.
- Never put `doc-wide` on the document's **running text** — paragraphs, lists,
  headings, blockquotes. Those are what the measure is for, and a full-width
  paragraph is the bug this section prevents.
- **The editor shares the measure** because it is the same sheet (1.38.0,
  [The editor's tools](#the-editors-tools)). What goes past the text when it
  is read does so while it is written: a table, a picture on its own, a
  video, a website, listed under `.doc-write` in `globals.css` since the
  editor wraps them in elements of its own. The newsletter and template
  editors have no sheet; email has a width of its own.
- A panel carrying long-form prose is a smell. Callouts are one to three
  sentences by convention; if one grows into an essay, the fix is to promote it
  out of the callout, not to re-narrow the panel.

## A linked document opens beside

`components/doc/OpenBeside` (1.37.0), mounted once on a document's page. A
plain click on a link to another document, in the article's text or on
anything marked `data-doc-link="<id>"`, slides that document in from the
right; on a phone it is a sheet from the bottom with a scrim.

- **The link stays a link**: a real `href`, so Ctrl, Cmd, Shift, the middle
  button, "Copy link" and a browser without JavaScript do what they always
  do. Only links in the reading page take part: not handbooks, public or
  shared pages, the editor, or a place on the page that is open.
- **What is in it**: the type chip, **Open in full**, **Close**; the title
  (`h2`), the type, when and by whom it was updated and how long it takes;
  then the whole text drawn by `MarkdownView` with its headings one level
  down. Never a second look for a document.
- **Two documents on one page**: the text in the panel gets its own page's
  address as `reading`, not `true`. Its headings carry no id (both texts may
  have a "Scope"), their link button copies the address of the document they
  are in, and the contents list, the page's `#part` and "1 of 3 matches" stay
  with the page under it. What sticks inside it (a table's heading row) sticks
  under the panel's own bar.
- **No sheets in the panel** (1.38.0). A page break is a line there, and a
  policy's facts box is over the text as on its page. The panel has no cover:
  it shows the summary for every document.
- **Beside, not over**: a `dialog` without `aria-modal` on a wide screen, the
  page under it reads and scrolls, its floating bar in the middle of what shows
  (hidden from 48 to 64rem) and "1 of 3 matches" at the left; modal (`useModalOverlay`) on a phone. Width
  and motion are `.beside` in `globals.css`; reduced motion has none.
- **Getting out**: Close, Escape and Back, all the same. Opening adds one
  entry to Back, going on from link to link inside adds none (an arrow goes
  back). The focus and the page are where they were.
- **The same rights as the page** (`GET /api/documents/[id]/beside`): what the
  page would answer "not found" is not found here, in the page's words.
  Looking isn't reading: only Open in full counts a view, and a document that
  asks for a confirmation says to open it in full.

## Links and Status

- **Links** (`components/LinksBoard`): a `ListFilter` over title, description
  and address, and on every card a pin (`Pin`, `iconButtonClass`,
  `aria-pressed`, named "Pin {title}", filled when on) at the top right,
  beside the card's link and never inside it. Pins are the dashboard's Quick
  links; unpinning is `toastUndo` and goes back to its place.
- **Status** (`components/StatusBoard`): the board reads itself again every
  minute while it is on screen, and when the window comes back, and says when
  ("updated …"). What someone is typing is never touched. **Mark resolved**
  asks for an optional closing note, the last thing people read about it.
  **Edit** (`Pencil`, before the trash can on a service's row) changes a
  service in place, so its incidents stay.

## News

`/news` (1.29.11, `components/news/`) is for everyone: the announcements and
newsletters that are for this person, newest first, also the ones off their
dashboard. The people who write them get two more tabs (`NewsTabs`, a
`SubNav` over `/news`, `/announcements` and `/newsletter`); the sidebar has
the one row, lit on all three (`at` on its `NAV_ITEMS` entry).

- **The feed** has a `Segmented` All / Notices / Newsletters, a `ListFilter`
  and a `Pager`, all in the address. A **warning** or **critical** notice is
  its whole card; an info notice and a newsletter are rows: a 36px
  `rounded-lg bg-compass-50` tile (`Megaphone`, `Newspaper`), the title as the
  link, up to two lines of the text as plain words, and a `text-xs` line
  "Newsletter · Phoenix office · Ann Lee · Dec 18".
- **`NoticeCard` is the one way an announcement looks**: on the dashboard, in
  the feed, on its page and in the writer's preview. Its kind is also said to
  a screen reader ("Warning: "). "edited" with the time in its tooltip when
  the words changed after it was posted.
- **`LightMarkdown`** is for a text of a few lines that people type in a plain
  box: bold, italic, links, lists, line breaks as typed. A heading becomes a
  bold line and a picture a link; HTML is shown as the characters it is. The
  email runs the same steps (`renderLightHtml`), so the two never differ.
  Anything longer is `MarkdownView`.
- **Writing one** is a card above the list with the text on the left and
  "What people see" beside it (under it on a narrow screen). The footer says
  who it is for in numbers: "Shows to 214 people and emails 198."
- **Before anything is mailed to many people**, ask with the real number:
  "This emails 214 people" (`askThenSend`; the newsletter's
  `NewsletterSendDialog`). The number comes from the function that makes the
  list of addresses, is said back with the send, and when it moved the server
  sends nothing and the question is asked again with the new one. Never ask
  "Send to everyone?" without it.
- **An edit never emails.** Say so where Save is ("Nobody is emailed about a
  change.").
- **Taking one back**: "Take off the dashboards" (it stays in News) and "Take
  down" (out of News too) are two items of More, both with Undo.

### One next step

A thing that passes from hand to hand (a newsletter: written, submitted,
approved, sent) has a bar at the top of its page, `sticky top-0 z-20 border-b
bg-canvas py-3`: the status chip, one `text-sm` line when somebody else is on
the move ("The approvers have it."), and on the right **one** primary button,
the next step for this person and this state (Submit for review, Approve,
Send…). A second answer to the same question sits beside it as `secondary`
("Ask for changes"). Everything else is in `MoreMenu`. A step saves first, so
no button waits for Save. While it is the writer's own, it saves by itself two
seconds after the typing stops ("Saving…", "Saved"); once others are reading
or have approved it, a change is saved only by **Save changes** or the next
step.

## Handbooks

A handbook (1.18.0) is an ordered bundle of published policies and SOPs
(1.18.2; any other published document through "All types") from any
space, in numbered sections, read as one (`/handbooks/{id}`), printed as
one (§Print) and, with read confirmation licensed, confirmed as one
(`/handbooks/{id}/confirm`). Its components live under
`components/handbooks/` (`reader/`, `editor/`, `confirm/`, `print/`).

- **Naming what a handbook holds** (1.18.2). Every count, position and
  sentence about a handbook's items comes from `lib/handbook-shared`
  (`handbookItemsLabel`, `handbookPositionLabel`, `handbookKind`,
  `kindNoun`) and `lib/handbook-confirm-shared` (`handbookStatement`,
  `confirmsLine`), so the list, reader, rail, confirm page, printed
  copy and editor agree. Never hand-write "policies" next to a count.
  - **Policies only** (or empty): the 1.18.0 words, unchanged — "8
    policies", "Policy 3 of 8", "Confirms 5 policies, …", "I have read and
    understood all 8 policies in {title}, and I agree to follow them."
  - **SOPs only**: the same words with **SOP / SOPs** (always upper case,
    the `TypeBadge` label) — "4 SOPs", "SOP 2 of 4", "Confirms 2 SOPs, …",
    "…all 4 SOPs in {title}…"; "an SOP" where an article is needed.
  - **A mix**: counts name each kind, policies first, then SOPs, then
    every other type as **other documents** — "3 policies and 2 SOPs",
    "3 policies, 2 SOPs and 1 other document", "1 SOP and 2 other
    documents" ("other", because the policies and SOPs are documents too)
    — and a position uses the neutral house noun, **Document k of N**
    (never "Item", which is not a product word; the `TypeBadge` beside it
    says which kind). The whole-handbook statement names the total and
    the mix: "I have read and understood all 5 documents in {title} (3
    policies and 2 SOPs), and I agree to follow them."; a total of two is
    **both** ("both documents in {title} (1 policy and 1 SOP)", "both
    SOPs in {title}"), except for policies only, which keep "all 2
    policies". Only other types: "4 documents".
  - **One document** speaks of itself by its own kind wherever it is read:
    "this policy", "this SOP", "this document" ("For information.", "On this
    SOP" in the rail), and so does a list row's screen-reader prefix on
    the confirm page ("SOP 3: " in a mix; the number is the handbook's).
    What leads to the **next** document names the handbook's kind, not the
    current one's, since the next may differ: "Next policy", "Next SOP",
    "Next document" (`nextItemLabel`).
  - **The printed acknowledgment** agrees to follow "the policies it
    contains" for policies only, however many (the 1.18.0 sentence);
    other contents are counted: "the SOP", "the SOPs", "the documents".
  - The statement is stored on attestation records, so a policy-only
    handbook's sentence must stay byte-identical; a change to any of these
    helpers is a change to evidence wording.

- **The reader's frame** (`HandbookReader`, `handbook-page`; 1.39.0) is the
  desk of §A document being read with one thing beside the sheet: the
  handbook's contents. The row above has the `Breadcrumbs` (Handbooks, then
  the handbook) and the actions in this order: **Edit** (`secondary`
  `Pencil`, editors only), **Confirm handbook** (`primary` `ShieldCheck`, to
  `/handbooks/{id}/confirm`; published handbooks that ask for it, under the
  license), **Aa** and **Print or save as PDF** (icons). A draft has one
  `notice-warn` line under it. A handbook with an introduction opens on it
  (`HandbookIntro`): a sheet with the handbook's title as h1, "N policies in M
  sections · updated {date} · for the whole workspace" (or "owned by
  {space}") as its quiet line, the text, and one `primary` "Start reading:
  {title}" or "Continue: {title}".
- **The contents rail** (`HandbookContents`) is a `<nav aria-label=
  "Handbook contents">` on `CARD_CLASS px-2 py-3`, **sticky beside the
  sheet where the page has room for both**: a large window, or a smaller one
  with the side panel closed. That is the variant `rail:` (`globals.css`;
  not `lg:`, which doesn't know about the panel, and not a container query,
  §Scaling). It is under the slim bar, capped at the viewport and scrolls
  itself. Anywhere else it sits above the sheet **collapsed behind
  one button**, "Contents · Policy k of N · x of y confirmed" (the noun
  per §Naming what a handbook holds)
  (`TableOfContents`, a turning `ChevronDown`, `aria-expanded` /
  `aria-controls`), so the policy is the first thing a small screen
  shows; following a link closes it. Inside, top to bottom: the handbook's
  title and its quiet line while a policy has the page's title, **Your
  progress** (a `RAIL_GROUP_TEXT` label, "x of y confirmed" and the
  percentage, a `role="progressbar"` `h-1.5` bar in `bg-compass-600`;
  only when the license is on and some policy asks this reader), the
  Introduction link, then each section as a group label ("1 · Working
  here", a `RAIL_GROUP_TEXT` div, not a heading: the policy owns the
  outline) over an `<ol>` of numbered policy links (`tabular-nums`
  number, title, the emerald `Check` once confirmed). The policy on
  screen is `aria-current="page"` on `bg-compass-50 font-semibold
  text-compass-700`, and under it an "On this policy" list: "In short"
  when it has summary points, then the two shallowest heading levels of
  its body (whatever their tags once shifted, §Reading measure, heading
  offset), the one being read `aria-current="location"` with a 2px
  inset accent bar. Each policy is a link with its own address
  (`/handbooks/{id}/{docId}`), so it can be bookmarked and shared.
- **The policy** (`PolicyPage`, 1.39.0) is that document on its sheet, by the
  pieces of its own page: `DocTitle` with "Policy k of N" in the quiet line
  ("SOP k of N", "Document k of N" for a mix, and nothing when there is only
  one; `HandbookOnlyChip` first when that is where people find it),
  `DocNotices`, then what a handbook adds, in the sheet's `between`: the
  **facts box** (`DocFacts`, the document page's own, with the handbook's facts
  as `more`: Owner, Approved by, Version, Effective, Next review, Applies to,
  then Last reviewed and In short; an empty fact is left out, never a dash),
  and What changed. A document with a cover has it here too. After the text: an attached PDF, Related, **the
  confirm card** (`AckCard`, §One confirmation) or "For information. This
  policy doesn't ask you to confirm it.", and **Previous and Next** in the
  handbook's order (§Naming). With nothing before or after it there is no such
  row, never an empty box. On the last policy **Confirm handbook** follows
  when the handbook asks for it. Files, comments, feedback and "Linked from"
  are the document's own page's.
- **In short**: up to five summary points in the facts box (1.39.0). A
  point is one sentence; `**bold**` is the only markup it keeps, rendered
  as React text (`boldRuns`) so a point can never carry a link or HTML,
  on paper too: the printed sheet's "In short" uses the same
  `boldRuns`, never `MarkdownView`. Its id is the rail's "In short"
  anchor.
- **What changed** (`WhatChanged`), for a reader who confirmed an
  earlier version: one `notice-warn` box, "**What changed in version 3**
  (you confirmed version 2): {the version notes since, oldest first}." and
  a **Compare versions** link (underlined in the notice's own ink, not
  the accent, which loses contrast on amber in dark mode) only for a
  reader who may open the document's own page.
- **Confirm the whole handbook** (`HandbookConfirm`) lists every policy with
  its `StandingChip`, then has the one confirm card (§One confirmation) for a
  "handbook": the statement "I have read and understood all N policies in
  {title}, and I agree to follow them.", "Confirms K policies, each at the
  version you can read now." (nothing once every policy already counts), the
  policies that ask in their own words, and **Sign to confirm** only when an
  outstanding policy needs a typed signature, saying which.
- **Find in this handbook** (`HandbookFind`, 1.29.9) is the first thing in
  the contents rail, above the phone's Contents button: a search box over
  this handbook's documents, by words, everyday words included. While
  something is typed the results stand where the contents were (number and
  title, then up to three places: the heading over the words, the found ones
  in `<mark>`); emptied, or Escape, the contents are back. A place opens the
  document at that heading with the words marked as in §Reading measure
  ("Search opens at the words", `lib/found-words`); the heading is at the top, and the page goes on to
  the first of them only when it would be off screen. The words
  stay in the address (`?q=`). Where the contents are folded the results go once one is
  followed, and "Show what was found" brings them back.
- **Continue where you stopped** (1.29.9). The reader keeps the person's
  place (the heading being read) after a few seconds there and when they
  leave, for published handbooks, whether or not anything asks for a
  confirmation. The introduction's `primary` is then "Continue: {title}"
  beside "Start from the beginning"; a handbook without an introduction says
  so in one line over its first document (`HandbookContinue`). A place in a
  document confirmed since is finished: Continue is the next one to confirm.
  The top of the first document is no place. It is the person's own: never
  show, list, count or export anybody's place.
- **The editor** (`HandbookEditor`; "Library and handbook" since 1.29.9) is
  the explicit-save pattern (`SaveRow`, Ctrl/⌘+S, the leave guard), with the
  status chip and the named actions (Preview, Publish handbook / Unpublish)
  in the header, each `print:hidden`, a More menu (Who has to confirm,
  Duplicate…) and Delete in the `DangerZone`.
  - **The details are one folded line** (§Folded lines) over the rest:
    "Details · Everyone · confirmed as a whole". It opens by itself for a
    field that is wrong, a refusal about it, or a restored draft. A new
    handbook has nothing else, so there it is the open card.
  - **Your documents on the left** (`LibraryPanel`, sticky, `18rem`, `22rem`
    from `xl`), **Contents on the right**. The library: a search box, a
    `Segmented` type filter (**Policies | SOPs | All types**, an empty result
    per filter: "No published SOPs here. Try Policies or All types."), a
    space `Select`. A tick marks a document and adds nothing; "Add 2" beside
    the section `Select` does, in the order ticked. A document already in the
    handbook has a check and "In the handbook" instead of a box: Remove is
    the contents' own.
  - **Under `lg`** the contents have the page. "Add documents" and **Add
    here** open the same library in a dialog (`LibraryDialog`) with the
    section chosen.
  - **Add here** on every section puts what is ticked at its end ("Add 2
    here"); with nothing ticked it chooses that section and goes to the
    library's search box.
  - **Dragging** is the recipe of §A space's page: the grip drags a row
    before or after another, in any section, or a section past another;
    library rows drag from anywhere on them, ticked ones together. A 2px
    `bg-compass-600` line shows the place, an empty section reads "Drop here"
    in the accent tint, and a place that would change nothing shows none.
    Clicked, or from the keyboard, the grip is a menu of the same moves (Move
    up, Move down, Move to section…; Move section up / down). The arrows
    stay. Every move is said in the card's always-mounted `aria-live` line
    ("Moved {title} to 3 of 8, in {section}.", "Added 2 documents to
    {section}.") and keeps the focus on what was pressed.
  - The card's rows go by **its own** width (a leaf `@container`), since the
    library takes a share of the page. Each Contents row carries the pill
    **Where people find it** menu (§Status chips), which is why the card is
    `CARD_CLASS` (§Sections and cards).
  - A Save that fails validation focuses the first invalid control in the
    details' order: Title, Introduction, then the groups picker's search box.
    After a contents save the page takes the new sections' ids from the
    answer, so a Save after a later step's refusal does not send the contents
    again.
- **Telling readers** (1.29.9). Nobody is told anything unless the editor
  asks. **Publish handbook** saves, then opens `PublishDialog`: "412 people
  besides you can open it from then on." and a `Toggle` "Tell these 412
  people", on for the first time and off once they were told before (with
  the date). Beside Save on a published handbook a checkbox "Tell its readers
  (412 people)" starts off for every save; when that save changed who reads
  it, the new number is confirmed first. Say how many before, and "Telling
  412 people." after.
- **Duplicate…** (1.29.9; the list row's and the editor's More menu) asks for
  the copy's name, next year's by itself ("Handbook 2026" becomes "Handbook
  2027", else "Copy of …"), and opens the copy, a draft. Documents that can't
  come along are counted in the toast, never named.
- **The list's Confirmation column.** "64% confirmed", the number of people
  and a bar; for whoever may see names (`people` on the row) the whole of it
  is a button to `HandbookPeopleDialog`. A handbook with no share to show says
  why in words and draws **no bar**: "No confirmation asked", "Asks once it is
  published", "Asks its readers to confirm". A group lead's bar counts their
  own people ("3 in your groups").
- **Who has to confirm** (`HandbookPeopleDialog`, 1.29.9): a `Segmented`
  "Still to confirm · 148 | Confirmed · 264", a search box, a row per person
  with one **Remind** (`aria-disabled` with the reason as its tooltip when it
  can't go now), then "Remind everyone waiting" (confirmed first) and
  "Download CSV", each only for whoever may.
- **A locked placeholder** (a Contents row whose document is in a space
  the editor can't add from, `HandbookItem.restricted`): the server sends
  no title, space or version, so the row shows a `Lock` (`h-3.5 w-3.5`,
  `aria-hidden`, `items-start` + `mt-0.5` so it leads the first line when
  the title wraps on a phone) and "A document you can't open"
  (`HANDBOOK_RESTRICTED_ITEM`) in `text-sm font-medium text-slate-500`,
  over the `text-xs text-slate-500` line "From a space you can't add from.
  You can move or remove it." It keeps Move up / Move down / Remove (their
  `aria-label`s name it by number, "item 3 (a document you can't open)",
  since placeholders share a title) and has no **Where people find it**
  menu and nothing that opens it. While the handbook holds one, the routes
  refuse Publish and any change to who reads or owns it with 403
  (`HANDBOOK_FOREIGN_CONTENTS`); the editor shows that sentence as a
  `FormError` at the foot of the Details card (the fields it is about,
  the folded card opened, scrolled into view with `scroll-mb-24` clear of
  the pinned Save row),
  from a Save and from Publish alike, never a toast, and keeps the edits.
- **Two editors at once** (optimistic concurrency, 1.18.0). The details
  PATCH and the contents PUT send `if_updated_at`, the handbook's
  `updated_at` as the page last saw it (loaded, or answered by its own
  previous write, publishing and unpublishing included); a find-mode
  change leaves it alone. When someone else saved in between, the route
  answers 409 with "This handbook was changed by someone else. Reload to
  see their changes." and writes nothing. The page keeps every edit and
  shows that sentence in a `FormError` (§Forms) with a `secondary` `sm`
  **Reload** (`RefreshCw`), on its own line inside the Save row (`order-first
  basis-full`), which is pinned while the page is dirty, so it is on
  screen wherever Save was pressed; no toast repeats it. Reload asks
  first (`confirmDialog`, `danger`, "Reload and discard your changes?")
  when there are unsaved edits.
- **A policy asked through a handbook, from the reader's side** (1.18.3).
  Someone who can't open a policy's space but reads it in a published
  handbook is asked to confirm it there (`via_handbook` on the My to-dos
  and dashboard rows), and every place that lists their policies says so
  instead of pointing at a space they can't open. In **My to-dos** the
  row is otherwise identical: its line reads "Policy · in {handbook}"; the
  title and the button link to `handbookPolicyHref`
  (`/handbooks/{id}/{docId}`, the policy at its start, §One confirmation),
  never to `/doc`; the filter matches the handbook's title too. On the
  **dashboard**'s Needs your attention the count includes them, the
  detail line names one as "{title} (in {handbook}, due {date})" with no
  space icon, and when it is the only pending policy the row opens the
  same reader link. The compliance desk sees the other side as the
  **Through a handbook** chip (§Status chips).
- **Handbook-only documents in their space.** Readers no longer find
  them there; the people who look after the space still do, each marked
  with `HandbookOnlyChip`, and the space page opens with one
  `SpaceHandbookNotice`: a `role="note"` line on `rounded-lg border
  border-slate-200 bg-surface px-4 py-3 text-sm` with a `BookOpen`, "**3
  documents here are handbook only.** You see them because you edit this
  space; readers find them only in {handbook links}." Informational, so
  neither a `notice-*` state banner nor a card, and `print:hidden`.

## Scaling

The interface is sized in **rem, never px**, so one root rule can scale the
whole product with the monitor. Tailwind v4 already emits spacing, widths,
icons and the text scale in rem; the house rules keep hand-written sizes on
the same footing:

- Font sizes come from the scale: `text-xs` and up, plus the two small steps
  `text-2xs` (11px at a 16px root — chips, keycaps, captions) and `text-3xs`
  (10px — tiny tags). Never `text-[11px]`. An odd size that has no step is
  written in rem (`text-[0.8125rem]`), never px.
- Dimensions use the spacing scale (`w-4.5`, `max-w-55`, `min-w-[45rem]`),
  never `h-[420px]` / `min-w-[720px]`. Hand-written CSS in `globals.css`
  follows the same rule (tooltip padding, keycap radius, measures in `ch`).
- **Allowed in px**, because they are hairlines or belong to another medium:
  `1px`/`2px` borders, rings, `shadow-xs`, `outline-offset`, the scrim blur;
  `vw`/`vh` overlay bounds; geometry and `<text>` inside an `<svg>`; email
  HTML (`lib/newsletter`, `lib/digest`); react-pdf exports (points); the
  device-viewport sizes of a preview iframe (an inline style: the frame is
  laid out at a real device's size and scaled down with a transform,
  §Settings pages); and the
  sidebar's `matchMedia("(max-width: 767px)")`, which must equal Tailwind's
  `md` breakpoint — rem in a media query resolves against the browser default,
  so breakpoints never move when the root scales.
- `test/style-scale.test.ts` fails the build on a new px literal outside that
  allow-list.

**The root rule.** `globals.css` sets
`html { font-size: calc(clamp(1rem, 0.8571rem + 0.1786vw, 1.125rem) * var(--ui-scale)) }`:
16px up to a 1280px viewport, about 16.3px at 1440, 17.1px at 1920, 18px from
2400 (capped so a 4K monitor at 150%, which presents as 2560, does not
double-scale). Written in rem so browser zoom and the OS text-size setting
keep working. `@media print` resets it to `1rem`. `--ui-scale` is the
per-user Interface scale preference (`data-ui-scale` on `<html>`, stamped
before first paint like the theme). Tailwind breakpoints are rem media
queries that resolve against the browser default, so they never move;
`e2e/scale.spec.ts` asserts the numbers and that nothing scrolls sideways at
2560 and 3440.

**Grids.** A repeating card or tile grid uses `card-grid` (with
`[--card-min:Nrem]` for the minimum card width; 18rem by default) — sized by
the column it is in, so the count follows Normal/Wide/Full and the sidebar
state. Never `xl:grid-cols-4` / `2xl:grid-cols-5`: the viewport is the wrong
variable. CSS-column masonry uses `columns-2xs` the same way. `sm:` / `lg:`
prefixes stay for shell and layout splits only.

**Container queries.** `@container` with `@4xl:` variants is fine on a leaf
wrapper whose subtree holds no overlay (the dashboard's activity/spaces split).
`container-type: inline-size` applies layout containment, which makes the
element the containing block for `fixed` descendants and a stacking context —
the same hazard §Overlays names for `transform`. So never put a container on
`PageContainer`, `<main>`, the document page wrapper or any ancestor of
`Lightbox`, `VideoPlayer`, `DocLinkSuggest`, the editor, `VideoInsertDialog`
or the analytics drill-down. The sign-in cover (`.auth-art`, 1.16.0) is
such a leaf in hand-written CSS: an `inline-size` container beside
`<main>`, never around it, so its type can be sized in `cqi` against the
cover's own width (§Sign-in surfaces). A settings card wrapper may be one
too when its subtree's only overlay, a `confirmDialog`, portals to
`<body>`.

## Print

Pages people print for records (certificates, transcripts, status, the
compliance matrix) hide their controls with `print:hidden` (buttons, search
boxes, filters) and keep tables/breaks clean (`break-inside: avoid` for
cards and images — see the `@media print` block in globals.css). Printing
always renders the **light** theme: the `@media print` block re-declares the
light tokens and `color-scheme: light`, because a dark-mode page printed as-is
is white text on white paper. The Graphite and Black dark styles (1.20.35)
are `@media screen` blocks, so whatever style is on screen, paper is light.

**Paper leaves nothing out of a document** (1.36.0). Every tab prints under
its name, accordions print open, code wraps, a decision guide prints as its
numbered questions, and a diagram drawn for a dark page prints light. What
only works on a screen (the tab bar, filter boxes, sort icons, heading links,
Copy, "Was this helpful?") does not print. A table that is filtered prints
what is shown and says so: "3 of 12 rows, filtered by “x”." A new block that
hides part of itself on a screen shows all of it in `@media print`; the rules
are in globals.css under "Inside a document".

**A page break is a new page** (1.38.0), wherever the document is printed,
with no blank page between. A cover prints as its words, without the tint,
and the facts box as its frame.

**Exports are files, not print dialogs.** When something needs to leave the
app as a document — the directory, a report — render it on the server
(`@react-pdf/renderer` for PDF, plain text for CSV) from an admin-defined
preset, behind an **Export ▾** menu: this list first (as PDF, for Excel, as
contacts: the people, columns and sections on screen, with how many), then
the saved layouts (the whole directory), and "Print…" as the fallback. The
browser print path can't honor paper size, logos or footers reliably across
machines; a server-rendered file can. Route the values through the same
display helpers the screen uses so a code that shows as a label on screen is
a label on paper. The compliance portal's menu (Matrix CSV, Ledger CSV,
Audit package (ZIP), Print…; 1.14.0) and the record page's (Export CSV,
Ledger CSV (all confirmations), Print…) follow the same shape, "Print…"
last.

**A printed handbook is the one print-first page** (1.18.0,
`/handbooks/{id}/print`). It is a reading copy people put on paper or
save as PDF from the browser, not a record export, so it is browser print,
not a server-rendered file — the content is the documents' own rendered
Markdown (`MarkdownView`), which a server PDF would have to re-implement.
What makes that hold:

- **Outside the shell.** The page lives in the `(print)` route group
  (§Page skeleton), so the cover starts at the paper's corner. Its one
  control strip is `PrintToolbar` (back to the handbook, an A4 / Letter
  `Segmented`, "Print or save as PDF"), which carries the page's h1
  ("Print preview") and is never printed; on paper each sheet heads
  itself with an h2, and a policy's body (or the introduction page's
  text) sits under it with `headingOffset={2}`, so its own h1 is an h3.
- **Sheets are paper in both themes.** On screen the page is a preview:
  white sheets standing on the canvas, one per cover, contents, policy and
  signature page. A sheet's subtree re-declares the light tokens — both
  the raw `--slate-*` / `--surface` triplets and Tailwind's resolved
  `--color-*` (they are resolved where declared, on `:root`) — plus
  `color-scheme: light`, so the shared prose prints dark ink on white in
  dark mode too (`HandbookPrint.module.css`). Its white is literal, like an
  email preview's.
- **Page furniture is `@page` margin boxes**, which Chromium prints: the
  footer on every page ("Title · Company" | "Printed {date} by {name} ·
  uncontrolled when printed" | `"Page " counter(page)`) and, per policy, a
  running header ("1 · Working here" | "Policy 2 of 8"). The header rides
  on **CSS named pages**: each policy sheet sets `page: hb-p-{n}` with an
  `@page hb-p-{n}` rule of its own, which also forces the page break, so
  every policy starts on a new page and every page of a long one carries
  its header. The cover is `@page hb-cover` (no margin, no furniture).
  The rules carry the handbook's title and people's names, so they are
  built per request (`page-css.ts`) and every string goes through
  `cssString`, which escapes it for a CSS string and for the `<style>` it
  is inlined into. Never furniture as fixed-position elements in the flow.
- **No page numbers in the contents.** Chromium has no
  `target-counter()`, so the contents numbers the policies instead and the
  running header says "Policy k of N".
- **`?print=1` opens the dialog once** the fonts and images have settled,
  then drops the flag from the address; the reader's "Print or save as
  PDF" and the handbook list's print icon link there. Every print (the
  button, the flag, Ctrl+P) records `handbook.printed` from `beforeprint`.

**A record page carries a `hidden print:block` footer**, "Generated {date}
by {viewer} · CompassDocs {version}" (the person record, 1.14.0), so a
printed page names who produced it and from which build.

## Accessibility

- **Landmarks are named.** Every `<nav>` and `<aside>` carries a unique
  `aria-label` ("Main", "Favorites", "Spaces", "Sidebar", "Settings
  sections", "Breadcrumb"); breadcrumb separators are `aria-hidden`; a lone back link is
  a `<div>`, not a navigation landmark. `<main id="main">` is focusable
  (`tabIndex={-1}`) so the skip link really lands.
- **Badges have a noun.** A count badge carries a visually hidden noun
  ("3 pending reviews"); a collapsed rail folds it into the link's
  `aria-label`. Unread items say "Unread:" for readers, not just bold.

- Interactive icon-only elements: `aria-label` always. On a button that also
  shows a word, the label has that word in it ("Proofread: check grammar…"),
  so saying what you see presses it; initials and shortcut keys beside it are
  `aria-hidden`.
- Keyboard: anything hoverable must be reachable and reveal its tooltip on
  `focus-visible` (the `data-tt` CSS handles this). A `data-tt` on a
  non-interactive element (a chip, an exact-time span) gets `tabIndex={0}`,
  and sits beside a `<button>`, never inside one — a focusable element
  inside a button is not valid HTML. Inside a sideways-scrolling table the
  bubble is clipped (§Tooltips), so an explanation there is a footnote
  under the table instead.
- Secondary text must clear WCAG AA on the canvas tint — that's why our
  `--slate-500` is darker than stock Tailwind; don't "fix" it back. No words
  in `text-slate-400` or `text-slate-300`, a dash in a table included.
- The release check holds the ten most used pages to axe (serious and
  critical) and to the keyboard: `test/release/ten.mjs --keyboard`.

## Helpdesk: Get help

The requester's side of the helpdesk (1.19.0, Enterprise `helpdesk`):
`/help` and its sub-pages inside the app shell, the dashboard's two
helpdesk rows, the sidebar entries and the four CompassDocs triggers.
Components live in `components/helpdesk/help`; the agents' side is
§Helpdesk: the desk.

- **Gate and guard.** Every `/help` page calls `helpPageGuard()`
  (`help/access.ts`): licensed without `helpdesk.request` is the shell's
  not-found page; unlicensed renders the page's own `PageHeader` and then
  `HelpGate`, the one `LicenseGate` ("The helpdesk", `helpdesk`, Open
  License only for someone who can open it). Never a page without its
  title while the gate shows.
- **Sub-pages carry a breadcrumb trail**, not a back link: Get help ›
  My requests › #1052 (`Breadcrumbs className="mb-2"` above the
  `PageHeader`). The request page's status chip sits in the header's
  actions slot.
- **Request-type cards** (`HelpHome`) are one link each in a `card-grid`
  (`[--card-min:18rem]`): a 40px `bg-compass-50 text-compass-700` tile
  holding the type's lucide icon, the title, one description sentence and
  the expected time with a 12px `Clock`. A type stores an icon *name*;
  `requestTypeIcon()` maps it to lucide (kebab, camel and Pascal case
  alike) and falls back to `LifeBuoy`. Never an emoji.
- **Search finds everything** (`KbSearch` with `help/Findings`, 1.29.7;
  shared with the portal's Help Center): one `TextInput` (h-11, 16px on a
  phone), an ARIA combobox, and one **inline** card under it, never a
  floating panel. In order: **Request** (the matching forms, the type's own
  icon in `compass-600`, a bold title, the expected time, a chevron),
  **Guides** (**Articles** in the portal; `FileText`, the space and read
  time), then under a hairline **Send a request about "…"** (`Send`). The
  headings are `EYEBROW_TEXT`; rows are 44px, the active one `bg-compass-50`.
  Focus stays in the box: arrows move, Enter opens the active row (here the
  first is active from the start), Escape closes. An empty result is a
  `SectionEmpty` above the last row, so the way on stays. Everyday words
  match in both (`lib/everyday-words`); the workspace's own words only here.
- **What needs an answer comes first** (`help/NeedsAnswer`, 1.29.7). On Get
  help and the Help Center's home, one amber row (`notice-warn`, `Reply`)
  per request waiting on the reader, *IT asked you a question about "Add a
  scanner"* with a primary `sm` **Answer**, which opens the request with the
  focus in the reply box (`#reply`). In My requests they are a group of
  their own at the top, "Needs your answer". The page has a search, and
  remembers its filter.
- **This is sorted** (`help/SortedRow`, 1.29.7) is a secondary `sm` button
  (`CircleCheckBig`) in one quiet row under the reply box, with no question
  first (§Undo on the notice, "In place"). Only for the requester. While a
  workflow runs, the row says that its steps will stop.
- **Requester status chips** come from `requesterStatus()` and nothing
  else: **Waiting on you** `warn` before anything else (1.29.7), a running
  workflow **In progress** (`accent`), Open and New `accent`, On hold `neutral`, Solved and Closed
  `ok`. The desk's "Waiting on requester" and "In workflow" never reach a
  requester.
- **A request form** renders the type's field definitions: a choice is
  radio cards (§Forms, the stacked radio group: two to a row from `sm`,
  the chosen card `border-compass-300 bg-compass-50/60`), one-line fields
  pair up two to a row, long text and checkboxes take the row, a person is
  the `EntityPicker`. Optional fields say "(optional)" in the label; a
  prefilled answer says "From your directory entry" as its help. A type
  whose questions hold no long answer also asks for a subject and a
  description (`asksSubject`). Inline validation on Send, first invalid
  control focused, a refusal is a `FormError` above Cancel and **Send
  request**.
- **What happens next** is a 19rem card beside the form (under it below
  `lg`): an eyebrow, then numbered steps, each a 30px `bg-compass-50`
  circle with the step's lucide icon (`Stamp` approval, `ListChecks`
  task, `Hourglass` wait, `CircleCheckBig` finish, `MessageSquare` reply),
  a bold title with the approver already named ("Sara Haddad approves")
  and one `text-xs text-slate-500` line ("Your manager, from the
  directory"). Resolved on the server (`form-data.ts`); a notify step is
  never shown.
- **The progress tracker** (`ProgressTracker`) is one card, a row of
  stages from `sm` (a stack with a line down on a phone): 32px dots,
  emerald with `Check` when done on an emerald line, the stage under way
  `bg-compass-600` with its icon and a `ring-4 ring-compass-500/20`, the
  rest `bg-slate-100 text-slate-400`, a declined stage red with `X`. Each
  stage says its state for screen readers (", done"). Sent is always the
  first stage; a request with no workflow shows Sent, "{team} is on it"
  (or **Waiting on you**) and Solved.
- **The conversation** shows public messages as cards (someone else's
  with a `border-l-3 border-l-compass-500` edge, the requester's own as
  "You") and system events as one `text-xs text-slate-500` line with
  `Stamp` or `Info`. Bodies are Markdown (1.27.0, `help/RequestMessage`,
  shared with the portal; a typed line break stays one), and an email the
  reader sent themselves shows as they sent it, with the desk's quiet
  Plain text / Formatted switch and no other control. The reply box is a borderless `Textarea` in a card with
  the paperclip and **Send** under a hairline. Files follow §Attaching
  files (`useHelpdeskFiles`; a refusal, 413 too big or 415 a type the
  store refuses, is on the file's own chip), and an unsent message or
  request follows §Kept drafts.
- **A closed team says so, calmly.** When the team that will answer is
  out of office hours or on a holiday (`teamOpenState`, lib/helpdesk/
  calendars), the request form and an open request's page show the
  calendar's own sentence above the content ("The IT team is closed for
  Christmas Day. We'll reply from Mon 09:00."): `TeamClosedNotice`, a
  `notice-warn` line with a 16px `Clock`, `role="status"`. Nothing while
  the team is open, nothing on a solved request, never a blocker: the
  request can still be sent.
- **The satisfaction question** appears once the request is solved, as
  the first card of the conversation column: "How did we do?", five stars
  as a radio group (each with "n of 5, {word}" for screen readers), an
  optional comment and **Send rating**; the done state is one line in
  the same card.
- **Approvals** (`ApprovalsClient`): one card open at a time (who and what
  in the header with a `warn` **Needs your decision** chip, the answers in
  a three-column `dl`, long ones across the row, and since 1.29.7 the
  files on the request's public messages, `AttachmentLinks`; the desk's
  Approvals list them on its cards too), then one note
  box and **Ask a question** (secondary), **Decline** (danger, `X`) and
  **Approve** (primary, `Check`). Declining and asking require the note;
  the error is inline under the box and focus goes to it. The others wait
  as one-line cards with **Open**. A decision removes the card and moves
  focus to the next.
- **Sidebar.** On the rail (§The sidebar), **Get help** (`LifeBuoy`) follows Handbooks for anyone
  with `helpdesk.request` when licensed; its badge counts approvals
  waiting for the person plus their requests waiting on them ("waiting on
  you"). **Desk** (`Headset`) follows it for agents, helpdesk admins and
  report readers: a plain anchor with `target="_blank"` and "(opens in a new
  tab)" for screen readers, because the desk is a workspace that stays open in its own
  tab. The palette marks it "opens in a new tab" and opens it there.
- **Dashboard.** Needs your attention gains "N requests need your
  approval" (`Stamp`, to `/help/approvals`) and "N of your requests are
  waiting on you" (`MessageCircleQuestion`, to `/help/requests`), from
  `lib/helpdesk/attention`, counted in the card's total.
- **The triggers** render only when the helpdesk is licensed and the
  person holds `helpdesk.request` (`helpTrigger()`, server-side), and
  open one dialog recipe, `HelpRequestDialog` (a `Modal`, `max-w-lg`: a
  title that says what is sent, one lede naming what it is about, the
  type's own questions prefilled from what the trigger knows, a subject
  and description when the type asks none, files as in §Attaching files,
  the paperclip at the footer's start, Cancel and one primary). Their
  places: **Report a problem with this page**, a `ghost` `sm` button with
  `Flag` under Suggest an edit in the document rail; **Ask about this
  policy**, a `secondary` `sm` button with `MessageCircleQuestion` after
  "Not sure what this means for you?" under the policy's related line;
  **This link is broken**, a quiet `Unlink` icon button (`data-tt`
  "Broken?") beside a curated quick link and a Links card, never inside
  the link, shown on hover and focus and always on a touch screen;
  **Request access**, on the shell's not-found page for a `/spaces/{slug}`
  address only. Every trigger is `print:hidden`.
- **Request access never confirms a space.** The offer reads the same
  for a private space and an address with nothing behind it ("If this is
  a space you need for your work, you can ask for access."), and the
  request carries only the slug from the address, never an id, so neither
  the page nor its payload says whether a space exists.

## Helpdesk: desk notifications and the desk app

The desk's Settings → Notifications page (1.19.0,
`components/helpdesk/desk/notifications/`) and the Install Desk prompt
(`components/helpdesk/desk/pwa/`).

- **Push on this device is a panel inside the Push notifications card**
  (`rounded-lg border border-slate-200 bg-canvas p-4`, a `SubHeading`
  naming the device), with one state at a time: the primary **Turn on
  notifications on this device** (the browser's permission prompt needs
  the click), an `ok` chip **On** with a secondary **Turn off on this
  device**, an `error` chip **Blocked** over numbered steps to allow
  notifications for the browser in hand (Chrome/Edge/Brave, Firefox,
  Safari, iOS Settings, Android) and one `text-xs` line about the system's
  own switch, or a `notice-warn` sentence when the page cannot get there
  (iOS before Add to Home Screen, with **Show me how**; plain HTTP). A
  refusal from the browser is a `notice-error` paragraph under the button
  (Brave's sentence names brave://settings/privacy). The panel is
  `aria-live="polite"`. Never a toast for a state the agent must act on.
- **Devices are a bordered `divide-y` list**, not a table: a 32px icon
  tile (Monitor / Smartphone), the label with `sm` chips (**This device**
  `accent`, **Not delivering** `warn`), a meta line (`deviceLabel` · added
  · last used as `RelativeTime`) and the push service's refusal in
  `ink-warn`. Actions: secondary `sm` **Send test**, icon-only Rename
  (`promptDialog`) and Remove (`confirmDialog({ danger: true })`), each
  with `data-tt` and `aria-label` naming the device. The text column is
  `min-w-[12rem] flex-1`, so on a phone the actions wrap under it,
  indented to the text (`ml-11 sm:ml-0`).
- **The events × channels matrix** is the Account → Notifications grid:
  native checkboxes named "{event} by {channel}", a row header with the
  event and its hint. A cell the workspace policy locks keeps its value,
  disabled, inside a focusable `role="note"` wrapper with `data-tt="Set by
  your workspace"`, plus one `text-xs` line under the table. A column that
  cannot act yet (Push before any device) stays editable and says so in one
  sentence above the table that the checkboxes reference with
  `aria-describedby`. Every switch saves at once (optimistic, rolled back
  with the server's sentence); there is no Save row on this page.
- **Weekday picks** (quiet hours) are a `fieldset` with a visible legend
  holding seven bordered labels around native checkboxes, Monday first,
  the chosen ones `border-compass-300 bg-compass-50 text-compass-700`; the
  visible text is the short day with the full name `sr-only`.
- **Pause** is the page header's one action: a secondary menu button
  (**Pause notifications** → For 1 hour / Until tomorrow at 08:00 / Until I
  resume, with a one-line `text-xs` lead in the menu) that becomes
  **Resume notifications** while paused, over a `notice-warn` banner that
  states the pause and carries no button of its own.
- **Install Desk** is a `MenuItem` in the desk's user menu (DeskShell
  `installSlot`, hidden once installed) and a card on the Notifications
  page. Chromium's own install dialog when the browser offered one
  (`beforeinstallprompt`, kept by `PwaHead`); otherwise one `Modal` with a
  40px `bg-compass-50` icon circle, a one-sentence lead and numbered steps
  for the browser in hand, closed by **Done**. The dialog is mounted once
  by `PwaHead`, never inside the menu, so a closing popover cannot take it
  down.
- **Open tickets** (1.29.8, `desk/tabs`). The installed app on a computer
  has a 40px strip of tabs under the top bar: **Desk** (`LifeBuoy`, wherever
  the desk was), then a tab per ticket ("#4127 Printer jams", `max-w-56`,
  truncated, the whole of it in `data-tt`) with a quiet `X`. The tab on
  screen is `bg-compass-50 text-compass-700` with `aria-current="page"`.
  They are links in a `nav`, not a tablist: a tab is an address, and only
  the ticket on screen is mounted. A Ctrl/⌘-click, a middle click or
  **Open in a new tab** in a ticket's menu opens one behind the page;
  middle click, `X` or Delete closes it. Twelve at most, said in a notice.
  The strip is not there while no ticket is open, never in a browser tab,
  on a phone, or where the browser gives the app tabs of its own.
- **Back and Refresh** are the browser's own in the app's title bar
  (`display_override` in the manifests asks for them). An app window without
  them gets both at the start of the strip (`ArrowLeft`, `RotateCw`, quiet
  icon buttons). Anything that asks whether the desk is installed uses
  `appMode()` / `isStandalone()` (`pwa/platform`), never one display mode.

## Email templates in parts

Every email CompassDocs sends (1.19.0) is composed from four parts, each
from its own library: a **header**, a **body** (one per email, carrying
the subject), a **signature** and a **footer**. Settings → Notifications →
Email templates is the worked example (`components/email-templates/`);
the desk's Settings → Email templates renders the same screens filtered to
the helpdesk emails. By default every email is branded: the **Standard
header** and **Standard footer** frame the body, with no signature.

- **Five routed tabs, one row.** Under the Notifications header and its
  tab row, `TemplatesSubNav` (a `SubNav` with `items`, `aria-label="Email
  template libraries"`) switches between **Templates**, **Headers**,
  **Bodies**, **Signatures** and **Footers** (`PanelTop`, `FileText`,
  `Signature`, `PanelBottom`; Templates is `LayoutTemplate`). They are
  pages, so links with `aria-current`, never a tablist. The composer is a
  sub-page (`…/event/[key]`) with a `BackLink` to the Templates tab and the
  event as a `SectionHeading` (the section layout owns the `h1`).
- **The Templates tab** groups the emails by area (Documents, Read
  confirmation, Training, Helpdesk, …) in `padding="none"` Cards, one
  `ListFilter` above them. Each row is one link: the email's name, its
  description (`sm:truncate`) and the four parts it uses as `sm` chips
  separated by a `slate-400` middle dot ("Standard header · Policy
  reminder · No signature · Standard footer"), `accent` for a part that is not the
  shipped default, `neutral` otherwise, each with an `sr-only` "Header: "
  prefix. **Customized** (`warn`, `sm`) marks an email that differs from
  what ships (a slot off its default, or its built-in body edited); a
  helpdesk email with team versions adds **N team versions** (`info`). The
  chips are plain text inside the row link (a chip is never a link).
- **The composer** is two columns from a 48rem container
  (`@3xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]`, stacked above it):
  the pickers, then a sticky preview card. A helpdesk email has a **Who
  it's for** card first: a `Select` "Template for" (All teams, then each
  team, "(own version)" on the teams that have one) whose help says which
  template the chosen team sends. The **Parts** card holds four `Field`s,
  each a `Select` whose first option **inherits**: "Use workspace default"
  (on a team, "Same as All teams"). The option stays short so it never
  truncates; the field's help names the part and its source: "Workspace
  default: Standard header", "Inherited from All teams: Team signature",
  "Inherited from All teams: Standard footer (workspace default)", or
  "Chosen for this email" / "Chosen for {team}". Beside it two
  bordered icon links, **Edit** (`Pencil`, "View" with `Eye` for someone
  who cannot edit parts) and **New** (`Plus`), into the library with
  `?part=` / `?new=1` and `?from=` (the library then shows a `BackLink` to
  the composer). The row wraps under 12rem, so the buttons drop under the
  select on a phone. One `SaveRow` ("Save template", "Save {team}
  version", Ctrl/⌘+S) with **Send me a test** as its child; under it a `ghost` `sm`
  **Reset to defaults** ("Match all teams" on a team), which only changes
  the pickers (still to be saved), and, on a team with a variant, a
  `danger` `sm` **Remove team version** behind `confirmDialog`. Switching
  the team with unsaved changes asks with the leave prompt; the address
  carries `?scope=`.
- **The email preview** (`EmailPreview`) is the preview route's own render
  in an iframe: `sandbox="allow-same-origin"` (no scripts; same origin only
  so the page can read the body's height and grow the frame to the mail),
  `inert`, `tabIndex={-1}`, a `title` naming the email, `ring-1
  ring-slate-200` on a `bg-canvas` well. The subject line sits above it
  ("Subject: …", `aria-live="polite"`); a `sm` `Segmented` "Preview width"
  switches **Desktop** (the pane's own width; mail clients are fluid) and
  **Phone** (375px, scaled down by a transform when the pane is narrower).
  The mail itself stays white in dark mode, as a mail client shows it. A
  team's version previews with the team's name in `{{team_name}}`. It
  follows the form 300 to 400ms behind and dims with `busyClass` while a
  newer render is on its way; a refusal is an inline `notice-error` line.
- **A library tab** is the two-pane layout of §Settings pages (the export
  presets): rail-row buttons in a `padding="none"` Card (`aria-current`
  on the lit one), chips **Default** (`info`), **Built-in** (`neutral`),
  **Edited** (`warn`: a built-in changed from the original) and a
  `text-2xs` "Used by N templates" line (the kind's default reads
  "Default for N emails", since every email that names no part of its kind
  uses it); bodies are grouped under their
  area with `RAIL_GROUP_TEXT` labels, a custom body's line naming its
  email. One secondary **New {kind}** in the footer row. The editor: the
  part's name as a `CardTitle` with its chips, "Used by N templates" as a
  `link` button opening a `Popover` (role dialog) of composer links (team
  variants carry the team as a `neutral` chip), then the actions **under
  the name**, never flush right: **Set as default** (`primary` `sm`,
  `Star`: the one prominent action, headers, signatures and footers;
  disabled while the part has unsaved changes), **Reset to original**
  (`RotateCcw`, an edited built-in, `confirmDialog`) and **Delete**
  (`danger`, `confirmDialog`). When Delete cannot run (a built-in, the
  default, a part in use) it stays visible but disabled, with the reason
  as `text-xs text-slate-500` text beside it (`aria-describedby`), never
  only in a tooltip, so it reads on a phone too ("Used by 2 templates.
  Choose another header for them first.").
- **One content editor for every kind.** Markdown in a monospace
  `Textarea` under an **Insert tag** select that puts `{{tag}}` at the
  caret (`MarkdownWithTags`; 12 rows for a body, 4 for the others). A
  textarea keeps the stored markdown byte for byte, which the doc editor
  did not, and a body adds a Subject field. Under it, "Tags you can use" lists the
  kind's tags (a body adds its email's) as focusable `code` chips with the
  meaning in `data-tt`. Validation follows §Forms (`tried`, first invalid
  control focused, the route's limits checked first); a refusal is a
  `FormError` under the card. One `SaveRow` ("Save header", "Create
  header" with Cancel). Beside or under the editor (2 columns from a 56rem
  container) a sticky preview card shows the unsaved part inside an email
  (a body in its own; the others in the email chosen in **Preview in**).
- **Read-only.** Someone who may look but not change (a template reader;
  a helpdesk admin on the libraries, which every email shares) sees the
  same screens with disabled pickers, `readOnly` fields, the content as a
  `pre` block and one `text-sm text-slate-500` sentence in place of the
  Save row; Edit becomes View and New is not offered.
- **The frame (the mail itself).** `frameEmailHtml` lays out a framed mail
  as nested `role="presentation"` tables, inline styles only (no `class`,
  no `<style>`, no CSS variables: the accent is resolved to `#rrggbb` by
  `accentHex`), a centered column `width="600"` with `max-width:600px`. No
  background or text color is painted, so a client's dark mode recolours
  it like plain mail; the only fixed colors are the accent rule under the
  header, a `#e2e8f0` hairline over the footer and the footer's `#64748b`.
  The logo carries the workspace name as `alt`. With no header, signature
  or footer the body goes out alone, exactly as before 1.19.0. The text
  part joins the parts with blank lines; a frame's text has no markdown,
  image or HTML syntax and no logo. The footer's "Manage your
  notifications" link goes to Account → Notifications at the email's
  section (`#notify-helpdesk`, …) and is left out for an outside recipient
  (no account), for an email whose body has its own manage link and for an
  email-type notification channel (`manageLink: false`).

## Helpdesk: the desk

The agents' side of the helpdesk (1.19.0, Enterprise `helpdesk`): `/desk`,
a full-screen workspace in its own `(desk)` route group, meant to stay
open in its own tab beside CompassDocs. Components live in
`components/helpdesk/desk`; the requester's side is §Helpdesk: Get help.

- **Its own shell, no sidebar.** `(desk)/layout.tsx` repeats what
  `(app)/layout.tsx` does first (sign-in, the forced password change, the
  interface scale, the date settings, one `ToastHost`, one `DialogHost`)
  and renders `DeskShell`: a `h-13` top bar (the Desk mark: a 32px
  `bg-compass-600` tile with `LifeBuoy`; the global search; **CompassDocs**
  with `ExternalLink`, opening in a new tab; the bell; the availability
  menu) over a `w-sidebar-rail` icon rail (Tickets, Approvals, Workflows,
  Reports, Settings: 42px squares, `data-tt-pos="right"`, an `aria-label`
  carrying the badge's count and noun, `aria-current="page"`). Under `md`
  the rail folds into a **Desk menu** button at the top bar's left (a
  `Popover role="menu"` of the same destinations). The page area is `flex
  min-h-0 flex-1` and every screen owns its own scrolling column, so the
  bar and rail never scroll away. `id="main"` sits on the page area for
  the skip link.
- **Desk panes own their scroll** (1.20.12). The shell is `relative flex
  h-dvh flex-col overflow-clip`: the document never scrolls, only panes do,
  and each pane ends at its last content (no spacer, no `h-screen` or
  `100vh` inside the shell, no `min-h-screen` in a pane). The root must stay
  positioned: an `sr-only` label is `position: absolute`, and with no
  positioned ancestor every one of them escaped the panes and made the page
  thousands of pixels tall, so a wheel past a pane's end slid the whole desk
  up into empty space. A pane is `min-h-0 flex-1 overflow-y-auto` and never
  scrolls sideways (globals.css hides the x axis of every desk
  `overflow-y-auto`: a resting `data-tt` bubble near the right edge made
  panes wider than themselves); one that truly scrolls both ways says
  `overflow-x-auto` too. **The ticket**: with the side column beside the
  conversation (`@2xl`), the header and the requester strip stay put and
  the conversation column (banners, checklists, messages, composer) and the
  side column scroll on their own, each with its scrollbar at its edge,
  `overscroll-contain` so a wheel at one end never moves the other, and
  `tabIndex={-1}` so a click on text then Page Down, Space or the arrows
  scrolls that column (a click otherwise focuses `<main>`, which scrolls
  nothing). One column (under `@2xl`, a phone) is one scroll, as a page.
  Nothing is pinned inside a column: the composer grows with the reply and
  `r` / `n` reach it from anywhere. Print turns every pane back to plain
  flow.
- **A ticket asks for what it shows** (1.44.6). On the shell, the queue and
  the ticket a link is `DeskLink`, never `next/link`: there are dozens on
  the screen, and the page behind one is asked for when the pointer or the
  focus reaches it. A window or a menu asks for its list when it is opened
  or about to be (`usePeople(open)`), and two cards with the same answer
  share one request (`test/desk-ticket-screen.test.ts`).
- **Gate and guard.** Unlicensed is `DeskLicenceGate` (a bare top bar, the
  page's `PageHeader` and the house `LicenseGate`); signed in without a
  desk permission (`helpdesk.agent`, `agent_all`, `admin`, `reports`) is
  `DeskForbidden`, an `EmptyState` with **Go to Get help**. A page a desk
  role does not reach renders `DeskPageForbidden` in place, never a 404.
- **Controls follow the desk role.** Agent J's roles decide what shows
  (`hdCapsFor` in the layout, `useCan()` in client code): the owner menu
  offers anyone, the team or only you (`tickets.assign_any` /
  `assign_team` / `assign_self`); priority, team, status, delete, internal
  notes, the Workflows rail item and each settings page appear only with
  their capability. A control the role lacks is **left out**, not
  disabled, except a property row, which stays as plain text without its
  chevron.
- **The split view** (`QueueLayout`): views and teams (`w-rail`, house rail
  rows with a `tabular-nums` count, the Overdue count in `text-red-600`
  when above zero), the ticket list (`lg:w-[23rem]`) and the ticket pane.
  Under `xl` the views fold into the list title's menu; under `lg` the list
  and the pane stack, and the pane opens with a back link named for the
  list. The view travels in the address (`?view=overdue`, `?team=3`,
  `?sort=priority`) and survives opening a ticket
  (`/desk/tickets/1047?view=overdue`). Report links that carry filters
  (`team`, `assignee`, `priority`, `request_type`, `channel`, `status`,
  `tag`, `created_from`/`to`, `solved_from`/`to`, `breached`,
  `requester`, or `from=reports`) show a **Filtered from Reports · Clear**
  strip (the invitation strip's tint) over the list.
- **The queue's Sort is the agent's** (1.20.36, `queue/queue-sort`,
  `lib/helpdesk/queue-sort-shared`): the quiet pill at the list header's
  right (`ArrowDownUp` under `sm`, the label from `sm`, `ChevronDown`) on a
  `PickMenu` of Due first, Priority first, Recently updated, Newest first.
  A pick shows at once and is saved as the agent's desk preference
  (`queue_sort`, with `ticket_order`), so every view, device and window
  follows it; a refused save puts back the last sort known to be saved,
  with the server's sentence in an error toast. Each window saves one
  change at a time, and the agent's other desk windows in the browser
  (any desk page: DeskShell listens) take a saved change only when it is
  newer than what they have. The server reads the preference for the
  first paint, so the list never re-sorts as it loads; a change of sort
  keeps the rows on screen until the reordered ones arrive (focus, place
  and bulk selection stay). An explicit
  `?sort=` in the address (a shared link) wins for that list, stays in its
  links while tickets open beside it, and is never saved; a view or team
  picked in the rail drops it, and picking a sort there replaces it. The
  agent's own sort is never written into the address. **A view whose
  definition fixes its order shows the control off, never hidden**: in
  Parked (and any list of parked tickets: a filtered list or saved view
  that starts from Parked, Reports' **Parked now**, `status_group=parked`) it is
  a disabled trigger reading **Soonest to wake**, no chevron, inside a
  `Tooltip` ("Parked tickets are always listed soonest to wake first."),
  whose wrapper takes the tab stop. Saved views store no sort, so they
  follow the agent's; while a saved view's filters load, the trigger is
  shown disabled (no pick before the list is known). Settings → Notifications has the same choice as a
  `Segmented` card, **The ticket list**, with a `ghost` `sm`
  **Reset to default** (`RotateCcw`) once the agent has chosen.
- **The queue comes in groups** (1.27.0, `queue/groups`,
  `lib/helpdesk/queue-groups`), in every list but a parked one: **Needs a
  reply** (`Reply`, accent; longest wait first), **Calendar events**
  (`CalendarDays`, violet; soonest first), **Everything else** (`List`,
  slate; the agent's sort). Each heading is an `h3` in its own `li` holding
  one full-width 44px button, plain text on the list's ground (no bar since
  1.28.0): icon, name, a solid count pill (`LiveCount`, the whole list's,
  not the page's) and, at the right, a `ChevronDown` that turns when it
  folds, with `aria-expanded`. An empty group has no heading, and a list
  with neither of the first two has none at all. A folded group's cards are
  not drawn, so `j` / `k`, the checkboxes and the bulk bar never reach
  them; the fold is kept per browser.
- **An empty view says what will appear in it** (1.20.27, `VIEW_EMPTY`):
  "Nothing in My open right now. Tickets assigned to you appear here.",
  never "New tickets appear here" on a view new tickets never reach.
- **A ticket in the queue is a card** (1.28.0, `queue/TicketList`;
  "queue row" elsewhere in this guide means it): one link, `rounded-xl
  border border-slate-200 bg-surface shadow-xs`, 10px apart on
  `.desk-queue-ground` (`slate-50`; none over a desk picture). Each line
  says one kind of thing, in this order:
  1. the checkbox, the number, **High** or **Urgent** as ink (every other
     priority `sr-only`), the status chip **only when it isn't Open**, and
     at the right **one time**, never two (`cardTime`, "One time" below);
  2. the subject, `text-base font-semibold`, up to two lines;
  3. the requester, then their chips (VIP, Automated, Outside customer,
     incident, Task) and, only when the ticket came in on **another help
     address than the default one**, that address's name; at the right who
     has it: a `2xs` `UserAvatar` with "Assigned to Jo Reyes" as its
     `data-tt` and `sr-only`, or "Unassigned" in words. My open and
     Unassigned leave it out. **A face on a card is always an agent**;
     a requester never has one;
  4. what the group adds: the event in violet ("10:00 · Boardroom", "Ready
     by 08:30" at the right; with the day when the card's time isn't the
     day; "Was …" once it is past; "Canceled · was …" in `ink-warn`), a
     parked ticket's "Wakes …" or a stopped clock's reason in slate ("Paused for Christmas Day…"; never
     the everyday "Outside office hours", which every card would carry
     each evening and the ticket itself shows), and
     the newest reply without its signature (`line-clamp-2`, `rounded-lg
     bg-compass-50`; `lib/helpdesk/reply-preview`);
  5. while an agent replies, the bar at its foot (§Helpdesk: the reply
     lock).
  The open ticket has the accent edge (`border-compass-600 ring-1
  ring-compass-600`) and `aria-current="page"`; a ticked one the edge and
  `bg-compass-50`.
- **Steps on a request's card** (1.41.0, `queue/CardSteps`,
  `lib/helpdesk/queue-cards`): a request and its open steps are one card,
  never one card each. Above the card's foot, how far it is: a 6px
  `rounded-full` bar (`bg-compass-600` on `bg-slate-100`) and "3 of 16" in
  `tabular-nums` (`StepsProgress`; "steps done" is `sr-only`). Under it, past
  a hairline, one full-width button, 40px and 44px for a finger: a
  `ChevronDown` that turns, "3 steps for IT", or "4 open steps" when
    they are several teams' (`stepsTitle`), and while folded a `Late` chip and up to three faces.
  - **It unfolds into 44px rows**: a 20px circle to tick for a step that is a
    line in the request (`role="checkbox"`, `data-tt="Mark done"`), or a
    `Ticket` icon for one with a ticket of its own; the name over
    "#1003-4 · its team" (the team only when the card holds more than one's);
    the day it is due (`Today`, else the day; red only when late); who has
    it. The whole row is a link: to the step's ticket, or the request's Steps
    tab. A tick counts at once and its toast has **Undo**; a step that wants
    something first opens instead, with the sentence in an error toast.
  - **It starts unfolded when the list holds the card for a step** and not for
    the request itself; otherwise folded. What the person chose is kept per
    card in the browser. Steps left out of this list are one line, "2 more
    open steps not in this list".
  - **Someone who works a step but not its request** gets the same card with
    their own steps, no checkbox and no properties of the request; it opens
    the read-only page of the request.
  - A card counts once. **Steps as their own cards** (the last item of the
    queue's Sort menu, and a `Toggle` in the card The ticket list) turns folding off for
    that person.
- **A ticket's number is written one way** (1.41.0,
  `lib/helpdesk/ticket-ref`): `ticketRef(t)` is "#1003", and "#1003-4" for
  step 4 of request 1003. Never write `#${number}` for something that can be
  a step; where only a number is at hand (a toast, a tab) `refOf(number)`
  remembers it. Addresses, keys, exports' ids and API paths keep `number`,
  with `ref` beside it. Boxes that take a number take "1003-4", "#1003-4" and
  the step's old number (`ticketNumberFor`).
- **One time, and color only when someone has to act.** "Waiting 52m" on a
  reply (`ink-warn` from an hour; a missed deadline adds an `error` chip
  "Overdue"), else a close or missed due, else the event's day (violet, with
  `CalendarDays`), else the due. In words: "Overdue 14d", "Due in 9d", "Due
  tomorrow" (`dueWords`). Ink, never a chip (`dueInk`): missed `text-red-600
  font-semibold`, close `ink-warn`, everything else `text-slate-500`; on
  track is not green. The color is that of the clock the words name
  (`due_state`), never the ticket's whole record (`sla_state`, which a late
  first reply keeps "breached" for good). The ticket's side panel, which
  shows each clock on its own, keeps `slaInk`.
- **Status chips** are a closed set: New `info`, Open `accent`, Waiting on
  requester `warn` ("Waiting" in the list's narrow column), On hold
  `neutral`, Solved `ok`, Closed `neutral`, and the derived **In
  workflow** `accent` while a request's run is going, or **Stopped** `warn`
  while it waits for the team to retry, skip or cancel a step that can't be
  done (1.40.0). On the ticket the
  status is changed through a **status pill menu** (a `PickMenu`
  trigger tinted with the status tone, with a `ChevronDown`, §Status
  chips "A choice is a pill menu button"), never a `<select>`; Solve is
  the primary action beside it, a split button since 1.29.8.
- **After solving** (1.29.8, `ticket/after-solve`): the chevron beside Solve
  is a `PickMenu`, "Stay on the ticket" (the default), "Open the next ticket"
  or "Go back to the list". It is a choice, not an action: picking one solves
  nothing, it is kept on the account (`after_solve`), and it holds for Solve,
  `e`, the status menu and Send and set Solved. Claude's Apply never moves
  the agent. Undo from the next ticket goes back to the one that was solved.
- **Previous and Next** (1.29.8) are two quiet `md` icon buttons
  (`ChevronUp`, `ChevronDown`) left of the status, and the small line reads
  "#4127 · 2 of 14". They walk the list the ticket was opened from, in its
  order, and are links (a middle click opens a tab); at an end the arrow stays,
  disabled. A ticket that has left the list (solved, answered) keeps its place
  without the count. A ticket opened from a link that isn't in the list has
  neither.
- **Keyboard.** `[` / `]` the previous and next ticket (1.29.8). `j` / `k` move real focus through the list, `Enter` opens
  the focused row, `r` reply, `n` internal note, `e` solve, `a` assign to
  me, `/` the search, `Shift+O` pop the reply out (1.20.18; while it is out,
  `r`, `n` and `Shift+O` bring its window forward). Every key goes through `useDeskKeys`
  (`blockBareKey` plus the account's single-key preference); the empty
  pane lists them only while single-key shortcuts are on.
- **The conversation**: a requester's or agent's message is a card (an
  agent's public reply carries a `border-l-2 border-l-compass-500` edge);
  an **internal note** is the amber card (`border-amber-200 bg-amber-50`,
  `dark:border-amber-500/30 dark:bg-amber-500/10`, ink `amber-950` /
  `dark:amber-100`) with a `warn` `sm` chip "Internal note" and `Lock`;
  a system event is one `text-xs text-slate-500` line with `RotateCw`. A
  newbie's held reply carries J's `ReviewStateChip`. Bodies are
  `MarkdownView` at `text-sm`, `headingOffset={2}`. Files are a list under
  their message (below, "Files under a message"); never thumbnails.
- **A reply's email** (1.20.32, `MailStateLine`; 1.25.0: every agent
  reply, since every email goes through the outbox): an agent's public
  reply is accepted at once and its email sent moments later, so where
  that copy stands is one line under the message's meta, indented with the
  body (`pl-9`), never a card: a 14px lucide icon and one `text-xs`
  sentence naming who it was for and what happened, from a closed set:
  sending ("Sending to casey@… by SMTP…", `Clock`), waiting after two
  minutes (`Clock`, why), held ("Waiting to send to …: Microsoft 365
  refused … It goes out once that is fixed.", `CirclePause` `ink-warn`),
  **sent** ("Sent to casey@… through Microsoft 365 as the help mailbox ·
  2 min ago", `MailCheck` `text-slate-400`, with a note under it when the
  route changed), failed (`TriangleAlert` `text-red-600`, "Not sent to
  casey@…: …"), may not have reached (`CircleHelp` `ink-warn`) and
  discarded (`Ban`). Where the email can be sent again: on a failed or
  uncertain copy a `secondary` `sm` **Send again** (`RotateCw`; an
  uncertain one asks first: it may arrive twice); on a sent copy only a
  quiet icon button (`iconButtonClass("quiet", "sm")`, `RotateCw`,
  `data-tt` "Send again", the whole sentence as `aria-label`) that always
  asks first, since it arrives twice. After it, the line reads "Queued to
  send again to …" (`role="status"`). Agents only; `print:hidden`; the
  requester never sees it.
  A sent copy that came back (bounce handling) reads, in place of "Sent
  to …": **bounced** ("Bounced: The address doesn't exist. (cara@…) · 2
  min ago", lucide `MailX`, `text-red-600`, `role="alert"`, with the
  `secondary` `sm` **Send again** of a failed copy, which asks first and
  says it goes to the same address) or **delayed** ("Delayed: Delivery is
  delayed; the mail server is still trying. (cara@…)", lucide `MailClock`,
  `ink-warn`, not an alert, with the quiet icon **Send again** of a sent
  copy). The mail server's own line is folded under it ("Sent, and it
  came back" above: a closed `<details>`, text only).
- **Replies that wait for Microsoft 365** (1.25.0, `MailHoldBanner`):
  when the desk's own Microsoft 365 connection refuses replies (its
  sign-in, an expired secret, a 403 for a mailbox, the connection
  removed), they are held, never sent another way, and the desk says so
  twice. Under the top bar, for every agent, a `notice-error` strip like
  the workspace-address strip (`border-b px-4 py-2`, `role="alert"`,
  `aria-label` "Replies are waiting", `TriangleAlert`): the bold "Replies
  are waiting:", Microsoft's reason in plain words, how many are held and
  that nothing went another way; then **Fix** (a `secondary` `sm` `Link`
  with `Wrench` to Desk settings → Email → Microsoft 365, only for whoever
  may open it) and **Retry all** (`secondary` `sm`, `RotateCw`, `data-tt`
  "Each waiting reply is sent once"). Never dismissible: it is the desk's
  state and goes by itself (read again every minute). Above a ticket's
  conversation that has a held reply, the same `notice-error` as a
  `rounded-lg border px-3 py-2 mb-3` card naming this ticket's replies,
  with the same two actions.
- **Activity lines** (1.20.28, `lib/helpdesk/conversation-shared`): what
  happened to a ticket, as opposed to what someone wrote, is one line, never
  a card: `flex items-start gap-2 px-1 text-xs text-slate-500`, a
  `h-3.5 w-3.5 text-slate-400` lucide icon at `mt-0.5`, then "who what ·
  time" (`RelativeTime`; "· from #1051" after a merge). The status line and
  the CC lines (`UserPlus` / `UserMinus`) are system lines; a field change
  (owner `UserRoundCheck` / `UserRoundX`, team `Users`, priority `Flag`,
  category `FolderTree`, a custom field `SlidersHorizontal`, the requester
  `UserRoundPen` (1.20.33, "changed the requester from A to B"), a rename
  `PencilLine`, the event and its setup `CalendarCheck`, the language
  `Languages`, solve details
  `ClipboardCheck`, anything else `History`) is an internal line marked
  `hd_messages.event = 'change'` by its writer (`updateTicket`, the
  language and the event's own lines), so it stays agents-only.
  The actor is `font-medium text-slate-700`; an **automation's** line carries
  `Bot` and its rule's name in `font-semibold text-slate-700` without the
  "Automation: " prefix (an `sr-only` "Automation" says what it is). The
  change's text is the server's own Markdown shown as plain text (the
  `mdInline` escapes undone, never parsed). The icon is picked from the verb
  after the name; what the line *is* comes from its marker, never its words.
  Checklist lines (`ListChecks`: a tick, a checklist or an item added or
  removed) and the assignment's own ("Assigned to Ali in turn", "No one
  available; waiting in the queue") are activity lines since 1.40.0. What no
  person did has no actor in bold: the sentence says what did ("The request
  type New starter added the checklist …"). So is what a rule couldn't do
  ("**Payroll** couldn't assign it to Jon: they aren't in Payroll"), written
  once per ticket and reason.
  **A run of ticks** (1.40.0, `foldTicks`, `TickRunLine`): two or more ticks
  by one person with nothing between them are one line, "**Sara** ticked 12
  items in New starter · 2h ago", a button (`aria-expanded`) with a
  `ChevronRight` that turns. Open, the items are an indented `border-l` list,
  each with its own time; print shows them all. Any other line, message or
  person ends the run. Fold a run only where each entry is small and alike.
  A note a person or an automation wrote (an automation's "Add an internal
  note") stays a note card; an automation's note is the compact card (`p-3`,
  `Bot` in the amber avatar, the rule's name).
  A line a rule wrote ends with **Why?** (`WhyLine`, 1.44.0; `link`,
  `aria-expanded`, not printed): a bordered `bg-slate-50` box under the line
  says which rule ran, when it runs, what held on this ticket, what it did
  and what it couldn't, in that day's words. The rule's name is a link only
  for someone who may open it. The words are asked for when it is opened.
- **Order and fold** (1.20.28, `ticket/ticket-order`): the ticket pane shows
  the conversation **newest first with the reply box on top** by default.
  Shown: the newest requester message and the newest agent reply, and
  everything newer than the older of the two (`messageSide`: the requester's
  own messages, by account or from their address; the desk's are a system
  send such as an automation's acknowledgment, a team member's or one
  written in the desk; a CC's or a merged-in requester's anchor nothing);
  older history folds behind one
  full-width control, a hairline either side of "**Show N earlier
  messages**" (`ChevronDown`, `text-xs font-medium text-compass-700`; N
  counts messages, never lines). It opens everything, focus moving to the
  first message it revealed, and the fold is decided once as the ticket
  opens, as the set of messages it hides: anything else stays in view
  (a message arriving later, a newbie's reply approved later, one merged
  in).
  **Order** sits at the column's top right, the queue Sort's quiet trigger
  (`ArrowDownUp`, "Order: Newest first", `ChevronDown`) on a `PickMenu`
  (Newest first, "Reply box on top" | Oldest first, "Reply box at the
  bottom"); the choice is the agent's desk preference (`ticket_order`, with
  the notification preferences), so it follows them across devices. Oldest
  first is the pre-1.20.28 layout, nothing folded. The reply area is one
  element in one place in the page (newest first's), moved to the end for
  oldest first with `order-last`: switching never remounts the composer. A new message never moves
  what the agent is reading: scrolled into the list, the list keeps its place
  (`KeepPlace`); with its top in view, the message simply appears there.
  Each message row is `id="message-{id}"` and a link to a folded one opens
  the fold. On paper the conversation is whole and oldest first
  (`print:flex-col-reverse`, folded rows `hidden print:block`), and the
  reply area and Order are `print:hidden`. The pop-out, the recycle bin, a
  request's view, Get help and the portal keep oldest first.
- **Files under a message** (1.20.28): a `rounded-lg border
  border-slate-200 bg-surface` list as wide as the email above it: under
  a formatted email (which spans the card) it spans the card too
  (`print:ml-9`, where the email prints as text); under a text message
  it is `sm:ml-9`, indented with the text (full width on a phone).
  `break-inside-avoid`. Its head row is `bg-slate-50 text-xs
  text-slate-500` with `Paperclip`: "4 attachments · 2.1 MB"
  (`tabular-nums`). Each file is a row, `grid-cols-[1.75rem_minmax(0,1fr)
  _auto_auto]`: a 28px **type square** (`rounded-md`, a 9px bold white label
  on a fixed hue in both themes: PDF `bg-red-600`, DOC `bg-blue-600`, XLS
  `bg-emerald-600`, PPT `bg-orange-600`, EML `bg-violet-600`, IMG
  `bg-sky-600`, the rest `bg-slate-500`; `fileKind()` picks it from the
  name, then the type), the name (`truncate font-medium`; past 36
  characters its `data-tt` holds the whole name), the size (`text-xs
  tabular-nums text-slate-500`) and **Download** (a `text-compass-700`
  text link with `download`, `aria-label` "Download {name}"). A picture's
  name opens it in a new tab; any other name downloads. The `ul` is
  `aria-label="Files"`. A picture the formatted email draws itself (its
  attachment is `inline` on the desk's ticket read: the stored HTML names it
  by cid, within the inline view's picture budget) is left out while that
  email shows formatted (its row `hidden print:grid`, so paper, where the
  email is text, lists it), and listed again when it shows as text. No
  "Download all".
- **View original** (1.20.8, `ticket/OriginalEmail`): a message whose email
  had an HTML part carries one quiet icon button at the right of its
  header row (`MailOpen`, `iconButtonClass("quiet", "sm")`, `data-tt` and
  `aria-label` "View original"), in the ticket pane only. It opens a
  `Modal` (`max-w-4xl`), never an in-place expander: an email is laid out
  for its own width and colors, and the thread stays as it was. The email
  is a sandboxed `<iframe>` (no `allow-scripts`, no `allow-same-origin`)
  on a **white paper surface in both themes**: literal `bg-white` with a
  `border-slate-200` edge (`dark:border-white/15`, as the inline email's), like an email preview; the sender's email is
  never inverted or restyled for dark mode. Above it, one neutral bar
  (`bg-slate-50`, `ImageOff`) "Remote images are hidden." with a
  `secondary` `sm` **Show images**, for that message only and never
  remembered; a truncated email adds a `notice-warn` line. The footer says
  replies are still plain text and offers **Back to the conversation**
  beside the close button. Since 1.20.11 the control is **Open in a
  window** (`AppWindow`, below); the print page never shows the email, and
  Get help and the portal only the reader's own.
- **Email shows as sent** (1.20.11, `ticket/InlineEmail`): in the ticket
  pane, a message whose email had an HTML part shows that email in place of
  its text body, with no click. Its header row carries two quiet `sm` icon
  buttons at the right, each with `data-tt` and `aria-label`: the switch
  (`Type` "Plain text" while formatted, `MailOpen` "Formatted" while plain;
  "Shown as text" in the tooltip when the email could not be drawn) and
  **Open in a window** (`AppWindow`, the dialog above, where Print is). Two
  quiet icons rather than a menu: the card has no menu, and Print stays two
  clicks away. The last switch is the agent's default (Settings →
  Notifications, **Emails in the conversation**, a `Segmented` Formatted |
  Plain text); a message on screen keeps its own state. The email is a
  borderless frame on a sheet of paper **edge to edge within the card's
  padding** (not indented under the avatar like a text body), sized to the
  email (no scrollbar inside; past 2,400 px a white fade and a `text-xs`
  **Show the rest** with `ChevronsDown`; never past 20,000 px, and an email
  whose height follows its frame's is frozen and scrolls inside). Paper:
  literal `bg-white` in both themes, `rounded-lg border p-3` with a
  **constant hairline edge** (`border-slate-200`, dark `border-white/15`;
  `border-amber-200` on an internal note's amber card). The edge is a
  safety line, not decoration: the email draws whatever it likes inside it,
  so it must never be able to pass a fake chip, note or badge off as the
  desk's (1.20.11 security review). Nothing of the desk's fonts or
  colors reaches the email. The reply's quoted history folds under a slate
  pill **Show quoted text** / **Hide quoted text** drawn inside the email
  (it works without script). Remote pictures: one `text-xs text-slate-500`
  line above the email, `ImageOff`, "Remote images are hidden · **Show
  images**" (a text button in `text-compass-700`), only when the email has
  some, for that message, never remembered. While an email loads, and
  whenever it can't be shown, the text body is what the card shows: never a
  spinner or an error box. Text everywhere else: requesters, the print page,
  Claude, the API.
- **Print the original** (1.20.9, `lib/helpdesk/email-html-print`): a
  quiet `Printer` icon link left of the dialog's close button (`data-tt`
  and `aria-label` "Print this email"), shown once the original has
  loaded. It opens `?print=1` (plus `images=1` after Show images) in a new
  tab (`target="_blank" rel="noopener noreferrer"`). That page is not a
  desk page and has no app CSS: a dark bar on screen saying to press
  Ctrl+P (hidden on paper), then a white sheet with a text-only header
  (`#number subject`, then From / CCs on the ticket / Received rows and
  "Printed by {name} on {date}.", black ink, a black rule under it) and
  the email in its own shadow root. Page numbers and "Ticket #n ·
  Original email" are `@page` margin boxes. No automatic print dialog:
  the page runs no script.
- **The composer** (on top of the conversation newest first, under it
  oldest first, "Order and fold" above): a `Segmented size="sm"` (Reply to {first name} |
  Internal note | Log contact), never hand-rolled tabs; the box turns amber in note
  mode. Macro (`Zap`) and Article (`BookOpen`) are `secondary` `sm`
  buttons opening `Popover` comboboxes; `/` in an empty box opens the
  macros and `[[` the articles; the placeholder is only "Write a reply…" /
  "Write a note for the team…", and while the box is empty one `text-xs
  text-slate-500` line under it shows the keys as keycaps (`cmd-kbd`):
  "Type / for a macro, ; for a canned response, [[ for an article."
  (1.20.27; the canned responses tab shows `;` the same way). The box is
  `text-base sm:text-sm` (§Forms, 16px on a phone). Files follow
  §Attaching files, dropped or pasted anywhere on the box; attaching takes
  the reply lock, as typing does. **Send** is a split button: the primary and a
  chevron opening "Send and set Waiting on requester / On hold / Solved".
  A newbie's button reads **Send for review**. Drafts are kept per ticket
  and message type and are simply there when the ticket is opened again
  (`desk/popout/reply-popout`, plain text two windows share; storage and
  the 30 days are §Kept drafts'). The files added and the macro picked stay
  with them for a day (1.29.8); a file still uploading as the agent leaves is
  named in a notice.
- **The reply box stays where it is** (1.39.3). Nothing that comes and goes by
  itself is put above it in view: a reply on its way out (`PendingSends`)
  waits where it will land, under the box newest first and above it oldest
  first, where `KeepBox` moves the scroll by what changed above.
- **The composer's tools** (1.29.8, `FormatBar`): one quiet row on top of the
  box, Bold (Ctrl or ⌘ B), Italic (I), List, Link and Attach files, icon
  buttons with names, and **Preview** as a text button at the right end. They
  write the Markdown the box already took, and the same four come through in
  the email (`lib/helpdesk/reply-format`); nothing else does, so no more
  buttons go into the row. Preview is a dialog with the reply as the portal
  shows it and the email under it, made by the same code as the send
  (`POST …/reply-preview`); it sends nothing.
- **Log contact** (1.30.0, `LogContact`): the reply box's third tab, in the
  ticket only, never the pop-out. Over the box: "How did you reach Dana?" as a
  wrapping `Segmented size="sm"` (Called, Left voicemail, In person, Chat or
  text, My own email), then When as a `Select` that ends in "Another time…".
  Under it only its own buttons, the main one last: Log and solve, Log and
  wait on Dana, **Log it**; a voicemail has no Log it, because it always waits
  on them, and says when it comes back. A missing note is an inline
  `role="alert"` line, never a disabled button. In the conversation it is the
  amber note card with the way's icon for an avatar, "Called Dana" first, then
  who and when, and the chip "Agents only". While it is the ticket's latest
  answer an `accent` chip under the subject says so ("Answered by phone").
- **On hold until…** (1.29.8, `HoldMenu`): a `secondary` `sm` button with
  `CalendarClock` left of Send. A `Popover` dialog says what will happen, then
  Tomorrow, Monday and In a week, each with its day and time (moved past days
  the team is shut, in the agent's zone), then "Or a date" with Set. With text
  in the box it sends the reply too. The ticket's header says "On hold until
  Tue 3 Mar, 09:00" in the Parked chip's place, with **Reopen now** and
  **Change the day**.
- **The reply pop-out** (1.20.18, `desk/popout`): the composer's header
  row ends with **Pop out**, a quiet `sm` icon button
  (`SquareArrowOutUpRight`, `aria-label` "Pop out the reply", `data-tt`
  "Pop out (Shift+O)", `aria-keyshortcuts`), hidden under `sm` (a new
  window means nothing on a phone). It opens `/desk/tickets/[n]/reply`
  with `window.open` **inside the click or key handler** (popup blockers
  allow nothing else), one named window per ticket, 720 × 780 like a mail
  compose window; a blocked window is a plain error toast and the composer
  stays. The page is a desk page in the `(desk)` group (same sign-in,
  license and Duo gates); `DeskShell` sees the path and draws **no top bar
  or rail**, only the providers. Inside: a compact header (`#n · team ·
  requester`, the subject as `h2 text-base`, the status chip `sm`, the
  presence line, the CC row, "Answering from" when there is a choice), a
  "Latest 3 of n messages" toggle (`ChevronDown`, `aria-expanded`) over the
  conversation's own cards, the Claude draft card, and **the same
  `Composer`**, so every composer rule above holds there. The pane, while
  the reply is out, shows one quiet line in its place: `AppWindow` +
  "Replying in another window · **Show window** · **Bring back**" (link
  buttons), never a second box to send from. Refusals in the window are
  the pane's own `EmptyState` copy with **Close this window**. The
  hand-off is same-origin only (the composer's `localStorage` draft for
  the text, a shape-checked record for type, files and macro, a
  `BroadcastChannel` for events); nothing goes in the URL and the window
  drops `window.opener` as it loads. Sent there, the window closes and the
  desk window says "Reply sent on #n."
  **Never two senders** (1.20.18 security review): while the window is
  sending, uploading or asking a solve question it refuses Bring back and
  the pane's line reads "Still sending in the other window" (no Bring
  back); a window with a recent heartbeat that doesn't answer is never
  taken over silently: the line asks "The other window isn't answering.
  Take the reply back here?" (`CircleAlert` in `ink-warn`, **Take it
  back** · **Keep waiting**). A window whose reply was taken back shows the
  refusal "This reply was taken back in the desk" (`Undo2`) and no
  composer; one closed mid-send makes the pane check the ticket first
  ("Checking whether the reply was sent…" with a `Spinner`, then "This
  reply was sent." instead of the text). Desk drafts and hand-offs are
  keyed by the agent and cleared at sign-out; desk pages send
  `Cross-Origin-Opener-Policy: same-origin`.
- **The side column**: a major incident's cards, the people on the ticket
  and its linked assets, then **Properties** (rows of label and a
  picker-menu value button) and **Due** (eyebrow, first reply and resolve
  as ink, a `role="img"` bar of the resolution time used), then custom
  fields, then the rest (the alert, the request a task belongs to, the
  event, checklists, time, related tickets, the solve answers, the
  assignment history, the workflow's progress and task tickets on a
  request, the request's answers, and **From your docs** (`Sparkles`
  eyebrow; Insert writes a Markdown link into the reply)). Properties and
  Due are never below the fold behind the event, checklists and time
  (1.20.27: they started at y≈880 on a 900px screen).
- **The ticket header** (1.20.27): the subject block is `min-w-0 flex-1
  basis-[min(100%,22rem)]` and the actions (status pill, Follow, Solve,
  More) are `flex min-w-0 max-w-full flex-wrap`, so on a desk pane they
  keep a row beside the subject and on a phone they wrap under it: Solve
  and More are never off-screen. "opened 10d ago" does not break
  (`whitespace-nowrap`). **In workflow** is a chip with the subject's
  other chips (VIP, Automated), not beside the status pill as a second
  status.
- **The top bar on a phone** (1.20.27): under `sm` the search is an icon
  button at the end of its slot that opens the box over the whole bar,
  with a Close button; `/` opens it. The box is 16px text (§Forms). The
  shell pads itself with the safe-area insets (`env(safe-area-inset-*)`),
  since the installed desk is `viewportFit: cover`.
- **A list pane alone on a phone has no right border** (`lg:border-r`, the
  queue's list and the workflows rail).
- **The workflow builder** (`/desk/workflows/[slug]`): the workflows rail
  beside one `max-w-5xl` column: the header, then one card with what starts
  the workflow, a toolbar and the steps as an outline (§Helpdesk: the
  workflow outline, 1.42.0). Save draft appears only while dirty
  (`useUnsavedChanges`, the leave guard); **Publish changes** asks first and
  says that running requests keep their version.
- **Settings** (`/desk/settings/*`): a desk settings rail beside the page
  (§Helpdesk: desk settings for its groups, search and tabs), which is a
  `PageContainer` with its own `PageHeader`. Pages follow §Settings pages:
  one primary create action top-right ("New team", "New macro", "New
  rule", "New request type"), lists in `padding="none"` cards with icon
  row actions, editors in a `Modal` or the two-pane recipe (Request
  types), one `SaveRow` per page.
- **Page titles inside panes.** The queue and the ticket pane carry an
  `sr-only` `PageHeader` (the visible headings are the list's `h2` and the
  ticket subject's `h2 text-xl`), so the page still has its one h1 and
  every desk page title goes through `PageHeader`.
- **Desk roles** (agent J, `components/helpdesk/desk/roles`). A person's
  desk role (Newbie, Agent, Team lead, Manager, Admin) is one
  `RoleChip`: the role's lucide icon (`Sprout`, `Headset`, `Flag`,
  `BriefcaseBusiness`, `ShieldCheck`) in its tone (Newbie `info`, Agent
  `neutral`, the rest `accent`); a role that comes from the workspace role
  shows `Lock` and "(from workspace role)" with a focusable `data-tt`
  saying where to change it. The top bar's user menu shows it beside the
  name (`sm`). A newbie's held reply carries `ReviewStateChip`: **Waiting
  for review** (`warn`, `Hourglass`) or **Returned** (`neutral`, `Undo2`)
  with the reviewer's note under it; approved and unreviewed replies show
  nothing. Reviewers reach the held replies from the queue's **Reviews**
  row (with its count) at `/desk/reviews`.
- **The capability matrix** (Settings → Roles, `RolesMatrix`): the five
  roles are columns, the capabilities grouped rows of checkboxes under
  their section's eyebrow row (Tickets, Replies, Macros, Reports, People
  and teams, Configuration), in a `Table scroll` with an `sr-only`
  caption. The Admin column is locked on. A cell the rules forbid (Managers
  only, a capability the editor does not hold, a role at or above the
  editor's) is a disabled checkbox inside a focusable wrapper (`tabIndex=
  {0}`, `role="note"`) that carries the reason as `data-tt` with
  `data-tt-wrap`, because a disabled control takes neither hover nor
  focus. Reply to the requester and Reply after review are one choice per
  role: ticking one clears the other. One `SaveRow` and **Reset to
  defaults**; the server checks the same rules.
- **An `sr-only` label inside a table header cell needs the cell to be
  `relative`.** `sr-only` is `position: absolute`; without a positioned
  `th` its containing block is outside the table's scroll box, so the
  label escapes it and widens a phone page into a sideways scroll (J's
  lesson from the matrix at 390px).

## Helpdesk: CCs and followers

People copied on a request and agents following a ticket (1.19.1, mock-up
#3). Shared pieces live in `components/helpdesk/ccs/AddPeople.tsx`; the desk
rows in `desk/ticket/TicketPeople.tsx`; Get help's card in
`help/RequestPeopleCard.tsx`.

- **A CC is a neutral chip** (`chipClass("neutral")`): the name, an outside
  address marked with `Mail` (plus an `sr-only` "outside the workspace"),
  and, for whoever may remove it, a 20px round quiet `X` button with
  `aria-label` "Remove {name} from CC" and `data-tt="Remove"`. Agents see
  every address as the chip's `data-tt`; requesters and CCs see outside
  addresses only.
- **The desk rows** sit under the ticket subject: `Users` "CC" eyebrow-ink
  label (`text-xs text-slate-500`), the chips, then **+ Add** (an inline
  `text-compass-700` chip-height button, `print:hidden`); beside it `Eye`
  "Following" with neutral chips, the viewer first as **You**. Each row is a
  `role="group"` named CC / Following. No rows render until the people load.
- **Follow / Unfollow** is a `secondary` button in the ticket header beside
  Solve (`Eye` / `EyeOff`), with a `data-tt` saying what following does.
  The label changes; it carries no `aria-pressed`.
- **Add people** is one panel: an `EntityPicker` over the directory's
  active accounts (disabled, "Loading people…", until they arrive) and,
  only while outside senders are on, an email box with its own visible
  label and an inline `text-xs text-red-600` error; otherwise one muted
  line says outside addresses need outside senders. The desk's **+ Add**
  opens it in a `Popover` (`role="dialog"`, "Add people") hung from
  whichever edge keeps it on screen. In Get help and the new-request form
  the trigger is a bordered `sm` button "+ Add people" (`aria-expanded`,
  `aria-controls`) and the panel opens **inline** beneath it, full width
  (`basis-full`), closing on Escape, so a phone never floats a panel
  beside a narrow column.
- **Get help's "People on this request"** is a side-column card under
  "Who's helping you": `Users` eyebrow, the requester as an `accent` chip
  ("You · requester"), the CCs, one muted sentence on what CCs see, then
  **Add people** (requester) or **Leave** (a CC, `ghost` `sm` with
  `LogOut`, confirmed in a dialog).
- **The composer's public tab** reads "Reply to Daniel + 2 CC"
  (`replyLabel()` in `lib/helpdesk/ccs-shared`).
- **Desk notification settings** gain a **Following** card (`Eye`) with one
  `Toggle`, "Follow tickets I reply to"; the matrix row is "Tickets I
  follow".

## Helpdesk: presence and collision warnings

Who else has a ticket open, and the warning before a reply that crossed
someone else's (1.19.1, mock-ups #3 and #5). Components live in
`components/helpdesk/desk/presence`; the rules in `lib/helpdesk/presence`.

- **The presence line** (`TicketPresence`) sits under the ticket subject,
  before the VIP and CC rows: up to three overlapping 28px initials avatars
  (`bg-compass-100 text-compass-700`, `-space-x-1.5`) with the **emerald
  presence ring** (`ring-2 ring-emerald-500 ring-offset-2
  ring-offset-surface`), then "**Sam Lee** is viewing" in `text-xs
  text-slate-600` with the name `font-semibold`. Several people read "Sam
  and Ana" or "Sam and 2 others ... are viewing"; anyone replying makes it
  "is replying" plus three 6px `bg-compass-500` **typing dots**
  (`motion-safe:animate-bounce`, staggered, `aria-hidden`). The avatars'
  `data-tt` lists everyone and their state. The line is a polite
  `role="status"` that renders nothing while nobody else is there, so the
  header does not jump. Presence is never shown to requesters.
- **Heartbeat, not a socket.** The desk POSTs every 10 s while the tab is
  visible (paused while hidden); a row unseen for 30 s counts as gone.
  Typing in the composer flips the state to replying at once and back
  after 20 s without a keystroke.
- **The collision dialog** (`CollisionDialog`) is a `Modal` (`max-w-lg`):
  the title is what happened, with `CircleAlert` in `text-amber-600`
  ("Sam Lee replied while you were typing", "... added a note ..."); the
  message(s) that landed as `rounded-lg` boxes (`bg-slate-50`, or the
  internal-note amber with its `warn` chip), initials, name and relative
  time, the body clamped to six lines; one sentence on why it matters
  ("Your reply hasn't been sent. Read Sam's first so Daniel doesn't get two
  different answers."); then **Keep editing** (secondary, focused first),
  **Discard mine** (secondary) and **Send anyway** (primary; "Add anyway"
  for a note). Keep editing marks those messages seen, so Send does not
  warn about them twice. The conversation reloads behind the dialog.

## Helpdesk: the reply lock

One agent at a time writes a ticket's public reply (1.20.20; components in
`components/helpdesk/desk/reply-lock`, rules in `lib/helpdesk/reply-lock`).

- **The holder's face is `ReplyLockAvatar`**: `UserAvatar` (their directory
  photo when there is one, else initials) with a 16px `bg-compass-600` pen
  badge (`PenLine`, `ring-2 ring-surface`) at its lower right. Its `data-tt`
  is "**Sam Lee · replying since 10:42**" (the workspace's zone and clock)
  and its `aria-label` says the same in words ("Sam Lee is replying, since
  10:42"); it is focusable (`tabIndex 0`, `role="img"`) so the tooltip shows
  on keyboard focus. Inside a link (a queue row) it takes `inLink`: hover
  tooltip only, nothing focusable; the card says "Sam Lee is replying"
  beside it.
- **Three places, three sizes.** The composer's bar: `sm` (32px). The ticket
  header's presence line: `xs` (28px) with the emerald presence ring, first
  in the line, and the holder counts as replying there. A queue card
  (1.28.0, `ReplyLockCardBar`): `xs` in a bar across the card's foot
  (`rounded-b-xl border-t border-compass-100 bg-compass-50`, accent ink),
  "**Sam Lee is replying**" (or "You are replying") and, at the right, "for
  4 min". The card's own reply box turns `slate-100` meanwhile and its
  assignee's face is left out, so the bar is the one thing that stands out.
- **Someone else's lock** shows above the Reply box as a neutral strip
  (`rounded-lg border border-slate-200 bg-slate-50 px-3 py-2`, `role=status`):
  the avatar, "**Sam Lee** is replying." and, in `text-slate-500`, "You can
  add an internal note meanwhile." The box is `readOnly` (its text stays
  selectable), and Macro, Canned response, Article, Attach and both halves of
  Send are disabled; the Internal note tab works as ever. Whoever may take
  it over gets **Take over** (secondary, `sm`, `UserRoundCheck`) at the
  strip's end, which asks first: a `Modal` (`max-w-md`), "Take over Sam
  Lee's reply?", one sentence on what happens to their text, **Cancel**
  (secondary, focused first) and **Take over** (primary).
- **The holder** sees a quiet line in the composer's header row
  (`LockKeyhole`, `text-xs text-slate-500`): "Others see you're replying."
  with a **Let go** link button.
- **Taken over**: the previous holder's strip turns `notice-warn`: the new
  holder's avatar, "Priya took over this reply. Your text is kept as a
  draft.", **Copy my text** (secondary, `sm`, `Copy`) and an icon-only
  Dismiss (`X`, `data-tt` and `aria-label` "Dismiss"). Their text stays in
  the read-only box and in their browser's draft.
- **In the reply pop-out** (1.20.18) the lock goes with the reply: the
  pop-out's composer shows the same strip, avatar, tooltip and Take
  over/Release when someone else holds it, and the holder's line when it
  is theirs. The pane shows its usual "Replying in another window" state
  meanwhile, never a second lock line.
- **Release** (secondary, `sm`) sits before Take over for the same people:
  it asks first (`confirmDialog`, "Release Sam Lee's reply?") and leaves
  nobody holding it.
- **Desk settings → Reply lock** (Tickets group): the on/off `Toggle` card
  (`#reply-lock`), the idle time `Select` card (`#reply-lock-idle`), and
  **Replies being written now** (`#reply-lock-now`): one bordered group per
  holder (name, then **Release all of Sam Lee's locks**, secondary `sm`),
  each ticket a row (`#1234 subject` link, "since … , last edit …" in
  `text-xs text-slate-500` with `RelativeTime`, **Release**); `SectionEmpty`
  "Nobody is writing a reply right now." when there are none. Both releases
  ask first.

## Helpdesk: start a workflow from the desk

An agent starts a request type's workflow without leaving the desk (1.20.21;
components in `components/helpdesk/desk/workflow-start`, rules in
`lib/helpdesk/workflow-start`, capability **Start a workflow**,
`workflows.start`).

- **Where.** "Start a workflow…" (`Workflow`) is an item of the ticket's …
  menu, after the major incident items and before Merge, in its own group.
  It is left out (not disabled) without the right and on a ticket that is
  solved, closed, merged, a workflow task or another child ticket. The right
  is the capability until an admin lists groups, then the list (1.41.0,
  below).
- **The dialog** is a `Modal` (`max-w-2xl`, scrolling inside past the
  viewport): the title with `Workflow`, a lede naming the requester ("For Sam
  Lee, on their behalf: …"), then, **before anything is chosen, what will
  happen**: a neutral strip (`role="note"`, `rounded-lg border
  border-slate-200 bg-slate-50 px-3 py-2.5`) with `Workflow` "On this ticket"
  or `TicketPlus` "On a new request" in `font-semibold` and one sentence
  (`startModeSentence`). The outcome is the server's, never the agent's
  choice, so it is a statement, not a radio group.
- **Then the request type** (a `Select` in a `Field`, help "Starts New
  starter (version 3, 4 steps) · IT.") and the type's own questions through
  Get help's **`FormFields`** (`help/RequestForm`): one layout and one set of
  checks (`answerErrors`, the API's `validateAnswers`) for Get help, this
  dialog and New ticket. Never re-implement a request form. A field filled
  from the directory says whose ("From Sam Lee's directory entry",
  `prefilledHelp`). The first missing answer takes focus on submit.
- **The primary follows the outcome**: "Start on this ticket" (`Workflow`)
  or "Open a request and start" (`TicketPlus`); Cancel beside it. No
  primary while there is nothing to start. No types: `SectionEmpty` saying
  when one shows, linked to Request types for those who manage them. A
  ticket that can't start one (closed, a task, or a requester with no
  account or portal sign-in, or who can't use Get help): its reason as a
  `notice-warn` line. A customer-portal requester's lede says "the customer
  portal" where an account's says "Get help".
- **After**: a toast ("New starter started on #1047.", or "Request #1052
  opened and New starter started." with **Open #1052**), the pane and the
  queue reload; the timeline carries the agent's internal note "Workflow
  started by Sam Lee: New starter (version 3)", on both tickets with a link
  to the other when a new request was opened (1.20.22: "… (version 3) ·
  suggested by Claude" when it was started from Claude's suggestion card,
  §Helpdesk: Claude in the desk). A refusal is the dialog's
  `FormError`; when the ticket changed meanwhile the strip is reloaded with
  the new outcome before anything is done.
- **New ticket** gains "Request type (optional)" under the requester (only
  with the capability, listing the types that requester could use). Choosing
  one shows its questions in a bordered group (`rounded-lg border
  border-slate-200 p-3`), makes the subject optional (its help shows the
  derived one), turns Team's and Priority's first option into "The request
  type's", and the primary into "Create and start" when it has a workflow.
  Closing the window keeps everything in it (1.29.0): opened again it says
  "This is the ticket you hadn't finished." with **Start over**, and only
  creating the ticket empties it. Files and the kept draft follow
  §Attaching files and §Kept drafts. **They don't have an account** (1.29.8,
  a `link` under the requester) swaps the picker for a bordered group, Their
  name, Email (optional) and Phone (optional), and back again. A phone number
  goes into an internal note. With no address the ticket says so over the
  reply box: nothing written there reaches them by email.
- **With no ticket first** (1.41.0, `workflow-start/DeskStart`,
  `DeskStartDialog`): one window for the whole desk, mounted by `DeskShell`
  and opened with `useDeskStart()` from a quiet `Workflow` icon button after
  New ticket, the Workflows page's header button, **W**, the search box
  ("start…", a hit of its own over Tickets) and CompassDocs' Ctrl K
  (`/desk?start=workflow`). Nothing shows for someone who may not. New
  ticket's width and manners (`max-w-xl`, closing keeps it, Start over), in
  this order: **the workflow**, a search box over a `listbox` (focus stays in
  the box; arrows and Enter pick) grouped by desk department with All
  departments last, each row an icon, the name and one truncated line; once
  picked it folds into a bordered row with "3 steps · goes to IT" and
  **Change**. Then **who it's for**, filled in with "(you)" and Change. Then
  the workflow's own questions (`FormFields`), or a Title and a Note when it
  has none. The primary is **Start**. Under the list, **Started by you**: the
  last five, because someone whose request went to another team has no queue
  to find it in. They land on the read-only request (`RequestView`, "You're
  seeing this because you started it"), everyone else on the ticket.
- **Who can start one** (`settings/WorkflowStarters`): Desk settings,
  Workflows holds the desk's list of groups and a row per workflow with its
  choice in words and **Change**; the builder repeats that line under Desk
  department. The choice is `RadioCards`: **Same as the desk**, **These
  groups**, **Desk Admins only**. Under any picker of groups that only works
  for people with another right, say who it does nothing for ("3 of the 12
  people in Payroll can't open the desk, so can't start one.") with the link
  that fixes it. A list whose groups were all deleted is a `notice-warn`, not
  an empty picker: it still counts.
- **The search box** shows six tickets and ends them with **See all N
  tickets** (1.29.8), the last option of the group: the same search as a
  filtered list, every status, newest change first.

## Helpdesk: saved views

Personal and team queue views (1.19.1, mock-up #1). Components live in
`components/helpdesk/desk/views`; the rules in `lib/helpdesk/saved-views`.

- **In the views column**, after the built-ins and Reviews and before
  Teams: a **My views** eyebrow with a quiet `Plus` icon button ("Save this
  list as a view"), then one **"{Team} views"** eyebrow per team that has
  any. Each row is a house rail link with `Bookmark` and its count
  (`tabular-nums`), `aria-current="page"` when open. Empty My views is a
  `SectionEmpty` with a "Save this list" action.
- **Row actions** on a view you may change: a `MoreMenu`
  over the count, shown on hover, on keyboard focus and while it is open
  (`opacity-0 group-hover:opacity-100 focus-within:opacity-100
  has-aria-expanded:opacity-100`; the count hides while it shows): Rename..., Edit filters...,
  Use the current list (when it differs), a separator, and Delete...
  (danger, confirmed). Folded into the list title's menu under `xl`, rows
  are plain menu items without actions.
- **The list header** gains a quiet `Filter` icon button before Sort
  (`iconButtonClass("quiet", "sm")`, `data-tt` "Filter", or "Edit view" on
  a saved view you may change; the 23rem header has no room for a label). It opens the **filter dialog**, a `Modal`
  with a two-column grid of labeled `Select`s and `TextInput`s (Start
  from, Contains, Status with "Not solved", Priority, Team, Owner, Tag,
  Created), report-only filters listed as "Also filtered by: ... Remove",
  and a live summary line. The primary says what happens: **Show list**,
  or **Save to view** beside a secondary Show list when editing a view.
- **A filtered list** shows the drill-down strip with "Filtered: {summary}"
  (Reports' keeps "Filtered from Reports") and a **Save view** link button
  (`BookmarkPlus`) before Clear.
- **Custom field conditions** (1.20.8, `views/CustomFieldConditions`): the
  Filter dialog's **Custom fields** block under its grid, in the dialog's
  label tier. One row per condition in a bordered `divide-y` list: the
  field's label (`text-sm font-medium`, "(archived)" after an archived one
  plus a muted line that the view still uses it) and a quiet `X` (`data-tt`
  "Remove", `aria-label` "Remove {label} from the filter"), then the
  condition: a pick-one field is its options and **Not filled in** as
  native checkboxes in a bordered wrapping box (no condition menu, "is any
  of" above it); every other kind is a `Select` of the conditions that fit
  it (`CF_OP_CHOICES`) beside its value control (a text, number or date
  `TextInput`, or the request form's people picker). **Add a custom
  field…** is a `Select` of the live fields not used yet; archived fields
  are never offered. One muted sentence says every condition must match
  and that a field (and "not filled in") only covers its own teams. An
  unfinished row says what is missing inline (`text-xs text-red-600`) once
  Show list is pressed. On the list, the conditions leave the strip's
  one-line summary and sit under it as **chips** (`chipClass("neutral")`,
  "Device type: Laptop, Phone") with the CC chip's round quiet `X`, a link
  to the list without that condition.
- **Export CSV** (1.20.8, `views/ExportCsvButton`): a quiet `Download`
  icon button between Filter and Sort (`data-tt` "Export CSV",
  `aria-label` "Export these tickets as CSV"), only for `tickets.export`.
  It exports the whole list, not the page; a list over the cap asks first
  with a plain `confirmDialog` ("Export the first 10,000 tickets?", the
  list's size and what to do, **Export 10,000**). Done is a toast with the
  count; a refusal is a toast with the server's sentence.
- **Save this view** is a `Modal`: `Bookmark` title, one muted sentence
  ("Saved views sit under Views with their own count. Filters: Contains
  "VPN" · Created in the last 7 days · Not solved."), the Name field, and
  **Who sees it** as stacked `RadioCards` (Only me, "Under My views."; each
  team you lead, "Everyone in the team sees it under the team's views. Team
  leads can change or remove it."). With more than two teams to share with
  (a manager) the second card is **A team**, with a Team `Select` under its
  description while chosen. Without a team to share with, one line says
  only you see it. Cancel and **Save view**.

## Helpdesk: the workflow outline

1.42.0, the owner's choice: a workflow is a list you type, not a canvas of
cards. Components in `components/helpdesk/desk/workflows`; the rules of the
order are `outline.ts`, pure and tested, and no operation there can make an
order the server refuses.

- **The card.** One `CARD_CLASS` card: a row with what starts the workflow
  ("Starts when someone sends" and a dense `Select`), a toolbar (`Segmented`
  `sm` **Outline / Picture**, then **Put these in stages** while it has
  none, **Select**, and Undo and Redo as quiet icon buttons), then the
  stages.
- **A stage** is a `bg-slate-50` heading row: grip, a `ChevronDown` that
  folds it (turned `-rotate-90`), its name edited in place, "4 steps", and
  its menu. Folded, it says how many things are missing inside it. Numbers
  run on across stages.
- **A line** is one row, in this order: grip, number, name with its marks
  under it, who, when, settings, menu. From `@2xl` of the card's own width
  who and when are columns (`13rem`, `11rem`); under it they share a second
  row, without their icons, and wrap rather than being cut off. Nothing is only in the menu that changes what the line says.
- **Names are edited where they stand** (`NameBox`): no box until the
  pointer or the cursor is on it. The name wraps; it never ends in an
  ellipsis. It is the whole keyboard: **Enter** adds the next step (at the
  start of a name, one above), **Backspace** on an empty line takes it
  away, **Up / Down** go to the next line (in who and when too), **Alt+Up /
  Alt+Down** move the step, **Tab** goes to who and when, **Ctrl+Enter**
  adds the next step from anywhere on the line. An empty last line is no
  step: it is dropped on save and nothing is said about it.
- **Quiet cells** (`CELL`): who and when are buttons without a border until
  hovered or open. Typing on one opens it with what was typed: `i`, `v`,
  Enter is Ivy Chen; `7`, Enter is seven days before. Focus returns to the
  button, so Tab goes on.
- **Who** (`WhoList`) is a search box over a list of teams ("Shared out the
  team's usual way"), people with the team they would do it for, and what is
  decided when the step starts (the request's owner, Same as {step}). Typed
  letters match the start of a name first, the step's own team before
  another.
- **Marks** (`LineMarks`) are `sm` chips that are buttons: each says one
  thing set on the step and opens its settings, with the whole sentence as
  its tooltip. They are the only chips that act; everywhere else a chip is
  status. Steps that start at the same time share a `border-l-2` accent bar
  beside their names, and the first of them says how many there are. A step
  with a ticket of its own has a `Ticket` glyph alone, beside its name
  (`TicketMark`), so an older workflow isn't a wall of chips.
- **Settings open under the line**, never in a panel beside it: a `region`
  named "Settings of {step}", two columns from `@3xl`. First **Kind of
  step**, then for a task **Where it is done** (`RadioCards`: "In the
  request", "Its own ticket", each saying when to pick it). A new step is in
  the request; a stored one without a choice is a ticket, and stays one.
- **Dragging** (`use-drag`, `OutlineGrip`) uses pointer events, so a finger
  drags as a mouse does: the grip is `touch-none`, the row still scrolls the
  page. The accent line shows where it lands, the pane scrolls near its
  edge, Escape puts it back. Pressed, the grip is a menu: Move up, Move
  down, To {stage}. Selected steps move together. This differs from
  §Putting a list in order, whose HTML drag has no touch: use this recipe
  where rows nest or go between groups.
- **Order is kept, not policed.** Finish stays last by itself. A step moved
  above the one it reads from is allowed, and both the notice and the line
  say what broke ("“Build the laptop” is no longer before this step…").
- **What is missing is said on its line**, in `text-xs text-red-600` under
  the name, with the cell it belongs to outlined. Nothing is said while the
  workflow is being typed: only after Save draft, Publish or Test run was
  pressed, which also puts the cursor in the first. What a move or the form
  broke is said at once.
- **Undo** is a button, Ctrl+Z, and every change (`use-history`); letters
  typed in one place are one step back. Removing steps also has Undo on the
  notice. So nothing here asks first, except removing a stage with its
  steps.
- **Several at once**: pointing at a number turns it into a checkbox (on
  touch, **Select** does); Shift takes the range. The bar is §Tables' bulk
  bar, `sticky top-0`: Who, When, Where, Stage, At the same time, Duplicate,
  Remove. The copies stay selected.
- **Paste a list**: the dialog says what it read before anything is added
  ("16 steps in 3 stages. 13 with somebody to do them, 10 with a day."). A
  list pasted into a name does the same where it stands.
- **The picture** (`WorkflowPicture`) is read only: cards in a
  `max-w-[40rem]` column under their stage's name, steps at the same time
  side by side in a dashed box, and **Print**. A card opens its line.
- **Ready-made workflows** (`NewWorkflow`) come first under **New workflow**
  and on the page with none open, as cards with **Start empty** last
  (`border-dashed`). One screen follows: a name and one team for each job,
  guessed from the teams' names; a job nobody has is "Nobody: leave these
  steps out". It makes an unpublished draft and, if no form of the desk
  fits, its request form switched off; publishing asks to show it.

## Workflow conditions and hand-offs

Multi-team workflows (1.19.0, Enterprise `helpdesk`): a step that runs
only sometimes, a task routed to a team by an answer, what a team does
when it can't do its task, and what it hands on. Components live in
`components/helpdesk/desk/workflow-multi`; the builder panel
(`workflows/StepSettings`) and the ticket pane mount them.

- **Sections under a line.** Under a step's own settings (§Helpdesk: the
  workflow outline), each extra is a section under a hairline (`border-t
  border-slate-100 pt-4`) with a `SUB_HEADING_TEXT` heading and a 14px
  `slate-400` lucide glyph: **Only if…** (`Filter`, on every step), and for
  a task **At the same time** (`Split`, while it starts with others),
  **Checklists** (`ListChecks`), **Route to team by answer** (`Signpost`),
  **If the team can't do it** (`CircleSlash`) and **Hand-off fields**
  (`ClipboardList`). Repeated rows (rules, route rows, fields) are
  `rounded-lg border border-slate-200 p-2.5` boxes with dense controls
  stacked to fit 320px. Their controls are named for screen readers ("Rule
  2: what to check"), and remove, move up and move down are quiet `sm` icon
  buttons with one-word tooltips.
- **Every rule set says itself in plain words.** Under the rules, a
  `rounded-lg bg-slate-50 px-3 py-2 text-sm` line says it the way a
  person would: "Only if Office is London and Needs a laptop is Yes."
  ("or" for Any of these; "is London or Paris" for is one of). A route
  says "By Office: London → Facilities UK, Paris → Facilities FR;
  anything else → Facilities." These sentences come from
  `workflow-multi/conditions` and nowhere else. A line's mark and a
  card's chip use the same sentence.
- **What a rule can check** is one `Select` with `optgroup`s: The request
  form, The requester's directory entry, Earlier steps' hand-off fields
  (only tasks that finish before this step; a task in the same parallel
  group is not earlier). Operators follow the field: a yes/no is
  **is Yes / is No**; a choice is **is / is not / is one of** with the
  field's own options (checkboxes for is one of); text adds
  **contains**. Every field type also has **is empty / is filled in**.
  Two or more rules show the `Segmented` `sm` **All of these / Any of
  these**. A rule that cannot be checked yet says why in `ink-warn`
  `text-xs` under it.
- **Can't-do choice** is `RadioCards`, two cards: "Stop and hand back to
  {coordinating team}" (the request type's team, by name) and "Carry on",
  each with one sentence saying what happens next.
- **How long and how many days** (1.40.0; one form since 1.42.0,
  `workflows/WhenCell`): a number box (`w-20`) with one `Select` beside it
  that says the rest, grouped by what it counts from: for each date on the
  form "days before", "on that day", "days after"; then "days" or "hours
  after it starts"; "No due date" first. Never a list of ready-made
  amounts: a stored amount that isn't on the list reads as another one. The
  box keeps what is typed; an empty or impossible number says so under it
  and **Set** stays off. 0 days is the day itself. Changing what is counted
  keeps the number of days.
- **What is set once** (the desk department, what the person who asked sees,
  who can start it from the desk) is folded under **Who sees it and who can
  start it**, between the title and the outline, so the steps come first.
- **Who does it** (1.40.0) is picked on the line (`WhoCell`). Its team is a
  `Select` in the settings (`StepTeam`), with what happens when the person
  can't take the team's tickets: the team's usual way, and the step says
  why.
- **A step nobody would get** (1.40.0): its team shares nothing out and it
  names nobody. Said three times at most, each where it can be changed:
  as an `Hourglass` beside the name on the line (`ink-warn`, "Waits until
  someone takes it" as its tooltip and in the button's name, so a long
  workflow keeps one row a step),
  in the Who list with the two ways out (choose a person, or the link to
  Desk settings → Assignment), and once above the outline for all of them.
- **Hand-off fields** show each field's message placeholder in
  `font-mono text-2xs`: `{{outputs.<step>.<key>}}`. A key follows its
  label only while the field is new in this sitting. Once saved, a later
  message may quote the key, so it stays put.
- **The picture's chips** (`StepBadges`) sit under a card's sub-line, `sm`,
  each `tabIndex={0}` with the full sentence as `data-tt` (`data-tt-wrap`)
  and in an `sr-only` span, raised above the card's stretched
  button (`relative z-10`): **Only if: {the rule}** (`accent`, `Filter`,
  cut with an ellipsis at the card's width), **By {field}** (`info`,
  `Signpost`), and `neutral` ones: who does it (`UserRound`, only when the
  step says), **{n} checklists** (`ListChecks`), **{n} hand-off fields** and
  **Carries on**. They are status, never links.
- **Step state words** are a closed set (`STEP_STATE_LABEL`): Not
  started (`neutral`), In progress (`accent`), Done (`ok`), Couldn't be
  done (`error`), Declined (`error`), Skipped (`neutral`), Canceled
  (`neutral`). A run is In progress, Waiting, **Stopped** (`warn`,
  blocked), Finished, Canceled or Declined.
- **The bar on a step's own ticket** (`TaskOutcomeBar`) is a card above the
  conversation: a 32px `bg-compass-50` `Workflow` tile, "Workflow step:
  {title}", one line saying what finishing asks for, then **Can't be
  done** (secondary, `CircleSlash`) and **Mark done** (primary,
  `CircleCheck`). Once the task is finished it becomes one `notice-ok`
  line (Done) or one `notice-warn` line (can't be done, with the reason
  and what happened next). When its workflow ended without it (1.40.0) it is
  one `notice-info` line with no buttons: nothing waits for a Mark done.
- **A task ticket has nobody to reply to** (1.40.0): its box opens on
  **Internal note** and has no Reply tab. In the requester strip's place
  `TaskRequester` names who sent the request, read only, with one `sm`
  secondary action: **Ask the requester** (`MessageSquareReply`, opens the
  request with the cursor in its reply) or **See the request** (`Eye`) for
  an agent who may only read it.
- **A step says where it belongs** (1.40.0): "Step 4 of 16 of #1003"
  (`lib/helpdesk/workflow-steps-shared`), a line with a link above its
  subject. On a card of its own it is a `neutral` chip, "Step 4 of 16"
  (1.41.0: its number, "#1003-4", already names the request). Each task of a
  group counts; the group doesn't.
- **Solving or closing a request with steps still open** asks first (1.40.0,
  `askOpenSteps`): "Solve with 3 steps still open?", the first three by
  name, and that the open tasks are closed and their owners told. **Keep it
  open** / **Solve anyway**; not a danger dialog. Bulk changes, macros and
  the API ask nothing and end it the same way.
- **Mark done** is a `Modal` (`max-w-lg`): the title "Mark "{task}"
  done", one lede naming who reads the hand-off, the task's fields
  (optional ones say "(optional)", as on request forms), an optional
  "Note for the next teams", Cancel and **Mark done**. It validates
  inline and focuses the first field that needs fixing. When a plain
  Solve is refused with 409 `missing`, the ticket pane opens this same
  dialog with those fields marked (`openTaskOutcome(number)`), never only
  a toast.
- **Can't be done** is a `Modal` whose lede box (`bg-slate-50`, `Undo2`
  or `Workflow`) says what happens next in one sentence: "The workflow
  stops and {team} takes it back. They can retry this step, skip it or
  cancel the workflow." or "The workflow carries on with its next step."
  The reason is required. The primary says what it does: **Hand back to
  {team}** / **Mark can't be done**.
- **A stopped workflow** (`BlockedRunBanner`) is a `notice-warn` region
  on the request ticket with `OctagonPause`: "Workflow stopped: {team}
  can't do "{step}"", the reason, who and when, then `sm` **Retry step**
  (`RotateCcw`), **Skip and carry on** (`SkipForward`, a `promptDialog`
  with an optional note) and **Cancel workflow** (`danger`, `Ban`, a
  danger `confirmDialog` whose body ends "This cannot be undone.").
  Results toast. Only someone who can work the request sees the
  actions.
- **The read-only request view** (`/desk/requests/[number]?from=`) is a
  desk page with a back link to the task, the `PageHeader` (`Workflow`
  icon, the subject, "#1047 · type · opened … by …", the status chip),
  then one neutral banner. A read-only state is not a warning, so it is
  `rounded-lg border border-slate-200 bg-slate-50` with `Eye`, never a
  `notice-*`: "**Read-only** · You're seeing this because Facilities has
  a step in it." The main column holds the request's steps (§The Steps tab)
  and the public conversation with no composer. The side column holds the
  requester and the request's details. A step's ticket is a link only
  when the viewer may open it. The page never renders an internal note,
  even if one were sent.
- **What a step handed over** (`OutputList`) is a two-column `dl` on
  `bg-slate-50` in the opened step, and one truncated `text-xs` line under a
  finished step's name. No card of its own.

### The Steps tab

A request with a workflow is followed on one list (1.41.0,
`components/helpdesk/desk/steps`), the same on the request, on a step's own
ticket and on the read-only request.

- **Ticket tabs** (`TicketTabs`) sit under the ticket's header: links with a
  2px `compass-600` underline, **Conversation** and **Steps 3/16**, and below
  `@2xl` of the pane **Details**, where the side column has no room. Each is
  an address (`?tab=steps`) swapped in place, so a half-written reply stays.
  A ticket with no steps has no tabs. The side column has no workflow cards.
- **On top**: what is next in one sentence ("Next: Create the account"), "3
  of 16" and a 6px `compass-600` bar.
- **Stages** are full-width buttons on `bg-slate-50` with a chevron, the name
  and "2 of 7". Finished stages start folded; on a phone the ones after the
  current stage too. A workflow with no stages is one list with no heading.
- **A step is one line** (`StepRow`): a 24px circle, the name, who, when and
  one state chip: **Later** (`neutral`), **In progress** / **Waiting** / **To
  approve** (`accent`), **Late** and **Can't be done** (`error`), **Done**
  (`ok`), **Skipped** and **Stopped** (`neutral`). On a phone who and when go
  under the name and the chip. A step whose ticket waits for the asker or is
  on hold reads **Waiting**, and says for whom or until when under its name;
  opened, every step that waits says for what: an approval, a day, the step
  before it. The circle is a button only when the viewer can
  finish the step; otherwise it is the state's picture and hidden from screen
  readers, which read the chip.
- **The circle finishes it.** A step that hands something over, or has a
  required item open, unfolds its form in place instead of a dialog. The
  notice has Undo (§Undo on the notice).
- **The name opens the line**: instructions, checklist, team and due date,
  then `sm` buttons: **Mark done** (primary), **Open #1003-4**, **Can't be
  done**, **Send back to this step**, **Skip**, **Add a step after**. Skip
  and send back ask once, with an optional note; adding asks for a name and a
  team. The dialog says that only this request changes.
- **Ahead**: a step still to come has the same person menu, team and date. Its
  menu's first choice is **As the workflow says**.
- **You are here** (`accent`, `sm`) marks the step whose ticket is open; its
  line is tinted `bg-compass-50/50` and carries `aria-current="step"`.
- **Workflow lines in the conversation** are one line per real event. Three or
  more in a row fold to the newest with **N more from the workflow**;
  a person's words and a hand-off never fold.
- **The word is "step"**, everywhere a person reads it: not "task", "task
  ticket" or "child".

### What the asker sees of it

- **Stages with counts** (`ProgressTracker`, 1.41.0): the same row of dots as
  a request without stages, each "3 of 7 done", and never a step's name in the
  progress, the conversation, My requests or an email. A workflow whose
  **The person who asked sees each step** is on adds **Every step**, a closed
  `details` under the row. A workflow with no stages shows its steps as
  before, or with that switch off one dot with the count.
- **The customer portal** lists the stages in a card (`data-testid`
  `portal-progress`), and only stages, whatever the switch says: a customer
  never reads a step, a team or a name there.

## Integrations and automated tickets

Helpdesk 1.19.0 (Enterprise). Monitoring tools, bots and automated mail
open tickets through **Desk → Settings → Integrations**
(`components/helpdesk/desk/intake`, lucide `Plug`; capability
`channels.manage`, which `settings.manage` covers).

- **The key is shown once.** Creating a webhook integration, and **Make a
  new key**, end on `KeyOnce`: a `notice-ok` banner ("Copy the key now. It
  won't be shown again."), the endpoint and the key each in a mono `code`
  box with its own `CopyButton` (the key's is `primary`), a curl example in
  a bordered `pre` with **Copy command**, and the tool's setup steps
  (`setup-notes.ts`; snippets say `<your key>`, never the key). Making a
  new key asks first with `confirmDialog({ danger: true })`: the old key
  stops at once. After that the page shows only the key's prefix
  (`cdhk_Ab12Cd…`). Never put a key in a URL the app builds, a toast, a log
  line or an audit row.
- **The wizard is three steps on one page**, "Step N of 3 · …" as a muted
  `text-xs` line above one card: choose the tool (radio cards, the
  RequestForm choice recipe, a lucide icon per kind in a 32px slate tile,
  focus shown on the card), then the settings (`IntegrationForm`, shared
  with the integration's page), then the key. Back is a `ghost` button
  beside the primary.
- **The list** is one table card: the kind's icon tile, name and kind;
  team (or "Unrouted"); last used (`RelativeTime`, "Never"); distinct
  alerts in 24 hours (a count, ink); **On** (`ok`) / **Off** (`neutral`).
  The row's name is the link to its page. Empty: `EmptyState` with `Plug`
  and a **New integration** action.
- **Deliveries** are a table of the newest 50 with a bordered icon
  **Refresh** (`data-tt`, `aria-label`): when, the status code (mono; red
  ink from 400), the outcome chip, the ticket link, the reason. Outcome
  tones are a closed set: **Created** `info`, **Updated** `neutral`,
  **Reopened** `warn`, **Resolved** `ok`, **Ignored** `neutral`,
  **Rejected** `error`.
- **Turn off and Delete** live in the page's one `DangerZone`; both ask
  first. Turning off is reversible (the button becomes **Turn on**).
- **An automated ticket carries `AutomatedChip`**: "Automated · Grafana",
  `info`, with lucide `Activity`, `sm` in queue rows (`inLink`, plain text
  inside the row link) and `md` under the ticket's subject (with a `data-tt`
  saying it was opened by the integration and has nobody to reply to).
  Never a second chip for the same fact; the requester line shows the
  service identity ("Monitoring (Grafana)") as written.
- **`AlertDetails`** sits in the ticket's side panel under the contact
  card, in the side panel's card recipe: the eyebrow "Alert" with
  **Firing** (`error`) or **Resolved** (`ok`) at the right, the
  integration's name and kind (a settings cog link for those who may
  configure it), a two-column `dl` (Fired, First seen, Last seen, Resolved,
  Severity, Source), the tool's links (http(s) only, `ExternalLink` icon,
  new tab, `rel="noopener noreferrer nofollow"`, "(opens in a new tab)" for
  screen readers), the fields folded in a `details` (mono `dl`), and the
  dedup key as a muted line. Severity is the tool's own word, ink, never a
  chip.
- **Alert text is never trusted as markup.** HTML is walked into text,
  raw tags in markdown are escaped, links and images keep only http(s)
  targets (an image becomes a link, so nothing loads from the tool when an
  agent opens the ticket). Repeats and resolutions are internal notes by
  the service identity ("Fired again (×3)", "Alert resolved."), so the
  conversation stays readable and no requester is ever written to.

## Helpdesk: contact cards

Contact cards (1.19.0) show who is on a ticket, from the CompassDocs
directory: the requester's card for agents, the agent's card for the
requester. One component renders every card, `ContactCard`
(`components/helpdesk/contacts`), from an `HdContactCard` the server has
already narrowed. Never a second hand-built person block in the desk or
Get help.

- **The directory decides what can be seen; the card never re-decides.**
  The server passes the person through `viewerScope`/`personForViewer`
  before any slot reads it, so an admins-only mobile or field is blank
  for non-admin viewers whatever Desk settings → Contact cards ticks.
  The audience's parts (`agent_sees` / `requester_sees`) only narrow it
  further. A component that wants another field adds a slot or an extra
  in settings, never a read of its own.
- **Variants.** `panel` (the side panel, "Who's helping you"): photo or
  initials (`h-14`, `bg-compass-100` initials), name (a link to the
  directory profile when the viewer may read it), `VipChip`, title ·
  department, pronouns; then the meta lines (lucide `MapPin` office with
  "local time 14:05", the zone and offset as its `data-tt`; `UserRound`
  Reports to; `Users` team · desk role; the desk availability dot and
  Teams `PresenceBadge`); then the contact rows; then the chat buttons;
  then extras (`dl`); then earlier tickets; then a bordered footer with
  **Open profile** (`secondary sm`) and the directory's `ProfileActions`
  (vCard and QR) plus **Schedule a meeting** for Microsoft-synced people.
  `popover` drops extras, the history list and `ProfileActions`.
  `compact` is one row (32px photo, name, relation · title, and, unless
  `actions={false}`, quiet icon buttons to call, email and chat).
- **Contact rows** sit in one bordered list (`rounded-lg border
  divide-y`), 44px tall: icon (`Phone` desk, `Smartphone` cell, `Mail`),
  the value as the link (`tel:` built by `telHref`, `mailto:` by
  `mailtoHref`, never a raw value in an `href`) with its label under it in
  `text-xs`, and an icon-only `CopyButton` (`ghost`, label "Copy desk
  phone") whose `onCopied` toasts "Desk phone copied." Values wrap
  (`break-words`, an email with a `<wbr>` before the @), never truncate: a phone number cut
  to "+1 602 555 01…" is useless. Agents get a quiet **Reply in ticket**
  (`Reply`) icon beside the email that focuses the composer.
- **Chat buttons** are `secondary sm` buttons with a lucide icon and the
  service named in words: `MessageSquare` Teams, `Video` Webex, `Hash`
  Slack. No brand logos. A web link opens in a new tab (`noopener
  noreferrer`); an app link (`msteams:`, `slack:`, `webexteams:`) opens in
  place; where a service has both, a quiet `Laptop` icon button beside it
  ("Open in the Slack app") opens the app.
- **VIP** is `VipChip`: `warn` with `Crown`, the reason ("VIP list:
  Board member") as its `data-tt`; `inLink` inside a queue row (plain text,
  no tab stop). Agents only: a requester-audience card never carries it.
- **The stack** (`TicketContacts`): the requester's card in the side
  panel's card recipe with the eyebrow "Requester" (`Contact` icon), then
  "Also on this ticket (n)" with compact rows that expand in place into
  the person's `panel` card (a quiet chevron opens it, a `ghost sm` "Show
  less" under the card closes it, both `aria-expanded`; the compact row
  gives way to the card, never both, so the card keeps the full width).
  On the desk's ticket the requester is the strip under the header
  (§Requester strip, 1.20.3): the side panel passes `requester={false}`
  and keeps only "Also on this ticket".
- **Hover cards** (`ContactHoverCard`) open after 350ms on hover or focus
  of a name (dotted underline), in the house `Popover` (`w-80`), and stay
  open while the pointer is on the name or the card. In a queue row (one
  big link) pass `inLink`: hover only, no tab stop.
- **"Who's helping you"** (`AssignedAgentCard`, Get help's request page,
  above "Your answers"): eyebrow with `Headset`, the agent's `panel` card,
  or "Your request is with the IT team. You'll see who's on it here once
  someone picks it up." Phones are off for requesters by default.
- **Print** hides copy buttons, chat buttons and the footer; the values
  stay.
- **Settings** (Desk settings → Contact cards) is a conventional settings
  page: a `Select` per slot (options marked "(admins only)" when the
  directory restricts them), Chat, Extra fields (up to six), VIPs (a
  directory rule plus the helpdesk list with notes), office time zones (a
  `TextInput` with a zone datalist) and a "Who sees what" table of
  checkboxes, one column per audience; one `SaveRow`.

## Requester strip

The requester strip (1.20.3, `desk/ticket/RequesterStrip.tsx`) is who
asked, across the open ticket: under the header (subject, CC/Following
row), above the conversation and the side column, full pane width. It
took the place of the side panel's Requester card and is the second
layout of an `HdContactCard`, after `ContactCard`: the same server-narrowed
card, so the strip never reads a field of its own. One per ticket; a
ticket with no requester has none (no empty strip), and everyone else on
it stays in the side panel's "Also on this ticket".

- **The shell** is the card recipe (`CARD_CLASS`, `mt-3`), no
  `overflow-hidden` (the More menu and tooltips hang out of it; the band
  rounds its own bottom corners with `last:rounded-b-xl`). Rows are
  separated by `border-t border-slate-100`. The layout follows the pane,
  not the window: stacked by default, the wide form from `@2xl` (the
  article is the `@container`), like the ticket's own grid.
- **Row 1** (`px-3 py-2.5`, `gap-3`): the photo or initials at 44px
  (`CardAvatar size="strip"`) with the presence dot on it (`PresenceDot`
  from Teams, else the desk availability dot; the wrapper carries the
  words as `data-tt` and `sr-only`); the name (`text-[0.9375rem]
  font-bold`, a link to the directory profile when the viewer may read
  it) with `VipChip` only when the card says VIP; line 2 the job title
  (`text-[0.8125rem] text-slate-700`, or "Not in the directory"); line 3
  department · office · "14:05 local time" (`text-xs text-slate-500`,
  each only when known, the zone as the time's `data-tt`).
- **The contact group** is one joined control, never loose buttons:
  `role="group"` "Contact {name}", `rounded-lg border` with hairlines
  between the segments, each segment `h-8 px-3 text-xs font-semibold`
  with a 14px `text-compass-600` lucide icon and a word. The order is
  fixed so chat is always at hand: `Mail` **Email** (`mailto:`), `Phone`
  **Call**, then chat as the card orders it (`MessageSquare` Teams,
  `Video` Webex, `Hash` Slack). There is one Call however many numbers
  the card has: with one it is a `tel:` link; with several it is a menu
  button (a small `ChevronDown`, `aria-haspopup="menu"`) whose `Popover`
  lists each number as a `menuitem` link, its label at the left and the
  number at the right (`Smartphone` for a cell). Segments are links,
  not buttons, except the two that open a menu; the person follows as
  `sr-only`. At most four segments: with more than four, three stay and
  the rest go under a last **More** segment (`MoreHorizontal`, the same
  menu of `menuitem` links). Under `@2xl` the group takes its own
  full-width line as a one-row grid of equal columns (`grid-flow-col
  auto-cols-fr`), and is a flex row from `@2xl`; a menu segment is a
  `relative` holder around its button, so its menu hangs under it.
- **The details button** is a 32px bordered icon button at the right
  (`ChevronDown` / `ChevronUp`), `aria-expanded`, `aria-controls`,
  `data-tt` and `aria-label` "Show requester details" / "Hide requester
  details". Its bubble, and those of the tiles' right-hand icon actions,
  end at the control's right edge (`after:left-auto! after:right-0!
  after:[transform:none]!`) rather than centering on it: the strip
  reaches the pane's edge, and a centered bubble, even hidden, widens the
  pane into a sideways scroll (§Tooltips). The photo's presence bubble
  is `data-tt-align="start"` for the same reason at the left. Open or closed is remembered per agent in the browser
  (`localStorage`, in try/catch); closed until they say otherwise.
- **Row 2, the facts band** (`bg-canvas`, `text-[0.8125rem]`): a `ul` of
  facts, hairline `border-l border-slate-200` between them from `@2xl`,
  one per line under it. Icons are 16px `text-slate-400`; the value is
  `font-semibold text-slate-800`, its qualifier `text-slate-500`. Up to
  two devices (computers first, then phones, then the rest), each the
  asset glyph, the name (a link to the asset's page) and, only when the
  source reports compliance, a 6px status dot (`emerald` compliant,
  `amber` not) with the words; "+N more" opens the details. Then `Ticket`
  "N open · M earlier" (their other tickets in two parts, still open
  and solved or closed; a link to them in the queue; "First ticket from
  Daniel" when there are none) and `UserRound` Manager. A
  fact with no data is left out; with no facts there is no band. Status
  is always a dot plus words, never color alone, never a colored pill.
- **The open view** is four tiles in a `grid` (`gap-2.5 p-3`, two
  columns from `@2xl`, one under it): `rounded-lg border
  border-slate-100 px-3 py-2.5`, each an `h3` `Eyebrow` with a quiet
  slate icon (`Contact` Contact, `MonitorSmartphone` Devices, `Briefcase`
  Work, `Ticket` History). Rows are a `dl`: `grid-cols-[5.25rem_1fr]`,
  28px tall, the label `text-xs text-slate-500`, the value `text-slate-800`
  with its quiet icon actions at the right. Contact values are links
  (`mailto:`, `tel:`, the chat link) that wrap, never truncate, each with
  an icon-only `CopyButton` (toast "Email copied."); the email also has
  **Reply in ticket**; a chat row opens the service (`ExternalLink`) or
  its app (`Laptop`); the tile's footer keeps the card's **Open
  profile**, **Schedule a meeting** and `ProfileActions`. Devices lists
  every device: name (to the asset page), the compliance dot and words,
  then `model · OS · seen 2h ago` or `model · TAG · Snipe-IT`, and an
  `ExternalLink` to the source. History has the open tickets as links,
  "N earlier tickets · last one 6d ago" with **Show** / **Hide**
  (`aria-expanded`) over the five latest and "All N tickets", and
  "4.8 of 5 · 12 ratings" when they have rated. A tile with nothing to
  show is left out (Devices only while an asset source is connected).
- **Change requester** (1.20.33, `desk/ticket/ChangeRequester`): for an
  agent who works the ticket (as for its other field edits) on a ticket
  that isn't merged, a 32px bordered icon button (`UserRoundPen`, `data-tt`
  and `aria-label` "Change requester", the right-edge bubble recipe) sits
  just before the details button and takes its `ml-auto`. It opens a
  `Popover` (`role="dialog"`, `w-80`, `p-3`): a `text-sm font-semibold`
  title, one `text-xs text-slate-500` sentence ("Replies and notices go to
  the new requester from now on."), an `EntityPicker` of people (a picked
  person shows as the bordered row with a `link` **Change**, as in New
  ticket), "Or an email address" (`Field`, someone outside the
  workspace), a checkbox "Keep {name} as a CC", a `FormError` for the
  server's sentence, and ghost **Cancel** / primary `sm` **Change
  requester**. A change toasts "{name} is now the requester." and reloads
  the ticket; the timeline gets the agents-only requester line. The
  sentence under the title also says rules no longer change it (an
  agent's change locks the ticket's requester against automations).
- **No requester** (1.20.33 review): where the strip would be, an agent who
  works the ticket gets a one-line `CARD_CLASS` strip ("This ticket has no
  requester." in `text-sm text-slate-500`) with a secondary `sm`
  **Add requester** (`UserPlus`) that opens the same panel titled "Add
  requester". Nobody else sees anything there.
- **Only what exists.** The strip shows what the contact card, the asset
  cache and the tickets already hold. No field is invented for it: there
  are no working hours, language or requester notes until a feature
  stores them.
- **Print** shows the closed strip's first row with the email and phones
  as text in place of the buttons (`hidden print:block`); the group, the
  details button, the band and the tiles are `print:hidden`.

## Business calendars

Helpdesk 1.19.0 (agent L): `/desk/settings/calendars`, the office hours and
holidays each team's reply targets count in. Components live in
`components/helpdesk/desk/calendars`; the arithmetic is
`lib/helpdesk/sla` (`businessSegments`) and the words around it
`lib/helpdesk/calendars-shared`.

- **Three pages under one header** (§Settings pages: a section with several
  jobs gets pages): **Office hours**, **Holidays**, **Test a due time**.
  Since 1.20.13 they are tabs of **Reply targets** (after **Targets**,
  `/desk/settings/sla`; §Helpdesk: desk settings), at the same addresses.
  Gated by the desk capability `sla.manage`; a role without it gets
  `DeskPageForbidden`.
- **Office hours and Holidays are the two-pane recipe** (export presets):
  rail-row buttons on the left (`aria-current="true"`, a **Default** `info`
  chip, the open-hours summary "Mon–Fri 09:00–17:30 · Europe/London" and
  the teams on it as `text-2xs` lines with `sr-only` commas), the editor on
  the right. Both grids carry `grid-cols-[minmax(0,1fr)]` so a table's
  minimum width can never widen the page on a phone.
- **The weekly grid** is one row per day, Monday first: a dense `Select`
  (Closed / Open / Open 24 hours), then `type="time"` interval pairs with
  an icon-only Remove (`data-tt="Remove"`, the full sentence in
  `aria-label`) and an **Add hours** link. On a phone the pair stays on one
  line (`min-w-0 flex-1`, `sm:w-32`); a shift past midnight says "Closes
  06:00 the next day" under it. An end of 00:00 is midnight (stored
  24:00). **Copy Monday to weekdays** is a `secondary` `sm` button.
- **Edits that re-time tickets say so** in the toast ("3 open tickets
  re-timed."). Holidays, team calendars and team targets act at once
  (toast, no `SaveRow`); the calendar editor has one `SaveRow`.
- **A team's calendar and targets** are `<TeamCalendarSelect teamId />`
  (the hint under it wraps, never truncates: a truncated line widens a
  host's implicit grid column) and `<TeamSlaTargets teamId framed />`
  (`framed={false}` inside a host's own card or `<details>`: no second
  card, Reset moves into its footer; its `SaveRow` is `sticky={false}
  shortcut={false}` so it never answers the host page's Ctrl/⌘+S).
- **A scrolling table's `sr-only` header text** sits in a `relative` `Th`:
  absolutely positioned, it otherwise escapes the scroller and widens a
  390px page.
- **Words**: "office hours", "holidays", "closed for Christmas Day",
  "resumes Mon 09:00", "We'll reply from Mon 09:00". Times are 24-hour
  wall-clock times in the calendar's zone; the zone is named next to them.

## Business-time counting, shortcuts and retention

Helpdesk 1.19.1 (agent V5): workflow time that can count business days,
Desk settings → Shortcuts, and Desk settings → Retention and privacy.

- **"Count" is a `RadioCards` choice** under the delay or offset it
  governs (`workflows/CountSetting.tsx`): **Calendar days / Business days**
  for an offset from a form date, **Calendar hours / Business hours** for a
  delay. The business card's description names the calendar ("Uses the
  office hours and holidays of IT Service Desk."); its extra holds the
  **Whose calendar** select, whose first option is the default in words
  ("The task's team", "The request type's team"). Calendar is the default
  and stores nothing, so an older step is unchanged.
- **The worked example** is an invitation-strip tint under the choice
  (`rounded-lg border border-compass-200 bg-compass-50/70 px-3 py-2
  text-sm text-slate-700`, a `CalendarDays` icon in `text-compass-600`),
  computed from the real calendar by the server, one sentence: "Start date
  Mon Jan 4 → moves on Tue Dec 29 (Dec 31 and Jan 1 are holidays)." Never
  a `notice-*` class: it is an explanation, not a state.
- **Delay words say how they count**: `countedHoursLabel` reads "1
  business day" only for business time (8 business hours) and "8 hours" for
  calendar time; offsets read "2 business days before the start date". A
  step that counts business time carries a neutral **Business days** /
  **Business hours** chip in `StepBadges`, its tooltip naming the calendar.
  The test run adds one `text-xs` line with `CalendarDays` naming the
  calendar and the holidays skipped.
- **A settings list that must stack on a phone** (Shortcuts) is a grid
  list, not a `<table>`: a header row `hidden sm:grid` in `TABLE_HEAD_ROW`
  (`aria-hidden`), then `<ul aria-label>` rows that are one column under
  `sm` (name in `font-semibold`, the "where" line in `text-slate-500`, the
  control full width) and the header's columns from `sm` up. Each control's
  `aria-label` repeats its row ("Report a broken link opens").
- **A choice that can switch a feature off** offers "Hidden" as the last
  option of the same select, and "Automatic: …" first, naming what the
  automatic rule picks today, so the reader never guesses.
- **A destructive automatic rule is off until switched on** (1.19.1 owner
  decision: nothing destructive happens on upgrade). Each retention rule
  is a full-width `Toggle` whose help starts "Off until you turn it on";
  its sentence inputs appear under it only while it is on, and a rule that
  is off neither blocks Save with its field errors nor counts in the
  preview ("Both rules are off, so nothing is closed, anonymized or
  deleted.").
- **Retention's sentence inputs**: a number `TextInput` (`w-20`) inside the
  sentence it completes ("After [7] days without a reply."), labeled by
  its first words (`<label>After</label>`, `<label>Keep closed tickets
  for</label>`); units and outcomes are `Segmented`
  (months | years, Anonymize | Delete). An irreversible choice asks with
  `confirmDialog({ danger: true })` when it is saved, naming tonight's
  count: choosing Delete, or switching anonymizing on while tickets are
  due. The dry run is one live sentence ("Tonight: 41 tickets close, 312
  are anonymized (closed before Nov 2023). Nothing is deleted.") with **See
  the list** opening a `Modal` of tickets (number, subject, team, date, a
  `sm` chip: Closes `neutral`, Anonymized `warn`, Deleted `error`).
- **Legal hold** is a side-panel card (`ticket/LegalHoldCard.tsx`) with a
  `Lock` eyebrow: a `Toggle` for settings.manage, a sentence for other
  agents while it is on, nothing otherwise.

## Desk reports and charts

`/desk/reports` and `/desk/reports/explore` (1.19.0,
`components/helpdesk/desk/reports/*`, data from
`/api/helpdesk/analytics/*`). Good defaults first, customization second:
the built-in Overview opens on the last 30 days against the 30 before with
nothing to set up; everything else (filters, other dashboards, Edit,
Explore, schedules) is one step further.

- **Page**: the desk page skeleton (`PageContainer`, `PageHeader` with
  `BarChart3`, "Reports"; Explore has `Compass` and a back link). Header
  actions, once, at full labels: Explore, Export ▾, Schedule, and Edit
  (or **Duplicate to edit** on a built-in: built-ins are read-only
  templates). Under the header, one row: the dashboard switcher (a
  `secondary` button opening a `Popover role="menu"` of
  `menuitemradio` rows grouped Built in / Yours / Shared, then "New
  dashboard"), a `sm` chip for where it is shared, and then the filter bar
  on its own row.
- **Filter bar** (one row above the widgets, never inside them): the date
  range (presets as `menuitemradio`, custom dates in the helpdesk's zone,
  named), the comparison (Previous period / Same period last year / Don't
  compare), a pill chip per filter in use plus Team, and "Add filter" for
  the rest. A chip is a `Popover role="menu"` of `menuitemcheckbox`
  rows; an active chip is `border-compass-200 bg-compass-50
  text-compass-ink-strong dark:border-compass-500/40` (the ink token, so it reads in dark mode).
  The chips, the date range and the comparison are all pills of one
  height and radius (`h-7 rounded-full`, `pointer-coarse:h-9`; 1.20.27,
  the chips were 32px beside 28px `rounded-lg` buttons). "Include
  alerts and API tickets" appears only when the desk has automated tickets
  (they are left out by default, and never count in satisfaction). Under
  `sm` the whole bar folds into one **Filters (n)** button that opens the
  same controls in a `Modal` sheet with a full-width "Show results". The
  view lives in the address (`lib/helpdesk/analytics/url-state`), so a
  copied link opens the same dashboard, dates and filters.
- **The grid**: a leaf `@container` (no overlay inside it is `fixed`; the
  widget menus are `Popover`s, the dialogs portal), two columns on a phone
  so numbers pair up, four from `@5xl`; a widget spans 1–4 columns
  (`SPAN` in `Widget.tsx`), `gap-3`, `gap-4` from `@2xl`. Never
  viewport breakpoints for the widget grid.
- **A widget is a card** (`CARD_CLASS`, `p-3 sm:p-4`, never
  `overflow-hidden`: its ⋯ menu hangs out of it), an `h3` in the
  sub-heading tier that wraps to two lines (never truncates on a phone),
  an optional `text-xs` line ("Own filters: 1", "Top values only"), and
  one `MoreMenu`: Show as table / chart, Download CSV (only
  with Export tickets), Open in Explore. A **Time logged** widget (1.19.1)
  also carries a `Button variant="ghost" size="sm"` **Export** with the
  lucide `Download` icon, a `data-tt` naming what is downloaded and which
  filters apply, and an `aria-label` naming the widget: the raw time
  entries for the widget's dates (one row per entry), only with Export
  tickets, hidden in edit mode and in print. States in order: a skeleton the
  chart's shape (`Skeleton`, `aria-busy` on the card); the server's
  sentence in `text-red-600` with "Try again"; `SectionEmpty` — "Nothing
  matches these filters in this period." with **Clear filters** when the
  filters exclude everything, "No tickets in this period yet. Numbers
  appear here as the desk works." when there is simply nothing; then the
  chart. Live widgets (open now, unassigned now, breaching now) say "Right
  now · refreshes every minute" and refetch every 60 s while the tab is
  visible.
- **Edit mode**: an invitation strip (`border-compass-200
  bg-compass-50/70`) "Editing {name}" with Add widget, Settings, Cancel
  (asks before discarding) and Save. Each card gets a toolbar row above
  its title: a grip (the card itself drags), then 28px icon buttons with
  `data-tt` and full-sentence `aria-label`s — Move earlier, Move later
  (the keyboard path for reordering; focus follows the card), Narrower,
  Wider, Configure, Remove (`hover-danger`). **Add widget** opens the
  gallery (`Modal`, `card-grid`): one ready-made card per widget type,
  drawn live with the dashboard's filters, each with an Add button.
  **Configure** opens a right-hand panel (`Modal layout="fill"`,
  `max-w-xl`, `border-l`): a live preview on the canvas tint first, then
  Title, Shown as, Measure (grouped `optgroup`s, its description as the
  help), Split by / Then by (only the splits that measure allows; a
  caveat such as VIP's "today's list" as help), the widget's own filter
  chips, Width (a `Segmented` ¼ ½ ¾ Full) and a target with an optional
  "close to target" band (hours for time measures). A choice that cannot
  work says why in a `notice-warn` instead of the preview, and Apply waits.
  Dashboard settings (`Modal`): name, description, who can open it (a
  `Segmented`: Only me / A team / Everyone who reads reports, with "Each
  person still sees only the tickets they may report on."), the default
  toggle (reports.all only), and Delete dashboard (`danger`, confirmed).
- **Exports** follow §Print: Export ▾ lists "Dashboard as CSV",
  "Dashboard as PDF" (server-rendered with `@react-pdf/renderer`, light,
  headline tiles then one table per split with an inline bar) and
  "Print…" last; without Export tickets the menu says so in one line
  instead of the two downloads. A printed dashboard hides the controls,
  prints its name and dates, and lets the grid fall to one column with
  `break-inside-avoid` cards.
- **Schedules** (`Modal`, "Email this dashboard"): the existing schedules
  as a divided list (one line of when, one `text-xs` line of to whom,
  what and the next send; a `Toggle` and a Remove icon button), then the
  form: Send to (people and "Everyone in {team}"; without the right to
  send to others, only "you"), How often (`Segmented`), On / At (named
  zone), What it sends, and one sentence spelling out the cadence, the
  period covered and the first send before **Add schedule**.

### Charts

Hand-rolled SVG and HTML (`charts.tsx`); no chart library. The method is
the dataviz one:

- **Form follows the job**: a number (`kpi`) for one total, with its
  change and a sparkline; a meter (`gauge`) for a percentage against a
  target; lines or areas over time; ranked horizontal bars for teams,
  agents and categories; stacked bars only for counts; a donut only for
  parts of a whole of at most five parts (more falls back to bars); a
  heatmap for day of the week × hour; a table for anything with two
  splits or many rows. `widgetProblem` enforces it. One axis, always:
  two measures are two widgets.
- **Color**: slot 1 is the workspace accent (`--compass-500`), slots 2–8
  the validated categorical order in `charts.module.css` (dark steps are
  selected for the dark surface, not flipped; print re-declares light).
  A series keeps its slot when filters change the others: priorities,
  channels, statuses and origin have fixed slots; other keys hash to a
  slot. "Other" and the comparison series are slate. Sequential (the
  heatmap) is one hue: `rgb(var(--compass-600) / α)` in six steps, with a
  Fewer → More key. Status colors (on target / close / off target) are
  emerald / amber / red ink and always carry an icon and words ("Off
  target (at most 4h)").
- **Marks**: 2px lines with round joins, a 10% area wash for a single
  series, 8px end dots with a 2px surface ring (`.gapStroke`), bars at
  most 0.75rem with a 4px rounded data end and square baseline, a 2px
  surface gap between stacked segments and donut arcs; solid hairline
  gridlines in `--grid`, axis ticks in `--tick`, four equal steps to a
  clean top (whole numbers for counts, 15m/30m/1h… for times, 0–100 for
  percentages). Tick and x labels thin out by width and the latest label
  always shows. A target is a dashed hairline labeled "Target 4h".
- **Text never wears the series color**: values and labels are slate
  ink; identity comes from a swatch, a line key or the legend. Two or more
  series always have a legend (a dashed key for the comparison); one
  series has none (the title names it).
- **Interaction and keyboard**: every plot has a layer of real buttons
  over its marks (the x bands of a time chart, each bar, each heatmap
  cell, each donut legend row) with a roving tabindex — Tab lands once,
  arrows walk the points (and rows in the heatmap), Home/End jump — each
  carrying its `data-tt` tooltip and a matching `aria-label` ("Mon 3 Nov
  2026: 14 · Previous period: 11. Open these tickets"). Focus or hover
  draws the crosshair or dims the other marks. Clicking opens the matching
  tickets in the queue (`drillHref` in `lib/helpdesk/analytics/shared`:
  `/desk?from=reports&team=…&created_from=…`), so a chart is always a way
  into the work.
- **Text alternatives**: each chart renders an `sr-only` table with its
  caption, and the widget menu's Show as table gives everyone the same
  numbers (sortable `Th`, "Based on" for percentages and medians). Small
  samples say so, with the noun ("Based on 3 tickets"). A KPI tile's
  sparkline needs two values (null buckets don't count) and joins them
  across empty buckets: one value, or two apart, was a lone dot
  (1.20.27).
- **Words**: measure names are the registry's (`HD_MEASURES`: "First
  reply time (median)", "Resolution SLA met", "One-touch resolution");
  times are business time unless the measure says calendar time;
  comparisons read "vs previous period" / "vs same period last year";
  deltas are "+12%" for counts, "+2.6 pts" for percentages, "+16m" for
  times, and "Same as previous period" when nothing moved.

### Diagnostics (1.31.0)

Settings → System → **Diagnostics** (`components/DiagnosticsPanel`,
`components/diagnostics/`): four cards, `space-y-4`.

- **A check is a row** (`CheckRows`): a 16px status icon, the name in
  `text-sm font-medium`, a `Chip` with the word, then one sentence that says
  what is so and, when something is wrong, what to do, ending in the link to
  the page that fixes it. The four words are **OK** (`ok`), **Attention**
  (`warn`), **Failing** (`error`) and **Not set up** (`neutral`,
  `CircleMinus`): something nobody turned on is never a warning. Colour is
  never alone: icon, word and sentence say the same.
- **The quick checks come with the page; Run full check** (the primary
  button, `RefreshCw`) replaces them. The result starts with one
  `bg-slate-50` line: the report's number in `font-mono text-xs`, the counts
  as chips, **Download** (`secondary` `sm`) and **Send to support** (`sm`).
  Under it only what failed or needs attention, failing first, each with its
  group in `text-xs`; then every group as a closed native `<details>` in one
  bordered box, its summary saying how many. Nothing wrong is one
  `notice-ok` sentence.
- **Recent errors**: a chip (Error or Warning), where, how often and when in
  `text-xs`, then the message; where it happened is behind the message as a
  closed `<details>`. An error never shows a name or the address of a page
  someone was on, only the kind of page ("/docs/…").
- **Send to support** is a `Modal` with a form: what is going wrong
  (`Textarea`, focus starts here), the address filled in, where to answer,
  and **See what is in the file**, a closed `<details>` that says what the
  report holds and shows it whole. Sending waits for the mail service; when
  it refuses, the reason is a `FormError` and **Download**, always there on
  the left, is the way out.
- **A number people read aloud** (`CD-7K2MQ9XF`) uses no 0, O, 1 or I.

## Assignment settings

How tickets find an owner (1.19.0, agent N): Settings → Assignment in the
desk (`/desk/settings/assignment`, lucide `Shuffle`), components in
`components/helpdesk/desk/assignment`. One `PageHeader` and a `SubNav`
(**Teams**, **On call**; each tab only for the capability its page needs,
`agents.manage_team`). The rules that give out new tickets are on the Rules
page (§Helpdesk: rules).

- **One team at a time.** Teams and On call open with a labeled `Select`
  team switcher (`TeamPicker`); the choice lives in `?team=` so a link or a
  reload lands on the same team.
- **Mode cards are a radio group**, not a select: three cards in a
  `sm:grid-cols-3` grid (`role="radiogroup"`, each card a `role="radio"`
  button with arrow-key movement), a 36px icon tile (`Hand`, `Repeat`,
  `Scale`; `bg-compass-600` when chosen), the mode's name as a card title and
  one plain sentence of what happens. The chosen card is
  `border-compass-500 ring-2 ring-compass-500/20`, the workflow builder's
  selected-card recipe.
- **Settings the mode needs follow it.** "Who takes tickets" and "Extras"
  appear only for Round robin and Load balanced; switches are `Toggle`,
  numbers are `TextInput`s where empty means "no limit" / "never" (the
  placeholder says so). One `SaveRow` for the team's settings.
- **People save per row, not with the page.** The weight is a stepper (two
  bordered icon buttons with `aria-label`s and `data-tt`, the number
  `tabular-nums`), pausing is a `secondary` `sm` button that reads
  **Pause** / **Resume** with `aria-pressed`; each change toasts. A row
  shows the presence dot on the initials, the desk role as a neutral `sm`
  chip, a `warn` **Paused** chip, and why the next ticket would pass them
  over as `ink-warn` text ("Skipped: away"), never a red error.
- **"Who's next"** is an eyebrow band at the top of the People card
  (`bg-slate-50`, `aria-live="polite"`): the person and why ("Next in turn",
  "Fewest open tickets (3)"), or, in `ink-warn`, why nobody can take a
  ticket right now.
- **On call**: an "On call now" band (a 36px accent tile with `PhoneCall`,
  the person, until when, a `warn` **Cover** chip for a stand-in), the rota
  card (ordered people with Move up / Move down / Remove, turn length,
  handover time, first handover, timezone; one `SaveRow`), the next four
  weeks as a 7-column strip of day cells (`grid-cols-7`, each a tinted cell
  with a chip per person; a person keeps one chip tone across the strip;
  cover chips are outlined dashed; at phone width the cell shows the day
  number and initials, and every cell carries the full sentence as its
  `aria-label`), and the Cover card (upcoming cover rows and an inline add
  form).
- **On a ticket**, "Assignment history" is a closed native `<details>` in
  the side column (the disclosure recipe: `summary` in `text-sm
  font-semibold` with `History`), loaded on first open; each line says who
  and how, with the method as an `sm` chip (`accent`, or `neutral` for **By
  hand**), the rule's name and a `RelativeTime`. A ticket waiting for
  someone to become available shows an amber `Hourglass` line first.
- **Pause auto-assign** lives in the top bar's availability menu as a
  `menuitemcheckbox` under the three availability rows, with a hint line
  like theirs; it only appears for someone in at least one team.
- **The rule editor's "Assign to" is `RadioCards`** (1.19.2): one card per
  way to assign, its name and one sentence (`HD_ASSIGN_ACTION_HINT`); the
  chosen card's own controls (the person, or the skills panel) sit under
  its sentence. "The team's turn" is the team's own mode.

## Helpdesk: skills and languages

Desk settings → **Skills and languages** (1.19.2, `/desk/settings/skills`,
lucide `Languages`, in the People group after Agents), components in
`components/helpdesk/desk/skills`.

- **Two tag kinds, two chip tones**: a skill is a `neutral` `Chip`, a
  language an `accent` one (`SkillChip`, `language` prop), everywhere they
  show (the lists, the agents table, the rule editor). Never the `Tag`
  component (that is directory attributes) and never a third tone.
- **The page**: two cards side by side from `lg` (Skills, Languages), each
  row a chip, "N agents" in `tabular-nums` slate-500 and, for
  `teams.manage`, quiet icon buttons (Rename, Delete / Remove; `data-tt` and
  `aria-label`); the card's `secondary` `sm` **Add skill** / **Add
  language** in its header. Under the languages, one sentence on where a
  ticket's language comes from. Then the agents `Table` (`scroll`, Agent ·
  Teams · Skills · Languages · a Pencil per row the viewer may change) whose
  edit is a `Modal` of checkboxes. A lead sees only their teams' people as
  editable and a line saying so.
- **The skills action in a rule** (`SkillsActionPanel`): bordered pills
  reading as a sentence, "Speaks [select]" and "and knows [chip ×]", then a
  quiet **+ Skill** `PickMenu`; "Nobody matching available?" with a `Select`
  (fall back to the team's turn / wait in the queue); and the live **"N
  agents match today"** band (`border-compass-200 bg-compass-50`,
  `UsersRound`, `aria-live="polite"`; `notice-info` since 1.20.27), with who matches but can't take one
  now in a slate-600 `text-xs` line under it.
- **On a ticket**, the language is a Properties row like Priority (a pill
  menu; `Languages` icon in slate-400; "Unknown" in slate-500 when not
  known), its source as the trigger's `data-tt` and in its `aria-label`.
  Changing it writes an internal timeline line, never a public one.

## Helpdesk: customer portal

The customer portal (1.19.1, Enterprise `helpdesk`) is where people
outside the organization, with no CompassDocs account, raise and follow
requests: `/support` and its pages, `app/(portal)/support`, components in
`components/helpdesk/portal`. It is the third standalone surface beside
the share and public pages (§Standalone link pages): the person has no
account, so there is no preference to honor and no app shell.

- **No CompassDocs chrome, no way into the app.** `PortalHeader` is the
  whole frame: the portal's logo (or its initials in a 32px
  `bg-compass-50 text-compass-700` tile) and name, linking to the portal's
  own home; when signed in, the address and **Sign out** (the address
  hides below `sm`, Sign out keeps its place). Never a sidebar, the bell,
  the palette, a link to `/`, `/help` or `/desk`, or the workspace's name
  where the portal's brand belongs. While the portal is off, someone who may
  change it opens it with **Preview portal** (1.29.14,
  `PortalPreviewBar`): a sticky `notice-warn` strip over the header, "Only you
  can see this. The portal is off.", with the pages worth looking at. Its forms
  are never sent ("This is a preview, so nothing was sent."), and everyone else
  gets the 404. The portal's own 404
  (`support/not-found`) links nowhere.
- **One column, the mock's widths.** The sign-in and link pages are one
  `max-w-md` `rounded-2xl` card; Your requests, a request and New request
  are a `max-w-3xl` column with the h1 at `text-2xl font-bold`, no page
  icon (the h1 is the thing itself, as on the other standalone pages).
- **Asking for a link always answers the same sentence**
  (`PORTAL_LINK_SENT`), shown in place of the form as "Check your email"
  with the address they typed, a **6-digit code** field (1.29.7; centered
  `font-mono`, `autocomplete="one-time-code"`, focused), **Sign in**, then
  **Send again** (after 20 seconds) and "Use a different address". A wrong
  code has one sentence, whatever was wrong with it, and never says how many
  tries are left. Never a message that depends on whether
  the address is known, allowed or blocked. The link page shows who it
  signs in and one **Continue** button: opening it spends nothing.
- **Status chips** are Get help's words and tones (§Helpdesk: Get help):
  **In progress**, **Open**/**New** `accent`, **Waiting on you** `warn`,
  **On hold** `neutral`, **Solved**/**Closed** `ok`, computed on the server
  (`portalStatus`). Rows are one link each, the chip at the end.
- **A request joined with another** (an agent merged it) reads
  **Joined with #N** `neutral` in the list and on its page, which shows one
  bordered `bg-surface` card with a lucide `GitMerge` icon in
  `text-compass-600`: "This request was joined with #N so one person can
  help with both. Its conversation is there, and so are replies." and an
  **Open #N** link, in place of the reply box. The kept request is in the
  customer's list too (they reach it as a CC does).
- **The conversation** is Get help's recipe: cards, someone else's with
  the `border-l-3 border-l-compass-500` edge, the customer's own as
  "You", the same bodies (`RequestMessage`). Agents show by **first name and team** only
  ("Priya · Support team"): never a surname, email, photo or contact card.
  No system lines (they name people). Files are the same links as Get
  help's (`AttachmentLinks`), from `/support/api/files/[id]`.
- **Files travel with the message** (`usePortalFiles`, §Attaching files):
  held until Send, nothing uploads ahead, and the chips fill as the message
  goes up. How many and how large is the admin's setting (1.29.7), said
  beside the paperclip ("Up to 5 files, 10 MB each"). A refusal of the
  message is the `FormError` above Send, never only a toast (the portal has
  no toast host).
- **Sent is said in the box** (1.29.7): an emptied box alone looks like a
  lost reply. A `role="status"` line with `CircleCheckBig` in `ink-ok`, "Sent.
  We'll email you when there's a reply.", until the next letter. Over a
  solved request the box says "This request is solved. Replying opens it
  again."
- **A reply or request outlives the session** (§Kept drafts): when it ended
  meanwhile, Send keeps the text, goes to sign-in and offers it on return.
- **Dates** render in the reader's own zone (`PortalTime`, "4 Nov,
  09:12"); the app's `RelativeTime` needs the app's settings and is not
  used here.
- **In the desk**, a portal ticket carries `OutsideCustomerChip`: a
  `neutral` chip with `Globe`, "Outside customer", in the ticket header
  (`md`, with a `data-tt` explaining it) and on queue rows (`sm`,
  `inLink`). Its contact card is minimal (name and email): a portal
  contact is never matched to a directory entry.
- **Desk settings → Customer portal** (`PortalSettings`, nav `Globe`,
  `settings.manage`): the on/off `Toggle` in a card whose action is
  **Open portal** (secondary, `ExternalLink`, a new tab); two cards side by
  side from `lg`: *What customers can ask for* (a checkbox per request
  type, "Title · Team", the team `Select` under a ticked one; a type that
  needs the directory is disabled and muted with "(internal only)" whose
  `data-tt` names why) and *Who can use it* (a `Segmented` Anyone with an
  email / Approved domains only, Brand, Protection); then the lock
  banner (`notice-info`, a 16px `Lock`; 1.20.27, it was `text-compass-800`,
  unreadable in dark mode); and the Customers card, on
  its own **Customers** page since 1.19.4 (§Helpdesk: customer portal Help
  Center) (search, a `sm` **Blocked** `error` chip, Block behind a danger
  `confirmDialog`). A `notice-warn` asks for the workspace domain when the
  portal is on without one.
- **The satisfaction survey** (1.19.2, `PortalSurvey`, mock e3) sits under
  the request's title once it is solved or closed and not yet rated: one
  `bg-surface` `rounded-xl` card, the question centered and bold ("This
  request is solved. How did we do?"), three radio tiles in a row (a
  `sr-only` radio in each label; `w-24`/`sm:w-28`, `rounded-xl`,
  `border-[1.5px]`, lucide `Smile`/`Meh`/`Frown` at 28px; the chosen tile is
  `border-compass-500 bg-compass-50` with a `text-compass-600` icon, the
  others `border-slate-200` with `text-slate-400` icons), then "Anything to
  add? (optional)" over a `Textarea` and **Send** at the end. Never stars
  or a 1-to-5 row in the portal. The email's rating links open the
  request with the answer preselected; the customer still presses Send.
  Once rated the card says thanks with the answer's icon and their comment
  in quotes. `print:hidden`.
- **The kept request** lists each of the customer's own requests joined
  with it (`PortalJoinedNotice`): a `bg-surface` card, the day in
  `text-xs text-slate-500` ("Earlier today", "Yesterday", else the date,
  in the reader's zone), then "Your request #N was joined with this one,
  because it was about the same problem. Replies to either go here." No
  icon, no link (they are on the kept request already).

## Helpdesk: customer portal Help Center

The Help Center (1.19.4, mocks h1 at 1440 and 390, h2) is the portal's
home while it is on: anyone who can reach `/support` searches and reads a
chosen set of documents before raising a request, with no sign-in.
Components in `components/helpdesk/portal/help`; the settings in
`components/helpdesk/desk/settings/PortalHelpCentre.tsx`.

- **One rule decides what is public**: `lib/helpdesk/help-centre`
  `publicArticleScope` (its readers `publicHelpArticles` and
  `publicHelpCounts` only add a SELECT). Every surface (home, category,
  search, the request form's suggestions, an article, its links and
  files) reads through it; a page never selects documents itself. What it
  hands out is an allowlist (`HelpArticle`): never an author, tags,
  comments or history. Search matches only what the outside reads (title,
  summary, body without comments; never tags). An article's body loses
  its HTML comments (`publicBody`) and is drawn by the sanitizing
  `MarkdownView` with `rewriteUrl` (`lib/md-url-rewrite`): every address,
  in any Markdown or HTML form, is decided on the parsed tree by
  `helpCentreUrl` (files through `/support/api/help/files`, links to
  documents that are not public reduced to their text, other addresses
  into the workspace dropped, other sites' left as written). Counts are
  true: a category past 300 says "Showing the first 300 of N. Search to
  find the others."
- **Home** (1.20.37, `HelpCentreHome`): a full-width **header band**
  (`-mx-4 sm:-mx-6`, hairline under it, `.hc-band` in `globals.css`: a
  compass-100 glow over a compass-50 to canvas wash, every stop
  `rgb(var(--compass-*))` / `rgb(var(--canvas))`, so a custom accent and
  all three dark styles follow it, and paper gets none) holding, centered
  in a `max-w-xl` column, the portal's logo at 48px (`PortalLogo`: the
  same element and source as `PortalHeader`, the portal's own uploaded
  logo or the brand's initials, here on `bg-surface` with a hairline
  because the band is the tint) beside the portal's name, the h1 (the
  admin's greeting, default "How can we help?") and the search. Then a
  `max-w-5xl` column of sections, `gap-8`, each a `section` named by its
  `h2` (`text-lg font-semibold`) with `data-help-section`, **each left out
  when it has nothing or is switched off** (never an empty card):
  - **What do you need?** (`tiles`): the request types the portal
    offers, as the Get help card recipe (a 40px `bg-compass-50
    text-compass-700` tile with the type's lucide icon from
    `requestTypeIcon`, the title `font-semibold`, one `line-clamp-2`
    description): one column, two from 30rem, four from `lg`, at most
    eight, then a **More →** link to New request (with an `sr-only` "
    things you can ask for"). A tile is a link to `/support/new?type=N`;
    signed out, sign-in comes first and returns to that form
    (`cleanNextPath` allows exactly `?type=N`). Not shown when nothing
    can be raised (the rule "Still need help?" follows), and on a portal
    that admits only some domains not to anyone but a signed-in contact
    it admits (`requestTypesVisible`; the header's **Sign in** is the way
    in): the catalog is not shown to the world. `print:hidden`.
  - **Popular articles** (`TrendingUp`) and **Recently updated**
    (`Clock`): one card each, the title inside (§Dashboard tiles), rows
    of a 16px `BookOpen` in `text-compass-600`, the title
    `font-medium`, and a `text-xs text-slate-500` line with where it sits
    (and "Updated Nov 4, 2026" in the reader's zone); side by side in an
    `auto-fit` grid (`minmax(min(100%,20rem),1fr)`), so one alone takes
    the row. Popular lists only articles opened at least once in 90 days.
  - **Browse by space** (`spaces`): a card per space (one column, two
    from `sm`, three from `lg`): the name as an `h3` link, "24 articles"
    in `text-xs text-slate-500`, the space's description in `line-clamp-2`
    (only for a space the admin chose: a space reached through documents
    tagged public shows its name alone), its top three articles under a
    hairline, and **See all ›** (`sr-only` "N articles in {space}") to
    `/support/spaces/N`, the space's articles by category. With Spaces
    off the home shows the 1.19.4 category cards instead (a grid, three
    across from `sm` and two on a phone, three at 390 broke
    "Troubleshooting" mid-word); with Spaces on, the categories of spaces
    without a card follow as **More topics**, so nothing public goes
    unlisted.
  - **Where a row says it sits** (review M1): a space's own name reaches
    the outside only for a space the admin chose whose unfiled category is
    shown, or whose unfiled category is public anyway (it is already named
    after the space): only those get a card and a page. Every other row
    says its category, as category pages always did (`SPACE_LABEL_SQL`),
    so a document tagged `public` in a folder of an internal space nobody
    chose never names that space.
  - then "Still need help?". No public articles at all is the
    `EmptyState` "No articles yet".
- **The search** (`HelpSearch`) is a GET form to `/support/search` (it
  works without script): a 48px `rounded-xl` `TextInput` with a `Search`
  glyph, and the suggestions as an **inline** card right under it, not a
  `Popover` (the band grows to hold them, as in the mock). Since 1.20.37
  it is an **ARIA combobox**: the input is `role="combobox"`
  (`aria-autocomplete="list"`, `aria-expanded`, `aria-controls`,
  `aria-activedescendant`), focus never leaves it, and the card holds a
  `listbox` "Suggestions" of `option`s, `aria-selected` on the active one
  (`bg-compass-50`). From two characters, 200 ms after the last key, up
  to six: since 1.29.7 up to two request types first, then the articles,
  then **Send a request about "…"** where one can be raised (`Findings`,
  §Helpdesk: Get help, "Search finds everything"; the first row is not
  active here, so Enter alone still opens the results page).
  Arrow Down / Up move the active option, Enter opens it, Escape closes
  the list; Enter with none active submits to the results page. An
  `sr-only` live region says how many. Nothing matching is a
  `SectionEmpty` in the card; a rate-limited answer is the server's
  sentence in a `notice-warn` row over the last suggestions, never
  "Nothing matches".
- **"Still need help?"** (`StillNeedHelp`) is one bordered `bg-surface`
  card: the question bold, "Raise a request and we'll get back to you by
  email." under it, and a primary **New request** at the end (it stays
  beside the text on a phone). Not shown when nothing can be raised.
- **Article, category and results pages** are the portal's `max-w-3xl`
  column: a back link "Help Center" (`ChevronLeft`), the h1, then the
  content. An article: breadcrumb "Help Center / Category", the title at
  `text-3xl`, "Updated 4 Nov 2026" in the reader's zone, the summary as a
  lede, the body in the `doc-read` card, a **Files** card, then "Still
  need help?". Lists are `ArticleRows`: one link per row with a
  `BookOpen` in `text-compass-600`, the title and a two-line summary.
- **The header** gains "Help Center · Your requests" (a `nav` named
  "Portal") before the address and Sign out, or **Sign in** when signed
  out; the row wraps on a phone. With the Help Center on, the sign-in
  form lives at `/support?signin=1` (and wherever `?next=` sends people).
- **The request form** shows "These articles might answer it" under the
  subject from three characters: a `border-compass-200 bg-compass-50`
  box (`dark:border-compass-500/40`) of up to three links that open in a
  new tab (`ExternalLink` glyph and an `sr-only` "(opens in a new tab)"),
  so the form keeps what was typed. Nothing renders with no match. The
  subject goes in a POST body and is never stored as a search.
- **Indexing**: every portal page is `noindex` except the Help Center's
  home, categories and articles when the admin ticks "Let search engines
  index the Help Center"; `robots.ts` then allows exactly those paths.
  Results pages are never indexed.
- **Desk settings → Customer portal is three pages** under one header
  (§Settings pages: a section with several jobs gets pages; `SubNav`
  "Customer portal settings"): **Settings**, **Help Center**,
  **Customers**. The Help Center page's cards: *Show a Help Center*
  (`Toggle`s for it and for indexing; a `notice-warn` when the portal
  itself is off; the Settings page's **Open portal** opens it),
  *What's public* (two **option cards**: the whole card is the label of a
  checkbox, on = `border-compass-400 bg-compass-50`, off = `border-slate-200
  bg-surface`, title `font-semibold` and a `text-slate-500` sentence; the
  chosen spaces as neutral `md` chips with a remove `X` and a secondary
  `sm` **+ Space** menu that never lists private spaces; a stored private
  space shows as an `error` chip with `Lock`), *Categories* (hairline rows:
  the checklist editor's grip, which drags with a pointer, opens Move up /
  Move down from a click or the keyboard, and moves at once with
  Alt+Arrow, announced in a live region; the name; the count in `text-xs`;
  a quiet eye button, `aria-pressed`, `EyeOff` and a neutral `sm`
  **Hidden** chip when off) and *Last 30 days* (a `dl` of three: label in
  `text-sm text-slate-500`, value `text-xl font-bold`, "Not enough yet"
  in `text-sm text-slate-500` when there is no data). Since 1.20.37 a
  *Home page* card (`#help-center-home`) follows *Show a Help Center*:
  the **Greeting** (`Field` `lg`, one line, 120 characters, the default as
  its placeholder) and a `Toggle` per home section (**Request tiles**,
  **Popular articles**, **Recently updated**, **Spaces**; all on, and a
  value stored before 1.20.37 reads as all on), audited with the rest as
  `helpdesk.portal.help_centre_updated` (`greeting` and each `show_*` in
  the details when changed). One `SaveRow` "Save Help Center".
- **Popular counts views without people** (1.20.37): an article page
  adds one to `hd_hc_article_views` (a number per article per day, after
  the page is sent) unless the browser is a known bot or a prefetch, and
  one network address counts an article once in 30 minutes and at most
  20 articles in that window, in a per-process memory of its own
  (`ViewDedupe`, capped at 50,000 keys; never the shared rate-limit
  buckets). A request with no usable address counts nothing. The router's
  own prefetch reaches the page only as `x-compass-prefetch`, which
  `proxy.ts` sets (Next 16 hides Next-Router-Prefetch from `headers()`),
  and an article link never prefetches (`prefetch={false}`). Pruned to 90
  days with the other stats. The home reads the rule twice whatever the
  number of spaces: the categories' counts, and one query ranking every
  public article for Popular, Recently updated and its space's top three
  (`row_number()` windows).

## Helpdesk: Help Center front door

The front door (1.23.0, design sheet Direction C) re-skins the Help Center
home and the pages around it (§Helpdesk: customer portal Help Center still
holds: one rule decides what is public, and every list below reads
through it). Components in `components/helpdesk/portal/help/FrontDoor.tsx`
(server-safe) and `FrontDoorClient.tsx`; the rules in
`lib/helpdesk/help-front-shared.ts`; the server in `lib/helpdesk/help-front.ts`.

- **The hero** (`Hero`, `.hc-hero` in `globals.css`) replaces the 1.20.37
  band on the home: full width (`-mx-4 sm:-mx-6`), the workspace accent as
  a `compass-600 → compass-700` gradient with faint white contour lines (a
  CSS data-URI background, never an inline `<svg>` in TSX), white text:
  the primary button's own pairing, so a custom accent keeps it. Centered
  in a `max-w-2xl` column: the optional **eyebrow** (`text-xs` uppercase
  `tracking-wider`, the eyebrow tier), the h1 (the heading, the old
  greeting) and the search at `h-14`, borderless on the accent. **An image**
  goes under a **fixed scrim**: literal slate-950 at 58% to 72%
  (`.hc-hero[data-image]`), the same in light and every dark style, as on
  the sign-in cover; never a scrim from a theme token (it would lighten in
  dark mode). The image's address rides in `--hc-hero-image`. On paper the
  hero paints nothing and its text turns slate. **Focus on the hero is
  white** (`:root .hc-hero :focus-visible`: the accent-600 outline vanishes
  on the accent), and the search box's ring sits 2px outside its white field.
  Below `sm` the hero's placeholder is "Ask or search" (or "Search").
- **Ask.** While the assistant answers, the search carries a primary `sm`
  **Ask** (`Sparkles`) inside the box's end (`pr-24`); below `sm` it is
  icon-only with `aria-label` "Ask" and its `data-tt`. It submits the same
  GET form. The box's wrapper (and the hero) is `overflow-x: clip` with a
  4px clip margin: a resting tooltip bubble on a control at the right edge
  otherwise widens a phone's page (as desk panes found in 1.20.12), and
  `clip`, unlike `hidden`, makes no scroll container, so the suggestions and
  the focus ring still show. A submit marks the search **typed here**
  (`help/ask-flag`, this tab's sessionStorage, a minute): the only way the
  answer card asks by itself. The assistant (Ask, its card and its Talk to
  us card) is hidden while there are no public articles.
- **The status line** (`StatusPill`) sits under the search as a pill on
  `.hc-hero-pill`: a **dark** tint (slate-950 at 24%) with a white hairline,
  never a white glass (white at 14% over the accent drops white text to
  3.7:1). Words always carry the state ("All systems operational", or the
  status page's own description); a dot and a lucide icon (`CircleCheck`,
  `TriangleAlert`, `CircleX`, `Wrench`) only repeat them: **never a color
  alone**. "checked 1 min ago" (`CheckedAgo`, the reader's clock) when read
  from a status page. A link opens the status page in a new tab with an
  `sr-only` "(status page, opens in a new tab)".
- **Notices** (`NoticeBanners`) lead the column: a `rounded-xl` row per
  live notice, `notice-info` with a `Megaphone` (`text-compass-600`) for an
  announcement **and for maintenance** (planned news, with a visible
  "Maintenance · " before the title), and `notice-warn` with
  `TriangleAlert` **only for an incident**; the title bold, the text under
  it, **Details** at the end. Each is a `section` named "Kind: title" (the
  kind also in an `sr-only` prefix). At most three; a topic's pages and
  articles show the ones linked to that topic. The same icons on Your
  requests' "Part of:" and in Desk settings → Notices.
- **The empty-state rules** (`librarySize`, `startHere`, `dedupeLists`,
  `gridColumns`), so the page is never barren:
  - **No public articles**: the column narrows to `max-w-3xl`; "No articles
    yet" is one `text-sm text-slate-500` line with a `BookOpen`, and the
    request tiles (**only in this state**), Talk to us and the status line
    carry the page.
  - **1 to 15**: **Start here** is one list (`ArticleRows`' recipe) of every
    article with its topic and summary, featured first; no Popular, Recently
    updated or space cards. Topics show only with two or more.
  - **16 or more**: Start here is three cards (a topic chip `accent` `sm`,
    the title, two lines of summary, "N min read" with a `Clock` at the
    foot), then Topics, and **there the home stops**: Popular, Recently
    updated and the space cards show only when Start here and Topics don't
    both show (then the spaces only with two or more: one space alone is
    already its topics). Search and the topic pages reach the rest.
  - **Never one card in a three-column grid, nor one alone on a last
    row**: `cardGridClass(n, max)` gives one column for one card, two for
    two, then the maximum; `gridColumns` drops a column when that leaves no
    card alone (4 in threes: 2 + 2), and at the breakpoints it can't choose
    (two across on a tablet, 7 in threes) the last card spans the row. Use
    it for every card grid on these pages (Start here, Talk to us, Related,
    the request tiles).
  - **No overlap**: Popular and Recently updated drop what Start here shows;
    when what's left is mostly the same (half the shorter list), one list
    stays. A space card's top three never repeat a list above it.
  - **Start here never disappears** while anything is public: the admin's
    featured articles, then the most opened, then the newest.
- **Topics** (`TopicGrid`): on the home always **compact one-line
  tiles**: the lucide icon (`topic-icon.ts`, `TOPIC_ICON_NAMES`; BookOpen
  by default; never a space's emoji) on a 32px `bg-compass-50
  text-compass-700` tile and the name `font-semibold`; no description and no
  count (the topic's own page has both). Up to four across from `lg`. A
  `nav` named by its heading. **On a phone, rows** in one card (a 32px
  tile, the name, a `ChevronRight`), as Talk to us and the request tiles
  (their description waiting for 30rem).
- **Talk to us** (`TalkToUs`): a card per way in, in this order, each left
  out when it has nothing: **Ask the assistant** (only while it answers),
  **Raise a request** ("Or email …", the reply time; **Email us** when
  nothing can be raised), **Call us** (the number as a `tel:` link, the
  hours, an `ok` **Open now** or `neutral` **Closed now** chip from the
  chosen business calendar, "Opens Mon 8:00 AM" under it, the urgent line).
  `compact` is the article rail's version: rows of a 28px tile, the title
  and a `text-xs` line. `print:hidden`.
- **The answer card** (`AnswerCard`, `.hc-answer`: the info edge over a
  compass-50 to surface wash) sits above the results: a 32px tile with
  `Sparkles`, "Answer from N Help Center articles" (an `sr-only`
  "AI-generated"), a `label` **AI** chip; plain paragraphs (React text,
  never HTML) with numbered citations as `sup` links (`bg-compass-50`, an
  `sr-only` "Source N: title"); the sources as an `ol`; **Did this answer
  it?** with secondary `sm` Yes / No (`aria-pressed`, the other disabled
  once voted, a live "Thanks"); a primary `sm` **Raise a request with this
  answer** (handed over in localStorage for 30 minutes, `help/draft`,
  so signing in through the emailed link's new tab keeps it; the sign-in's
  `next` keeps `?from=answer`); the disclaimer in `text-xs`. While it loads: one muted line
  ("Finding an answer in our articles…", `aria-busy`). **Off, paused,
  capped, rate-limited or with nothing to cite, it draws nothing**: never a
  "the assistant is unavailable" box on the visitor's page. **It never asks
  on a link's word alone**: a `q` that arrives in a URL pre-fills the box
  and runs plain search, and the card is one `.hc-answer` row, "Get an
  answer from our articles" with a primary `sm` **Ask the assistant**; only
  a search submitted on the page (typed here) or that button asks. The
  answer's text keeps an email address, phone number or bare domain only
  when that exact text is in an article it cites.
- **No match** on the results page: the `EmptyState` with the three
  biggest topics as pills (their icon, name and count) under it, then
  "Still need help?".
- **The article page** widens to `max-w-6xl`: the breadcrumb (Help Center /
  where it sits / topic / the title, the last `aria-current="page"`); from
  `lg` a three-column grid, `12rem` side nav (the topic's articles, the
  current one `bg-compass-50 text-compass-700`; only with two or more), the
  article, a `15rem` sticky rail (DocToc's **rail** placement, then Talk to
  us `compact`). Below `lg`, DocToc's **card** placement above the body and
  Talk to us at the end. Under the body: Files, **Was this helpful?**
  (`ArticleFeedback`: a card, secondary `sm` Yes / No with `aria-pressed`
  and a live thanks; No offers "Raise a request about this article", which
  opens New request with the article linked), **Related articles** (cards,
  `cardGridClass`). Print: the article alone (rails, the TOC, feedback,
  related, notices and Talk to us are `print:hidden`).
- **The category page** opens on a `.hc-band` banner (back link, a 48px
  `bg-surface` tile with the topic's icon, the h1, the line, the count),
  then the topic's notices, one **Featured** card (`border-compass-200
  bg-compass-50`, `dark:border-compass-500/40`, `Star`; the admin's first
  Start here article in the topic, else its most opened; none for a topic of
  one) and the rest as `ArticleRows`.
- **New request from free text** (`PortalTriage`): while the assistant's
  triage is on, the h1 is "Tell us what's going on" with one `Textarea` card,
  **Continue** (primary, `ArrowRight`) and a "Choose the type yourself" link.
  The form then opens filled in, the type as **one row** with **Change**
  (`PortalNewRequest` `suggested`: the person can always pick another), the
  subject with "Suggested from what you wrote." as its help until edited,
  and, beside it from `lg`, **This might fix it** (`.hc-answer`, one article
  card that opens in a new tab; **above the form** on a narrow screen,
  and while it shows the form's own suggestions under the subject stay
  away). The person's own words are the form's **first field** ("What's
  going on"). No type fits, or the assistant is unavailable: "Choose what
  it's about. We kept what you wrote." over the picker. "Choose the type
  yourself" keeps the text too, and a session that runs out on Continue or
  Send keeps it through signing in (`?from=draft`), the answers too
  (§Kept drafts).
- **Your requests** (`PortalRequestList`): a `Segmented` **Open · N /
  Solved · N / All · N** and a search ("Subject or #number") above a card
  per request: the subject, "#N · type · updated …", "Part of: {notice}"
  (`Megaphone`, or `TriangleAlert` in `ink-warn` for an incident) when a
  notice is linked, a **three-step timeline** (an `ol` of three bars,
  `aria-current="step"` on the current one, its name in words beside it:
  Received (new), In progress (open, a workflow, pending, on hold), Solved;
  "In progress, waiting on you" while pending) and the status chip. Never
  the bars alone. A request **joined into another** has no timeline: a
  `GitMerge` and "Continues in #N" in its place, and it counts under All
  only, never as Solved.
- **Desk settings → Customer portal** gains three pages (six in all:
  Settings, Help Center, Contact & status, Notices, AI answers, Customers).
  **Help Center** leads with a **Set up your Help Center** card
  (`ListChecks`) while anything is left: a row per item (an open `Circle`,
  never a muted `CircleCheck`; the label as a link to **the place that does
  it**: a space by name to its own settings at `/admin/spaces?edit=<id>`,
  several as a row of links; folders to Settings → Spaces with how; the
  reason under it), worded by count ("Describe your request type" when one
  is offered), each gone once done, and following the spaces on screen as
  the Start here picker does; then **Hero** (Eyebrow and Heading `Field`s side
  by side, the image as an 80×48 preview with Upload / Change and Remove,
  as the logo), **Home page** gains **Start here** (neutral `md` chips
  numbered in order with a remove `X`, a `warn` chip for one that isn't
  public, and an "Add an article…" `Select`), each category row gains its
  icon `Select` (the icon previewed on a 32px tile) and a one-line
  `TextInput`. **Contact & status**: *Talk to us* (six `Field`s, two
  columns) and *Status line* (a `Segmented` Off / Manual / From a status
  page, then the link, the state and the status.json address, and "Showing
  now:" with the line as the portal reads it). **Nothing typed is erased
  quietly**: an email, phone or address that can't be kept is a 400 with
  `fields` (`ApiError.fields`), shown as that `Field`'s `error` until the
  box changes, and nothing is saved. **Notices**: one card,
  **New notice** in its header opens the form inline on `bg-slate-50`; rows
  with the kind's icon, the title, "Kind · window · N topics", a state chip
  in words (**Showing** `ok`, **Scheduled** `info`, **Ended** `neutral`),
  Edit, End now / Show again, Delete behind a danger `confirmDialog`. The
  window's help names the time zone it is read in ("In America/Phoenix
  time."), a "Show until" already past says so in a `notice-warn` under it,
  and an open form with changes keeps the leave guard.
  **AI answers**: *Assistant* (the `Toggle`, a `notice-warn` without an AI
  provider, the cap (required: a cleared box is an inline error that keeps
  the saved cap, never a silent $10), the triage `Toggle`, the disclaimer
  with the default as its placeholder), a `notice-info` with `Lock` on what it can see, and
  *This month* (spent of the cap as words and a `role="meter"` bar, the cap
  that applies now: the saved one held within the plan's allowance as it is
  today, said so when lower; answers, "% yes").
- **Words**: "Help Center", "Start here", "Topics", "Talk to us", "Ask the
  assistant", "Raise a request", "Call us", "Open now" / "Closed now", "Was
  this helpful?", "Did this answer it?", "Tell us what's going on",
  "Part of:". The disclaimer's default: "Written by AI from public articles
  only. It can be wrong, so check the linked articles."

## Helpdesk: drafts from Claude and the Claude connector

1.19.1 (agent V1). The Claude connector's helpdesk tools never send a
reply: `hd_draft_reply` saves a draft, and a person sends it.

- **The draft card** (`ClaudeDraftCard`, above the composer in the ticket
  pane, agents who work the ticket only): a `section` labeled by its
  heading "Draft from Claude", `rounded-xl` with a **dashed** 1.5px
  `border-compass-300` on `bg-compass-50` (dark: `border-compass-500/50`,
  `bg-compass-500/10`). The dashed edge is the house sign for "not sent
  yet": never use it for a message that went out. The avatar is a 28px
  `bg-slate-900 text-slate-50` circle with a lucide `Bot` (both tokens
  flip in dark, so it stays legible); the meta line is `text-xs
  text-slate-500` "asked by {person} · {RelativeTime} · not sent" (plus "·
  N older drafts waiting" when several are pending; the newest shows).
  The body is `MarkdownView` indented under the name like a message.
  Actions: primary **Use as reply** (`Pencil`), secondary **Discard**,
  then the fixed line "Claude can only draft. A person sends." Use as
  reply puts the text into the public reply box after anything already
  typed there (`ComposerHandle.fill`), never sends; Discard has no
  confirm (the draft can be asked for again). `print:hidden`. Files that
  wait with the draft (1.29.1, `add_file`) are a wrapping row of small
  `bg-surface` file links (`Paperclip`, the name) between the text and the
  actions; Use as reply puts them in the composer with the text.
- **Messages and timeline lines written through the connector** say "via
  Claude": a message's meta line (`Conversation` VIA map, via `mcp`) and
  the end of each ticket-change line ("… changed the priority from Normal
  to High via Claude").
- **Desk settings → Claude connector** (`ClaudeConnectorSettings`, nav
  `Bot`, `settings.manage`): the level as `RadioCards` in a card titled
  "Claude can" (Read only / Read, add internal notes and save reply
  drafts / Also update tickets, one sentence each); a card "Never,
  whatever the setting" listing the three never-rules, each with a muted
  16px `Ban`; and "Recent activity via Claude" (`Card padding="none"`), a
  row per write: initials avatar and name (`sm:w-56`), the summary
  ("Saved a reply draft on #1047"), the `RelativeTime` at the end; under
  `sm` the summary drops to its own line under the name.
  `SectionEmpty` when there is none. The copy lives in
  `lib/helpdesk/claude-connector-shared` so the page, the tools and the
  tests read the same words.

## Helpdesk: Claude in the desk

1.20.0 (mocks c1 to c3; `components/helpdesk/desk/claude/`,
`lib/helpdesk/claude/`). A chat with Claude inside the desk, working on the
open ticket as the agent. It drafts and suggests; a person sends and
applies. The copy lives in `lib/helpdesk/claude/shared` so the panel, the
settings page, the server and the tests read the same words.

- **The Claude button** sits first in the top bar's right-hand group: a
  pill `h-8.5 rounded-full bg-slate-900 px-3 text-sm font-semibold
  text-slate-50` with a 14px lucide `Sparkle` and "Claude" (both tokens
  flip, so it is a dark pill in light mode and a light one in dark mode);
  under `sm` it is a 34px circle with the word `sr-only`. Its `data-tt` is
  "Claude ({mod} J)" and it carries `aria-keyshortcuts`. It opens the
  **launcher** (`Popover role="menu"`, `w-72`, end-aligned): "Ask Claude
  about #1047" in `text-sm font-semibold`, the five quick prompts as
  `menuitem` rows each with a muted `Sparkle`, "Open the chat", and the line
  "Or press {mod} J anywhere in the desk." with the SaveRow keycap recipe.
  With no ticket open the prompts give way to one `text-xs text-slate-500`
  line. Shown only when Claude is on for this agent (licensed, switched
  on, a key in Settings → AI, an agent, a team not switched off).
- **Ctrl/⌘+J** toggles the panel anywhere in the desk, typing included
  (`blockModKey`, never a bare key); with the panel open but focus
  elsewhere it moves focus into the question box first.
- **The panel** is an `aside` labeled by its "Claude" heading, docked
  `fixed` at the right (`sm:top-15 sm:right-4 sm:bottom-4`, 430px,
  `rounded-2xl border border-slate-200 bg-surface shadow-modal`) and
  **full screen under 640px** (`inset-0`, no radius). It is not a modal:
  the desk stays usable beside it, so it takes no focus trap and no scrim.
  Focus starts in the question box; Escape (when focus is inside and no
  overlay is open), Minimize and Close hand focus back to whatever opened
  it. `print:hidden`.
  - Header: a 28px `bg-slate-900 text-slate-50` circle with `Sparkle`,
    "Claude" (`h2`), a `neutral sm` chip "On #1047", then three quiet icon
    buttons with `data-tt` and `aria-label`: History (a `Popover role="menu"`
    with "New chat" and the earlier chats on this ticket as
    `menuitemradio`), Minimize (`Minimize2`) and Close (`X`, which also
    stops a running answer).
  - The conversation is a `role="log"` with `aria-busy` while an answer
    streams, so a screen reader reads the answer once, complete; an
    `sr-only` `role="status"` says "Claude is answering." / "Claude
    answered.". The agent's words are a bubble `max-w-[85%] self-end
    rounded-[12px_12px_4px_12px] bg-compass-600 px-3 py-2 text-white`.
    Claude's answer is `MarkdownView` in the flow, no bubble.
  - **Tool activity line** above the answer: `text-xs text-slate-500`
    items with a 12px lucide icon ("Searched solved tickets", "Read 2
    articles", "Checked ASSET-00421"), one per kind, no verbs in the
    future tense. "Thinking…" with a pulsing `Sparkle` (`motion-reduce`
    stills it) only until the first words arrive.
  - **Source chips** under the answer are links, not status chips:
    `rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700` with a
    12px `Ticket`, `BookOpen` or `Globe`, hover `bg-slate-200`. Only what
    the answer names (a ticket by its number, an article by its title, a
    web citation); a web chip opens in a new tab and says so `sr-only`.
  - **Cards** are `rounded-xl border border-compass-200 bg-compass-50 px-3
    py-2.5` (dark: `border-compass-500/40`, `bg-compass-500/10`), a solid
    edge, since nothing on them was sent (the dashed edge is the connector's
    saved draft, §Helpdesk: drafts from Claude). A **draft card** ("Reply
    draft for Daniel" / "Internal note draft", `Pencil`) shows three lines
    of the text and, at the right, "in your reply box" once
    `ComposerHandle.fill(text, mode, replace)` has put it there; the agent
    edits and sends it under the normal rules (a newbie's reply still waits
    for review). A refined draft **replaces** the earlier Claude draft the
    box still holds unchanged (`mergeDraft`); anything the agent typed or
    edited stays. A draft written while other tickets were in view, or that
    names another ticket (`cites_other`), is never put in the box on
    arrival: its card shows a secondary `sm` **Put in reply box** instead. A **change card** ("Set status to Waiting on requester",
    `SlidersHorizontal`; a checklist uses `ListChecks`) has its hint line
    ("After you send the reply.") and primary `sm` **Apply** with secondary
    `sm` **Skip**; once decided, an `ok` chip "Applied" or a `neutral` chip
    "Skipped". Apply goes through the ticket pane's own patch (the desk's
    PATCH with `via: "claude_desk"`), so every desk rule and prompt applies.
    Solving or closing another ticket from a card is refused with the toast
    "Open #N to solve it there.": the solve flow (time, maintenance,
    required checklist items) runs in the open ticket.
  - **Workflow suggestion card** (1.20.22, `suggest_workflow`; the card
    shell above): `Workflow` and 'Start "New starter"', a `text-xs
    text-slate-600` line "Starts Onboarding (version 3)", where it would
    run as a `text-xs` line with a 12px `Workflow` "On this ticket" or
    `TicketPlus` "On a new request" (the words of §Helpdesk: start a
    workflow from the desk, never a radio), Claude's reason as the hint,
    always labeled as Claude's words ("Claude's reason:" in
    `font-medium`), then its answers as a `dl` labeled "Claude's proposed
    answers" ("Start date: 2026-12-07", the label `text-slate-500`; a person
    answer carries a `warn sm` chip "Check this person", and the dialog's
    note adds "Check the person Claude chose for Manager."), then, while it
    is open, "Still to answer: …" in `ink-warn` and "Left out Manager: …"
    lines in `text-slate-500` for what failed the form's checks. Primary
    `sm` **Review and start** with secondary `sm` **Dismiss**. Review never
    starts anything: it claims the card and opens the 1.20.21 dialog with
    the type chosen and Claude's answers in its fields, under a compass-tint
    note (`role="note"`, `Sparkle`) "Claude suggested this and filled in
    answers from the conversation. Check them before you start."; the
    agent's own primary starts it. Afterwards the card says what became of
    it: an `ok` chip "Started" with a link "Open #1052" (a `warn` chip
    "Its workflow didn't start" when the run didn't; a `neutral` chip
    "Starting…" while its run hasn't reported, settled when the card is
    next loaded), a `neutral` chip "Dismissed", or a `neutral` chip "Out of
    date" with the reason in `text-xs text-slate-500` (only for good: the
    requester changed, the ticket became a request, or it already runs).
    A reason that may pass (the ticket solved for now, the type not offered
    here now) is a toast with the server's sentence and the card keeps its
    buttons. While another tab reviews it: a `neutral` chip "In review"
    and no buttons.
  - "Claude is still answering in this chat" (a second tab) and the
    limits come back as the panel's error line before anything streams.
  - A refusal, a cut-off answer or an error is one `text-xs` line with
    `TriangleAlert` in `ink-warn` (or `text-red-600` and `role="alert"`
    for an error), never a toast.
  - Footer: the **context chips** (the source-chip recipe, as a list
    labeled "What Claude can use": "#1047 and its notes", "Your articles",
    "Web: vendor sites" when web search is on), the question box (a
    one-row auto-growing textarea, Enter sends, Shift+Enter breaks a line;
    a `.frame-input` in its bordered frame, which carries the one focus
    outline; Send `ArrowUp` and, while streaming, Stop `CircleStop`, both icon
    buttons with `data-tt`), with a ticket open and drafts allowed the
    checkbox "May quote internal notes in a reply (this question only)" in
    `text-xs text-slate-600` (the agent's explicit say-so; it clears after
    each question), then the fixed line "Claude works as you, with
    your desk role. It drafts and suggests; you send and apply." in
    `text-xs text-slate-500`.
  - Empty: the centered `Sparkle`, "Ask Claude about #1047" and one
    sentence of what it does (the panel's own region, not an
    `EmptyState` card).
- **Desk settings → Claude in the desk** (`ClaudeDeskSettings`, rail
  `Sparkle`, `settings.manage`, New in 1.20.0): `PageHeader` with the page
  subtitle from c3, then three cards. The first is the master `Toggle`
  ("Uses the key and model set in Settings → AI · Claude Opus 5.5"), a
  `notice-warn` when there is no usable key, and **Teams**: `neutral`
  chips for the teams Claude is on for and "{team}: off" in `text-xs
  text-slate-500` for the others, with a ghost `sm` "Choose teams…" menu
  button whose `Popover role="menu"` rows are `menuitemcheckbox` (chips
  stay statuses, never pickers). "What Claude can do" is five `Toggle`
  rows in `divide-y` with the c3 labels and hints; Search the web is left
  out where the model or provider has no web search (one `text-xs` line
  says so) and, when on, opens the allowed sites (`Textarea`, checked as
  hostnames) and searches per answer. "Spending" has the two monthly
  limits (empty for none), this month's figures as a `dl` (This month,
  Chats, Drafts used, Top user; `text-lg font-bold`), and the data notice
  plus "Costs are estimates…". One `SaveRow`.

## Helpdesk: merge and bulk edit

Merging duplicate tickets and changing many at once from the queue
(1.19.1, Enterprise `helpdesk`; components in
`components/helpdesk/desk/merge`).

- **Row checkboxes** sit beside each queue row's link, never inside it
  (a click on the box must not open the ticket): a native checkbox
  inheriting the accent, `absolute left-4` on the row's subject line,
  `aria-label="Select #1052 {subject}"`, `print:hidden`; the link takes
  `pl-11`. A selected row is `bg-compass-50/60`; the open ticket keeps its
  band. Click toggles, **shift-click** sets the range from the last row
  clicked to that row's state, and **x** toggles the row under keyboard
  focus (through `useDeskKeys`, so the single-key preference covers it).
  Selection is per list: rows that leave the list leave the selection. A
  role without `tickets.bulk` or `tickets.merge` sees no checkboxes.
- **The queue's bulk bar** is the house bulk bar (§Tables) as a strip
  under the list header, the drill-down strip's tint (`border-b
  border-compass-200 bg-compass-50/70 px-3 py-2`), wrapping on a phone:
  a select-all checkbox (indeterminate while some rows are selected),
  "{n} selected" in `text-sm font-semibold text-compass-ink-strong`, then one
  `secondary` `sm` menu button per field the role may change (Status,
  Priority, Team, Assignee as `PickMenu`s; Tags as a `Popover` menu of
  "Add a tag…" / "Remove a tag…", each a `promptDialog`), the `primary`
  `sm` **Merge…** (two or more selected, `GitMerge`), and a ghost
  **Clear** last, as mock-up #1 has it. A field the role lacks is left
  out. It mounts with the list so its result dialog outlives the
  selection.
- **Results** are one toast: "3 tickets set to High priority." When the
  server skipped some, "2 tickets … 1 skipped." with a **See why** action
  opening a dialog that lists each skipped ticket (number, subject) with
  the server's own sentence ("You can't change the priority of this
  ticket.", "Merged into another ticket. Change that one instead."). A
  successful edit clears the selection; one where every ticket was
  skipped keeps it.
- **The merge dialog** (mock-up #2) follows §Overlays "Choice dialog":
  the title "Merge 3 tickets" with `GitMerge`, one lede sentence, stacked
  radio cards for the ticket to keep (oldest first and chosen first; the
  line under each: requester · status · "oldest" · "SLA overdue 25m"), a
  **What happens** card (`bg-canvas`, eyebrow) listing exactly what the
  server will do, the "Tell the requesters" checkbox quoting the note
  they get (`mergedNote` in `lib/helpdesk/merge-shared`, which the server
  writes), and a primary that says it: **Merge into #1049**. From a
  ticket's **…** menu ("Merge into another ticket…") the same dialog first
  shows a search over the agent's queues; the found ticket is chosen to
  keep. Refusals show in the dialog's `FormError`, one line per ticket.
- **Tickets from different requesters** (1.20.27): above **What
  happens**, one `notice-warn` box (`TriangleAlert`) whose first line is
  `crossRequesterWarning`'s sentence from `lib/helpdesk/merge-shared`
  ("These tickets are from different people: A and B. Once merged, each
  will see the other's conversation and files…"), then a small list of
  each requester with their email and ticket numbers. It shows at once
  from what the queue knows and is then confirmed by the server's
  `{ preview: true }` answer (which compares email addresses too); the
  merge is never blocked, and the merge's own answer and audit row carry
  the same facts.
- **On the tickets**: the kept ticket's side column has a **Related** card
  (eyebrow, `GitMerge` lines: "Merged in: #1051, #1052", each a link in
  the same queue view, the subject as `data-tt`); a moved message's meta
  line ends "· from #1051". A merged ticket shows "Merged into #1049" in
  the same card and in a tint strip above its conversation, with the link.
- **A merged ticket is read-only** (`MergedComposerLock`): the composer
  and the Claude draft card are replaced by one neutral read-only strip
  (`rounded-lg border border-slate-200 bg-slate-50`, `Lock`, never a
  `notice-*`): "**Read-only** · This ticket was merged into #1049. Reply
  and change its status there." with a `secondary` `sm` **Open #1049**
  (`ArrowUpRight`). The status menu becomes the plain status chip. The
  messages route and PATCH status answer 409 with the same sentence.

## Helpdesk: major incidents

One ticket for an outage, with the tickets people raise about it linked to
it (1.19.2, Enterprise `helpdesk`; components in
`components/helpdesk/desk/incidents`, Get help's in
`components/helpdesk/help/IncidentBanners`).

- **Red is for an open incident only.** The incident's own ticket has a
  `notice-error` strip above its header (`Siren`, "**Major incident** ·
  declared by Ana Kowalski 48m ago · 34 tickets linked · shown in Get
  help"), which turns neutral (`border-slate-200 bg-slate-50`) once it is
  solved. Its queue row's chip is `chipClass("error", "sm")` with `Siren`,
  "Major incident"; a linked row's chip is neutral with `Link2` and the
  incident's number. The queue's views column has a **Major incidents**
  group (house rail rows, `Siren` in red, the open linked count in red
  semibold), shown only while one is open.
- **A linked ticket** shows a neutral strip above its header ("Linked to
  major incident #1101 VPN is down from home · its updates reach this
  requester") with a ghost **Unlink** that confirms first; the incident's
  number is a link only for someone who works its ticket.
- **The incident's cards** sit in the main column above the conversation:
  *Updates to everyone affected* (eyebrow with `Megaphone`; each update is
  time, text and "Ana Kowalski · sent to 34 requesters and shown in Get
  help", from `sentLine`), its composer (a framed textarea, then "Solve the
  incident and its 34 linked tickets" and a primary **Post update** with
  `Send`; solving confirms and lists what it will do), and *Linked tickets
  · 34* (a table with a screen-reader header, rows' Unlink as a hover icon
  button with `aria-label` and `data-tt`, the rule as inline `code` words
  with an Edit pencil, and "Tell requesters when their ticket is linked").
  The side column starts with *Get help banner* (who sees it, a "Shown to"
  menu, a preview in `notice-error`, the Me too and affected counts) and,
  only when the Status page has an internal service, *Status page* (a
  `Toggle`).
- **Per-ticket results** ("2 tickets linked. 1 skipped." / "… left open")
  are one toast with **See why**, opening a dialog that lists each ticket
  with the server's own sentence, as the bulk bar does.
- **The declare dialog** (mock-up a2) is the house Modal: `Siren` title,
  one lede, Title, Team and Priority (two columns from `sm`), the tickets
  to link as one checked radio card, the rule as a prefixed input
  ("Subject or description contains:" in muted ink inside the control),
  the two checkboxes, and **Declare incident** with `Siren`.
- **A control inside a frame** (the prefixed input, the update composer)
  takes `.frame-input` (globals.css, beside `.cmd-input` and `.tiptap`):
  the frame carries the focus outline with
  `has-[:focus-visible]:outline-2 outline-compass-600` (300 in dark), so
  there is one ring, never one inside another.
- **Get help** shows one `notice-error` card per incident under the page
  header (`Siren`, the title in `font-semibold`, the latest update, then
  "IT Service Desk · last update 10:42 · 61 people affected" at
  `opacity-80`) with a secondary `sm` **Me too** (`Users`; `Check` and
  `aria-pressed` once pressed; pressing again takes it back). It wraps
  under the text on a phone. It never shows a ticket number or an agent's
  name.

## Helpdesk: status services per team

The Status page's services on the desk, chosen per team (1.19.2, agent W6,
Enterprise `helpdesk`; components in `components/helpdesk/desk/team-status`,
rules in `lib/helpdesk/status-teams`). The Status page itself is unchanged
and stays the one place services are added.

- **One poll feeds every piece.** `TeamStatusProvider` (in `DeskShell`)
  asks `GET /api/helpdesk/team-status` once a minute while the tab is
  visible and when it comes back; the pill, the pop-ups and the queue
  banner read its answer. Never a second poll per piece.
- **The top-bar pill** sits left of **CompassDocs**. While a followed
  service is degraded or out it is a `rounded-full border h-8` button in
  `notice-warn` (degraded) or `notice-error` (any outage) with a
  `StatusDot`, "N services affected" (the number alone under `sm`) and
  `ChevronDown`; otherwise a quiet `Activity` icon button
  (`data-tt` "Service status") with a green dot. It opens a `Popover`
  (`role="dialog"`, "Your teams' services"): "Services for {teams}", "From
  the Status page · checked 2m ago" (vendor feeds only), one row per
  service (dot, name, detail or "All systems normal", the state chip),
  then a hairline footer: where services are chosen (a link to Desk
  settings → Teams for `teams.manage`, a **Choose services for {team}**
  button opening the same editor in a dialog for a team's lead, or "Your
  team lead chooses these services.") and **Status page** with
  `ExternalLink` in a new tab. An agent sees only their teams' services,
  and nothing at all without the workspace's `status.read` (the Status
  page's own permission): no pill, pop-ups, banners or notices.
- **State colors** are `StatusDot` (emerald operational, amber degraded,
  red outage, sky maintenance, slate unknown; decoration only, the state is
  always written beside it) and `stateTone()` for chips (`ok`, `warn`,
  `error`, `info`, `neutral`). Copy comes from `stateSentence()`: "is
  degraded", "is down", "is operational again".
- **Pop-ups** are cards, not toasts: fixed bottom-right under the toast
  host (`z-40`, `w-[min(25rem,calc(100vw-2rem))]`, `shadow-modal`,
  `bg-surface` with an amber, red or emerald border), at most three, in an
  `aria-live="polite"` region. A down card: `CircleAlert`, "{service} is
  degraded", "{detail}. Started 10:14, 3 new tickets mention mail since.",
  a `sm` primary **Declare major incident** with `Siren` (only when the
  agent may run incidents in that team; once a major incident is open for
  the service, a `sm` secondary **Major incident #N** link to it instead,
  never a second declare) and a `sm` secondary **View
  details** (opens the pill's popover), and a 28px `X` with an
  `aria-label` naming the service. A recovery note (`CircleCheck`, "Back
  to normal at 11:02…") follows only for those who saw the pop-up; a solve
  ask (`Siren`, "{service} is operational again" or "is under
  maintenance", **Solve incident and linked tickets** / **Not now**) goes
  to the people who can still run the incident. Trouble that returns
  within ten minutes is the same spell: no second pop-up or bell. Dismissing is remembered on the server, one
  pop-up per person per episode.
- **The queue banner** opens a team's list (under the list header, above
  the bulk bar) while a followed service is degraded or out: `notice-warn`
  or `notice-error`, `role="status"`, the dot, "**{service} is degraded**
  since 10:14", the detail, then `sm` secondary **Declare major incident**
  (`Siren`; or **Major incident #N** when one is open for it) and **Hide for today** (`EyeOff`; per person, until the end of
  their day). Pop-up level "off" still shows it.
- **Choosing services** (Desk settings → Teams, the "Status services for
  {team}" section beside "Reply targets"; the same `TeamStatusServices`
  editor in the lead's dialog): one sentence on what agents get, a house
  table (follow checkbox labeled by the service's name, **Service**,
  **Now** chip, **Pop-up for** `Select dense` shown only when ticked:
  Outage and degraded, Outage only, Off (banner only)), then "Need another
  service? Add it on the Status page…" and one **Save** (disabled until
  something changed). Saving toasts "{team}'s status services saved."
- **Declaring from a service** reuses W1's dialog with `fromStatus`: the
  lede "Started from the Status page: {service} is degraded.", the title
  and auto-link words prefilled, "Link the N open tickets that mention
  {word} since 10:14" in place of the selection card, and "Solve the
  incident's tickets when {service} is operational again (asks first)".
  Nothing is ever solved without a person's click.

## Helpdesk: recurring tickets and time tracking

Recurring tickets and the Time card (1.19.1, agent V8). Components live in
`components/helpdesk/desk/recurring` and `components/helpdesk/desk/time`.

- **Recurring tickets** (`/desk/settings/recurring`, rail icon `Repeat`)
  is the two-pane settings recipe: the schedules in a `padding="none"`
  card holding a `table-fixed` house table (Schedule · Next), each row one
  `button` stretched over the row (`after:absolute after:inset-0`,
  `aria-current`), the chosen row `bg-compass-50`; the title is the
  subject without its placeholders and the second line `text-xs
  text-slate-500` "Team · first Monday". A paused schedule's Next is a
  `neutral` `sm` chip **Paused**. **New schedule** is the page header's one
  action. Under `lg` the editor stacks below the list and a row click
  scrolls it into view.
- **The editor** is one card (`id="recurring-editor"`): Subject (the
  placeholders as help), Description, Team and Assign to, then
  **Repeats** as a `Segmented` (Daily, Weekly, Monthly, Custom; never tabs)
  with the pattern row under it as plain words and controls ("First
  Monday at 09:00", "Every 2 weeks from … at …"). Weekday picks reuse the
  bordered checkbox labels of §Helpdesk: desk notifications (short day
  visible, full name `sr-only`); months are behind a checkbox "Only in
  some months" and use the same labels at `text-xs`. The holiday choice is
  the mock's checkbox ("…open it on the next working day"); unticked, a
  select offers Skip that date / Open it anyway.
- **The preview** is one `text-xs text-slate-500` line under Priority and
  due, `aria-live="polite"`: "Next three: Mon Dec 7 · Tue Jan 5 (moved
  from Mon Jan 4, New Year closure) · Mon Feb 1", computed by the server
  with the team calendar's holidays. While a changed pattern loads it says
  "Working out the next dates…", never the old dates.
- The action row is right-aligned as in the approved mock: Delete (ghost,
  `hover-danger`, pushed left with `mr-auto`), the amber "Unsaved changes"
  state, **Open one now** (secondary; it saves first when there are
  changes) and **Save** (primary). Hidden in print.
- **The Time card** sits in the ticket's side column above Related: the
  `Timer` eyebrow "Time", the clock in `text-2xl font-bold tabular-nums`
  (`role="timer"`, `text-slate-500` while stopped) with a secondary `sm`
  **Stop** (`Square`) or **Start** (`Play`) beside it, one `text-xs` line
  ("Timer running · you", or a link to the ticket the agent's timer runs
  on), then the entries as hairline rows ("You · today", "Ana Kowalski ·
  investigation", the minutes `font-bold tabular-nums` on the right), the
  total, and a full-width secondary **Log time** (`Plus`). Durations read
  "45m", "1h", "1h 25m" (`formatMinutes`).
- **Entry controls** (Edit `Pencil`, Delete `Trash2`, quiet 24px icon
  buttons with `aria-label` and `data-tt`) appear only on entries the
  person may change. Where a pointer hovers they are `w-0` until the row
  is hovered or a control inside it has focus, so names keep their room;
  on touch they always show. Log time and Edit use `formDialog` (Hours,
  Minutes, Note); Delete asks with `confirmDialog({ danger: true })`.
- **Ask for time on solve** is a `Toggle` on the team's card in Desk
  settings → Teams. Solve then opens a `formDialog` "Log your time before
  solving?" (the running timer prefilled); Cancel keeps the ticket open,
  empty fields solve without logging. Requesters never see time.

## Helpdesk: import

Desk settings → Import (1.19.1, `components/helpdesk/desk/settings/import`):
tickets from a Zoho Desk export or a CSV file, in a fixed sequence of
steps. The first wizard in the desk; reuse it for any flow where nothing
may be written until the person has seen what will happen.

- **Step indicator.** An `<ol aria-label="… steps">` of `li` rows above the
  step's card, never tabs: a 24px circle and the label. Done steps are an
  emerald circle with `Check` (`bg-emerald-100 text-emerald-700`, dark
  `emerald-500/15` / `emerald-300`) and an `sr-only` "(done)"; the current step
  is `bg-compass-600 text-white` with a `font-semibold` label and
  `aria-current="step"`; later steps are `bg-slate-100` numbers. It wraps on
  a phone and is `print:hidden`. Steps are not links: the flow moves with
  its own buttons ("Back to mapping", "Run the dry run").
- **One card per step.** The step's card opens with the file name
  (`text-base font-semibold`) and a `text-slate-500` summary line
  ("Zoho Desk export · 4,812 tickets · …"). Mapping rows are a divided list:
  the source value and its ticket count on the left, the control on the
  right (`sm:w-80`), stacking under `sm`.
- **Dry-run tiles.** Four count tiles (`rounded-xl` bordered, `text-2xl
  font-bold tabular-nums` number, `text-sm` label), two per row on a phone
  and four from `xl`. A skipped count links "see why" to the CSV download.
  Under them, one `text-slate-500` line of the smaller counts.
- **The reassurance strip** ("Safe to run again… No emails are sent") is an
  info tint, `notice-info` (1.20.27; before it, a hand-written border that
  glared in dark mode) with a `text-compass-600` lucide icon. It states a
  promise, so it is never amber.
- **A background job** shows a `role="progressbar"` bar (`h-2`, compass;
  emerald when done, red when failed) under an `aria-live="polite"` line
  ("Importing tickets: 1,240 of 4,812"), the status as a chip, and
  **Stop import** (`danger`) while it runs, **Resume import** after a stop
  or failure. The page polls; the job id travels in the address (`?job=12`)
  so a reload returns to it, and the page loads the job before its first
  render so step 1 never flashes.
- **A check in the background** (1.19.2, mock e1: the dry run, or reading
  the export again after a column change) replaces its step's card while
  it runs: a `Spinner` and "Checking your export" (or "Reading your export
  again") with the file and ticket count at the end of the row, the `h-2`
  compass bar, under it "13,800 of 30,000 tickets checked · about 3 minutes
  left" (`aria-live="polite"`) and the percentage at the end; for a dry run
  four count tiles with the label *above* the number ("To create", "To
  update", "Contacts matched", "Skipped so far"; `text-xl font-bold
  tabular-nums`), then the info strip with `Bell`: "You can leave this
  page. We'll tell you in the bell when the dry run is ready." and, for a
  dry run, **Stop** (secondary) beside the import button waiting disabled
  with the count so far. A rescan has no Stop. The time left appears only
  once there is a pace to go on (`importTimeLeft`). A check that failed
  shows its reason as a `notice-error` on the map step.

## Helpdesk: canned responses

Text-only snippets (1.19.2), separate from macros: inserting one never
changes the ticket. Components: `desk/ticket/CannedPicker.tsx` (the
composer's picker), `desk/settings/CannedSettings.tsx` and
`CannedBodyEditor.tsx` (the library); the pure rules are
`lib/helpdesk/canned-shared`.

- **An inline trigger keeps the typing in the box, and never eats it.** `;`
  at the start of a word arms the picker; it shows *under* the composer
  toolbar (anchored on the Canned response button, `side="bottom"`,
  scrolled into view) only once two letters follow and a response's
  **name or folder** matches (`inlinePickerShows`; the text is not
  searched here). Until it shows, every key is the box's own: ` ;` then
  Enter is a line break, `;D` stays a wink. The agent keeps typing in the
  reply box and the picker's search row mirrors what follows the `;` (with
  a `;` `kbd` at its right). ↑/↓ move the active row, Enter or Tab inserts
  it in place of `;query`, Escape (the overlay stack) closes and leaves the
  text; keys during IME composition (`isComposing`, keyCode 229) are never
  taken. A refused insert (the response was deleted or moved) inserts
  nothing: the server's sentence is a toast and the list reloads. While it is open the textarea carries
  `aria-controls`, `aria-autocomplete="list"` and `aria-activedescendant`,
  and a polite `sr-only` line says how many match. Never fire mid-word or
  in a URL (`cannedTrigger`): the `;` must follow the start, a space or a
  line break, and the query must start with a letter or digit, so `; ` and
  `;)` stay punctuation. Triggers never overlap: `/` (empty box, macros),
  `;` (canned responses), `[[` (articles).
- **The picker** is a `Popover` (`p-0`, `w-[min(29rem,calc(100vw-2rem))]`)
  with a search row, a `role="listbox"` of `role="group"` sections headed
  in `RAIL_GROUP_TEXT` (the ticket's team, other teams, Workspace, Mine),
  options with `MessageSquareText`, the title (`font-medium`) and a
  two-line preview in `text-xs text-slate-500` (placeholders shown as
  written), an `↵` `kbd` on the active row, and a footnote under a
  hairline: "Inserts text at the cursor. Canned responses never change the
  ticket; use a macro for that." From the button, the search row is a real
  `role="combobox"` input.
- **Save this text** (1.29.8, `SaveCanned`): with text in the reply box the
  picker opened from its button ends in "Save this text as a canned
  response", a small dialog with Name, Text (the requester's first name turned
  back into its placeholder) and Shared with. Who may share with whom is the
  library's own rule and route.
- **Placeholders as chips.** In the library editor the text is a
  `role="textbox" aria-multiline` contenteditable in the house control
  recipe (`controlClass`) where each `{{tag}}` is a neutral `Chip`
  (`contenteditable="false"`, `data-ph`) reading in words ("requester
  first name", "ticket number", "my first name"); the chips under it
  insert one at the caret. The stored value stays plain text with
  `{{tags}}`. An unknown placeholder, or a stray `{{` / `}}` (a one-brace
  typo), is refused on save and left out on insert, so a reply never
  carries raw braces.
- **The library** (Desk settings → Canned responses, `MessageSquareText`):
  the filter row is a `Segmented` (All, Workspace, each team, Mine; a
  `Select` when there would be more than five), a search box and a primary
  **New**; the table's Shared with is a neutral chip ("Only me", the team,
  "Workspace"), Folder an ink cell with `Folder`, Used (30 days) a number
  (both columns hidden under `sm`), and a quiet pencil (`Eye` for a row the
  viewer can read but not edit). The editor is a card under the table,
  headed in the eyebrow tier ("Editing · {name}"), never a modal, with
  Save, Cancel, "Unsaved changes" and a ghost Delete on the right.
  Managers also get a "Deactivated people's personal responses" card: who
  and how many (never the text), each with a ghost Delete that asks first.
- **Deleting a team** says how many canned responses go with it in its
  confirm dialog (`cannedTeamDeleteNote`).

## Helpdesk: checklists

Checklists on tickets (1.19.2, agent W3; mock-ups c1 and c2). Components
live in `components/helpdesk/desk/checklists`.

- **The short card** (1.43.0, `ChecklistCard`): on a ticket each checklist is
  its own `CARD_CLASS` section between the workflow banners and the
  conversation, and it stays short so the reply box stays close. The head is
  the eyebrow tier with `ListChecks` and the name, "12 of 40" and, when
  something is late, "1 late" in `ink-danger`, then a More menu (**Add an
  item**, **Remove checklist**). Under it a 6px progress bar (`bg-slate-100`
  track, `bg-compass-600` fill, `role="progressbar"`). Then the **next open
  items**, late ones first: four when the ticket has one checklist; with
  several, three on the first unfinished one and only the head on the
  others. A full-width quiet footer button **Show all 40** (`ChevronRight`,
  `aria-expanded`) opens every item in place, in its sections, each
  section's finished items folded behind "6 finished". It is left out when
  nothing would be added.
- **An item's row** is a hairline row: a native checkbox
  (`accent-compass-600`) with its own label, a `warn` `sm` chip **Required**
  while open, then its person (`UserAvatar` and name; else its team) and its
  date: "due Jan 15" in `text-slate-500`, or an `error` `sm` chip "1 day
  late". On a phone person and date go under the title. A done item is
  struck through in `text-slate-500` (never 400) with who ticked it. A note
  shows under the title in `text-xs text-slate-600` with `StickyNote`. The
  row's More menu holds **Who, when and a note…** (a `Modal`), **Can't be
  done…** (`promptDialog`, a reason is asked for) and its way back.
- **Can't be done** is an answer, not a tick: the row shows `Ban` and the
  reason, it counts as settled in "12 of 40", and a required item no longer
  holds up solving. The ticket's owner is told.
- **In the queue** a card carries one quiet chip, `ListChecks` and "12/40",
  `error` when an item is late and `ok` when all are settled. A ticket
  without a checklist shows none.
- **My steps** (`/desk/steps`, `ListTodo`, in the desk's sidebar under
  Tickets, with a badge for what is late or due today): a `Segmented` (**Mine**,
  **Nobody has it yet**) and the groups Late, Due today, Coming up and No
  due date, in the eyebrow tier; an empty group is not shown. A row is the
  checkbox, the title, what it belongs to, and the date as on the card.
  Ticking takes the row away at once with an **Undo** in the toast. An item
  on a ticket the person can't open names the ticket as text, not as a link.
- **Choosing who does it** is `ItemWho`: a quiet button with the choice in
  words that opens a searched list (Anyone, the ticket's owner, teams,
  people). **Choosing checklists** in another setting (a rule, a macro, a
  recurring ticket, a workflow's task) is `ChecklistField`: a `Field` with
  `ChecklistPicker`, up to five.
- **Ticking is optimistic**: the box changes at once and goes back if the
  server refuses. A closed or merged ticket's checklists are read-only.
- **The side card** "Checklists" lists each one's name (an in-page link
  to its card) and `n/total` in `font-bold tabular-nums` (`ink-warn`
  while required items are open), then a full-width secondary **Add a
  checklist** that opens a picker menu (§Overlays and modals) of the
  library, each option's hint "7 items · 2 required". An empty library
  is a `SectionEmpty` with "Set one up" for people who manage it.
  The limit (ten) is for adding, as with assets (1.19.4): at ten or more
  **Add a checklist** is the same button `disabled` inside `Tooltip`
  ("A ticket holds up to 10 checklists."), and the server refuses an
  eleventh by hand. A merge moves every checklist, so a ticket may hold
  more than ten; the card lists them all and the solve check reads every
  one. A request type or workflow that would add one past ten leaves an
  internal line instead ("The workflow didn't add the checklist "…": a
  ticket holds up to 10 checklists. An agent can remove one and add it
  by hand.").
- **A refused solve** (every path: Solve, `e`, Send and set Solved, a
  macro, bulk edit, the Claude connector) says "Finish the required
  checklist items first: "…", "…" and 2 more." The desk toasts it and
  scrolls to the first checklist with an open required item, focusing it.
  The sentence's prefix (`CHECKLIST_BLOCK_PREFIX`) is how the desk tells
  it from a task's hand-off 409, which opens Mark done instead.
  On a team that asks for time on solve, the desk checks first
  (`checklistsHoldSolve`): a blocked solve never opens "Log your time" or
  stops the timer. A reply sent while an item was unticked meanwhile is
  still sent, with a second toast "Sent, but the status didn't change."
- **The library** (Desk settings → Checklists, `ListChecks`; Request types
  uses `List`): a house table (Checklist · Items · Added automatically to
  · Used; Items and Used fold into the first cell's second line under
  `sm`), each row a stretched button (`aria-current`, `bg-compass-50`)
  as in Recurring tickets, with a More menu above it (`relative z-10`) for
  **Duplicate** and **Delete** (1.40.0). A copy opens unsaved and with no
  request types, so no request gets both. **New checklist** is the header's
  action. Deleting follows §Desk settings, "Deleting a setting".
- **The editor** is a card under the table, headed in the eyebrow tier
  ("Editing · Leaver: IT"), never a modal: Name, then the items as
  hairline rows. Each row: a `GripVertical` grip (drags with a pointer;
  clicked or from the keyboard it opens the moves, see "Moving in a long
  list"), the title as a borderless input that shows its border on hover and
  focus (Enter goes to the next item or adds one), then the item's state
  in words (**Required** `warn` chip, the owner team and "Due +2 days" as
  `text-xs text-slate-500`), a quiet `SlidersHorizontal` that opens a
  popover (Required `Toggle`, Owner team, Due in business days) and a
  quiet `X` remove. **Add item** is a secondary `sm` button. **Sections** (1.43.0):
  **Add section** puts a heading row (its name as a borderless input, the
  count, a More menu to add, move or take the heading off) above its items;
  an item moves to another from its own menu or the bulk bar. "Add it
  automatically" lists request types as bordered checkbox labels, and the
  workflow tasks that add it read-only beneath.
  **Pasting a list** (1.40.0, `pastedItems`): several lines pasted into an
  item become an item each, without their bullets, numbers or boxes; an empty
  item takes the first. The notice counts them, says how many didn't fit, and
  has Undo, which takes back only what was pasted. One line pastes as text.
  **Select items** (1.40.0, a ghost `sm` toggle, `ListTodo`, `aria-pressed`)
  puts a checkbox on each row and a `bg-slate-50` bar above the list: how many
  are selected, then a `dense` select each for the owner team, the due date
  and Required. A select acts as it is picked and shows its name again; they
  are `disabled` while nothing is selected. Use it wherever one setting is
  given to many rows of a form; rows that are records keep the queue's bulk bar.
  The action row: ghost
  **Delete** (`hover-danger`, `mr-auto`), amber "Unsaved changes",
  primary **Save checklist**.
- **Drafts from Claude** (1.20.14): a checklist Claude drafted and nobody
  has published carries an `accent` `sm` chip **Draft from Claude** under
  its name in the table; one with changes waiting, **Changes from
  Claude**. Its editor opens with the draft strip under the heading: the
  dashed `ClaudeDraftCard` box (`Bot` avatar, "Draft from Claude" or
  "Changes from Claude", "asked by {person} · {RelativeTime} · not
  published") and one sentence on what stays unchanged until it is
  published. The editor shows the draft's content. Action row for a new
  draft: ghost **Discard draft** (`mr-auto`, `hover-danger`),
  secondary **Save draft**, primary **Publish checklist**; for changes:
  ghost **Delete**, secondary **Discard changes**, primary **Publish
  changes**. A draft is in no picker and adds itself to nothing ("Request
  type X (once published)" in the table).
- **Claude in the desk's checklist cards** (1.20.14) are the panel's Apply /
  Skip cards with `ListChecks`: a tick card lists every item (the list
  scrolls past `max-h-48`), each with a `neutral` `sm` **Tick** /
  **Untick** chip, and a `warn` **Untick (required)** for a required item
  (unticking it holds the ticket open again); a draft card lists every
  item with a `warn` **Required** chip where it applies, and its primary
  button is **Save as draft** (the decided chip reads "Saved as draft",
  with a "Review in Checklists" link).
- **Claude in the desk's macro card** (1.20.15) is the same Apply / Skip
  card with `Zap` (the composer's Macro icon), titled 'Apply the macro
  "{name}" to #{number}', with no hint line (Claude's own words never
  appear on it). Under it, what Apply will do as plain lines with no chips
  ("Sends this reply to the requester as you", "Sets the status to
  Solved", "Adds the tag vpn"; a newbie's reads "Sends this reply for
  review first"), then the reply itself as a quote: `border-l-2
  border-compass-300` (`compass-500/60` dark), `pl-2`, `text-xs`,
  `line-clamp-4`, `aria-label` "The reply it sends"; a long one has a
  text button **Show all** / **Show less** (`aria-expanded`, `text-xs
  font-medium text-compass-700`) that opens it in full (`max-h-80`,
  scrolls). Claude proposes a macro only for the open ticket, and Apply
  works only with it open. While a card's decision is in flight its
  Apply and Skip are `disabled`.
- **Drafts from Claude beyond checklists** (1.20.16): Categories,
  Rules and Recurring tickets use the same pieces as Checklists.
  The strip is the shared `ClaudeDraftStrip` (settings/ClaudeDraftStrip:
  dashed `compass-300` box, `Bot` avatar, "Draft from Claude" or
  "Changes from Claude", "asked by {person} · {RelativeTime} · not
  published", one sentence on what stays as it is). Rows carry the
  `accent` `sm` chip. A new automation or schedule is saved off or
  paused: its row has no Turn on (an automation shows a secondary `sm`
  **Review** instead), the recurring editor hides "Schedule is on" and
  Open one now, and the action row is ghost **Discard draft**
  (`mr-auto`, `hover-danger`, confirmed), secondary **Save draft**,
  primary **Publish rule** / **Publish schedule** (publishing switches it
  on). Changes beside a live one: secondary **Discard changes**, primary
  **Publish changes**; Publish is never a form's default (Enter saves a
  draft at most). Categories show the draft above the list: each change
  a bordered row (a label, its name in a `TextInput`, sub-categories
  comma-separated for a new category, a quiet `X` "Take this change
  out"), then ghost **Discard changes**, secondary **Save draft**
  (enabled when edited), primary **Publish changes** (confirmed when it
  renames). `?id=` opens the rule or schedule, and scrolls to and tints a
  category row (a rule opens on its own page, `/desk/settings/rules/a12`).
  An automation's strip also holds **What this rule will
  do** (a bordered `bg-surface` box, `text-xs`, the server's plain words:
  When, If, Then and each action, naming who is assigned or notified and
  which macro reply is sent), read-only above the sentence of chips; the
  chips show every action a rule can carry (each desk agent by name, a shared macro by name even when the reviewer can't
  manage it). The strip's line adds "edited by {person}" once someone has
  edited the draft.
- **A chosen entry that was deleted** (1.20.30, the rule editor):
  a list to tick (If → Team, Request type) that still holds a deleted one
  ends with a `warn` `md` chip "A deleted one" (or "2 deleted") and a
  remove `X` (`aria-label` "Remove what was deleted", `data-tt` "Remove");
  a picker (Then → Move to a team) lists it as "A
  deleted team" so it can be changed. Never hide such an entry: a save
  would send it back unseen. What the save drops by itself is appended to
  the save's toast in the server's words.
- **Claude in the desk's settings draft cards** (1.20.16) are the
  checklist draft card's shape with `FolderTree` (categories), `Bot`
  (an automation) or `Repeat` (a recurring ticket): the title, the hint,
  then the draft in plain lines with no chips ("When a ticket is
  created", "If it mentions "vpn"", "Then move it to Network"). The
  primary button is **Save as draft**; the decided chip reads "Saved as
  draft" with a "Review in Categories / Rules / Recurring tickets"
  link. Save as draft is claimed by the settings route (one card, one
  draft), and is `disabled` while its decision is in flight, as Apply is.
- **A task's settings in the workflow builder** have a "Checklists" section like
  "If the team can't do it": rows naming each chosen checklist with its
  item count and a quiet `X`, and a secondary `sm` **Add checklist**
  picker.
- Requesters, CCs and portal customers never see checklists: no
  requester route returns them and every timeline line is internal.

## Helpdesk: rules

Everything that acts on tickets by itself, on one page (1.44.0,
`desk/rules`, `/desk/settings/rules`): the assignment rules and the
automations. They stay two kinds underneath; the page never makes a person
learn that.

- **The list** has a part for each: **Who gets a new ticket**, then
  **Everything else**, each an `h3` and a `text-xs text-slate-500` line on
  when it runs, over an `ol` in run order. One numbering runs through both,
  because that is the order they run in. A row is §Helpdesk: desk settings, "A rule
  in the list", and its name is the link to the rule's page. Move up, Move
  down, the grip (pointer only) and More → Move to… stay inside a part.
- **Two rules that disagree** say so on both rows and while one is being
  written (`DisagreeNotes`: amber `text-xs`, `TriangleAlert`): which sets
  what, which comes after and changes it, and a link to the other. Only
  rules that are on count, and only ones the reader may see are named.
- **A rule that moves a new ticket whatever team it has** says so under its
  sentence (`MovesPickedTeam`: `text-xs text-slate-600`, `Info`), with one
  secondary `sm` button, **Only when no team is set**, that adds the
  condition. Who may only look gets the line without the button.
- **With no rules yet, ready-made ones come first** (`RecipeCards`: a grid
  of bordered cards, an accent icon, a bold name and one line on what it
  does), then a secondary **Start empty**. A new rule's page shows them too,
  until something is written. A recipe never turns anything on, and opens the
  first thing it leaves for the person to fill in.
- **Someone who may only look** gets the same list and page with nothing to
  press: no New rule, `Eye` **Look** in place of the row's buttons, the
  sentence as plain bordered words (`RuleToRead`), and "You can look, not
  change." in the subtitle. The server holds the line.

### A sentence of chips

A setting that reads as a sentence ("When … and … then …") is written as
chips (`desk/rules/RuleSentence`), never as a form with every field open.

- **A row per part** (When, If, Then): a bordered card, the word in
  `text-sm font-semibold` on the left (`w-12`; above the chips on a phone),
  the chips beside it, and **Add a condition** / **Add an action** under a
  hairline, each a `PickMenu`.
- **A chip is a button** with the whole phrase on it ("Give to HR, in
  turn"), `min-h-9` (`min-h-11` on a phone), `rounded-lg`, accent tint.
  Dashed slate with "…" while it has nothing set ("Move to a team…"); red
  border once a save found it missing. `aria-expanded` and `aria-controls`
  point at its panel.
- **Its settings open under the row, in place**, one at a time (`bg-slate-50`,
  a hairline above): never a modal, so the sentence stays in view and changes
  as they do. Opening puts the cursor in the first field; Escape or **Done**
  closes and puts it back on the chip; **Remove** (ghost, `hover-danger`)
  takes the chip out.
- **All of these / Any of these** is a chip of its own before the
  conditions, from the second condition on.
- **A save that can't go through** opens the first chip that stops it, with
  the reason under its settings (`role="alert"`).
- **No name is asked for**: left empty, the rule is called what the
  placeholder says ("Move to HR: “payroll”").
- **Beside it** (18rem from `lg`, else under): **Try it on recent tickets**
  (`TryCard`: a button, and a ticket's number with **Check**, which answers
  each condition with a `Check` or an `X`), then what it did lately
  (`HistoryCard`, 30 days). Only the reader's own tickets, only reading, and
  a line says so. Changing the rule takes the answer away.
- **A new rule has two saves**: secondary **Save, keep off**, primary
  **Save and turn on**. A saved one has **Turn off** / **Turn on** (at once)
  and **Save**.

### Who would get a new ticket?

A card under the list, for who manages these rules (`TestTicket`): a
`Segmented` (a made-up ticket / a ticket number), the sample's fields, a
`secondary` **Test** button, then one result sentence and **Rule by rule**
lines (a `Check` in `ink-ok` or a slate `X`, plus an `sr-only` "matched" /
"no match").

## Helpdesk: automations, subject and body

Rules that read the subject and the body and change the requester (1.20.33,
`desk/settings/AutomationBodyFields`; the matching is
`lib/helpdesk/automation-body-shared`, shared with the server). Each part
is what its chip opens in the rule editor (§Helpdesk: rules).

- **Subject** and **Message** are conditions with "says any of", "doesn't
  say any of" (a `Textarea`, one phrase a line; any case, exact text, part of
  a word counts) and "matches a pattern". **Words in the subject or message**
  stays whole words. Only two of the same kind at once are refused: one chip
  holds them all.
- **A pattern** (`PatternField`) is a `font-mono` `TextInput` (`maxLength`
  200), a "Match case" checkbox under it, then the Try it box.
- **The Try it box** (`PatternTester`) is a closed `<details>` whose summary
  reads "Try it" (`text-xs font-medium text-compass-700`). Open: a
  `rounded-lg border bg-canvas p-3` panel with a labeled `font-mono
  text-xs` `Textarea` ("Sample text", capped at 20,000 characters) and an
  `aria-live="polite"` result under it: a `ok` `sm` chip **Matches** and
  the matched text in `font-mono`, then an `ol` "Capture groups" ("Group 1:
  LT-0042", "took no part" in `text-slate-500`); a `neutral` `sm` chip **No
  match**; or the refusal sentence in `text-red-600`, the same sentence the
  save gives. It runs in the browser with the server's own engine and
  functions (loaded the first time it is used, 150ms after typing stops)
  and says that nothing is sent. Where a pattern must have one group (Copy
  a value), it also says in `ink-warn` when there is none, or more than
  one. Any later tester (a label, a template) follows this recipe.
- **"Change the requester"** is a `fieldset` in its action's panel: a `sm` `Segmented` (Leave as it is / To a person /
  From the message, `flex-wrap`), then one `text-xs text-slate-500`
  sentence that it works only when a ticket is created or the requester
  writes, and that rules leave a requester an agent set by hand. With
  another When chosen, a `role="alert"` `text-xs text-red-600` line says
  so (the save is refused with the same sentence). To a person: the people `EntityPicker`
  (or the picked row with **Change**), "Or an email address (optional)"
  with a help sentence on outside senders, and "Keep the previous requester
  as a CC"; with an address typed, a "Name (optional)" field shown for
  someone outside the workspace. A person a saved rule names who is no longer in the picker
  shows as a `warn` `md` chip "A deleted person" in that row, never hidden
  (§A chosen entry that was deleted). From the message: one sentence on
  what it is for, "Where to look" as two radios (After a label, on the same
  line / The first address in the message), Labels (comma-separated,
  "From:, Email:" by default), **Only for messages from** (required; a
  `Textarea`, one address or @domain a line, whose help says in a sentence
  why: otherwise anyone could write "From:" with someone else's address),
  "Only accept addresses at (optional)", the two checkboxes (Keep the
  original sender as a CC, Allow addresses of desk agents), and one closing
  `text-xs` sentence on what is never picked and that a skip is noted on
  the ticket. A missing scope is the field's own error once a save was
  tried, the server's sentence on a refusal.
- **"Copy a value into a field"** is the next full-width `fieldset`: a
  sentence on what a misfit does, then an `ol` of bordered rows (`p-3`),
  each a `sm:grid-cols-2` grid (From, Find it, the Label or the pattern
  field with its own Try it, Into, "Only if the field is empty") and a quiet
  `X` (`hover-danger`, `aria-label` "Remove copy N", `data-tt` "Remove") at
  the right. **Into** lists the custom fields of the rule's desk
  department's teams and of all teams ("Asset tag (Short text)"), then
  "Add as a tag"; a field the rule names that isn't offered stays listed
  with why ("(archived)"), and a deleted one reads "A deleted field". **Add
  a value to copy** is a secondary `sm` `Plus` button, `disabled` inside
  `Tooltip` ("A rule copies up to 10 values.") at the limit.
- **What a rule couldn't do** (no usable address, a sender who failed the
  sender check, a value that doesn't fit its field) is one agents-only
  activity line on the ticket in the rule's name, written once per reason;
  never a note card, never a toast.

## Helpdesk: before you solve

Requirement sets (1.20.5, `lib/helpdesk/solve-requirements`). Components
live in `components/helpdesk/desk/solve`. The words are **ticket**,
**solve** and **Before you solve**; never "close a case".

- **The settings page** (Desk settings → Before you solve,
  `ClipboardCheck`) is the list-then-detail pattern (§Settings pages):
  rows show the set's name, an **On** `ok` or **Off** `neutral` `sm`
  chip, one facts line ("IT Support · 2 ticket fields · 3 closing
  fields") and "Answered on 12 tickets" on the right from `sm`. **New
  requirement set** asks for a name, creates the set switched off and
  opens its page.
- **A set's page** stacks four cards over one `SaveRow` ("Save
  requirement set"): **Set** (Name, the On `Toggle`), **Applies to** (a
  `Segmented` "All tickets" / "Chosen teams and request types", then the
  checklist editor's bordered checkbox pills for teams and request
  types), **On the ticket** (a hairline list of checkbox rows, each a
  label and one help sentence; only the fields this install can meet are
  offered) and **Closing fields** (the request form's `FormBuilder` with
  `copy={{ noun: "Field", … }}`; never a second builder). Errors are
  inline `text-xs text-red-600` under the card's control after the first
  Save. Delete is the danger zone.
- **The dialog** ("Before you solve #1047", `CircleCheck`, the solve
  flow's promise-and-host recipe as `SolveMaintenance`) opens before any
  request changes the ticket. Under the subject and one lede sentence:
  an eyebrow **On the ticket** with a `Field` per missing ticket field
  (a `Select` for Owner and Team, the `CategoryFields` pair of Selects for
  Category and Sub-category (1.20.6, §Helpdesk: categories), a `TextInput`
  for Tag, a search plus a hairline list with `sm` secondary **Link** buttons for an
  asset, an input and a secondary **Log time**), then one eyebrow per set
  with its closing fields drawn by the request form's `FormFieldControl`.
  A setter that saves at once (Link, Log time) says so in its help line
  and becomes a `Check` row ("Time logged. Logged 25m."); everything else
  is saved by the primary. A requirement the dialog can't meet (a reply,
  a field the role may not change) is a sentence saying what to do.
  Errors are inline after the first submit, and a server refusal is a
  `notice-error` line above the actions. The action row is sticky at the
  bottom of the dialog's own scroll (`sticky -bottom-5 sm:-bottom-6`: the
  dialog's padding, so it meets the edge; a top hairline),
  Cancel then the primary, whose label says what happens: **Solve**, or
  **Send and solve** from the composer. Cancel changes nothing and never
  touches the composer's text.
- **Solve details** is a side-panel card in the eyebrow tier, above
  Properties, in the Request details recipe (`dt` `text-xs
  text-slate-500`, `dd` `text-sm text-slate-800`), read-only, with one
  `text-xs` line "Filled in by Ana 2h ago". With more than one set, each
  set's name heads its answers in `text-xs font-semibold`.
- **A refused solve** on a path that can't ask (bulk edit, the API, the
  Claude connector, an automation) says "Before you solve, this ticket
  needs: an owner, a linked asset, Resolution code and 2 more."
  (`SOLVE_BLOCK_PREFIX`; ticket fields in lower case, closing fields as
  named, up to four).
- Requesters, CCs and portal customers never see the answers: no
  requester route returns them and their timeline line is internal.

## Helpdesk: categories

Managed categories and sub-categories (1.20.6, `lib/helpdesk/categories`).
Components live in `components/helpdesk/desk/categories`. The words are
**category** and **sub-category** (hyphenated, never "subcategory" in
copy); a pair is written **Category › Sub-category** (`categoryLabel`).

- **A category is picked, never typed.** Nowhere in the desk is there a
  text box for a category: every place that sets or filters by one reads
  the admin's list through `useDeskCategories()` and offers it. Archived
  entries are left out of every picker; a value that is already held and
  no longer offered stays selectable, marked "(archived)" (a Select) or
  with the hint "Archived" (a picker menu).
- **On a ticket** (`TicketCategoryRows`): two rows of the properties card
  in its own recipe, **Category** and, only while the ticket's category
  has sub-categories (or the ticket has one), **Sub-category**. Each is a
  `PickMenu` (§Overlays "A picker menu") with **None** first; a category
  row's hint says how many sub-categories it has. For people who manage
  the list the menu ends with a separator and a `role="menuitem"` link
  **Manage categories** (`Settings`); with no categories at all the menu
  is one `text-sm text-slate-500` sentence ("No categories yet.") and,
  for them, **Add categories**. Picking another category clears the
  sub-category; the toast says what was set.
- **In a form** (`CategoryFields`: the request type editor, an
  automation's "Set the category", the queue's Filter dialog, Before you
  solve): two `Field`s with `Select`s, the second shown only while the
  chosen category has sub-categories. The caller passes the first
  option's words ("None", "Leave as it is", "Any category", "Choose…").
  With no categories the Select is disabled and its help line is "No
  categories yet." plus the **Add categories** link for people who manage
  the list ("An admin adds them in Desk settings." for everyone else).
- **Several at once** (`CategoryChecks`, an automation's "Category is any
  of"): a fieldset whose legend is the label, over a bordered list
  (`max-h-56 overflow-y-auto rounded-lg border px-3 py-2`) of native
  checkboxes: each category in `font-medium`, its sub-categories in a
  wrapping row indented under it. Ticking a category ticks and disables
  its sub-categories (the whole covers them); one help line under the
  list says so. Archived entries are offered here, marked, because old
  tickets still carry them.
- **The settings page** (Desk settings → Categories, `FolderTree`): the
  one primary **New category** in the header; a `CARD_CLASS` section (the
  rows hang menus, so not `Card padding="none"`) of `divide-y` rows. A
  category row is the Teams row's shape without the link: a 36px
  `bg-compass-50` tile with `Folder`, the name in `text-sm
  font-semibold`, a neutral `sm` **Archived** chip, one `text-xs
  text-slate-500` facts line ("12 tickets · 2 request types · 1
  automation", or "Not used yet"), then quiet 28px icon buttons: **Add a
  sub-category** (`Plus`), **Rename** (`Pencil`) and **More**
  (`MoreMenu`): Move up, Move down,
  Archive or Restore, Merge into…, Delete (`danger`). Moving is a menu. Sub-categories are a nested list under
  their category behind a hairline guide (`border-l border-slate-200
  pl-3`), each with the same facts line, Rename and More. Every change
  acts at once (a toast, then the list reloads); the page has no Save
  row. Names are asked for in `promptDialog`s that validate inline (a
  name the level already has, whatever its case, is refused before
  anything is sent). A `ListFilter` strip appears once the list passes
  eight. No categories: `EmptyState` with **New category**.
- **Delete, archive, merge.** Delete asks with `confirmDialog({ danger })`
  and is only for an entry nothing uses; on one that is used the dialog
  says what uses it and its confirm is **Merge into…**. Archive asks with
  a plain `confirmDialog` that says the tickets keep it. **Merge into…**
  (`CategoryMergeDialog`) follows the ticket merge dialog (§Helpdesk:
  merge and bulk edit): the title "Merge Printers into…" with `GitMerge`,
  a lede with the numbers, one `Select` (a sub-category's targets grouped
  by category in `optgroup`s, each group led by "Hardware (no
  sub-category)"), a **What happens** card (`bg-canvas`, eyebrow) listing
  exactly what the server will do, a `FormError` for a refusal, and a
  primary that says it: **Merge into Hardware**.
- **Refusals name the allowed values.** A category that is not on the
  list is refused with the list in the sentence ('"Printers" is not a
  category on the list. Categories: Access, Hardware.', cut after thirty
  with "and N more"); the desk never reaches that path, the API, the
  Claude connector and rules do.
## Helpdesk: custom fields

Custom fields per team (1.20.6, `lib/helpdesk/custom-fields`). Components
live in `components/helpdesk/desk/custom-fields`. The words are **custom
field**, **Agent only** and **Public**; a field has a **label**, a **kind**
and a **key**.

- **One set of kinds.** A custom field's kinds are the request form's
  (`HdFormFieldType`), checked by the same validators. The settings page
  offers seven and names them for a ticket (`CUSTOM_FIELD_KIND_LABEL`:
  Short text, Long text, Pick one, Yes / no, Date, Number, A person);
  never a second list of kinds or a second option editor.
- **The settings page** (Desk settings → Custom fields,
  `TextCursorInput`) is a list with a dialog editor (§Helpdesk: the desk,
  Settings): **New field** in the header, wrapped in `Tooltip` with the
  limit once it is reached. The list is a `padding="none"` `Card` in the
  order tickets show the fields. A row: the label in `text-sm
  font-semibold`, one `sm` chip for who sees it (**Public** `info`,
  **Agent only** `neutral`), then two `text-xs text-slate-500` lines:
  kind, options and teams ("Pick one · Laptop, Desktop · IT Support,
  Facilities"), and the key in `font-mono` with "Filled in on 12
  tickets". Row actions are quiet 28px icon buttons with `data-tt` and an
  `aria-label` naming the field: Move up, Move down (`ArrowUp`,
  `ArrowDown`, saved at once; focus stays on the button), Edit
  (`Pencil`), Archive (`Archive`, at once, toasted) and Delete (`Trash2`,
  `hover-danger`). The row wraps (`flex-wrap`, the actions `ml-auto`), so
  on a phone the actions drop under the text. Archived fields sit in a
  second card under a `SectionHeading` "Archived", with **Restore**
  (`ArchiveRestore`) and Delete only.
- **Delete asks and counts.** `confirmDialog({ danger: true })` says how
  many tickets hold a value and that archiving keeps them ("3 tickets hold
  a value for this field. Deleting it removes those values for good. To
  keep them, archive the field instead.").
- **The editor** is a `Modal` (`max-w-xl`): the request form's
  `FormBuilder` in its `single` mode (Label, Kind, Help line, Options; no
  number, no move or remove, no Required tick, no Add button), one
  `text-xs` line with the key in `font-mono` ("Key device_type. The API,
  webhooks and the Claude connector use it. It never changes."), a
  **Teams** fieldset (a `sm` `Segmented` "All teams" / "Chosen teams",
  then the bordered checkbox pills of the requirement set editor) and
  **Who sees it** as `RadioCards` (Agent only, Public, one sentence
  each). Errors are inline `text-xs text-red-600` after the first save; a
  server refusal is a `FormError`. While tickets hold a value the Kind
  list offers only kinds whose values read the same, and the key line says
  why.
- **On a ticket** the fields are one `CARD_CLASS` card in the side panel,
  right under Properties and Due (1.20.27), headed in the eyebrow tier ("Custom fields"),
  each row the label in `text-xs text-slate-500` over its value (an
  admin's label may be long, and a date or a serial number is never cut
  short beside it); the value is the Properties value button with a
  `ChevronDown`, left-aligned under the label, "None" when empty. A
  choice and a yes/no are `PickMenu`s with **None** first; text, a number
  and a date open `promptDialog` (empty clears); a person opens a small
  `Modal` with the request form's people picker; a long text reads under
  its label with a quiet `Pencil`. A role that can't work the ticket sees
  plain values without the chevron. A Public field carries a 14px `Eye`
  in `text-slate-400` after its label with an `sr-only` "(the requester
  sees this)", and one `text-xs` line under the rows says what the eye
  means. No field for the ticket's team: no card. Fields of other teams
  are simply not shown: never a disabled row, never "not available for
  this team".
- **The requester's side** (Get help and the customer portal): a
  **Details** card in the eyebrow tier, in the "Your answers" recipe,
  read-only, listing only Public fields that have a value. No value, or
  no Public field: no card.
- **Before you solve.** The set editor's "On the ticket" card ends with a
  `Field` "A custom field" (a `Select`, "Choose a field…"); a picked
  field joins the hairline list as a ticked row "A custom field:
  {label}" with one help sentence, and unticking removes it. The dialog
  draws a missing custom field under **On the ticket** with the request
  form's `FormFieldControl` (a yes/no as a `Select` of Yes and No, since
  No is an answer).
- Every timeline line of a custom field is internal, whatever the
  field's visibility. Agent-only fields never reach a requester: no
  requester route, email, portal page or export reads them.

## Helpdesk: assets

Assets on tickets (1.19.3; mock-ups i1 to i4). Snipe-IT is the source;
components live in `components/helpdesk/desk/assets`, the server in
`lib/helpdesk/assets` (sources behind `lib/helpdesk/assets/providers`).

- **A device's picture** is `AssetGlyph`: a lucide icon picked from the
  category and model (`assetIcon`: `Laptop`, `Computer`, `Monitor`,
  `Smartphone`, `Tablet`, `Printer`, else `Package`) in a `bg-compass-50`
  `text-compass-700` tile, 36px `rounded-lg` in cards and 48px
  `rounded-xl` as the asset page's masthead; in pickers and tables it is
  the bare `h-4 w-4 text-slate-500` icon. Never a product logo.
- **The side card** "Assets" (eyebrow with `Package`) sits under the
  requester's card. Its header action is a quiet text button **+ Link**
  in `text-compass-700`. Each linked asset is a hairline block: the
  tile, the name (`font-semibold`, a link to the asset's page) over
  "TAG · Snipe-IT" in `text-xs text-slate-500`, a quiet `X` Unlink
  (`aria-label` "Unlink TAG", `data-tt`), then a `dl` of Status (a `sm`
  chip: Deployed `ok`, ready `info`, pending `warn`, else `neutral`;
  `statusText` says "Deployed" for any checked-out asset), Assigned and
  Warranty ("Until Mar 2027" / "Ended Mar 2024"), then under a hairline
  two `text-xs` links: `History` "N earlier tickets on this asset" (to
  the asset's page) and `ExternalLink` "Open in Snipe-IT" (new tab, with
  an `sr-only` "(opens in a new tab)"). Nothing linked is a
  `SectionEmpty`. The card is absent when no source is set up and
  nothing is linked; a closed or merged ticket's links are read-only.
  **+ Link** shows only while a source is connected; at ten linked (a
  merge may bring more, the list just grows) it is disabled inside
  `Tooltip` ("A ticket can have up to 10 assets."). Unlink needs no
  source: it stays on an open ticket after Snipe-IT is disconnected, so
  a wrong or personal device link can always be removed.
- **The link picker** is a `Popover` (`role="dialog"`, `align="end"`,
  26rem) whose first row is a borderless search input with `Search`
  ("Asset tag, serial or name") as a combobox over a listbox. Groups have
  eyebrow headings: **Assigned to <requester>** first, then **Matching
  assets** once something is typed. A row: the bare icon, the name over
  "TAG · linked" (or the person, for a search hit), and the source as a
  `neutral` `sm` chip on the right; an already-linked row is
  `aria-disabled`. The footer line says what the search reaches ("Or
  search every asset by tag or serial.", or the narrower sentence when
  "Agents can search all assets" is off), or the source's error when a
  live lookup failed. With no source connected (the options answer
  `connected: false`, say after a disconnect in another tab) the listbox
  holds only a `SectionEmpty` with the notice ("Snipe-IT isn't
  connected. An admin can connect it in Desk settings, Assets."), with no
  groups and no footer line. The picker closes when the card reaches ten
  or loses **+ Link**, so an Unlink back under ten never reopens it.
  Arrow keys walk the pickable rows; Enter links.
- **The asset page** (`/desk/assets/[id]`) has a trail ("`Package`
  Assets › TAG", `ChevronRight` separators) instead of a back link, then
  the masthead: the 48px tile beside the `h1` (the device is the thing
  itself, so the tile replaces PageHeader's 24px icon, like a person's
  photo in the directory) and "TAG · serial … · from Snipe-IT", with a
  secondary **Open in Snipe-IT** on the right. Below, a two-column grid
  (`lg:grid-cols-[minmax(0,1fr)_20rem]`, stacked under `lg`): the
  **Tickets on this asset** card (a house table that scrolls sideways on
  a phone; ticket, requester, status chip, opened, time logged) and the
  **Details** and **Maintenance in Snipe-IT** (`Wrench`) side cards.
  Tickets the viewer may not open are never named: one `text-xs` line
  counts them. The same holds for maintenance: a record naming a ticket
  ("#1047") the viewer can't open, or an anonymized one, is left out and
  counted ("1 record from a ticket you can't open"). What CompassDocs
  posts to Snipe-IT never carries a subject: the title is "CompassDocs
  #N: <type>" and the note is the agent's own text. When the source can't be reached the page shows the
  cached details under a `notice-warn` line, never an error page.
  `/desk/assets` is the search behind the trail.
- **Desk settings → Assets** (`Package`) is one card per source. Its
  header is the tile, the source's name, one status line ("Connected ·
  1,284 assets · synced 6m ago", the last sync's error, "Syncing now")
  and a chip (Connected `ok`, Sync failed `warn`, Syncing `info`, Not
  connected `neutral`), with a ghost **Disconnect** (confirmed with
  `confirmDialog({ danger: true })`). A saved API key is never shown:
  the field reads as dots with `Lock` and a **Replace** link that turns
  it into an empty password input; changing the address asks for the
  key again and starts a new asset list (the old one's linked assets stay
  on their tickets as "no longer in the source", so a link never moves to
  another device with the same id). The solve behavior is `RadioCards`; **Test connection**
  (`PlugZap`) and **Sync now** (`RefreshCw`) are secondary buttons that
  toast the result, and the page polls while a sync runs. "Who sees
  assets" is a plain `Card` with the **Agents can search all assets**
  `Toggle`. One `SaveRow` for the page.
- **Microsoft Intune** (1.19.4; mock-ups i1 to i3) is a second source
  with no fields of its own: it signs in with the Microsoft 365 directory
  sync's app registration. Its card sits between Snipe-IT's and "Who sees
  assets": the `Laptop` tile beside a full-width `Toggle` whose label is
  **Microsoft Intune** (`font-semibold`) and whose help line reads "Uses
  your Microsoft 365 directory sync · 1,190 devices · matched to Snipe-IT
  by serial" (the last part only while Snipe-IT is connected). The switch
  applies at once, outside the page's `SaveRow`: switching on tests Graph
  first, and a refusal (most often the missing
  `DeviceManagementManagedDevices.Read.All` permission) stays on the card
  as a `notice-warn` `role="alert"` line with an "About this permission"
  link; switching off is confirmed (`confirmDialog({ danger: true })`)
  and follows Snipe-IT's disconnect rules. Without the license or the
  directory credentials the switch is `disabled` and the line says why,
  with a "Set up Microsoft 365 directory sync" link for the credentials
  case. While on, a `text-xs` line under it says when it synced, how many
  devices are shown as their Snipe-IT asset, and offers a ghost **Sync
  now** (`RefreshCw`).
- **One asset per device.** A device Intune manages whose serial a
  connected Snipe-IT asset has is shown only as that asset: on the side
  card it gains an **Intune** row in the `dl` ("Compliant · seen 2h
  ago", `intuneSeenLine`); in the picker it reads as its Snipe-IT asset
  (an Intune device's own line adds "Intune: compliant"); on its page the masthead says "from Snipe-IT, matched to
  Intune" (`sourceLine`) and Details end with "Intune: Compliant · macOS
  15.2" (`intuneOsLine`). The Intune line shows only while Intune is on.
  A device only Intune has is an asset of its own with an **Intune** chip:
  Intune has no tags, so the serial stands where the tag would ("SERIAL ·
  Intune"), its page adds "Last seen" and has no maintenance card, and
  **Open in Intune** goes to the Intune admin center.
- **System notes quote outside text safely.** A name or sentence that
  comes from outside (a device name, which Intune lets its user set, a
  source's error, a checklist, item or person's name) goes into a
  system-written Markdown note only through `mdInline`
  (`lib/helpdesk/md-inline`): on one line, with what could start a link,
  image, emphasis, code, HTML or directive escaped, and literal autolinks
  ("https://", "www.", addresses) broken with an invisible word joiner.
  Ordinary names read unchanged.
- **Solving with a maintenance record** is a `Modal` (max-w-xl) before
  the solve, never after: "`CircleCheck` Solve #N", the subject, then a
  bordered panel with a native checkbox **Log a maintenance record in
  Snipe-IT** (ticked; one checkbox per asset when several are linked),
  the asset line, Type and Supplier `Select`s side by side (stacked on a
  phone; Supplier starts at "In house") and a Note `Textarea` that starts
  "CompassDocs #N.". A record covers at most ten assets. With more than
  ten linked (a merge moves every link), the first ten (oldest link
  first) start ticked; once ten are ticked the other boxes are
  `aria-disabled` (not `disabled`, so they stay focusable) and don't
  tick, and a visible `text-xs text-slate-500` line "Choose up to 10
  assets." under the boxes is linked from each box with
  `aria-describedby`. The primary reads **Solve and log**, or **Solve**
  once unticked; Cancel keeps the ticket open. The record is posted only
  after the solve committed; a failure is a toast ("Solved, but the
  maintenance record wasn't logged: …") and an internal note, and the
  ticket stays solved. It comes before "Log your time", so canceling it
  never stops a timer, and it checks checklists first so a blocked solve
  never opens it.
- **Get help's Device picker** is a plain `Select` ("Not about one of my
  devices" first) under the request's questions, shown only when the
  requester has devices assigned to their address, and only when that
  address is confirmed (not typed by them, held by no other account). Requesters never see
  anyone else's assets, and never see links on their requests.

## Helpdesk: share and print a ticket

Sharing a ticket with another agent and printing one (1.19.4, mock-ups
u1 to u5). The client pieces live in `desk/share/ShareActions.tsx`
(`useShareMenu`, `ShareDialog`, `PrintDialog`); the paper in
`desk/share/TicketPrint.tsx`; the rules in `lib/helpdesk/share-shared.ts`.

- **The ticket's … menu opens with this group**: "Share with an agent…"
  (`Forward`), "Copy link" (`Link2`, a toast says it was copied) and
  "Print or save as PDF…" (`Printer`) with a `Kbd` Mod P cap at its right
  (`aria-hidden`; the item carries `aria-keyshortcuts`). A separator, then
  the incident items, Merge and Delete. The menu is `w-64` so the cap fits.
- **Ctrl/Cmd+P on an open ticket opens the print dialog** instead of
  printing the desk as it stands. It goes through `blockModKey` and stands
  aside while any other overlay is open (the browser then prints as usual).
- **The share dialog** is a house `Modal`: `Forward` "Share #1047" and the
  subject; "Share with" is a chip field (accent chips with a 16px round
  `X`, `aria-label` "Remove {name}", `data-tt` "Remove") whose input is a
  `combobox` over a bordered `listbox` (`aria-multiselectable`) of every
  other desk agent: initials, name, their teams and "viewing now" or
  "following". An agent who can't work the ticket stays in the list,
  `aria-disabled`, at 60% with the reason at the right ("Can't see IT
  Service Desk tickets"); never hide them, so nobody wonders where a
  colleague went. Arrows walk the enabled rows, Enter ticks, Backspace on
  an empty input drops the last chip. Under it: Message (optional,
  500 characters, a live count as the field's help), the "Make them follow
  this ticket" checkbox (on) with its hint, one muted sentence on what
  they get, then `CopyButton` "Copy link" at the left and Cancel /
  **Share** (or "Share with 3") at the right.
- **A share leaves one timeline row, not a note card**: `Forward`, "Ana
  shared this with Sam · 2m ago" and a `warn` `sm` chip **Agents only**,
  in a bordered surface row. It is an internal/system message marked
  `hd_messages.event = 'share'` (`isShareLine` reads the marker, never the
  text), so requesters, CCs, the portal and follower notices never see it,
  and a note that merely reads like a share stays a note.
- **The print dialog** lists "Include" as checkboxes with a hint line each:
  The conversation (ticked and disabled: it is always printed), Details,
  Internal notes (off), Checklists and linked assets, Time logged (off),
  Attachment names. "Printing is noted in the audit log." Print opens the
  print page in a new tab (`?include=…&print=1`); the page writes the audit
  row itself as it renders, from the parts it rendered, so the browser never
  reports what was printed.
- **The print page** follows §Print's print-first pattern: the `(print)`
  route group (`/desk/tickets/[number]/print`), a `PageHeader` toolbar
  ("Print preview", back to the ticket, "Print or save as PDF") that is
  never printed, one sheet that borrows the printed handbook's sheet
  styles (light on paper in dark mode too), and `@page` margin boxes for
  the furniture: "Workspace · Team" | "Ticket #1047" on top, "Printed by
  … on …. Internal notes (not) included." | "Page 1 of 2" below, every
  string through `cssString`. On screen the same two lines sit inside
  the sheet, `print:hidden`. Each message is `break-inside: avoid`; an
  internal note, when included, has an amber left rule and "internal
  note" in its meta line. Held newbie replies and Claude drafts are never
  printed. One ticket at a time: there is no bulk print.

## Helpdesk: chat apps (Microsoft Teams and Slack)

Desk settings → Chat apps (1.19.4; mock-ups f1 and f2). The page is
`components/helpdesk/desk/chat/ChatAppsSettings`; the server is
`lib/helpdesk/chat` (the platforms in `teams.ts` and `slack.ts`, what the
apps do in `core.ts`).

- **One card per app**, side by side from `lg` and stacked under it, each a
  `section` with the 36px `bg-compass-50` `MessageCircle` tile (never a
  vendor logo), the app's name as an `h2`, one status line ("Connected ·
  tenant 1a2b3c4d…", "Connected · Acme", "Not connected") and, on the
  right, a Connected `ok` chip or a primary **Connect**. Under it one
  `text-sm text-slate-500` line says who connected it and when, and the
  last Test's answer is a `text-xs` line (`ink-warn` when it failed).
- **Connect and Edit open the card's own form** (a hairline above it), not
  a dialog: the credentials, the address to paste into the bot or app as
  read-only `font-mono` text in a control box with a `CopyButton`, the
  setup steps as a closed native `<details>` (Slack's holds **Copy app
  manifest**, with the address already in it), then **Connect** (or
  **Save**) and a ghost **Cancel**. A saved secret is the Assets recipe:
  dots, `Lock`, and a **Replace** link that turns it into an empty password
  input; a new app ID asks for the secret again. Saving calls nobody;
  **Test** (`PlugZap`, secondary) asks Microsoft or Slack and toasts the
  answer. **Disconnect** is ghost and confirmed with
  `confirmDialog({ danger: true })`.
- **What people can do in <App>** is one `Card` per connected app holding
  four full-width `Toggle`s in a `divide-y` list, the label over its help
  line and the switch at the right edge. "Turn a channel message into a
  ticket" is off by default.
- **Channels that open tickets** is a `padding="none"` `Card` with a house
  `Table` (scrolls sideways on a phone): the channel as `Hash` + name over
  the app in `text-xs`, the team, "Opened by" in `text-slate-600` ("Any
  message that mentions @CompassDocs", "The :ticket: reaction"), and an
  icon-only Remove (`Trash2`, `aria-label` "Remove #name", `data-tt`).
  Nothing listed is a `SectionEmpty`. **Add a channel** opens an inline row
  of fields under the table; a Teams channel offers only "A mention".
  Toggles and channels share the page's one `SaveRow`.
- **In the chat** the app writes plain, short lines in the house voice:
  the suggestion ("That sounds like a **Laptop or device problem** for IT
  Service Desk. These might help first: • …"), the **Raise a request?**
  card (type · team, Device, What's wrong; **Raise request** primary and
  **Edit**), "Done: **#1047**. I'll message you here when IT Service Desk
  replies.", a desk reply as "**Ana Kowalski (IT Service Desk)** replied
  on #1047:" with the text, and the **Approval needed** card (requester
  asks for **type** · #N, the answers as facts, **Approve**, **Decline…**,
  **Ask a question**, **Open**). A decision replaces the card with
  "Approved"/"Declined" and one line. Never an internal note, a held
  reply, an emoji the workspace didn't choose, or a word of an error's
  internals.

## Helpdesk: recycle bin

Deleting tickets (1.19.4, mock-ups v1 to v4). Client pieces in
`desk/recycle-bin/` (`DeleteTicketsDialog`, `RecycleBinView`,
`RecycleBinSplit`, `BinnedTicketPane`, `RecycleBinNav`, `actions.ts`);
rules and copy helpers in `lib/helpdesk/recycle-bin-shared.ts`.

- **Delete is a move, so it says where to.** Every place that deletes a
  ticket says "recycle bin" and "30 days": the … menu's "Delete ticket…",
  the bulk bar's red `Trash2` icon button (`aria-label` "Delete 3 selected
  tickets", `data-tt` "Delete…", after Merge and before Clear), the Roles
  row ("Delete tickets" with a `label` chip **Changed**; "Delete for good"
  with **New**, `HD_CAP_BADGES`). Never "This cannot be undone" on a move.
- **The delete dialog lists before it asks** (one dialog for one ticket or
  up to 200): `Trash2` in red beside the question ("Move #1047 to the
  recycle bin?", "Move 2 of 3 tickets to the recycle bin?"), one lede
  ("They leave every queue, view and report, and their requesters no
  longer see them. Nothing is sent to anyone."), a bordered list of the
  tickets as the server's preview checked them, a ticket that stays shown
  muted with a `warn` chip saying why ("Legal hold, stays"; the full
  sentence as `data-tt` and sr-only text) and, under a request's subject,
  one `text-xs text-slate-500` line about its task tickets ("Its task #1101
  goes with it. Task #1102 stays open: you can't delete HR's tickets."),
  the `Undo2` hint line, then
  Cancel (focused first) and the `danger` primary that counts what goes
  ("Move 2 to the recycle bin"). This is the one reversible action that
  asks first: bulk moves change many queues at once and the list is the
  point. The toast after it still offers **Undo** (§Feedback).
- **The bin is a Views row** (`Trash2`, "Recycle bin", the count) after
  the incidents group, for roles with `tickets.delete` only. Its page
  (`/desk/recycle-bin`) keeps the Views rail and drops the queue's list
  column: `PageHeader` with `Trash2`, a search box and a "Team: all"
  `PickMenu`, then a house table (checkbox, Ticket, Team, Deleted by,
  Deleted, "Deleted for good in" in `ink-warn` at 3 days or fewer, a
  `secondary` `sm` **Restore** per row). Selecting rows puts "{n}
  selected", **Restore** and, with `tickets.purge`, the `danger` "Delete
  for good…" at the toolbar's end. Delete for good is irreversible, so it
  is a `confirmDialog` with `typeToConfirm` DELETE. Under `md` the Team
  and Deleted by columns fold into a line under the subject; under `sm`
  the date does too, so the table never scrolls sideways on a phone.
- **A binned ticket opens read-only under a red banner** (`notice-error`,
  `rounded-xl`, `Trash2`): "**This ticket is in the recycle bin.** Ana
  Kowalski deleted it today at 14:02. It's deleted for good on 6 Dec
  unless it's restored." (`binBannerText`) with a `secondary` **Restore**
  for `tickets.delete` and, for `settings.manage`, a `secondary` **Place
  legal hold** / **Lift legal hold** (`Lock` / `LockOpen`) beside it: a held
  ticket is never deleted for good. The banner's sentence is `min-w-0 flex-1
  basis-64`, so on a phone the buttons drop under it rather than squeezing
  it to a word a line (1.20.27). The ticket under it is dimmed to 60%
  (`dark:opacity-75`: at 60% the message text fell under 4.5:1 on the dark
  page) and `inert`:
  no composer, status menu, side panel or … menu. From the bin it sits
  beside the bin's own list column (`#1038` · "30 days left", subject,
  "Deleted by … · Today, 14:02"); opened by link from a queue it fills the
  ticket pane. A live ticket that points at a binned one never names it:
  "task of a deleted ticket", "Merged into a deleted ticket". Requesters, CCs, approvers and the portal get the ordinary
  not-found page.

## Helpdesk: API tokens and webhooks

Desk settings → **API and webhooks** (1.19.4; mock-up g1; lucide `Webhook`;
`settings.manage`). Components in `components/helpdesk/desk/settings/
ApiWebhooksSettings.tsx`; the server in `lib/helpdesk/api-tokens`,
`api-v1` and `webhooks`.

- **Two table cards, one page.** Each is a `padding="none"` `Card` whose
  header action is its one primary (**New token**, **New webhook**, with
  `Plus`), a house `Table scroll` (it scrolls sideways inside its card on a
  phone, never the page) and a `text-xs text-slate-500` footer line under
  a hairline that says the rule in one sentence. An empty card is a
  `SectionEmpty` with an inline action, not an `EmptyState`: the page
  always has the other card.
- **A secret is shown once, then only its last four.** A token or a
  signing secret appears in exactly one place: the dialog that made it,
  as the intake `KeyOnce` recipe (a `notice-ok` banner "Copy the token
  now. It won't be shown again.", the value in a mono `code` box with a
  `primary` `CopyButton`, a curl example with **Copy command** for a
  token, the signature rule for a secret). Afterwards a row shows the hint
  only, as a mono `code` chip that never wraps (`cdh_…a91f`). A secret is
  never in a toast, an audit row, a log line, a URL or a later GET. The
  dialog is mounted only while open, so a reload of the page behind it
  can't clear the value before it is copied.
- **Token rows**: name (`font-semibold`) over the hint; **Can**, one line
  built from the role's capabilities joined with " · " ("Read tickets ·
  update status, priority, team and tags · add notes · reply"); **Acts
  as** "Shown-as name (Role, Team, Team)" or "(Manager, every team)";
  **Last used** `RelativeTime` or "Never"; **Expires** a short date,
  "Never", or "Expired" in red ink. One quiet icon action, `Ban`
  **Revoke** (`data-tt` + `aria-label` "Revoke <name>"), confirmed with
  `confirmDialog({ danger: true })`.
- **Webhook rows**: the optional name over the endpoint (mono `code`,
  truncated), the event keys as written (`ticket.created, …`, they are the
  receiver's vocabulary), the teams or "All", and **Last delivery** as a
  `sm` chip: `ok` "200 · 2m ago", `error` "Failing · retrying" (or
  "Failing"), `neutral` "Off" (its `data-tt` says why: "Turned off after
  failing for 24 hours."), `info` "No deliveries yet". Actions: `Pencil`
  Edit and `Send` "Send a test" inline (the test toasts the endpoint's
  answer), then the `MoreMenu`: Delivery log, Rotate secret…,
  Turn off… / Turn on, a separator, Delete… (`danger`). Rotate, turn off
  and delete ask first.
- **The webhook dialog** is a `Modal` (max-w-xl): Endpoint (`https` only;
  the server's sentence for a private or local address), an optional
  name, the events as checkboxes each with its mono key and a
  `text-xs` hint, the teams as a two-column checkbox grid (only the
  admin's own teams; "Leave all unticked for every team" only for someone
  who works every team, else "choose at least one of yours", as the
  server enforces), and the **Include internal notes** `Toggle`.
- **The delivery log** is a `Modal` (max-w-3xl) with a bordered `Refresh`:
  When (`RelativeTime` of the last attempt), Event (mono, with "#1053" and
  "Test" lines), Outcome chip (**Delivered** `ok`, **Queued** / **Retrying**
  `warn` with "4 attempts" and "next in 40m" lines, **Sending** `info`,
  **Failed** `error`), Code (mono; red ink from 400) and Answer (the
  error sentence, then the first 2 KB of the response folded in a
  `details`). Never the payload. One `text-xs` line under it says what is
  kept.
- **What the API and webhooks write is labeled.** A note or reply made
  with a token carries via `api` ("via API" beside the author, like "via
  Claude"), and a ticket change's timeline line ends "via API". The author
  is the token's "Shown as" name.

## Helpdesk: desk background

The transparent desk with artwork (1.19.4; mock-ups t1 to t5). Components
live in `components/helpdesk/desk/appearance`, the server in
`lib/helpdesk/appearance` (the readability rule in `appearance-contrast`,
the image work in `appearance-upload`).

- **Only the desk.** `DeskLookRoot` is the desk shell's root element
  (`.desk-art`) and every rule in `desk-look.css` hangs off it, so the
  CompassDocs app, the portal and print views never get the artwork. The
  CSS is unlayered (it must beat Tailwind's `@layer utilities`) and each
  selector carries the theme, `.desk-art` and its data attribute so it
  also outranks globals.css's dark-mode ink rules. Colors are
  `rgb(var(--…) / alpha)` as everywhere.
- **Three layers, never more.** A fixed layer behind the whole desk
  holds the picture (`cover`, blurred 8px, bleeding 24px past the edges)
  and over it the **scrim**, `rgb(var(--surface) / S)`, so text that sits
  straight on the artwork (the views column, the ticket pane, a settings
  page) has a calm ground. **Panels** are the existing `.bg-surface`
  elements (top bar, rail, list, cards), painted
  `rgb(var(--surface) / P)`. Only the shell's own panels (the top bar,
  the rail, the queue list, the settings rail) add
  `backdrop-filter: blur() saturate(1.35)`, with an explicit stacking
  order: a backdrop filter makes its element a stacking context, so on a
  card a menu opened inside it would be painted under the next card
  (1.19.4 caught this before release: the user menu under the ticket
  pane). The top bar is z 40, above every layer a page uses (popovers 30,
  the pinned Save row 20) and below modals and toasts (50, rendered
  outside the desk root, which is isolated); the rail, the queue list and
  the settings rail are 1. Cards still read as frosted, since the picture
  under them is already blurred. Floating
  panels (`shadow-float`, menus, listboxes, popover dialogs, the sticky
  Save row) stay solid: they open over text, and inside a frosted panel
  (a backdrop root) their own blur could not reach the text under them. Borders on `border-slate-200` drop to 0.6.
  No component changes its classes for the artwork: a new desk screen
  that uses the house surfaces is frosted for free.
- **Readability is measured, not hoped for.** The levels are the
  approved mock-ups' (Glass: S 0.38, P 0.355, blur 18px; Subtle: S 0.6,
  P 0.6, blur 10px; a panel composes to 0.6 / 0.84 over the base scrim).
  Each artwork is measured once (a 64 × 40 probe, composited in sRGB with
  each mode's surface) for the scrim it needs so the weakest ink keeps
  4.5:1 everywhere on it, and S is the larger of the two. Over the
  artwork the inks are strengthened: light mode secondary text as
  slate-600, accent text as the accent's 800 step, red-800, amber-800,
  emerald-800; dark mode secondary as slate-600, accent ink plus 30%
  white (`color-mix`), red-300. `test/helpdesk-appearance` re-measures the
  built-ins and fails if a ratio drops. When a picture needs well over the
  level's base (0.2 more: a bright picture in dark mode, a dark one in
  light), the Appearance page says so under the mode's select ("In dark
  mode the desk covers Sunrise 78% so text stays readable").
- **The plain desk is the fallback, always.** Solid, None, Reduce
  transparency, Increase contrast, forced colors, a data saver and paper
  all give the desk as it was. The first paint is always plain (the
  server can't know the device); the picture is fetched after hydration,
  at the stored width that fits the screen, and the desk turns
  see-through when it has arrived (a 0.4s fade, none with reduced
  motion). It is a fixed layer, so nothing moves.
- **Off until an admin turns it on.** No artwork, and "Let agents choose
  their own" off: an upgrade adds nothing to the desk or its user menu.
- **Uploads are landscape** (at most 4:1), decoded once into a 2560-wide
  master that every copy and the probe come from, two at a time per
  process (a third answers 503 with `Retry-After`). The probe keeps each
  cell's darkest and brightest pixel of the picture as painted (covering
  2560 × 1440, blurred σ 8), never an average. An agent's own picture is
  served `private, no-cache` with an ETag, so the owner check runs on
  every use.
- **Desk settings → Appearance** (`Sparkle`): a "Background artwork" card
  with the library as a grid of thumbnails (uploads first, then the
  built-ins Aurora, Night ridge, Sunrise; labels "(uploaded)" / "(built
  in)"; the ones in use carry the accent border and ring and a bold
  accent label, with the modes in an `sr-only` phrase), a bordered quiet
  **X** on an upload's corner (`aria-label` and `data-tt` "Remove Name",
  confirmed with `confirmDialog({ danger: true })`), and a **dashed upload
  tile** in the grid's last cell (`Upload` icon over "Upload artwork";
  the file input `sr-only`, `tabIndex={-1}`). The tile is the gallery's
  own upload control; a page with one image and no gallery keeps the
  secondary `ImageUp` button (§Settings pages). Uploads act at once and
  never dirty the page. Under the grid, **Light mode** and **Dark mode**
  `Select`s. Then a "Transparency" card: a `Segmented` (Solid, Subtle,
  Glass, each with a `hint`), the help sentence, a hairline and the
  **Let agents choose their own** `Toggle`. One `SaveRow` "Save" with a
  secondary **Preview** (`Eye`; `aria-pressed`, "Stop preview" with
  `EyeOff`) that shows the unsaved choices on this desk until it is
  turned off, saved or left.
- **My desk background** is a row in the desk's user menu, "Desk
  background…" (`ImageIcon`), marked `data-closes-menu` so the menu
  closes and a `Popover role="dialog"` opens under the avatar
  (`w-[min(21rem,calc(100vw-1.5rem))]`, so a phone keeps no sideways
  scroll; `max-h-[calc(100dvh-4.5rem)]` and scrolling inside itself, since
  the desk shell never scrolls and a short window would cut it off). It holds "Only you see this.", `RadioCards` (Workspace artwork
  with the workspace's line, "Fernwood brand · Night ridge in dark mode";
  My own with the thumbnail, a dashed icon-only upload tile and a quiet
  `Trash2`; None, "Plain desk, no transparency") and a `sm` `Segmented`
  for their level. Choosing My own with nothing uploaded opens the file
  picker. Every change saves at once and repaints the desk without a
  reload. Removing their picture asks in place (a small bordered group
  with **Remove** in `danger` and **Keep it**), because a modal would
  close the popover. The row shows while the workspace lets agents
  choose, or while they still have an upload (then the panel says the
  admin has set the background and offers only **Remove it**).

## Helpdesk: help addresses

1.20.2 (`lib/helpdesk/mailboxes`, Desk settings → Email); send-from
addresses 1.20.5 (`lib/helpdesk/send-addresses`).

- **The Addresses card is a list that acts at once.** A `padding="none"`
  `Card` with a secondary **Add address** in its header `actions` and a
  `ul role="list"` of rows (`flex flex-wrap items-start gap-x-4 gap-y-2
  px-4 py-3`): the address in `text-sm font-medium` (`break-all`, an
  address has no spaces to wrap at), chips beside it (**Default** `info`,
  **Sends from this address** `accent`, both `sm`), a `text-xs
  text-slate-500` facts line ("Acme Billing · Billing · 12 tickets"; the
  team reads "No team (use routing)" when none is mapped; it ends with
  " · Sends from support@acme.com" when replies leave from another
  address, as words and not a chip, because an address in a
  `whitespace-nowrap` chip would push a phone sideways; the line carries
  `[overflow-wrap:anywhere]` for the same reason), and the row's
  actions on the right, which wrap under the text on a phone: a secondary
  `sm` **Send test** with its words, then icon-only Edit and Remove
  (`iconButtonClass("quiet", "sm")`, one-word `data-tt`, the whole
  sentence as `aria-label`: "Remove billing@acme.com"). Add, Edit, Remove
  and Send test save or act at once and toast; the page's `SaveRow`
  belongs to the "Who can write in" switches alone.
- **A provider's refusal is words on the row, never a tooltip.** When the
  mail provider turned an address down as a From, the row carries one
  `ink-warn text-xs` line with the provider's own sentence, when it
  happened and what the desk does meanwhile ("Replies go out from … under
  this name until a test goes through"). Send test answers with a toast:
  `ok` naming the recipient and the From it used, `error` with the
  provider's refusal verbatim.
- **Two lists on one page, the second feeding the first's dialog**
  (1.20.5). **Send-from addresses** is a second card of the same recipe
  directly under **Addresses** (`id="send-from"`, its own secondary **Add
  send-from address**, the same row and the same three actions), not a
  page of its own: an item has two fields, and the help address dialog
  picks from this list, so both must be in view together. Each row's
  facts line says who uses it ("From name: Acme Support · Used by
  help@acme.com and billing@acme.com", or "Not used by a help address"),
  and its refusal is the same `ink-warn` line. The card's footer line
  says where the mail goes through and what must be done at the provider
  first. Two icon-only buttons of the same kind on one page name their
  list in the `aria-label` ("Remove send-from address support@acme.com").
  At the list's limit the Add button is disabled inside `Tooltip` ("Up to
  200 send-from addresses."). Removing one that help addresses use is a
  `confirmDialog({ danger: true })` that names them and says where they
  go back to; one that nothing uses says so.
- **A pick from a list kept on the same page** (1.20.5, "Send replies
  from") is a `Select` in a `Field`: the first option is the default in
  words ("The workspace address (notifications@acme.com)"), then one
  option per item ("support@acme.com (Acme Support)"), then, only while
  it applies, an option that adds the thing being typed ("billing@acme.com
  (adds it to your send-from addresses)"). The help line says what the
  pick changes and what it does not ("Answers always come back to this
  help address…"), names a side effect of the chosen item first when it
  has one ('Replies will be from "Acme Support"…'), and says where to
  add more while the list is empty.
- **The Add and Edit dialog** is a `Modal` with the token dialog's frame:
  Address, From name, Team (a `Select` whose first option is "No team
  (use routing)"), Send replies from (above), then a `Toggle
  size="full"` whose help says what on and off do in full sentences. A
  choice that cannot be changed here
  (the first address is the default; the default cannot be switched off)
  is a disabled `Toggle` whose help says how to change it, never a hidden
  control. Client rules mirror the server's (`mailboxAddressProblem`) and
  show after a submit was tried; a server refusal is the dialog's
  `FormError`.
- **Removing one in use says what moves.** The `confirmDialog({ danger:
  true })` body counts the tickets and names where they go ("3 tickets
  came in on it: they move to help@acme.com"), and the toast afterwards
  repeats the count the server moved.
- **On a ticket** the address shows only while more than one is listed:
  " · to billing@acme.com" at the end of the pane's meta line and of the
  side panel's "Opened through" line, after the requester in a queue row
  (`truncate`, an `aria-hidden` middle dot and an `sr-only` ", to "), and
  **Answer from** as a row of the Properties card: a `PickMenu` whose
  options are the address with its From name as the hint. An address is
  longer than the card's other values, so it goes under its label where
  the two don't fit (`flex-wrap` on the row), and only an address longer
  than the card truncates, with all of it in `data-tt` and `aria-label`.
  Without the capability the value is the same control, disabled and
  without its chevron, as the other properties are. The options are the
  agent's own: the default, addresses with no team and their teams'
  (every address with "See every team's tickets"). The address in use
  is always the value, also when it is not one of them; with no other
  address to choose the control is disabled in the same way.
- **The queue's Filter dialog** offers Address (a `Select` of the listed
  addresses) only while more than one is listed, or when the filter in
  hand already names one.

- **A connection that lives on the page of the thing it feeds** (1.20.7,
  the **Microsoft 365** card on Desk settings → Email,
  `components/helpdesk/desk/settings/M365MailSettings`). The help
  addresses are on this page and the mailboxes they live on must be in
  view with them, so the connection is a `Card` here (`id="microsoft-365"`)
  and not a page under the hub. Its status chip sits in the card's header
  `actions` (**Connected** `ok`, **Needs attention** `warn`, `sm`; none
  while it is not set up).
  - **Not set up**: `<MsDeviceSetup>` first, then the manual fields in a
    closed native `<details>` ("Enter an app registration by hand", the
    disclosure recipe: `summary` in `text-sm font-semibold`), then one
    `text-xs` line saying what is and is not supported.
  - **Set up**: the thing people act on every day comes first and stays
    open (the **Mailboxes** list, an `h3` in `text-sm font-semibold` over a
    hairline `ul` of the Addresses row recipe: the address, one `sm` state
    chip, a facts line, one sentence on how its mail arrives, and
    `ink-warn text-xs` lines for what is wrong, in words, with when);
    the rarely needed parts are `<details>` under it ("Limit the app to
    your help mailboxes", "Options", "App registration"). A `<details>`
    whose content the admin still has to act on starts open, and it is
    never closed by the answer to an action inside it (its `open` is
    state set once, then the reader's). Its `summary` may end in a muted
    `text-xs font-normal` state ("Checked: no organization-wide access";
    `ink-warn` when it is a warning).
  - **One input and its button on a row** (Connect mailbox, Check
    access): `flex flex-wrap items-end gap-2`, the `Field` without help
    or error (`size="md"`, `flex-1 basis-64`), a `secondary` `md` button
    beside the input; the refusal is a `FormError` under the row and the
    help a `text-xs` line under that, so the button never moves.
  - **Commands the admin runs elsewhere** are the "Copy command" recipe
    (a bordered `pre` on `bg-canvas`, `font-mono text-xs`) with a
    secondary **Copy commands** under it and a `text-xs` label above
    saying when to run them. Several long commands wrap
    (`whitespace-pre-wrap [overflow-wrap:anywhere]`) instead of scrolling
    sideways, so each is readable whole on a phone; Copy takes the text
    as it is. Real IDs are filled in; a secret never is.
  - **The answer to a check stays on the page** (Check access): a
    bordered block with "Checked <date>" in `text-xs`, then one line per
    fact in `text-sm`, `ink-warn` for the ones that need action. A fact
    that makes the whole connection unsafe ("This app can read every
    mailbox in your organization") is also a `notice-warn` at the top of
    the card until it is gone.
  - **Row states** are `sm` chips from a closed set: **Notifications on**
    `ok`, **On a timer** `neutral`, **Waiting for access** `warn`,
    **Needs attention** `warn`, **Not being read** `neutral` (the
    connection is gone, or no help address lives on the mailbox yet: the
    row then says so in one `text-xs` sentence and offers no Check now). On the
    Addresses list an address read from Microsoft 365 carries
    **Reads from Microsoft 365** (`info`; 1.25.0, it said "Microsoft 365"
    and read as how replies leave), and "Sends through Microsoft 365 as …"
    is words on its own line, as "Sends from …" is.
  - **The route a reply takes is a chip worked out like the sending code**
    (1.25.0, `ReplyRouteChip`, `lib/helpdesk/mailboxes-shared` `replyRoute`):
    every address row carries one `sm` chip saying how its replies leave:
    "Replies: Microsoft 365 (support@acme.com)", "Replies: SMTP",
    "Replies: send-from address billing@acme.com", `neutral`; `warn` and
    ", waiting" while the desk's connection is missing. A chip that carries
    an address may shrink (`min-w-0 max-w-full`), its text in a `truncate`
    span and the whole text in the chip's `data-tt`, so it never pushes a
    phone sideways (the exception to "no address in a chip").
  - **A fallback is a choice the admin makes, off by default** (1.25.0):
    with "Send replies from" on Microsoft 365, the address dialog shows a
    `Toggle size="full"` **If Microsoft 365 fails, send by SMTP** whose
    help says, in full sentences, what on and off do (off: a refused reply
    waits in the outbox with the desk's red banner and Retry all; on: it
    goes out through the workspace's mail server from its address under
    this address's name, and the outbox says so). A refusal line on the
    row says what happens next by that choice.
  - **A row's own extras** sit under it, full width, as closed native
    `<details>` whose `summary` is `text-xs font-medium text-slate-500`
    (quieter than a section's): **Last messages** (a diagnostic) and
    **Advanced** (a field almost nobody needs). The Connect form's own
    **Advanced** is the same recipe under its help line.
  - **A diagnostic list** (Last messages) loads when it is opened, and
    again each time. It is a bordered, hairline-divided `ul`; each row is
    one wrapping line (`text-xs` time, the subject of the row in
    `font-medium`, one `sm` chip from a closed set, the outcome in
    `text-xs`), then the technical line in `text-xs text-slate-500
    [overflow-wrap:anywhere]`. Chips: **Passed** `ok`, **Failed** `warn`,
    **Internal** `info`, **No result** `neutral`, **Not checked**
    `neutral`. One `text-xs` sentence above it says what is and is not
    kept. Empty is `SectionEmpty`.
  - **A diagnostic line says why, and offers the fix** (1.20.25, Last
    messages). Under the line's facts, one `text-xs text-slate-700`
    sentence in plain words (`ink-warn` when it could not be done):
    which rule dropped it and by what ("Automatic mail (List-Unsubscribe
    header)"), what it is waiting for and when ("Tries again at 10:42"),
    Microsoft's code in brackets ("(403 ErrorAccessDenied)"). Where a
    setting would change it, the sentence ends in a `link` to that
    setting's anchor ("Trust this sender" → Who can write in). The words
    come from one pure function beside the data
    (`lib/helpdesk/m365-mail-shared` `m365LineWords`), so tests read the
    same sentence the page shows. Actions on the line sit under it in a
    `flex flex-wrap gap-1` row of `secondary` `sm` buttons, only when
    they apply: **Take in anyway** (lucide `Inbox`), **Try now** (lucide
    `RefreshCw`), **Open #N** (a `Link` with `buttonClass("secondary",
    "sm")`, offered instead of a second ticket, and on a recorded bounce
    for the ticket it was recorded on: "A bounce: recorded on #1047.").
    The answer is a toast,
    and the line is replaced with what it became. A row-level twin
    ("Try all waiting now", lucide `RotateCcw`) follows the "row action
    that only sometimes exists" rule below. A colleague's account may be
    named on such a line for admins; an outside sender's address never.
  - **A row action that only sometimes exists** (Try again, lucide
    `RotateCcw`, `secondary` `sm`) appears beside Check now only while
    there is something for it to do; its answer is a toast.
  - **A risky action asks first, with the reason** (connecting a mailbox
    while the app can read every mailbox): `confirmDialog({ danger: true })`
    whose body names the fact and the safer path, and whose confirm label
    says what happens ("Connect anyway"). The server asks the same
    question (a 409 with a `code`), so a page that has not looked yet asks
    all the same.
  - **Controls a role may not use are not rendered**, and one `text-xs`
    sentence says which capability to ask for (saving or removing the
    connection, connecting or disconnecting a mailbox: Helpdesk settings;
    the rest of the card: Email channel).
  - Disconnect (icon-only, lucide `Unplug`, `data-tt` "Disconnect",
    `aria-label` "Disconnect help@acme.com") and **Remove connection**
    (ghost, inside "App registration") ask with
    `confirmDialog({ danger: true })` and say what is and is not touched.


## Helpdesk: the Integrations hub

1.20.2 (`components/helpdesk/desk/integrations`, `lib/helpdesk/integrations-hub`).

- **A hub is a page of tiles, each opening a page of its own.** When a
  settings area gathers things that are set up one by one and each has
  credentials, a test and a status (asset sources, chat apps, the API),
  they are tiles on one hub page, not rail entries: the rail keeps one
  entry (Integrations), lit on every page under it, and each of those
  pages carries `PageHeader back={{ href: hub, label: "Integrations" }}`.
  In the desk settings registry the hub is a section with `tabs: false`:
  its pages are found by the search, never shown as tabs.
  A feature with policy controls of its own (Claude in the desk) keeps
  its rail entry and gets a tile as well.
- **Groups** are `section`s under a `SectionHeading` (`h2`): Assets,
  Chat, Claude, Developers, Alerts and monitoring, `gap-8` apart; a group
  with no tile the person may open is not rendered.
- **The grid** is a `ul role="list"` with `grid-cols-1 md:grid-cols-2
  xl:grid-cols-3 gap-4`: one column on a phone, three on a wide desk.
- **A tile** is a `li` in `CARD_CLASS flex flex-col p-5`: the icon tile
  (`h-9 w-9 rounded-lg bg-compass-50 text-compass-700`, a lucide glyph at
  `h-5 w-5`), the name as an `h3` in `text-sm font-semibold`, a category
  line in `text-xs text-slate-500` ("Asset management", "Chat app"), and
  the status chip top right; one sentence of description in `text-sm
  text-slate-600`; an optional fact line in `text-xs text-slate-500`
  ("412 devices"), `ink-warn` when it is the reason for Needs attention;
  and a footer pinned to the bottom (`mt-auto pt-4`) with one `secondary`
  `sm` button, **Open** (or **Set up** while not set up), whose name ends
  in an `sr-only` copy of the tile's name, and a quiet **Docs** link
  (`ExternalLink`, new tab, `sr-only` "for X (opens in a new tab)") only
  where a docs page exists. No tile is primary: a page of tiles has no
  one main action.
- **Status chips** are `sm`: **Connected** `ok`, **Not set up**
  `neutral`, **Needs attention** `warn`. A tile that is a connection to
  another service (Snipe-IT, Intune, Teams, Slack) says **Not connected**
  instead, the word its own page uses (1.20.27); on that page the status
  chip sits at the header's right edge (the text block is `min-w-0 flex-1
  basis-40`). They are computed on the server
  from the same data each page reads, behind that page's own capability:
  a tile the person cannot open is absent from the answer, so the hub
  never tells anyone the state of a page they could not see before. A
  tile for settings with no on or off (Asset settings) has no chip.
- **A page that moved keeps its old address**: the old route stays as a
  server page that, after sign-in and the page's own capability check,
  `redirect()`s to the new place (`MOVED_SETTINGS`); never a
  `next.config` redirect, which would answer before authentication.
- **One-click Microsoft setup** (1.20.4 on the Microsoft Intune page; the
  SSO and directory sync panels before it) is `<MsDeviceSetup>`
  (`components/MsDeviceSetup`), placed above the fields it fills in, which
  stay as the way to do it by hand: a `primary` button with one sentence
  beside it saying what the setup creates and grants; then the code to
  enter at microsoft.com/devicelogin with a pulsing dot and a "cancel"
  link; once the server is doing the work the line reads "Setting it up
  with Microsoft. This can take a minute…" and cancel is gone; and a
  closing notice in its place, `notice-ok`, or `notice-warn` (`doneWarn`)
  when the setup finished with something left for the admin to do. A
  refusal is a red line under the button, which can be pressed again.
  **A sign-in Conditional Access blocked** (1.24.0, `lib/ms-device-errors`:
  the overlay's `code: "conditional_access"`, or Microsoft's AADSTS530xx
  words) is not a red line but a `notice-warn` (`role="alert"`,
  `ShieldAlert`): the bold "Your organization blocks this kind of Microsoft
  sign-in.", one plain sentence on why (the device code flow, which
  Microsoft recommends blocking) and that nothing was created, then a
  `secondary` `sm` **Enter the details by hand** (`PenLine`, shown when the
  caller passes `manualTarget`; it scrolls to the fields and focuses the
  first, without smooth scrolling under reduced motion) beside a `text-xs`
  sentence on the other way (an exclusion for one sign-in), and
  Microsoft's own words in a closed `<details>` "What Microsoft said". While
  the code waits, one `text-xs text-slate-500` line under it says the same
  way out ("If Microsoft says your organization blocked the sign-in
  (AADSTS53003), cancel and enter the details by hand.").
  Offer it only while it has something to create: Intune's is hidden once
  an app registration of its own is saved, because a second run would
  leave a second app in Entra.
- **A one-click setup of several steps** (1.20.27, SCIM's "Set up
  provisioning with Microsoft", `components/ScimMicrosoftSetup`) is the
  same `<MsDeviceSetup>` with its words in `label`, the choices the
  server acts on as native checkboxes under the button (`children`, sent
  with the start through `startBody`), and a `confirmDialog` in
  `beforeStart` when it replaces something that works today (a secret
  token). Under the closing notice, and under the red line when it
  stopped part-way, `details` lists each step as one sentence with a
  16px lucide mark (`CircleCheck` emerald done, `CircleMinus` slate not
  needed, `TriangleAlert` `ink-warn` warning, `CircleX` red failed) and
  an `sr-only` status word before it; a failed step carries Microsoft's
  own words. It may run again: the server finds what it made rather than
  making it twice, so the button is never hidden by what it made (it is
  offered again on the next visit, beside a line saying what the last
  run set up).

## Helpdesk: desk settings

1.20.13 (`lib/helpdesk/desk-settings-registry`, `components/helpdesk/desk/settings/DeskSettingsNav`, `DeskSettingsChrome`, `DeskSettingsHome`).

- **One registry.** Every desk settings page is declared once, in the same
  shape as CompassDocs settings (§Settings pages): groups of sections, a
  section's `pages` (its tabs) and each page's `topics` (cards found by
  anchor), with the words people search for and the desk capabilities that
  open each page. The rail, its search, the tab rows and the overview all
  read it; `test/helpdesk-settings-nav.test.ts` fails when a settings
  route is missing from it, when a registered page has no route, when a
  topic's anchor is no card's id, or when a page's capabilities differ from
  its guard. A new settings page, card worth finding or synonym goes in
  the registry in the same PR.
- **Groups**, in this order: General, Teams and people, Email, Tickets,
  Automation, Requesters, Integrations, Security and data, You. A group or
  section the person's role opens nothing in is not shown, in the rail,
  the overview or the search.
- **A section with several pages shows them as tabs** (Agents and roles,
  Assignment, Forms and fields, Reply targets, Rules and schedules, Macros and
  replies, Customer portal): `DeskSettingsChrome` draws the section's
  `PageHeader` (the page's one `h1`) and the shared `SubNav` (`aria-label`
  "<Section> settings") with the tabs the role opens, over the tab's page
  in `SettingsSubPage` (§Settings pages). One tab the role opens: the
  header, no tab row. The pages kept their addresses: tabs are routes at
  the old URLs, so bookmarks and links in emails and docs keep working;
  an address that moves keeps a redirecting page (`DESK_SETTINGS_MOVED`,
  §Integrations hub).
- **The overview** (`/desk/settings`, `Settings` icon): one card per group
  (`CARD_CLASS p-4`, the group as a `CardTitle as="h2"`), each section a
  row link: the icon tile (`h-8 w-8 rounded-lg bg-compass-50
  text-compass-700`), the name in `text-sm font-medium`, its one line,
  and for a tabbed section the tabs' names joined by " · ", both in
  `text-xs text-slate-500`. The grid is `md:grid-cols-2 xl:grid-cols-3`.
  The desk's Settings entry opens it.
- **On a phone** (under `lg`) the rail is a bar over the page (`px-4`, the
  page's gutter): the search
  box at full width, then a row with **All settings** (`LayoutGrid`, back
  to the overview) and the section the page belongs to, lit. The section's
  tabs scroll sideways under its header as `SubNav` always does.
- **The rail keeps the lit section in view** (1.20.27): from `lg` the rail
  scrolls in its own box, so when the section changes it scrolls the lit
  row into view (never the page); Integrations, API, Retention and Import
  were lit below its fold.
- **A cross-reference to CompassDocs settings is a `SettingsLink`**
  (Settings → AI, Domain & HTTPS, Notifications → Email): the desk
  settings layout and Setup provide `ReachableSettingsProvider`, so it is a
  link for someone who can open the page and plain text otherwise.
- **A two-pane settings page is list or editor on a phone** (1.20.27,
  Request types, the `QueueLayout` and `WorkflowsLayout` rule): under `lg`
  the list shows until an item is picked (`?type=`), then the editor alone
  under a `BackLink` to the list (`lg:hidden`).
- **An icon is picked, never typed** (1.20.27, `TeamIconPicker`): a team's
  or request type's icon is a `radiogroup` of the desk's 32px icon tiles
  (36px on touch; Default first; arrows move the choice; each tile's
  `data-tt` and `aria-label` name it), never a field for a lucide name or
  a select listing "laptop".
- **Tab intros say what the tab is for** (1.20.27): a tab's intro row
  never repeats its section's line (Teams once read "Who answers for
  what…" twice), and Macros is "One-click actions: a reply plus a status,
  tags or a team", not the canned responses' job.
- **No "/" for the settings search**: "/" is the desk's ticket search in
  the top bar on every desk page, settings included.
- A desk page that lives in CompassDocs settings (Sign-in and Duo,
  `/admin/sso#duo`) is a registry page with `adminSection`: listed and
  searchable only for someone who can open that CompassDocs section.
- **Setup tells the truth** (1.20.27, `SetupChecklist`, `setupChecklist()`
  in `lib/helpdesk/seed`): a step is done when the data says so, never
  only because a box was ticked: Email once there is an address to
  forward, Satisfaction once the survey is on. A step's sentence says
  what the step is, never the starter set's numbers ("resolve in 2
  days" beside targets of 9 and 17 hours); what is set shows in the
  step's green summary line. The workspace address is the first step
  (§Notices: a workspace with no address).
- **Moving in a long list** (1.40.0): beside one step up and down (arrows on
  the row, or the first two items of a grip's menu), a list of three or more
  offers **Move to top** (`ArrowUpToLine`), **Move to bottom**
  (`ArrowDownToLine`) and **Move to position…** (`ListOrdered`), which asks
  for a number (`promptDialog`, "From 1 to 40."). In a row they are in its
  More menu, behind a hairline.
- **A rule in the list** (1.40.0, `rule-list.ts`): its name, then one sentence
  in the server's own words (`automationsInWords`), so it names the people,
  the teams and the words it looks for: "When …, if … and …," in
  `text-slate-500`, "then … and …." in `text-slate-700`. Never write a
  second, shorter version of a rule. Under it, whether it ran: "Ran 12 times
  in the last 7 days · last 2h ago on #1043", "Not in the last 7 days · last
  Nov 3", "Hasn't run yet"; and, only when it matched something and couldn't
  do all of it, an amber line (`TriangleAlert`) with the last ticket and the
  reason the ticket's own line gives. A choice that can't work (a person who
  isn't in the team) is a `notice-warn` in the form before saving; the save
  still goes through.
- **Deleting a setting is not for good** (1.29.14, `DeletedSettings`): a
  macro, rule, request type, workflow, canned response or checklist (1.40.0)
  is kept 30 days.
  A macro, a rule, a canned response or a checklist goes at one click, with Undo on the
  notice (`toastDeletedSetting`: "{title} is deleted. You can put it back
  for 30 days."). A request type and a workflow, which many people meet,
  still ask, with "You can put it back for 30 days." where "This cannot be
  undone." stood. Under the list a closed `details`, **Recently deleted
  ({n})**, holds each with when, by whom, the days left and **Put back**; it
  isn't drawn when there is nothing in it. Undo brings a rule back as it
  was; put back later, a rule and a request type come back switched off, and
  the notice says so. What a deleted one leaves behind keeps its name:
  old tickets still say which form they came from.
- **Duplicate** is a row's or page's More menu item (`Copy`), never a button
  of its own. The copy is "Copy of {name}" (`lib/copy-name`), off or a
  draft, and opens for editing. Where the editor is a dialog nothing is saved
  until Save; someone's own macro stays their own.
- **Try it on a rule** (`FlaskConical`): §Helpdesk: rules.
- **A form shows itself while it is edited** (`RequestTypePreview`): Get
  help's own card and fields, drawn from what is typed, with "Question 2" or
  "Option 1" standing in for a blank. Beside the questions from `@5xl`, else
  under them. It can be filled in; **Check the answers** checks and
  sends nothing.
- **Putting a flat list in order** (`components/OrderGrip`: `useRowOrder` and
  `OrderGrip`; the request types) is §A space's page, Ordering pages by
  hand, without the levels: the grip drags, and pressed opens **Move up** and
  **Move down**. A row the person can't move has no grip and takes no drop.
  The neighbor is sent, the list changes at once, and the notice has Undo.

## Helpdesk: desk departments

1.20.23 (`lib/helpdesk/desk-departments`, `-shared`, `-schema`;
`components/helpdesk/desk/settings/DeskDepartmentsSettings`,
`DeskDepartmentField`). A desk department groups teams (each team is in
exactly one) and holds macros, canned responses, checklists, workflows,
request types and automations; recurring tickets are their team's.

- **Vocabulary.** "Department" already means the requester's directory
  department (VIP lists, contact cards, the report filter). The desk's own is
  a **desk department** in every label, help line, toast, audit label and
  empty state where the two could be mixed up; in code, the API and the
  database it is always `desk_department` (`desk_department_id`,
  `?desk_department=`, `hd_desk_departments`). The shared choice is **All
  departments** (`ALL_DESK_DEPARTMENTS_LABEL`), never "Everyone" or
  "Workspace" on its own.
- **The page** is a tab of Teams (Desk settings → Teams → Desk departments,
  desk Admin only), `Building2` icon. Two cards, both reachable from the
  settings search: **Desk departments** (`#desk-departments`): one row per
  department with the `h-9 w-9` accent icon tile, the name, a neutral
  **Default** chip on the default one, and what it holds as one
  `text-xs text-slate-500` line ("2 teams · 12 macros · 3 automations");
  Rename (`Pencil`) and Delete (`Trash2`, `hover-danger`) are icon buttons
  with `aria-label` and `data-tt`; the default department has no Delete.
  **Which team is in which desk department** (`#desk-department-teams`): one
  row per team, the team's name as the `<label>` of a dense `Select` of the
  departments. Changing it moves the team when nothing else changes; when
  the move changes what applies to the team (other departments' automations
  naming it, request types, checklists and workflows routing to it,
  recurring tickets whose request type the new department doesn't see, its
  agents who lose the old department's content), a `confirmDialog` titled
  "Move Payroll to HR?" lists them, one bold group line and a bulleted list
  (eight, then "and N more") per kind (`data-testid hd-team-move-affected`),
  with **Move team**; the server answers 409 `confirm_team_move` until then.
  The toast names the new department and the team macros and canned
  responses that went along. No
  teams: `SectionEmpty` linking to Teams. A muted line under the cards says
  queues don't change and that this is not the directory's department.
- **Delete** with nothing in it: the usual `confirmDialog`. With teams in
  it: a `Modal` whose `notice-warn` line names the teams to move first, and
  only Close. With content: a `Modal` with "Move its content to" (a
  `Select`, the default department first) and the danger primary **Move
  content and delete**. Never delete content with a department.
- **The Desk department field** (`DeskDepartmentSelect`, `data-testid
  hd-desk-department`) sits beside the item's name or in its routing group in
  every editor: Macros (macros for every agent of the department only; a
  team's macro is its team's department and shows no field), Canned
  responses (with "Everyone in the desk department"), Checklists, Request
  types (Routing), Rules (under When), and under the workflow builder's header
  (saved at once, like Rename). It offers the departments the person
  manages, plus All departments for a desk Admin; a new item starts in
  `default_id`. Its help says who sees the item ("Agents of this desk
  department's teams see and use it."). Recurring tickets have no field:
  the Team field's help says the schedule is in its team's department.
- **Lists** show the **Desk department filter** (`DeskDepartmentFilter`,
  "Every desk department" / each department / "All departments (shared)")
  and a row chip (`DeskDepartmentChip`: neutral with `Building2`, `info` for
  All departments, an `sr-only` "Desk department:" prefix) only when the
  person sees more than one department; one department, no filter, no chip.
  A filter that leaves nothing is a `SectionEmpty` with "Show every desk
  department".
- **Read-only items.** An item of a department the person sees but doesn't
  manage (All departments for a non-Admin) shows no Edit, Delete or move
  controls in a list; opened in an editor, a neutral strip (`rounded-lg
  border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700`,
  `role="note"`) says which department it belongs to and that they can read
  it, not change it. The server refuses the same (403, `code:
  "desk_department"`); another department's item they can't see is a 404.
- **Agent pickers** (the composer's macro menu and canned responses, a
  ticket's Add checklist, Start a workflow, New ticket's request type,
  Claude's lists and cards) don't label items with a department: they simply
  list the agent's departments' items and All departments'. Only an empty
  state that says when an item shows names the rule ("…and it belongs to one
  of your desk departments", Start a workflow). Module caches drop their
  copy on `deskDepartmentsChanged()` (a window event every editor fires
  after a save).
- **Rules** (route headers carry the detail): agents see their teams'
  departments' items and All departments'; a desk Admin and anyone who sees
  every team's tickets see and use all. Managing follows team membership
  only: a feature capability (Automations, Workflows, …) manages items in
  the departments of the teams one belongs to; **Manage a desk department**
  (`departments.manage`, Configuration, Manager and Admin by default) grants
  every department-held feature there. A Manager who sees every queue still
  edits only their own teams' departments' content. Only a desk Admin
  manages every department, sets or clears All departments, creates,
  renames or deletes departments, or moves teams.
- **References stay in a department.** An item used by another (the macro
  an automation sends, the workflow a request type starts or whose trigger
  names it, a checklist a request type or a workflow task adds, a recurring
  ticket's request type) is in the user's department or in All departments.
  A save that breaks it is a 400 with the sentence; a move that would break
  it is a 409 (`code: "desk_department_dependents"`, `dependents`) whose
  sentence names up to five of them ("…the automation VPN reset and the
  request type Laptop would then use something of another desk department.
  Move or change them first."), shown where the editor shows its errors.
  The check runs only when the reference or the department changes, so
  switching an item off always works; an automation whose macro was moved
  away skips it and leaves an internal note on the ticket.
- **Races.** A macro or canned response saved from a stale copy after an
  Admin moved it is a 409 asking to reload; a save racing a department's
  deletion is a 409 "That desk department was deleted just now. Pick another
  and save again." (`code: "desk_department_gone"`), never a 500.

## Helpdesk: the event calendar

1.20.6 (`components/helpdesk/desk/calendar`, `lib/helpdesk/desk-calendar*`).
The words are **event**, **place**, **setup** and **Setup complete**. The
desk rail's page is **Calendar** (`CalendarDays`); its settings page is
**Event calendar**, so it is never mistaken for **Calendars** (business
hours, `CalendarClock`).

- **The Event block** is a side-panel card in the eyebrow tier, above
  Time. With no event: one help sentence and a full-width secondary `sm`
  **Add an event**. With one: the time in `text-sm font-medium`, the place
  beside a `MapPin`, one `text-xs` line "Ready by 13:30 · 30 minutes
  before", then a `sm` chip: **Setup not complete** `warn`, **Setup
  complete** `ok` (with who and when), **Canceled** `neutral` (the time
  struck through). **Mark setup complete** is a full-width secondary `sm`
  button with the sentence "The ticket can't be solved until setup is
  complete." under it. Change and Remove are quiet icon buttons in the
  heading row (`aria-label` plus `data-tt`).
- **The double-booking warning** sits inside the block: a `notice-warn`
  box, `TriangleAlert`, "Double-booked: Boardroom A", each other ticket as
  a link with its time, and one closing sentence saying nothing is
  blocked. It warns; it never stops a save.
- **The dialog** ("Add an event to #1047") is a `Modal` with an **All day**
  checkbox, **Starts** / **Ends** (`datetime-local`, or two dates when all
  day), **Place (optional)** with suggestions, **Setup ready** (a `Select`
  of lead times) and a summary line that says the zone the times are in.
- **Before you solve** shows an **Event** eyebrow with the time and place
  and one checkbox, **Setup complete**, with a help line. It is sent with
  the solve; the refusal elsewhere is the Before-you-solve sentence
  ("…this ticket needs: the event setup marked complete.").
- **The Calendar page** is `PageContainer` + `PageHeader` (Subscribe and
  Print as secondary actions). One toolbar row: **Today**, previous and
  next icon buttons, the range as a heading, a `Segmented` Day / Week /
  Month and the team `Select`. A second, quieter row: **Color by** (a
  `Segmented` Team / Status) and **Also show** (bordered checkbox pills,
  **Due dates** and **Recurring tickets**). The view, team, color and
  layers are remembered per person.
- **Color** comes from the reports' validated palette
  (`charts.module.css` `.viz`, composed by `Calendar.module.css`): an item
  sets `--ev` inline; the block is a tint of it with a solid left edge and
  slate ink. Color never stands alone: every item carries its team's
  short tag ("BS") or its status in words, and the key under the grid
  spells them out. Setup time before an event is the same hue hatched,
  labeled "Setup". Due dates and recurring tickets are dashed outlines
  with a `Clock` or `Repeat` icon and the words "Due", "Reply due" or
  "Opens". A canceled event is struck through; a double-booked one gets a
  `TriangleAlert`, a completed setup a `Check`.
- **Views.** Day and Week are a time grid (`--hour: 3rem`, whole-day
  events in a strip above); Month is a seven-column grid with up to three
  items a day and "2 more", which opens that day. Every item is a link to
  its ticket, reachable by Tab, with a `data-tt` summary. Under `md` every
  view is the list fallback: one bordered card per day with rows of time,
  subject and one facts line. An empty range is the page-tier
  `EmptyState` ("Nothing on the calendar this week") on a phone; from `md` the
  empty grid stays under one line of text, because its days can be clicked.
  An empty day in the list is a `SectionEmpty` line.
- **Adding and moving** (1.29.8). **Add an event** is the page's primary
  action. A click on a day's free space (in Day and Week, on a half hour)
  opens the same thing there: `AddEvent` finds the ticket (`TicketFinder`, the
  one Merge uses) or starts a new one, then the ticket's own event dialog
  opens on that day. A ticket has one event: picking one that has it already
  says so and moves it. An event drags to another day, and in Day and Week to
  another quarter hour, with a line showing the new time; it keeps its length,
  place and setup time, and the notice has Undo. Neither needs a mouse: each
  day has a small `Plus` ("Add an event on Tuesday 3 March") and each event a
  `Pencil` ("Change the event on #1047") that shows on hover, on focus and
  always on touch. Canceled events and closed tickets don't move.
- **Paper** (`/desk/calendar/print`, the `(print)` group, the handbook's
  sheet and `@page` margin boxes). Day is a portrait **day sheet**: a
  table of tick box, Time, Event, Place, Owner, Setup by. Week and Month
  are landscape tables, one column or cell a day. Items are told apart by
  their words; the left edge prints black and a dotted edge marks a due
  date or a recurring ticket. No desk chrome, no buttons, no color that
  matters.
- **Event calendar settings** stack two cards. **Reminders**: bordered
  checkbox pills for the lead times (up to five), a `Toggle` for the late
  reminder, a `Segmented` for who gets them, a `Toggle` for Microsoft
  Teams or Slack (disabled with a sentence until one is connected), the
  default setup time, and its own primary **Save reminders**. **Your
  calendar feed links**: a hairline list, one row for "All my teams" and
  one per team, each with **Create link**, or the link's last characters
  in `code`, **Replace** and a Revoke icon button. A new link opens the
  shown-once dialog of API tokens (`notice-ok` "Copy the link now. It
  won't be shown again.", the address in `code`, a primary Copy link, then
  how to add it in Outlook, Google Calendar and Apple Calendar). Admins
  also get **Everyone's links**, a table with Revoke.
- **The request type editor** has a **Goes on the calendar** card after
  Questions: a `Toggle`, then `Select`s for the Start, End (optional) and
  Place (optional) questions and the Setup ready lead time. Only questions
  of a fitting kind are offered ("Date and time" or "Date"; a short answer
  or pick-one for the place).
- **Upcoming events in the top bar** (1.20.24, `calendar/UpcomingPill`,
  rules in `lib/helpdesk/desk-calendar-upcoming-shared`). A pill between
  the Claude button and the status pill, in the status pill's family:
  `h-8 rounded-full border border-slate-200 bg-surface px-2.5 text-sm
  font-medium` with a 14px `CalendarDays`, the subject (`max-w-48
  truncate`, from `xl`), a `·`, the time and `ChevronDown`; from `sm` to
  `xl` the time alone; under `sm` a 32px circle with the icon only. Its
  `data-tt` is the whole summary, "Next event: Change freeze, Fri 20 Nov
  2026, 2:00 PM to 3:00 PM at Boardroom A"; its `aria-label` adds what the
  menu's header and notes say outside its items, which a screen reader
  walking the menu never reaches ("Today: 2 all-day events. Times in London
  time.", the truncation note), then "Show upcoming events". The menu
  closes when the pill goes, so it never comes back already open. It shows the **next timed event that has not ended**:
  "2:00 PM" later today, "Tomorrow 9:00 AM", "Thu 9:00 AM" this coming
  week, "Thu 26 Nov, 9:00 AM" after that, and **Now** in
  `font-semibold text-compass-ink` (the icon too) while one is running.
  **All-day events never make the pill.** It looks 14 calendar days ahead
  (today included) in the agent's zone; with no timed event in that time
  there is no pill. Canceled events are left out everywhere.
  - **The dropdown** is a `Popover role="menu"` ("Upcoming events",
    end-aligned, `w-[min(23rem,calc(100vw-1rem))]`, `rounded-xl`): a
    header ("Upcoming events", "The next 14 days · times in London time"
    and, when today has any, "Today: 2 all-day events" with `Sun`), then
    one `role="group"` per day with a `RAIL_GROUP_TEXT` heading
    (**Today**, **Tomorrow**, "Thu 19 Nov"). Each day lists its **All day**
    events first (a multi-day one on each of its days, "Day 2 of 5"), then
    its timed events by start (a running one under Today, "Now" in the time
    column). Every row is a `menuitem` link to that day in the Calendar's
    day view for all the agent's teams (`&team=0`, so a remembered team
    filter can't hide it); following it never changes what the Calendar
    remembers, even when it is already open. A hairline foot holds **Open
    calendar**. Arrows, Home/End,
    Escape and Tab as every desk menu.
- **The Calendar rail icon's count** (1.20.24) is the rail's usual badge
  (`bg-compass-600` circle, white `text-3xs`, "99+" past 99): today's
  timed events in the agent's zone that have not ended (a running one
  counts; all-day, canceled and finished ones never do). No badge at 0.
  The link's `aria-label` is "Calendar, 3 events left today". Should the
  answer have been cut at 200 events before the end of today, it reads
  "12+" ("Calendar, 12 or more events left today"). Under `md` the folded
  menu's row ends in the fold's own pill (`rounded-full bg-compass-600
  px-1.5 text-2xs`, white) with the same text ("3", "12+", "99+") and the
  words `sr-only`.
- **One copy, no extra poll.** The shell loads
  `GET /api/helpdesk/calendar/upcoming` once (`calendar/upcoming`), and
  again on the desk's live signal, when the tab or window comes back and
  every 5 minutes while visible, never more than once per 15 s. One
  client timer wakes at the next event end, start or midnight, so the
  pill moves on and the count drops with no reload (and at a cut-short
  answer's last kept start, which reloads). Both live in the top
  bar and the rail, so print never shows them.
- **Hold until the event** (1.20.34, `calendar/ParkDialog`,
  `calendar/ParkedChip`, `lib/helpdesk/desk-calendar-park*`). The words are
  **park**, **parked**, **wake** and **prep window** (working days); never
  "snooze" or "defer".
  - **In the Event block**, under the setup chip, for an agent who may
    change the ticket's status and a live event on a ticket that isn't
    solved, closed, merged or binned: a full-width secondary `sm` **Hold
    until the event** (`Hourglass`) with one `text-xs` line under it
    ("Leaves the queue until 10 working days before setup is due. Its
    targets pause."). Parked, the block says so in one `text-xs` line with
    `Hourglass` instead of the button.
  - **The dialog** ("Hold #1047 until the event", or "Change the prep
    window of #1047") is a `Modal`: one help sentence, a `sm` number
    `Field` for the prep window (0 to 60, the desk's in its help), then an
    `aria-live` `text-xs` line with the wake time the server worked out
    ("It wakes Tue 3 Mar, 09:00 (London time)."). An event too close shows
    the refusal sentence in a `notice-warn` box and the primary button is
    disabled; the server refuses it the same way.
  - **The Parked chip** sits with the subject's other chips in the ticket
    header: a `neutral` `md` chip with `Hourglass`, "Parked until Tue 3 Mar
    · for the event on Sun 15 Mar" (`truncate`, `max-w-full`). It is a
    status, never a control: **Wake now** (`AlarmClock`) and **Change prep
    window** (`SlidersHorizontal`) are `ghost` `sm` buttons beside it,
    `print:hidden`, only for agents who may change the status. The status
    pill still reads On hold.
  - **The queue**: the **Parked** view (`Hourglass`) is the last of the
    Views with its count like the others; it lists parked tickets soonest
    to wake first. A parked row's status chip reads **Parked** (`neutral`)
    and its due slot reads "Wakes Tue 3 Mar · event Sun 15 Mar" in
    `text-slate-500` (its clocks are paused, so there is no due ink).
    Parked tickets are in no other view of open work, nor in team counts.
    The row's chip comes from `statusChip(t, true, { parked: true })`;
    everywhere else (the ticket header's pill included) `statusChip` says
    On hold, and the header carries the Parked chip beside it.
  - **Saved views**: the status `Select` names the group **Not solved
    (parked left out)**; with it chosen, one native checkbox (`h-4 w-4`)
    **Include parked tickets** sits under it, off by default and for every
    view saved before it. The view's summary says which: "Not solved,
    parked left out" or "Not solved, parked included".
  - **The timeline**: every park, wake and prep window change is one
    activity line with `Hourglass` (agents only, `event = 'change'`). The
    desk's own lines start with what happened ("Woke for the event on Sun
    15 Mar", "The event was canceled. Close this ticket if nothing else is
    needed."); a person's start with their name. An invite that doesn't
    park itself says why in one line ("Not parked: the event is more than
    400 days away, …"). A wake that keeps failing ends with "Woke without
    its usual steps after 5 failed attempts (…). Check its targets and its
    owner." Mail from the meeting's verified organizer who isn't the
    requester is an agents-only note headed "{name} (the meeting's
    organizer) wrote, with an update to the meeting:", never a public
    reply.
  - **The Event dialog's Place** help ends "Requesters see the place on
    their request.", since the Scheduled chip shows it.
  - **The requester's side** (`help/ScheduledChip`): Get help and the
    customer portal show a parked request as an `info` `md` chip with
    `CalendarDays`, **Scheduled · Sun 15 Mar, 10:00 · Room 4** (no time for
    a whole-day event, no place when none is set), in place of On hold.
    Get help reads the person's zone and clock; the portal the browser's.
    It truncates (`max-sm:max-w-[45%]` in a list row) and is never a link.
  - **Event calendar settings** add a third card, **Holding tickets until
    the event**, with its own state and its own **Save parking**: the prep
    window (`sm` number `Field`), two `Toggle`s (**Park tickets from meeting
    invites until they're due**, **Park tickets from calendar request types
    until they're due**) and **Remind the requester before the event**,
    whose **Days before the event** field shows only while it is on.
  - **Reports**: the **Open now** live tile shows "Parked: 3" in `text-xs
    font-medium text-slate-600` beside "Right now"; **Parked now** is a
    live measure of its own.
