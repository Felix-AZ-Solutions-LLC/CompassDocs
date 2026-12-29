// Saving often (1.29.4, "Ctrl S saves and stays"), on the server: which saves
// go into the last version and which never may, what the answer tells an
// editor that stays open, that text still being written is never sent to the
// reviewers, and that the tag suggestions tell nobody what they can't open.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/save-and-stay.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

process.env.COMPASSDOCS_SECRET_KEY ||= "7c4f0d5e8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const docsRoute = () => require("../src/app/api/documents/route") as { POST: any };
const docRoute = () => require("../src/app/api/documents/[id]/route") as { PUT: any; GET: any };
const tagsRoute = () => require("../src/app/api/tags/route") as { GET: any };
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `stay${Date.now()}`;
const fx = fixtures(STAMP);
let pat = 0; // publishes
let kim = 0; // publishes too
let ed = 0; // writes, may not publish
let open = 0;
let secret = 0;
const sessions: Record<string, string> = {};
let n = 0;

const sql = async <T = any>(text: string, params: unknown[] = []) => (await db().pool().query(text, params)).rows as T[];
const put = (id: number, body: unknown, who = "pat") => call(docRoute().PUT, request("PUT", `/api/documents/${id}`, sessions[who], body), { id: String(id) });
const versions = (id: number) => sql<{ id: number; content: string; note: string; author: string; published_by: number }>("SELECT id, content, note, author, published_by FROM doc_versions WHERE document_id = $1 ORDER BY id", [id]);
async function fresh(status: "draft" | "published" = "draft", who = "pat"): Promise<number> {
  const r = await call(docsRoute().POST, request("POST", "/api/documents", sessions[who], { space_id: open, title: `${STAMP} ${++n}`, status, content: "v1" }));
  assert.equal(r.status, 201, r.text);
  fx.docIds.push(r.body.doc.id);
  return r.body.doc.id;
}
const go = (content: string, more: object = {}) => ({ content, continue_edit: true, stay: true, versionNote: "Edited via editor", ...more });

before(async () => {
  await db().getSetting("__schema_bootstrap__");
  assert.equal(await db().getApprovalMode(), "strict");
  pat = await fx.user("pat", "admin");
  kim = await fx.user("kim", "admin");
  ed = await fx.user("ed", "editor");
  open = await fx.space("open");
  secret = await fx.space("secret", "private");
  await db().pool().query("UPDATE spaces SET edit_policy = 'everyone' WHERE id = $1", [open]).catch(() => {});
  for (const [k, id] of Object.entries({ pat, kim, ed })) sessions[k] = await fx.session(id);
});
after(async () => {
  const p = db().pool();
  await p.query("DELETE FROM change_requests WHERE document_id = ANY($1::int[])", [fx.docIds]);
  await p.query("DELETE FROM notifications WHERE user_id = ANY($1::int[])", [fx.userIds]).catch(() => {});
  await p.query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[])", [fx.userIds]);
  await fx.cleanup();
  await p.end();
});

describe("many saves, one version", () => {
  test("one editing run is one version after the one it began from, with the text as it was last saved", async () => {
    const id = await fresh();
    for (const c of ["v2", "v3", "v4"]) assert.equal((await put(id, go(c))).status, 200);
    const all = await versions(id);
    assert.deepEqual(all.map((v) => v.content), ["v1", "v4"]);
    assert.equal((await db().getDocument(id))!.content, "v4");
  });
  test("a save that says nothing about a run writes a version, as every client always had", async () => {
    const id = await fresh();
    await put(id, { content: "v2" });
    await put(id, { content: "v3" });
    assert.deepEqual((await versions(id)).map((v) => v.content), ["v1", "v2", "v3"]);
  });
  test("somebody else's version is never written over", async () => {
    const id = await fresh();
    await put(id, go("by pat"));
    await put(id, go("by kim"), "kim");
    await put(id, go("by pat again"));
    assert.deepEqual((await versions(id)).slice(1).map((v) => [v.content, v.published_by]), [["by pat", pat], ["by kim", kim], ["by pat again", pat]]);
  });
  test("nor one that is ten minutes old", async () => {
    const id = await fresh();
    await sql("UPDATE doc_versions SET created_at = now() - interval '11 minutes' WHERE document_id = $1", [id]);
    await put(id, go("v2"));
    assert.deepEqual((await versions(id)).map((v) => v.content), ["v1", "v2"]);
  });
  test("nor one that someone else has read", async () => {
    const id = await fresh("published");
    await sql("INSERT INTO doc_views (document_id, user_id, viewed_at) VALUES ($1, $2, now() + interval '1 second')", [id, kim]);
    await put(id, go("v2"));
    assert.deepEqual((await versions(id)).map((v) => v.content), ["v1", "v2"]);
    await sql("DELETE FROM doc_views WHERE document_id = $1", [id]);
    await sql("INSERT INTO doc_views (document_id, user_id, viewed_at) VALUES ($1, $2, now() + interval '1 second')", [id, pat]);
    await put(id, go("v3"));
    assert.deepEqual((await versions(id)).map((v) => v.content), ["v1", "v3"], "the writer's own look doesn't count");
  });
  test("nor one that a confirmation, a decision or a restore points at", async () => {
    const id = await fresh("published");
    const [v1] = await versions(id);
    await sql("INSERT INTO acknowledgements (document_id, user_id, version_id, acknowledged_at) VALUES ($1, $2, $3, now())", [id, kim, v1.id]);
    await put(id, go("v2"));
    assert.deepEqual((await versions(id)).map((v) => v.content), ["v1", "v2"]);
    const [, v2] = await versions(id);
    await sql("INSERT INTO doc_versions (document_id, title, content, author, note, published_by, restored_from) VALUES ($1, 't', 'v1', 'x', 'Restored', $2, $3)", [id, pat, v1.id]);
    await put(id, go("v3"));
    assert.deepEqual((await versions(id)).map((v) => v.content), ["v1", "v2", "v1", "v3"], "a restore stays as it was made");
    assert.ok(v2);
  });
  test("nor the one that says a file was replaced: undoing that takes the version away", async () => {
    const id = await fresh();
    const [v] = await sql<{ id: number }>("INSERT INTO doc_versions (document_id, title, content, author, note, published_by) VALUES ($1, 't', 'v1', 'pat', 'Replaced the file a.pdf', $2) RETURNING id", [id, pat]);
    const [f] = await sql<{ id: number }>("INSERT INTO attachments (document_id, filename, stored_name, mime_type, size, created_by) VALUES ($1, 'a.pdf', $2, 'application/pdf', 1, $3) RETURNING id", [id, `${STAMP}-b.pdf`, pat]);
    await sql("INSERT INTO attachment_versions (attachment_id, version_id, filename, stored_name, mime_type, size, created_by, origin, replaced_by) VALUES ($1, $2, 'a.pdf', $3, 'application/pdf', 1, $4, '{}', $4)", [f.id, v.id, `${STAMP}-a.pdf`, pat]);
    await put(id, go("v2"));
    assert.deepEqual((await versions(id)).map((x) => [x.content, x.note]), [["v1", "Created"], ["v1", "Replaced the file a.pdf"], ["v2", "Edited via editor"]]);
  });
  test("a note is kept by the saves after it, and a second note starts a version of its own", async () => {
    const id = await fresh();
    await put(id, { content: "v2", versionNote: "Raised the cap" });
    await put(id, go("v3"));
    await put(id, go("v4", { versionNote: "Named the owner" }));
    assert.deepEqual((await versions(id)).slice(1).map((v) => [v.content, v.note]), [["v3", "Raised the cap"], ["v4", "Named the owner"]]);
  });
  test("a clash is still a clash in the middle of a run", async () => {
    const id = await fresh();
    const mine = await put(id, go("v2"));
    await put(id, { content: "kim" }, "kim");
    const r = await put(id, go("v3", { base_updated_at: mine.body.doc.updated_at }));
    assert.deepEqual([r.status, r.body.conflict], [409, true]);
    assert.equal((await db().getDocument(id))!.content, "kim");
  });
});

describe("what an editor that stays open is told", () => {
  test("the document as a new page load would find it, so the next save has nothing stale", async () => {
    const id = await fresh();
    const r = await put(id, go("v2", { publish_at: "2031-01-05T09:00:00.000Z", archive_at: null, summary_points: ["Short"], applies_to: "Everyone", tags: "one, two" }));
    assert.equal(r.status, 200, r.text);
    const now = await db().getDocument(id);
    for (const k of ["title", "content", "status", "summary", "space_id", "category_id", "parent_id", "updated_at", "summary_points", "applies_to", "tags"] as const) assert.deepEqual(r.body.doc[k], JSON.parse(JSON.stringify(now![k] ?? null)), k);
    assert.equal(new Date(r.body.doc.publish_at).toISOString(), "2031-01-05T09:00:00.000Z");
    assert.equal(r.body.can_publish, true);
    const again = await put(id, go("v3", { base_updated_at: r.body.doc.updated_at }));
    assert.equal(again.status, 200, "its own last save is no clash");
  });
  test("the rights where the document is after a move", async () => {
    const wren = await fx.user("wren", "viewer");
    await fx.grant("Publisher", wren, ["space.author", "document.create", "document.update", "document.publish"], open);
    const quiet = await fx.space("quiet");
    await fx.grant("Author", wren, ["space.author", "document.update"], quiet);
    sessions.wren = await fx.session(wren);
    const id = await fx.doc(open, `${STAMP} moving`, "draft", "Text.");
    const r = await put(id, { content: "Text!", space_id: quiet, stay: true }, "wren");
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.body.doc.space_id, r.body.can_publish], [quiet, false]);
  });
});

describe("someone who may not publish", () => {
  const requests = (id: number) => sql("SELECT id FROM change_requests WHERE document_id = $1", [id]);
  test("Ctrl S on live text writes nothing and asks nobody; the button still asks", async () => {
    const id = await fresh("published");
    const r = await put(id, go("mine"), "ed");
    assert.deepEqual([r.status, r.body], [200, { needs_review: true }]);
    assert.equal((await db().getDocument(id))!.content, "v1");
    assert.equal((await versions(id)).length, 1);
    assert.equal((await requests(id)).length, 0);
    const sent = await put(id, { content: "mine" }, "ed");
    assert.equal(sent.body.pending, true);
    assert.equal((await requests(id)).length, 1);
  });
  test("a draft armed to publish is live text too; a plain draft is theirs to save", async () => {
    const id = await fresh();
    const plain = await put(id, go("v2"), "ed");
    assert.equal(plain.body.doc?.content, "v2", plain.text);
    await sql("UPDATE documents SET publish_at = now() + interval '1 day' WHERE id = $1", [id]);
    assert.equal((await put(id, go("v3"), "ed")).body.needs_review, true);
    assert.equal((await db().getDocument(id))!.content, "v2");
  });
});

describe("tag suggestions", () => {
  const tags = async (who: string) => {
    const r = await call(tagsRoute().GET, request("GET", "/api/tags", sessions[who]));
    assert.equal(r.status, 200, r.text);
    return (r.body.tags as { tag: string; count: number }[]).filter((t) => t.tag.toLowerCase().startsWith(STAMP));
  };
  const tagged = async (space: number, tag: string, extra = "") => {
    const id = await fx.doc(space, `${STAMP} tagged ${++n}`, "published", "x");
    await sql(`UPDATE documents SET tags = $2 ${extra} WHERE id = $1`, [id, tag]);
    return id;
  };
  test("the most used first, one for each way of writing it, and nothing from where they can't look", async () => {
    await tagged(open, `${STAMP}b`);
    await tagged(open, `${STAMP}a,${STAMP}b`);
    await tagged(open, `${STAMP}B`);
    await tagged(secret, `${STAMP}hidden`);
    await tagged(open, `${STAMP}trash`, ", deleted_at = now()");
    const parent = await tagged(open, `${STAMP}a`);
    await tagged(open, `${STAMP}branch`, `, branch_of = ${parent}`);
    assert.deepEqual(await tags("ed"), [{ tag: `${STAMP}b`, count: 3 }, { tag: `${STAMP}a`, count: 2 }]);
    await fx.groupFor(secret, "in", [ed]);
    assert.ok((await tags("ed")).some((t) => t.tag === `${STAMP}hidden`), "with the space opened to them it is offered");
  });
  test("a document only its handbook shows keeps its tag from people who don't look after its space", async () => {
    const id = await tagged(open, `${STAMP}quiet`, ", find_mode = 'handbook_only'");
    const [book] = await sql("INSERT INTO handbooks (title, status, space_id, published_at) VALUES ($1, 'published', $2, now()) RETURNING id", [`${STAMP} book`, open]);
    const [part] = await sql("INSERT INTO handbook_sections (handbook_id, title) VALUES ($1, 'One') RETURNING id", [book.id]);
    await sql("INSERT INTO handbook_items (handbook_id, section_id, document_id) VALUES ($1, $2, $3)", [book.id, part.id, id]);
    const seen = async (find: "all" | number[]) => (await db().suggestedTags(undefined as never, "all" as never, find as never)).some((t) => t.tag === `${STAMP}quiet`);
    assert.deepEqual([await seen("all"), await seen([open]), await seen([secret])], [true, true, false]);
  });
  test("nobody signed in, and a reader who writes nothing, get none", async () => {
    assert.equal((await call(tagsRoute().GET, request("GET", "/api/tags", null))).status, 401);
    const reader = await fx.session(await fx.user("reader", "viewer"));
    assert.equal((await call(tagsRoute().GET, request("GET", "/api/tags", reader))).status, 403);
  });
});
