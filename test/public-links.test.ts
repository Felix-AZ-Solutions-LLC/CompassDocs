// A link to another document from a page anybody can read (1.39.0): to its
// public address when it is public now, and otherwise plain text. What is
// public is /public's own rule, asked at that moment.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/public-links.test.ts

import { fixtures, request, withRequest } from "./support/route-harness";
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
    // A retired policy stays on /public, so a link to it does too.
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
    for (const k of ["draft", "inside", "trashed"]) assert.ok(html.includes(`See <span>the ${k} page</span>.`), `${k} is plain text: ${html}`);
    for (const k of ["draft", "inside", "trashed"] as const) assert.ok(!html.includes(`${STAMP} ${k}`), "no title");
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
