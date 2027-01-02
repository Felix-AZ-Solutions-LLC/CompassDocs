// What a page says of itself (its title and description) goes to whoever asks
// for the page, also to somebody who is then sent to sign in. So every page
// that names what it shows names it only to a reader who may open it; for
// everyone else the title is the one an address with nothing behind it has.
//
// Every page and layout with a generateMetadata is found in src/app: a new one
// fails here until it has a line in PAGES.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/page-titles.test.ts

import { fixtures, request, withRequest } from "./support/route-harness";
import { edition } from "./support/ee-stub";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

edition.features = ["helpdesk", "policy_ack", "training"];

// A page brings its style sheets with it; outside Next they have no names to give.
require.extensions[".css"] = (m) => void (m.exports = {});

const STAMP = `titles-${Date.now().toString(36)}`;
const WORD = `qzhush${STAMP.replace(/\W/g, "")}`;
const F = fixtures(STAMP);
const NONE = "2147483000";

type Params = Record<string, string>;
interface Page {
  /** Something this page would name, which a viewer may not open. */
  closed: () => Params;
  /** The same address with nothing behind it. */
  none: Params;
  /** Something every signed-in person may open, and a visitor may not. */
  signedIn?: () => Params;
  /** Who is told the name (so the check is known to be looking at a page that has one), and of what. */
  told?: { who: "admin" | "nobody"; params?: () => Params };
  /** What the name is, when it is not WORD. */
  name?: string;
}

const id: Record<string, string> = {};
const doc: Page = { closed: () => ({ id: id.draft }), none: { id: NONE }, signedIn: () => ({ id: id.doc }), told: { who: "admin" } };
const person: Page = { closed: () => ({ id: id.hidden }), none: { id: NONE }, signedIn: () => ({ id: id.person }), told: { who: "admin", params: () => ({ id: id.person }) } };
const handbook: Page = { closed: () => ({ id: id.handbook }), none: { id: NONE }, told: { who: "admin" } };
const STEP = "70001-3";
const ticket: Page = { closed: () => ({ number: "70002" }), none: { number: "70009" }, told: { who: "admin" }, name: STEP };
/** Titles from the app's own list of templates, or the workspace's name: nobody's row. */
const FIXED = "fixed";

const PAGES: Record<string, Page | typeof FIXED> = {
  "layout.tsx": FIXED,
  "(public)/public/layout.tsx": FIXED,
  "(portal)/support/layout.tsx": FIXED,
  "(portal)/support/page.tsx": FIXED,
  "(app)/admin/notifications/templates/[kind]/page.tsx": FIXED,
  "(app)/admin/notifications/templates/event/[key]/page.tsx": FIXED,
  "(desk)/desk/settings/email-templates/[kind]/page.tsx": FIXED,
  "(desk)/desk/settings/email-templates/event/[key]/page.tsx": FIXED,
  "(app)/doc/[id]/page.tsx": doc,
  "(app)/doc/[id]/edit/page.tsx": doc,
  "(app)/doc/[id]/history/page.tsx": doc,
  "(app)/doc/[id]/acknowledgements/page.tsx": doc,
  "(app)/doc/[id]/acknowledgements/history/page.tsx": doc,
  "(app)/doc/[id]/acknowledgements/settings/page.tsx": doc,
  "(app)/directory/[id]/page.tsx": person,
  "(app)/directory/[id]/team/page.tsx": person,
  "(app)/spaces/[slug]/page.tsx": { closed: () => ({ slug: id.hushSlug }), none: { slug: "nothing-here" }, signedIn: () => ({ slug: id.slug }), told: { who: "admin" } },
  "(app)/(record)/compliance/person/[id]/page.tsx": { closed: () => ({ id: id.subject }), none: { id: NONE }, told: { who: "admin" } },
  "(app)/help/requests/[number]/page.tsx": { ...ticket, told: undefined }, // the number in the address, whoever asks
  "(app)/handbooks/[id]/page.tsx": handbook,
  "(app)/handbooks/[id]/edit/page.tsx": handbook,
  "(app)/handbooks/[id]/[docId]/page.tsx": { closed: () => ({ id: id.handbook, docId: id.draft }), none: { id: NONE, docId: NONE }, told: { who: "admin", params: () => ({ id: id.handbook, docId: id.doc }) } },
  "(app)/handbooks/[id]/confirm/page.tsx": handbook,
  "(print)/handbooks/[id]/print/page.tsx": handbook,
  "(app)/newsletter/[id]/page.tsx": { closed: () => ({ id: id.newsletter }), none: { id: NONE }, told: { who: "admin" } },
  "(desk)/desk/(queue)/tickets/[number]/page.tsx": ticket,
  "(desk)/desk/(queue)/recycle-bin/[number]/page.tsx": ticket,
  "(desk)/desk/requests/[number]/page.tsx": ticket,
  "(desk)/desk/tickets/[number]/reply/page.tsx": ticket,
  "(print)/desk/tickets/[number]/print/page.tsx": ticket,
  "(portal)/support/articles/[article]/page.tsx": { closed: () => ({ article: id.draft }), none: { article: NONE }, told: { who: "nobody", params: () => ({ article: id.open }) } },
  "(portal)/support/categories/[key]/page.tsx": { closed: () => ({ key: `c${id.hushCategory}` }), none: { key: `c${NONE}` }, told: { who: "nobody", params: () => ({ key: `c${id.category}` }) } },
  "(portal)/support/spaces/[id]/page.tsx": { closed: () => ({ id: id.hush }), none: { id: NONE }, told: { who: "nobody", params: () => ({ id: id.site }) } },
  "(public)/public/[space]/page.tsx": { closed: () => ({ space: id.hushSlug }), none: { space: "nothing-here" }, told: { who: "nobody", params: () => ({ space: id.siteSlug }) } },
  "(public)/public/[space]/[doc]/page.tsx": { closed: () => ({ space: id.siteSlug, doc: "draft" }), none: { space: id.siteSlug, doc: "nothing" }, told: { who: "nobody", params: () => ({ space: id.siteSlug, doc: "open" }) } },
  "(public)/share/[token]/page.tsx": { closed: () => ({ token: "ended" }), none: { token: "nothing" }, told: { who: "nobody", params: () => ({ token: "live" }) } },
};

const found = globSync("src/app/**/*.tsx")
  .filter((f) => /export (?:async )?(?:function|const) generateMetadata\b/.test(readFileSync(f, "utf8")))
  .map((f) => path.relative("src/app", f))
  .sort();

let viewer = "";
let admin = "";

before(async () => {
  const { pool, setSetting } = await import("../src/lib/db");
  const q = async (sql: string, args: unknown[] = []) => String((await pool().query(sql, args)).rows[0]?.id);
  admin = await F.session(await F.user("admin", "admin"));
  viewer = await F.session(await F.user("viewer"));
  const subject = await F.user("subject");
  await pool().query("UPDATE users SET name = $2 WHERE id = $1", [subject, WORD]);
  id.subject = String(subject);

  for (const [key, visibility] of [["hush", "private"], ["plain", "internal"], ["site", "public"]] as const) {
    id[key] = String(await F.space(`${key} ${WORD}`, visibility));
    id[`${key}Slug`] = (await pool().query("SELECT slug FROM spaces WHERE id = $1", [id[key]])).rows[0].slug;
  }
  id.slug = id.plainSlug;
  const document = (space: string, slug: string, status: string) =>
    q("INSERT INTO documents (space_id, title, slug, status, content) VALUES ($1, $2, $3, $4, 'Text') RETURNING id", [space, `${WORD} ${slug}`, slug, status]);
  id.draft = await document(id.hush, "draft", "draft");
  id.doc = await document(id.plain, "doc", "published");
  id.open = await document(id.site, "open", "published");
  await document(id.site, "draft", "draft");
  await q("INSERT INTO doc_shares (document_id, token) VALUES ($1, 'live')", [id.doc]);
  await q("INSERT INTO doc_shares (document_id, token, revoked_at) VALUES ($1, 'ended', now())", [id.doc]);
  for (const [key, space, of] of [["hushCategory", "hush", "draft"], ["category", "site", "open"]]) {
    id[key] = await q("INSERT INTO space_categories (space_id, name) VALUES ($1, $2) RETURNING id", [id[space], `${WORD} ${key}`]);
    await pool().query("UPDATE documents SET category_id = $1 WHERE id = $2", [id[key], id[of]]);
  }

  id.person = await q("INSERT INTO directory_people (name) VALUES ($1) RETURNING id", [WORD]);
  id.hidden = await q("INSERT INTO directory_people (name, hidden) VALUES ($1, 1) RETURNING id", [WORD]);
  id.handbook = await q("INSERT INTO handbooks (title, status) VALUES ($1, 'draft') RETURNING id", [WORD]);
  const section = await q("INSERT INTO handbook_sections (handbook_id, title) VALUES ($1, 'One') RETURNING id", [id.handbook]);
  for (const d of [id.doc, id.draft]) await q("INSERT INTO handbook_items (handbook_id, section_id, document_id) VALUES ($1, $2, $3)", [id.handbook, section, d]);
  id.newsletter = await q("INSERT INTO newsletters (subject, status, created_by) VALUES ($1, 'draft', $2) RETURNING id", [WORD, subject]);
  await pool().query("UPDATE documents SET ack_required = 1 WHERE id = $1", [id.doc]);
  await q("INSERT INTO policy_assignments (document_id, user_id) VALUES ($1, $2)", [id.doc, subject]);
  const parent = await q("INSERT INTO hd_tickets (number, subject) VALUES (70001, 'Parent') RETURNING id");
  await q("INSERT INTO hd_tickets (number, subject, parent_ticket_id, step_ref) VALUES (70002, 'Step', $1, $2)", [parent, STEP]);

  await setSetting("public_site_enabled", "1");
  await setSetting("share_links_enabled", "1");
  await setSetting("helpdesk_portal", JSON.stringify({ enabled: true, types: [] }));
  const { HD_HELP_CENTRE_SETTINGS_KEY } = await import("../src/lib/helpdesk/help-centre");
  await setSetting(HD_HELP_CENTRE_SETTINGS_KEY, JSON.stringify({ enabled: true, from_spaces: true, spaces: [Number(id.site)] }));
});

after(async () => {
  await (await import("../src/lib/db")).pool().end();
});

/** What the page says of itself to this person, or how it refuses to. */
async function said(file: string, session: string | null, params: Params): Promise<string> {
  const page = require(path.resolve("src/app", file)); // eslint-disable-line @typescript-eslint/no-require-imports
  return withRequest(request("GET", "/", session), async () => {
    try {
      return JSON.stringify(await page.generateMetadata({ params: Promise.resolve(params), searchParams: Promise.resolve({}) }));
    } catch (e) {
      const digest = String((e as { digest?: string }).digest ?? "");
      if (!/^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test(digest)) throw e;
      return digest.startsWith("NEXT_REDIRECT") ? "sign in" : "not found";
    }
  });
}

test("every page with a title of its own has a line here", () => {
  assert.deepEqual(found.filter((f) => !(f in PAGES)), [], "say in PAGES what these pages name, and who may be told");
  assert.deepEqual(Object.keys(PAGES).filter((f) => !found.includes(f)), [], "these pages have no generateMetadata any more");
});

for (const file of found) {
  const page = PAGES[file];
  if (!page) continue;
  test(file, async () => {
    if (page === FIXED) {
      for (const who of [null, viewer]) assert.ok(!(await said(file, who, { kind: "ack", key: "nothing" })).includes(WORD));
      return;
    }
    // A number in the address may be in the title; what is behind it may not.
    const plain = (s: string) => s.replace(/\d+/g, "N");
    for (const [who, session, params] of [
      ["a visitor", null, page.closed()],
      ["a viewer", viewer, page.closed()],
      ...(page.signedIn ? [["a visitor", null, page.signedIn()] as const] : []),
    ] as const) {
      const title = await said(file, session, params);
      assert.ok(!title.includes(page.name ?? WORD), `${who} is told a name: ${title}`);
      assert.equal(plain(title), plain(await said(file, session, page.none)), `${who} can tell that something is there`);
    }
    if (page.signedIn) assert.ok((await said(file, viewer, page.signedIn())).includes(WORD), "a viewer is told the name of what they may open");
    if (page.told) {
      const title = await said(file, page.told.who === "admin" ? admin : null, (page.told.params ?? page.closed)());
      assert.ok(title.includes(page.name ?? WORD), `who may open it is told its name: ${title}`);
    }
  });
}
