// The side panel's first paint and a linked document opened beside (1.37.0):
// what the server hands each person. Everything the document's page answers
// "not found" is not found here, and nothing else says it is there.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/space-reading.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

process.env.COMPASSDOCS_SECRET_KEY ||= "5b1e0c9d8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const tree = () => require("../src/lib/doc-tree") as typeof import("../src/lib/doc-tree");
const access = () => require("../src/lib/access") as typeof import("../src/lib/access");
const panel = () => require("../src/lib/space-panel") as typeof import("../src/lib/space-panel");
const beside = () => require("../src/app/api/documents/[id]/beside/route") as { GET: any };
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `beside${Date.now()}`;
const fx = fixtures(STAMP);
const s = { admin: "", author: "", reader: "", outsider: "" };
const who = { admin: 0, author: 0, reader: 0, outsider: 0 };
type Who = keyof typeof who;
let home = 0;
let hidden = 0;
const doc = { top: 0, draft: 0, leaf: 0, binned: 0, hidden: 0 };

const open = (id: number | string, as: Who | null) => call(beside().GET, request("GET", `/api/documents/${id}/beside`, as && s[as]), { id: String(id) });
const start = async (path: string, as: Who, nested = true) => {
  const user = (await db().getUserById(who[as])) as never;
  return panel().panelStart(user, await access().spaceScopeFor(user), path, nested);
};

describe("beside and in the panel", () => {
  before(async () => {
    home = await fx.space("home");
    hidden = await fx.space("hidden", "private");
    who.admin = await fx.user("admin", "admin");
    who.author = await fx.user("author");
    who.reader = await fx.user("reader");
    who.outsider = await fx.user("outsider");
    await fx.grant("Author", who.author, ["space.author", "document.read_draft", "document.update"], home);
    await fx.groupFor(hidden, "hidden", [who.outsider]);
    for (const k of Object.keys(who) as Who[]) s[k] = await fx.session(who[k]);
    doc.top = await fx.doc(home, `${STAMP} top`, "published", "## One\n\nText.\n\n## Two\n\nMore.");
    doc.draft = await fx.doc(home, `${STAMP} secret plan`, "draft", "Secret.");
    doc.leaf = await fx.doc(home, `${STAMP} leaf`, "published", "Leaf.");
    doc.binned = await fx.doc(home, `${STAMP} binned`, "published", "Gone.");
    doc.hidden = await fx.doc(hidden, `${STAMP} hidden`, "published", "Hidden.");
    await tree().setParent(doc.draft, doc.top);
    await tree().setParent(doc.leaf, doc.draft);
    await db().pool().query("UPDATE documents SET deleted_at = now() WHERE id = $1", [doc.binned]);
  });
  after(async () => {
    await fx.cleanup();
    await db().pool().end();
  });

  test("a published document, whole, and no view counted", async () => {
    const r = await open(doc.top, "reader");
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.doc.title, `${STAMP} top`);
    assert.match(r.body.doc.content, /## Two/);
    assert.equal(r.body.doc.confirm, false);
    const views = await db().pool().query("SELECT count(*)::int AS n FROM doc_views WHERE document_id = $1", [doc.top]);
    assert.equal(views.rows[0].n, 0);
  });

  test("not found, in the same words: a draft, a private space, the Trash, and what never was", async () => {
    const never = await open(999999999, "reader");
    assert.equal(never.status, 404);
    for (const id of [doc.draft, doc.hidden, doc.binned, "0", "1e3", "../1"]) {
      const r = await open(id, "reader");
      assert.equal(r.status, 404, String(id));
      assert.equal(r.text, never.text);
    }
    assert.equal((await open(doc.top, null)).status, 401);
    assert.equal((await open(doc.draft, "author")).status, 200);
    assert.equal((await open(doc.hidden, "outsider")).status, 200);
    assert.equal((await open(doc.binned, "admin")).status, 404);
  });

  test("the panel starts where the address is, with its sections", async () => {
    const at = (await start(`/doc/${doc.top}`, "reader"))!;
    assert.equal(at.spaceId, home);
    assert.deepEqual(at.sections.map((x) => x.text), ["One", "Two"]);
    assert.ok(at.levels[""].pages.some((p) => p.id === doc.top));
  });

  test("a draft above a page, or listed beside it, is not in a reader's panel", async () => {
    const reader = (await start(`/doc/${doc.leaf}`, "reader"))!;
    assert.deepEqual(reader.place!.trail, []);
    assert.ok(!JSON.stringify(reader).includes("secret plan"));
    const author = (await start(`/doc/${doc.leaf}`, "author"))!;
    assert.deepEqual(author.place!.trail, [doc.top, doc.draft]);
  });

  test("nothing at all for a document or a space this person can't open", async () => {
    assert.equal(await start(`/doc/${doc.draft}`, "reader"), null);
    assert.equal(await start(`/doc/${doc.hidden}`, "reader"), null);
    assert.equal(await start(`/doc/${doc.binned}`, "admin"), null);
    const slug = (await db().pool().query("SELECT slug FROM spaces WHERE id = $1", [hidden])).rows[0].slug;
    assert.equal(await start(`/spaces/${slug}`, "reader"), null);
    assert.equal((await start(`/spaces/${slug}`, "outsider"))!.spaceId, hidden);
    assert.equal(await start("/search", "admin"), null);
  });
});
