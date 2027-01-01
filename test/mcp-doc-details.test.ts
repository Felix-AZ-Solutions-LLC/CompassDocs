// Claude can set on a document what a person sets beside its text (1.35.1):
// the category, the publish and unpublish times, In short and Applies to, in
// create_doc and update_doc, and the links between two documents in
// link_docs; and read_doc shows them. Called through POST /api/mcp with a
// personal API token, as a connected assistant calls it.
//
// What is pinned: the same rules as the editor's save (PUT
// /api/documents/[id]) and the relations route: a schedule needs publish
// rights, and so do the policy facts on something live; nothing is saved when
// one of them is refused; a save that changed nothing leaves no audit row and
// a side change leaves one; what a review can't carry, or a time that would
// never fire, is said. And nobody is told of a document they can't read.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/mcp-doc-details.test.ts

import { call, fixtures, request, withRequest } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

process.env.COMPASSDOCS_SECRET_KEY ||= "7c4f0d5e8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const docRoute = () => require("../src/app/api/documents/[id]/route") as { PUT: any };
const relRoute = () => require("../src/app/api/documents/[id]/relations/route") as { GET: any };
const mcp = () => require("../src/app/api/mcp/route") as typeof import("../src/app/api/mcp/route");
const ai = () => require("../src/lib/ai") as typeof import("../src/lib/ai");
const guide = () => require("../src/lib/mcp/writing-guide") as typeof import("../src/lib/mcp/writing-guide");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `mcpdet${Date.now()}`;
const fx = fixtures(STAMP);
const AUTHOR = ["space.author", "document.create", "document.update", "document.read", "document.read_draft", "document.relation_read", "document.relation_manage"];
let home = 0;
let other = 0;
let secret = 0; // private: only the admin-like fixtures, none of these people
const slug: Record<string, string> = {};
const cat: Record<string, number> = {};
const who: Record<string, { id: number; token: string; session: string }> = {};
let n = 0;

async function rpc(token: string, method: string, params: unknown): Promise<any> {
  const req = new Request("http://app.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.64", host: "app.test" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const res = await withRequest(req, () => mcp().POST(req));
  return { status: res.status, body: await res.json() };
}
async function tool(person: string, name: string, args: Record<string, unknown>) {
  const { body } = await rpc(who[person].token, "tools/call", { name, arguments: args });
  const text = body.result.content[0].text as string;
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* words */
  }
  return { isError: body.result.isError === true, text, json };
}
/** The tool did it; its answer. */
async function did(person: string, name: string, args: Record<string, unknown>) {
  const r = await tool(person, name, args);
  assert.ok(!r.isError && r.json?.ok, r.text);
  return r.json;
}
async function refused(person: string, name: string, args: Record<string, unknown>, why: RegExp) {
  const r = await tool(person, name, args);
  assert.equal(r.isError, true, r.text);
  assert.match(r.text, why);
}
const row = async (id: number) => (await db().getDocument(id))!;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
const audits = async (id: number) =>
  (await db().pool().query("SELECT action, details, ip FROM audit_log WHERE target_type = 'document' AND target_id = $1 ORDER BY id", [String(id)])).rows as { action: string; details: any; ip: string }[];
const doc = (status: "draft" | "published", space = home, text = "Text.") => fx.doc(space, `${STAMP} ${++n}`, status, text);
const titled = async (title: string) => (await db().pool().query("SELECT id FROM documents WHERE title = $1", [title])).rows.length;
const made = (id: number) => (fx.docIds.push(id), id);

describe("the document's details over the Claude connector", () => {
  before(async () => {
    await db().getSetting("__schema_bootstrap__");
    assert.equal(await db().getApprovalMode(), "strict");
    home = await fx.space("home");
    other = await fx.space("other");
    secret = await fx.space("secret", "private");
    for (const [k, id] of Object.entries({ home, other, secret })) slug[k] = (await db().getSpaceById(id))!.slug;
    cat.guides = (await db().createSpaceCategory(home, "How-to guides")).id;
    cat.policies = (await db().createSpaceCategory(home, "Policies")).id;
    cat.elsewhere = (await db().createSpaceCategory(other, "Elsewhere")).id;
    cat.secret = (await db().createSpaceCategory(secret, `${STAMP} hidden category`)).id;
    for (const name of ["pub", "author", "reader"]) {
      const id = await fx.user(name, "viewer");
      who[name] = { id, token: (await db().createApiToken(id, `${STAMP} ${name}`)).token, session: await fx.session(id) };
    }
    await fx.grant("Publisher", who.pub.id, [...AUTHOR, "document.publish"], home);
    await fx.grant("Publisher elsewhere", who.pub.id, [...AUTHOR, "document.publish"], other);
    await fx.grant("Author", who.author.id, AUTHOR, home);
    await db().pool().query("UPDATE users SET timezone = 'America/Phoenix' WHERE id = $1", [who.pub.id]);
  });
  after(async () => {
    const p = db().pool();
    await p.query("DELETE FROM api_tokens WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await p.query("DELETE FROM change_requests WHERE document_id = ANY($1::int[])", [fx.docIds]);
    await p.query("DELETE FROM notifications WHERE user_id = ANY($1::int[])", [fx.userIds]).catch(() => {});
    await p.query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[])", [fx.userIds]);
    await fx.cleanup();
    await p.end();
  });

  describe("what an assistant is told", () => {
    test("the email block is in the tool descriptions, the instructions and the guide", async () => {
      const list = (await rpc(who.pub.token, "tools/list", {})).body.result.tools as { name: string; description: string; inputSchema: any }[];
      for (const name of ["writing_guide", "create_doc", "update_doc"]) {
        const d = list.find((t) => t.name === name)!.description;
        assert.ok(d.includes(guide().BLOCK_NAMES), name);
        assert.match(d, /an email ready to copy/);
      }
      for (const name of ["create_doc", "update_doc"]) {
        const props = Object.keys(list.find((t) => t.name === name)!.inputSchema.properties);
        for (const p of ["category", "publish_at", "unpublish_at", "summary_points", "applies_to", "cover"]) assert.ok(props.includes(p), `${name} ${p}`);
      }
      assert.ok(list.some((t) => t.name === "link_docs"));
      const { instructions } = (await rpc(who.pub.token, "initialize", {})).body.result;
      assert.ok(instructions.includes(guide().BLOCK_NAMES));
      assert.match(instructions, /```email/);
      assert.equal((await tool("reader", "writing_guide", {})).text, guide().writingGuide());
    });
    test("Write with AI knows the blocks too, and keeps the ones that are there", () => {
      for (const a of ["draft", "expand", "improve"] as const) assert.ok(ai().writeSystem(a, "professional", "sop").includes(guide().SHORT_GUIDE), a);
      for (const a of ["draft", "expand", "improve", "shorten", "tone"] as const) assert.ok(ai().writeSystem(a, "professional", "").includes(guide().KEEP_BLOCKS), a);
      assert.ok(!ai().writeSystem("summarize", "professional", "").includes("```"), "a summary is plain words");
    });
  });

  describe("category", () => {
    test("list_spaces shows the categories of the spaces this person can open, and no others", async () => {
      const r = await tool("author", "list_spaces", {});
      const mine = r.json.find((s: any) => s.slug === slug.home);
      assert.deepEqual(mine.categories, [{ id: cat.guides, name: "How-to guides" }, { id: cat.policies, name: "Policies" }]);
      assert.ok(!r.text.includes("hidden category"));
    });
    test("by name in any case or by id, on a new document and an existing one; null takes it off", async () => {
      const a = await did("author", "create_doc", { title: `${STAMP} c1`, markdown: "x", space: slug.home, category: "how-to GUIDES" });
      assert.equal((await row(made(a.id))).category_id, cat.guides);
      await did("author", "update_doc", { id: a.id, category: cat.policies });
      assert.equal((await row(a.id)).category_id, cat.policies);
      assert.match((await tool("author", "read_doc", { id: a.id })).text, /category: Policies/);
      assert.equal((await did("author", "update_doc", { id: a.id, category: "Policies" })).unchanged, true);
      await did("author", "update_doc", { id: a.id, tags: ["x"] });
      assert.equal((await row(a.id)).category_id, cat.policies, "left out, it stays");
      await did("author", "update_doc", { id: a.id, category: null });
      assert.equal((await row(a.id)).category_id, null);
    });
    test("one that isn't in the space is refused, naming the ones that are, and nothing is saved", async () => {
      const title = `${STAMP} c2`;
      await refused("author", "create_doc", { title, markdown: "x", space: slug.home, category: "Elsewhere" }, /No category "Elsewhere".*How-to guides \(id \d+\), Policies.*Nothing was saved/);
      assert.equal(await titled(title), 0);
      const d = await doc("draft");
      await refused("author", "update_doc", { id: d, markdown: "New.", category: cat.elsewhere }, /No category/);
      assert.equal((await row(d)).content, "Text.");
      const r = await tool("author", "update_doc", { id: d, category: cat.secret });
      assert.ok(r.isError && !r.text.includes("hidden category"));
    });
    test("with a move, it is one of the space the document goes to", async () => {
      const d = await doc("draft");
      await refused("pub", "update_doc", { id: d, space: slug.other, category: "Policies" }, /No category "Policies".*Elsewhere/);
      await did("pub", "update_doc", { id: d, space: slug.other, category: "Elsewhere" });
      const now = await row(d);
      assert.deepEqual([now.space_id, now.category_id], [other, cat.elsewhere]);
    });
  });

  describe("publish and unpublish times", () => {
    test("a draft is given a time to go live, read in the person's zone; an audit row says so", async () => {
      const a = await did("pub", "create_doc", { title: `${STAMP} s1`, markdown: "x", space: slug.home, publish_at: "2099-03-01T09:00" });
      made(a.id);
      assert.equal(a.status, "draft");
      assert.match(a.note, /goes live on .*2099/);
      assert.equal(iso((await row(a.id)).publish_at), "2099-03-01T16:00:00.000Z");
      assert.equal((await audits(a.id))[0].details.schedule.publish_at, "2099-03-01T16:00:00.000Z");
      assert.match((await tool("pub", "read_doc", { id: a.id })).text, /schedule: publish_at 2099-03-01T16:00:00\.000Z/);

      await did("pub", "update_doc", { id: a.id, publish_at: "2099-04-01T09:00:00+02:00", unpublish_at: "2099-05-01" });
      const now = await row(a.id);
      assert.deepEqual([iso(now.publish_at), iso(now.archive_at)], ["2099-04-01T07:00:00.000Z", "2099-05-01T07:00:00.000Z"]);
      const last = (await audits(a.id)).at(-1)!;
      assert.deepEqual([last.action, last.details.via, last.ip], ["document.update", "mcp", "203.0.113.64"]);
      assert.deepEqual(last.details.schedule, { publish_at: "2099-04-01T07:00:00.000Z", archive_at: "2099-05-01T07:00:00.000Z" });

      const before = (await audits(a.id)).length;
      const same = await did("pub", "update_doc", { id: a.id, publish_at: "2099-04-01T07:00:00Z" });
      assert.equal(same.unchanged, true);
      assert.equal((await audits(a.id)).length, before, "nothing changed, nothing recorded");
      await did("pub", "update_doc", { id: a.id, publish_at: null, unpublish_at: "" });
      assert.deepEqual([(await row(a.id)).publish_at, (await row(a.id)).archive_at], [null, null]);
    });
    test("a time that would never fire is left out and said", async () => {
      const live = await doc("published");
      const r = await did("pub", "update_doc", { id: live, publish_at: "2099-01-01T09:00" });
      assert.match(r.note, /publish_at was not set: the document is published already/);
      assert.equal(r.unchanged, true);
      assert.equal((await row(live)).publish_at, null);
      const d = await did("pub", "update_doc", { id: live, unpublish_at: "2099-01-01T09:00" });
      assert.match(d.note, /goes back to draft on/);
      assert.equal(iso((await row(live)).archive_at), "2099-01-01T16:00:00.000Z");
    });
    test("without publish rights it is refused, as the editor refuses it, and nothing is saved; clearing is allowed", async () => {
      const title = `${STAMP} s2`;
      await refused("author", "create_doc", { title, markdown: "x", space: slug.home, publish_at: "2099-01-01T09:00" }, /needs publish rights/);
      assert.equal(await titled(title), 0);
      const d = await doc("draft");
      await refused("author", "update_doc", { id: d, markdown: "New.", publish_at: "2099-01-01T09:00" }, /needs publish rights/);
      const put = await call(docRoute().PUT, request("PUT", `/api/documents/${d}`, who.author.session, { publish_at: "2099-01-01T09:00:00Z" }), { id: String(d) });
      assert.deepEqual([put.status, put.body.error], [403, "Scheduling a publish or unpublish needs publish rights."]);
      assert.deepEqual([(await row(d)).content, (await row(d)).publish_at], ["Text.", null]);
      await did("author", "update_doc", { id: d, publish_at: null });
    });
    test("a bad date is refused in the tool's own words; the editor's answer is what it was", async () => {
      const d = await doc("draft");
      for (const bad of ["soon", "2099-02-30", "2099-13-01T09:00"]) {
        await refused("pub", "update_doc", { id: d, markdown: "New.", publish_at: bad }, /publish_at isn't a date and time.*Nothing was saved/);
      }
      await refused("pub", "update_doc", { id: d, unpublish_at: "later" }, /^unpublish_at isn't/);
      assert.equal((await row(d)).content, "Text.");
      const put = await call(docRoute().PUT, request("PUT", `/api/documents/${d}`, who.pub.session, { archive_at: "soon" }), { id: String(d) });
      assert.deepEqual([put.status, put.body.error], [400, "Invalid archive at date."]);
    });
  });

  describe("In short and Applies to", () => {
    test("set, shown, kept when left out, and audited; the same again changes nothing", async () => {
      const a = await did("author", "create_doc", { title: `${STAMP} f1`, markdown: "x", type: "policy", space: slug.home, summary_points: [" Ask  first ", "Keep receipts"], applies_to: "All staff" });
      made(a.id);
      let now = await row(a.id);
      assert.deepEqual([now.summary_points, now.applies_to], [["Ask first", "Keep receipts"], "All staff"]);
      assert.equal((await audits(a.id))[0].details.applies_to, "All staff");
      const read = (await tool("author", "read_doc", { id: a.id })).text;
      assert.match(read, /in short: Ask first \| Keep receipts/);
      assert.match(read, /applies to: All staff/);
      const before = (await audits(a.id)).length;
      assert.equal((await did("author", "update_doc", { id: a.id, applies_to: "All staff" })).unchanged, true);
      assert.equal((await audits(a.id)).length, before);
      const r = await did("author", "update_doc", { id: a.id, summary_points: [] });
      assert.equal(r.unchanged, false);
      assert.deepEqual((await audits(a.id)).at(-1)!.details, { via: "mcp", summary_points: [] });
      now = await row(a.id);
      assert.deepEqual([now.summary_points, now.applies_to], [[], "All staff"]);
    });
    test("too many points or too long a line: refused, nothing saved", async () => {
      const d = await doc("draft");
      await refused("author", "update_doc", { id: d, markdown: "New.", summary_points: ["1", "2", "3", "4", "5", "6"] }, /Nothing was saved/);
      await refused("author", "update_doc", { id: d, markdown: "New.", applies_to: "x".repeat(201) }, /Nothing was saved/);
      assert.equal((await row(d)).content, "Text.");
    });
    test("on something live they need publish rights; a publisher's are live at once", async () => {
      const live = await doc("published");
      await refused("author", "update_doc", { id: live, applies_to: "All staff" }, /needs publish rights/);
      await did("pub", "update_doc", { id: live, applies_to: "All staff" });
      assert.equal((await row(live)).applies_to, "All staff");
    });
  });

  test("a cover (1.38.0): on, shown, kept when left out, off, and audited", async () => {
    const a = await did("author", "create_doc", { title: `${STAMP} cover`, markdown: "x", space: slug.home, cover: true });
    assert.equal((await row(made(a.id))).cover, true);
    assert.match((await tool("author", "read_doc", { id: a.id })).text, /\n> cover: on/);
    await did("author", "update_doc", { id: a.id, summary: "What it is" });
    assert.equal((await row(a.id)).cover, true, "left out, it stays");
    assert.equal((await did("author", "update_doc", { id: a.id, cover: true })).unchanged, true);
    await did("author", "update_doc", { id: a.id, cover: false });
    assert.equal((await row(a.id)).cover, false);
    assert.doesNotMatch((await tool("author", "read_doc", { id: a.id })).text, /\n> cover/);
    assert.deepEqual((await audits(a.id)).filter((x) => "cover" in (x.details ?? {})).map((x) => x.details.cover), [true, false]);
    const plain = await did("author", "create_doc", { title: `${STAMP} no cover`, markdown: "x", space: slug.home });
    assert.equal((await row(made(plain.id))).cover, false, "off unless asked for");
    const live = await doc("published");
    const q = await did("author", "update_doc", { id: live, markdown: "New.", cover: true });
    assert.match(q.note, /a review doesn't carry it: the cover\./);
    assert.equal((await row(live)).cover, false);
  });
  test("page breaks go through as they are written", async () => {
    const markdown = "One.\n\n::page-break[Part two]\n\nTwo.";
    const a = await did("author", "create_doc", { title: `${STAMP} parts`, markdown, space: slug.home });
    assert.equal((await row(made(a.id))).content, markdown);
    assert.ok((await tool("author", "read_doc", { id: a.id })).text.endsWith(markdown));
  });

  test("an edit that waits for review says what the review doesn't carry", async () => {
    const live = await doc("published");
    const r = await did("author", "update_doc", { id: live, markdown: "New.", category: "Policies", publish_at: null });
    assert.equal(r.pending_review, true);
    assert.match(r.note, /Not changed, because a review doesn't carry it: the category, the schedule\./);
    assert.equal((await row(live)).category_id, null);
    // A plain draft's policy facts are written with it, as in the editor: they go live when it is approved.
    const draft = await doc("draft");
    const q = await did("author", "update_doc", { id: draft, publish: true, applies_to: "All staff" });
    assert.equal(q.pending_review, true);
    assert.deepEqual([(await row(draft)).status, (await row(draft)).applies_to], ["draft", "All staff"]);
    assert.ok((await audits(draft)).some((a) => a.details?.via === "mcp" && a.details.applies_to === "All staff"));
  });

  describe("link_docs", () => {
    const links = async (person: string, id: number) =>
      (await call(relRoute().GET, request("GET", `/api/documents/${id}/relations`, who[person].session), { id: String(id) })).body.relations.map((r: any) => [r.label, r.id]);

    test("links, says so once, shows on both, and comes off", async () => {
      const policy = await doc("published");
      const steps = await doc("published");
      const args = { doc_id: steps, target_id: policy, kind: "procedure_for" };
      assert.match((await did("author", "link_docs", args)).note, /^Linked: .* is a procedure for /);
      assert.equal((await did("author", "link_docs", args)).unchanged, true);
      assert.deepEqual(await links("author", steps), [["Procedure for", policy]]);
      assert.deepEqual(await links("author", policy), [["Procedures", steps]]);
      assert.match((await tool("author", "read_doc", { id: policy })).text, new RegExp(`linked documents: Procedures: .* \\(id ${steps}\\)`));
      const log = (await audits(steps)).filter((a) => a.action === "document.update");
      assert.equal(log.length, 1);
      assert.deepEqual([log[0].details.via, log[0].details.link_added.target_id, log[0].ip], ["mcp", policy, "203.0.113.64"]);

      // The other way round is another sentence, and there is no such link.
      assert.equal((await did("author", "link_docs", { doc_id: policy, target_id: steps, kind: "procedure_for", remove: true })).unchanged, true);
      await did("author", "link_docs", { ...args, remove: true });
      assert.deepEqual(await links("author", steps), []);
      assert.ok((await audits(steps)).some((a) => a.details?.link_removed));
    });
    test("related is the same link from both sides", async () => {
      const a = await doc("published");
      const b = await doc("published");
      await did("author", "link_docs", { doc_id: a, target_id: b, kind: "related" });
      assert.equal((await did("author", "link_docs", { doc_id: b, target_id: a, kind: "related" })).unchanged, true);
      await did("author", "link_docs", { doc_id: b, target_id: a, kind: "related", remove: true });
      assert.deepEqual(await links("author", a), []);
    });
    test("refused: no right to link, no edit access to either space, a document they can't read, itself, an unknown kind", async () => {
      const a = await doc("published");
      const b = await doc("published");
      const far = await doc("published", other);
      const far2 = await doc("published", other);
      const hidden = await doc("published", secret);
      await refused("reader", "link_docs", { doc_id: a, target_id: b, kind: "related" }, /permission to link/);
      await refused("author", "link_docs", { doc_id: far, target_id: far2, kind: "related" }, /edit access/);
      await did("author", "link_docs", { doc_id: far, target_id: a, kind: "supersedes" });
      for (const args of [{ doc_id: a, target_id: hidden }, { doc_id: hidden, target_id: a }]) {
        await refused("author", "link_docs", { ...args, kind: "related" }, new RegExp(`^No document with id ${hidden}\\.$`));
      }
      // A draft in a space where they may not read drafts.
      const draft = await doc("draft", other);
      await refused("author", "link_docs", { doc_id: a, target_id: draft, kind: "related" }, /^No document with id/);
      await refused("author", "link_docs", { doc_id: a, target_id: a, kind: "related" }, /itself/);
      await refused("author", "link_docs", { doc_id: a, target_id: b, kind: "parent" }, /kind must be one of/);
    });
  });

  test("read_doc names files and links, and never a linked document this person can't read", async () => {
    const a = await doc("published");
    const hidden = await doc("published", secret);
    const draft = await doc("draft");
    const seen = await doc("published");
    await db().createAttachment({ document_id: a, filename: "plan.pdf", stored_name: `${STAMP}.pdf`, mime_type: "application/pdf", size: 10, created_by: who.pub.id });
    const { addRelation } = await import("../src/lib/relations");
    for (const t of [hidden, draft, seen]) await addRelation(a, t, "related", who.pub.id);
    const text = (await tool("reader", "read_doc", { id: a })).text;
    // (A viewer's own role may or may not list relations; whatever it lists, only what they can open.)
    assert.match(text, /files: plan\.pdf \(\/api\/attachments\/\d+\)/);
    for (const id of [hidden, draft]) assert.ok(!text.includes(`(id ${id})`), String(id));
    const author = (await tool("author", "read_doc", { id: a })).text;
    assert.ok(author.includes(`(id ${seen})`) && author.includes(`(id ${draft})`) && !author.includes(`(id ${hidden})`), author);
    assert.equal((await tool("reader", "read_doc", { id: draft })).isError, true);
    // When it goes live is for the people who can change it.
    await db().pool().query("UPDATE documents SET archive_at = now() + interval '9 days' WHERE id = $1", [a]);
    assert.doesNotMatch((await tool("reader", "read_doc", { id: a })).text, /schedule:/);
    assert.match((await tool("author", "read_doc", { id: a })).text, /schedule: unpublish_at/);
  });

  test("a person without authoring, or in another space, sets none of it", async () => {
    const live = await doc("published");
    await refused("reader", "update_doc", { id: live, category: "Policies" }, /permission to edit/);
    await refused("reader", "create_doc", { title: `${STAMP} no`, markdown: "x", category: "Policies" }, /permission to create/);
    const far = await doc("draft", other);
    await refused("author", "update_doc", { id: far, category: "Elsewhere" }, /edit access/);
    const hidden = await doc("draft", secret);
    await refused("author", "update_doc", { id: hidden, applies_to: "x" }, /^No document with id/);
    const readOnly = (await db().createApiToken(who.pub.id, `${STAMP} ro`, ["read"] as never)).token;
    assert.equal((await rpc(readOnly, "tools/call", { name: "link_docs", arguments: {} })).status, 403);
  });
});
