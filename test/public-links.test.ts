// A link to another document from a page anybody can read (1.39.0): to its
// public address when it is public now, and otherwise plain text. What is
// public is /public's own rule, asked at that moment.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/public-links.test.ts

import { call as callRoute, fixtures, request, withRequest } from "./support/route-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const pub = () => require("../src/lib/public-doc") as typeof import("../src/lib/public-doc");
const view = () => (require("../src/components/MarkdownView") as typeof import("../src/components/MarkdownView")).MarkdownView;
const prefs = () => require("../src/lib/reading-prefs") as typeof import("../src/lib/reading-prefs");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `publinks${Date.now()}`;
const fx = fixtures(STAMP);

after(() => db().pool().end());

describe("one address", () => {
  const ctx = { hrefs: new Map([[7, "/public/it/vpn"]]), ownHosts: new Set(["docs.acme.test"]) };
  const href = (url: string) => pub().publicUrl(url, "href", ctx);

  test("a public document's link goes to its public address, however it was written", () => {
    for (const url of ["/doc/7", "/doc/7/", "/doc/7?from=x", "https://docs.acme.test/doc/7", "//docs.acme.test/doc/7", "/public/../doc/7"]) assert.equal(href(url), "/public/it/vpn", url);
    assert.equal(href("/doc/7#step-2"), "/public/it/vpn#step-2");
  });

  test("any other way into the app is dropped", () => {
    for (const url of ["/doc/8", "https://docs.acme.test/doc/8#secret-plan", "/doc/7/history", "/doc/7/edit", "/handbooks/3/7", "/spaces/board", "/admin", "/", "doc/8", "/public/../doc/8", "/publicity"])
      assert.equal(href(url), null, url);
  });

  test("what a visitor may open stays as it was written", () => {
    for (const url of ["#part", "https://vendor.example/doc/8", "mailto:help@acme.test", "tel:+15550100", "/public/it", "/support", "/upload/abc", "/api/attachments/4?share=t"]) assert.equal(href(url), url);
    assert.equal(pub().publicUrl("/api/attachments/4", "src", ctx), "/api/attachments/4");
  });
});

describe("a text", () => {
  const ids = { open: 0, draft: 0, inside: 0, trashed: 0, retired: 0 };
  let space = 0;
  let was: string | null | undefined;
  const shown = async () => {
    const content = Object.entries(ids)
      .map(([k, id]) => `See [the ${k} page](/doc/${id}).`)
      .join("\n\n");
    const links = await withRequest(request("GET", "/public/x/y", null), () => pub().publicLinks(content));
    return renderToStaticMarkup(createElement(view(), { content, rewriteUrl: links, reading: true }));
  };
  before(async () => {
    was = await db().getSetting("public_site_enabled");
    await db().setSetting("public_site_enabled", "1");
    space = await fx.space("open", "public");
    const inside = await fx.space("inside");
    ids.open = await fx.doc(space, `${STAMP} open`, "published", "Text.");
    ids.draft = await fx.doc(space, `${STAMP} draft`, "draft", "Text.");
    ids.trashed = await fx.doc(space, `${STAMP} trashed`, "published", "Text.");
    ids.retired = await fx.doc(space, `${STAMP} retired`, "published", "Text.");
    ids.inside = await fx.doc(inside, `${STAMP} inside`, "published", "Text.");
    await db().pool().query("UPDATE documents SET deleted_at = now() WHERE id = $1", [ids.trashed]);
    // 1.44.6, the owner's decision: a retired policy is not on /public, so no link leads to it.
    await db().pool().query("UPDATE documents SET ack_retired_at = now() WHERE id = $1", [ids.retired]);
  });
  after(async () => {
    if (was == null) await db().pool().query("DELETE FROM settings WHERE key = 'public_site_enabled'");
    else await db().setSetting("public_site_enabled", was);
    await fx.cleanup();
  });

  test("only what /public shows now is a link; the rest is the author's words and nothing else", async () => {
    const html = await shown();
    const slug = (await db().getDocument(ids.open))!.slug;
    assert.ok(html.includes(`<a href="/public/${STAMP}-open/${slug}">the open page</a>`), html);
    assert.ok(!html.includes("/doc/"), `no address into the app: ${html}`);
    for (const k of ["draft", "inside", "trashed", "retired"]) assert.ok(html.includes(`See <span>the ${k} page</span>.`), `${k} is plain text: ${html}`);
    for (const k of ["draft", "inside", "trashed", "retired"] as const) assert.ok(!html.includes(`${STAMP} ${k}`), "no title");
    // The page itself agrees, one by one.
    for (const [k, id] of Object.entries(ids)) {
      const d = (await db().pool().query("SELECT d.slug, s.slug AS space FROM documents d JOIN spaces s ON s.id = d.space_id WHERE d.id = $1", [id])).rows[0];
      assert.equal(Boolean(await pub().publicDocument(d.space, d.slug)), html.includes(`/public/${d.space}/${d.slug}"`), `${k}: the link and the page say the same`);
    }
  });

  test("nothing is a link while the public site is off, or once the space isn't public", async () => {
    await db().setSetting("public_site_enabled", "0");
    try {
      assert.ok(!(await shown()).includes("<a "), "a share link works without the public site; its links don't");
    } finally {
      await db().setSetting("public_site_enabled", "1");
    }
    await db().pool().query("UPDATE spaces SET visibility = 'private' WHERE id = $1", [space]);
    try {
      assert.ok(!(await shown()).includes("<a "));
    } finally {
      await db().pool().query("UPDATE spaces SET visibility = 'public' WHERE id = $1", [space]);
    }
  });
});

// 1.44.6: retired documents, and policies read only in their handbook, are not
// on the public site, by any door. The document beside them is, by every one.
describe("what a visitor can't come by", () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const page = (p: string) => require(`../src/app/(public)/public/${p}`) as { default: (a: any) => Promise<any>; generateMetadata?: (a: any) => Promise<any> };
  const files = () => require("../src/app/api/attachments/[id]/route") as typeof import("../src/app/api/attachments/[id]/route");
  const track = () => require("../src/app/api/track/route") as typeof import("../src/app/api/track/route");
  const shares = () => require("../src/lib/shares") as typeof import("../src/lib/shares");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const WORD = `zebrawort${Date.now()}`;
  const HIDDEN = ["retired", "handbook"] as const;
  const SHOWN = ["open", "loose"] as const;
  const ids = {} as Record<(typeof HIDDEN)[number] | (typeof SHOWN)[number], number>;
  const slugs = {} as Record<keyof typeof ids, string>;
  const atts = {} as typeof ids;
  const space = `${STAMP}-shelf`;
  let spaceId = 0;
  let handbook = 0;
  let was: string | null | undefined;
  let shareWas: string | null | undefined;
  const visitor = (path: string, method = "GET", body?: unknown) => request(method, path, null, body);
  const answer = (p: string, args: unknown) => withRequest(visitor("/public"), () => page(p).default(args));
  const gone = (run: () => Promise<unknown>) => assert.rejects(run, (e: { digest?: string }) => /;404$/.test(e.digest ?? ""), "the public \"isn't here\" page");
  const docArgs = (slug: string) => ({ params: Promise.resolve({ space, doc: slug }) });

  before(async () => {
    was = await db().getSetting("public_site_enabled");
    shareWas = await db().getSetting("share_links_enabled");
    await db().setSetting("public_site_enabled", "1");
    spaceId = await fx.space("shelf", "public");
    const p = db().pool();
    for (const k of [...HIDDEN, ...SHOWN]) {
      ids[k] = await fx.doc(spaceId, `${STAMP} ${k} page`, "published", `The ${WORD} text.`);
      slugs[k] = (await db().getDocument(ids[k]))!.slug;
      atts[k] = (
        await p.query(`INSERT INTO attachments (document_id, filename, stored_name, mime_type, size) VALUES ($1, 'a.txt', $2, 'text/plain', 1) RETURNING id`, [ids[k], `${STAMP}-${k}-nofile.txt`])
      ).rows[0].id;
    }
    await p.query("UPDATE documents SET ack_retired_at = now() WHERE id = $1", [ids.retired]);
    // "loose" is marked handbook-only too, but is in no published handbook, so it is still found as any page is.
    await p.query("UPDATE documents SET find_mode = 'handbook_only' WHERE id = ANY($1::int[])", [[ids.handbook, ids.loose]]);
    handbook = (await p.query(`INSERT INTO handbooks (title, status) VALUES ($1, 'published') RETURNING id`, [`${STAMP} handbook`])).rows[0].id;
    const section = (await p.query(`INSERT INTO handbook_sections (handbook_id, title, position) VALUES ($1, 'One', 0) RETURNING id`, [handbook])).rows[0].id;
    await p.query(`INSERT INTO handbook_items (handbook_id, section_id, document_id, position) VALUES ($1, $2, $3, 0)`, [handbook, section, ids.handbook]);
  });
  after(async () => {
    await db().pool().query("DELETE FROM handbooks WHERE id = $1", [handbook]);
    for (const [k, v] of [["public_site_enabled", was], ["share_links_enabled", shareWas]] as const) {
      if (v == null) await db().pool().query("DELETE FROM settings WHERE key = $1", [k]);
      else await db().setSetting(k, v);
    }
    await fx.cleanup();
  });

  test("the address, and what its tab and a link preview say", async () => {
    for (const k of HIDDEN) {
      await gone(() => answer("[space]/[doc]/page", docArgs(slugs[k])));
      await gone(() => withRequest(visitor("/public"), () => page("[space]/[doc]/page").generateMetadata!(docArgs(slugs[k]))));
    }
    for (const k of SHOWN) {
      assert.ok(await answer("[space]/[doc]/page", docArgs(slugs[k])), k);
      assert.equal((await page("[space]/[doc]/page").generateMetadata!(docArgs(slugs[k]))).title, `${STAMP} ${k} page`);
    }
  });

  test("the space's list, the count beside its name, and the search", async () => {
    const list = renderToStaticMarkup(await answer("[space]/page", { params: Promise.resolve({ space }) }));
    const found = renderToStaticMarkup(await answer("search/page", { searchParams: Promise.resolve({ q: WORD }) }));
    for (const html of [list, found]) {
      for (const k of SHOWN) assert.ok(html.includes(`/public/${space}/${slugs[k]}"`), `${k}: ${html}`);
      for (const k of HIDDEN) assert.ok(!html.includes(slugs[k]) && !html.includes(`${STAMP} ${k}`), `${k}: ${html}`);
    }
    assert.equal((await db().listPublicSpaces()).find((s) => s.id === spaceId)?.doc_count, SHOWN.length);
  });

  test("links to them, their files, and the count of their readers", async () => {
    const links = await withRequest(visitor("/public"), () => pub().publicLinks(Object.values(ids).map((id) => `[x](/doc/${id})`).join(" ")));
    const at = { attribute: "href" } as Parameters<typeof links>[1];
    for (const k of SHOWN) {
      assert.equal(links(`/doc/${ids[k]}`, at), `/public/${space}/${slugs[k]}`);
      // No file is on the disk here: past the door it is missing (404), at the door it is refused (401).
      assert.equal((await callRoute(files().GET, visitor(`/api/attachments/${atts[k]}`), { id: String(atts[k]) })).status, 404, k);
      assert.equal((await callRoute(track().POST, visitor("/api/track", "POST", { docId: ids[k] }))).status, 200, k);
    }
    for (const k of HIDDEN) {
      assert.equal(links(`/doc/${ids[k]}`, at), null);
      assert.equal((await callRoute(files().GET, visitor(`/api/attachments/${atts[k]}`), { id: String(atts[k]) })).status, 401, k);
      assert.equal((await callRoute(track().POST, visitor("/api/track", "POST", { docId: ids[k] }))).status, 401, k);
    }
  });

  test("a share link still opens them, with their files", async () => {
    await shares().setShareLinksEnabled(true);
    for (const k of HIDDEN) {
      const token = `${STAMP}${k}`;
      await db().pool().query("INSERT INTO doc_shares (token, document_id) VALUES ($1, $2)", [token, ids[k]]);
      assert.equal((await shares().resolveShare(token))?.doc.id, ids[k]);
      assert.equal((await callRoute(files().GET, visitor(`/api/attachments/${atts[k]}?share=${token}`), { id: String(atts[k]) })).status, 404, "past the door");
    }
  });

  test("somebody signed in reads and finds them as before", async () => {
    const reader = await fx.user("reader");
    const session = await fx.session(reader);
    for (const k of HIDDEN) assert.equal((await callRoute(files().GET, request("GET", `/api/attachments/${atts[k]}`, session), { id: String(atts[k]) })).status, 404, "past the door");
    const { FIND_ANONYMOUS } = await import("../src/lib/handbook-visibility");
    const found = (await db().listDocumentsBySpace(spaceId, false, FIND_ANONYMOUS)).map((d) => d.id);
    assert.ok(found.includes(ids.retired), "a retired policy is still listed in the app");
    assert.ok(!found.includes(ids.handbook));
  });

  test("the policy that replaced a retired one of the same name is the one at the address", async () => {
    const next = await fx.doc(spaceId, `${STAMP} retired again`, "published", "The new one.");
    await db().pool().query("UPDATE documents SET slug = $2 WHERE id = $1", [next, slugs.retired]);
    assert.equal((await pub().publicDocument(space, slugs.retired))?.doc.id, next);
    await db().pool().query("UPDATE documents SET deleted_at = now() WHERE id = $1", [next]);
  });
});

test("a policy's facts box for a visitor names nobody", async () => {
  const doc = { id: 0, type: "policy", branch_of: null, applies_to: "Everybody", last_reviewed_at: null, summary_points: ["Ask first"] } as never;
  const facts = await pub().publicFacts(doc, {} as never);
  assert.deepEqual(facts, { appliesTo: "Everybody", lastReviewed: null, points: ["Ask first"] });
  assert.equal(await pub().publicFacts({ id: 0, type: "knowledge", branch_of: null } as never, {} as never), null);
});

test("how a visitor reads is kept in the browser, and anything else there is the normal sheet", () => {
  const { readingCookie, readingFromCookie, READING_COOKIE } = prefs();
  const kept = readingCookie({ width: "wide", size: "large" });
  assert.ok(kept.startsWith(`${READING_COOKIE}=wide.large; path=/`));
  assert.deepEqual(readingFromCookie("wide.large"), { width: "wide", size: "large" });
  for (const bad of [undefined, "", "huge.large.x", "<b>"]) assert.equal(readingFromCookie(bad).width, "normal");
});
