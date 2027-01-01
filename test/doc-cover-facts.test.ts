// A document's cover and a policy's facts box on the server (1.38.0): the
// cover is off unless somebody turns it on, is set and reported by the app's
// API and the public one, and goes along with a duplicate, a working copy, a
// template and an export. The facts box names an owner only where the product
// already does, and the panel a linked document opens in sends it to nobody
// who may not read the document.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/doc-cover-facts.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";

process.env.COMPASSDOCS_SECRET_KEY ||= "7c4f0d5e8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const docs = () => require("../src/app/api/documents/route") as { POST: any };
const one = () => require("../src/app/api/documents/[id]/route") as { PUT: any };
const besideRoute = () => require("../src/app/api/documents/[id]/beside/route") as { GET: any };
const branch = () => require("../src/app/api/documents/[id]/branch/route") as { POST: any };
const v1 = () => require("../src/app/api/v1/documents/route") as { POST: any };
const v1One = () => require("../src/app/api/v1/documents/[id]/route") as { GET: any; PATCH: any };
const dup = () => require("../src/lib/duplicate-document") as typeof import("../src/lib/duplicate-document");
const tpl = () => require("../src/lib/doc-templates") as typeof import("../src/lib/doc-templates");
const transfer = () => require("../src/lib/transfer") as typeof import("../src/lib/transfer");
const { docFacts } = { docFacts: (...a: any[]) => (require("../src/lib/doc-facts") as any).docFacts(...a) };
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `cover${Date.now()}`;
const fx = fixtures(STAMP);
let home = 0;
let secret = 0;
let pub = { id: 0, session: "", token: "" };
let reader = { id: 0, session: "" };
let n = 0;
const row = async (id: number) => (await db().getDocument(id))!;
const doc = (status: "draft" | "published", space = home) => fx.doc(space, `${STAMP} ${++n}`, status, "Text.");
const put = (id: number, body: object) => call(one().PUT, request("PUT", `/api/documents/${id}`, pub.session, body), { id: String(id) });
const api = (method: string, path: string, body?: object) =>
  new Request(`http://app.test${path}`, { method, headers: { authorization: `Bearer ${pub.token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

describe("covers and facts", () => {
  before(async () => {
    await db().getSetting("__schema_bootstrap__");
    home = await fx.space("home");
    secret = await fx.space("secret", "private");
    pub.id = await fx.user("pub", "viewer");
    pub = { ...pub, session: await fx.session(pub.id), token: (await db().createApiToken(pub.id, STAMP)).token };
    reader.id = await fx.user("reader", "viewer");
    reader = { ...reader, session: await fx.session(reader.id) };
    await fx.grant("Publisher", pub.id, ["space.author", "document.create", "document.update", "document.read", "document.read_draft", "document.publish", "document.branch"], home);
  });
  after(async () => {
    const p = db().pool();
    await p.query("DELETE FROM api_tokens WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await p.query("DELETE FROM doc_templates WHERE name LIKE $1", [`${STAMP}%`]);
    await p.query("DELETE FROM policy_settings WHERE document_id = ANY($1::int[])", [fx.docIds]);
    await p.query("DELETE FROM documents WHERE title LIKE $1 OR title LIKE $2", [`${STAMP}%`, `Copy of ${STAMP}%`]);
    await p.query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[])", [fx.userIds]);
    await fx.cleanup();
    await p.end();
  });

  test("the app's API: off by default, on when asked, kept when left out, audited, and no new version", async () => {
    const plain = await call(docs().POST, request("POST", "/api/documents", pub.session, { space_id: home, title: `${STAMP} a`, content: "x" }));
    assert.equal(plain.body.doc.cover, false);
    const on = await call(docs().POST, request("POST", "/api/documents", pub.session, { space_id: home, title: `${STAMP} b`, content: "x", cover: true }));
    const id = on.body.doc.id as number;
    fx.docIds.push(plain.body.doc.id, id);
    assert.equal(on.body.doc.cover, true);
    assert.equal((await put(id, { summary: "S" })).body.doc.cover, true);
    const versions = (await db().listVersions(id)).length;
    assert.equal((await put(id, { cover: false })).body.doc.cover, false);
    assert.equal((await put(id, { cover: "yes" })).body.doc.cover, false, "only true and false are an answer");
    assert.equal((await db().listVersions(id)).length, versions);
    const { rows } = await db().pool().query("SELECT details FROM audit_log WHERE target_type = 'document' AND target_id = $1 AND details ? 'cover'", [String(id)]);
    assert.deepEqual(rows.map((r) => r.details.cover), [false]);
  });

  test("the public API sets it and says it", async () => {
    const made = await (await v1().POST(api("POST", "/api/v1/documents", { space: home, title: `${STAMP} v1`, content: "x", status: "draft", cover: true }))).json();
    assert.equal(made.document.cover, true);
    const id = made.document.id as number;
    fx.docIds.push(id);
    const ctx = { params: Promise.resolve({ id: String(id) }) };
    assert.equal((await (await v1One().PATCH(api("PATCH", `/api/v1/documents/${id}`, { tags: ["x"] }), ctx)).json()).document.cover, true);
    assert.equal((await (await v1One().PATCH(api("PATCH", `/api/v1/documents/${id}`, { cover: false }), ctx)).json()).document.cover, false);
    assert.equal((await (await v1One().GET(api("GET", `/api/v1/documents/${id}`), ctx)).json()).document.cover, false);
  });

  test("a duplicate, a working copy and a template keep it", async () => {
    const id = await doc("published");
    await db().updateDocument(id, { cover: true });
    const copy = await dup().duplicateDocument(await row(id), { spaceId: home, actor: { id: pub.id, name: "Pub" }, files: false });
    fx.docIds.push(copy.doc.id);
    assert.equal(copy.doc.cover, true);
    const b = await call(branch().POST, request("POST", `/api/documents/${id}/branch`, pub.session, {}), { id: String(id) });
    if (b.body.branch) {
      fx.docIds.push(b.body.branch.id);
      assert.equal(b.body.branch.cover, true);
    } else assert.fail(JSON.stringify(b.body));
    const t = await tpl().createTemplate({ name: `${STAMP} t`, description: "", doc_type: "policy", title_pattern: "{{title}}", summary: "", tags: "", body: "x", cover: true, created_by: pub.id });
    const same = await tpl().updateTemplate(t.id, { description: "d" });
    assert.equal(same!.cover, true);
    assert.equal(tpl().renderTemplate(same!, { title: "T", author: "", space: "", date: "" }).cover, true);
  });

  test("an export says it only where it is on, an import takes it, and an older file changes nothing", async () => {
    const on = await doc("draft");
    const off = await doc("draft");
    await db().updateDocument(on, { cover: true });
    const zip = await JSZip.loadAsync(await transfer().buildExportZip());
    const file = async (id: number) => {
      const title = (await row(id)).title;
      for (const f of Object.values(zip.files)) if (f.name.endsWith(".md")) {
        const text = await f.async("string");
        if (text.includes(title)) return text;
      }
      assert.fail(`${title} is in the export`);
    };
    assert.match(await file(on), /\ncover: true\n/);
    assert.doesNotMatch(await file(off), /cover:/);
    const back = async (text: string) => {
      const z = new JSZip();
      z.file("documents/x/a.md", text);
      await transfer().importFromZip(await z.generateAsync({ type: "nodebuffer" }), { id: pub.id, name: "Pub" } as never);
    };
    await back((await file(on)).replace("\ncover: true", ""));
    assert.equal((await row(on)).cover, true);
    await db().updateDocument(on, { cover: false });
    await back(await file(on));
    assert.equal((await row(on)).cover, true);
  });

  test("the owner: the one set on it; the compliance portal's while it has to be confirmed; else nobody", async () => {
    const p = db().pool();
    const id = await doc("published");
    assert.equal(await db().documentOwnerName(id), null);
    await p.query("INSERT INTO policy_settings (document_id, requested_by) VALUES ($1, $2) ON CONFLICT (document_id) DO UPDATE SET requested_by = $2", [id, pub.id]);
    assert.equal(await db().documentOwnerName(id), null, "who once asked for confirmations is not its owner when nobody has to confirm");
    await p.query("UPDATE documents SET ack_required = 1 WHERE id = $1", [id]);
    const name = (u: number) => p.query("SELECT COALESCE(NULLIF(name, ''), username) AS name FROM users WHERE id = $1", [u]).then((r) => r.rows[0].name);
    assert.equal(await db().documentOwnerName(id), await name(pub.id));
    await p.query("UPDATE documents SET ack_required = 0 WHERE id = $1", [id]);
    await p.query("UPDATE policy_settings SET owner_user_id = $2 WHERE document_id = $1", [id, reader.id]);
    assert.equal(await db().documentOwnerName(id), await name(reader.id));
    await p.query("UPDATE users SET status = 'disabled' WHERE id = $1", [reader.id]);
    assert.equal(await db().documentOwnerName(id), null, "an account that left is not named");
    await p.query("UPDATE users SET status = 'active' WHERE id = $1", [reader.id]);
  });

  test("the box: a policy and a procedure only, and never on a working copy", async () => {
    const id = await doc("published");
    await db().updateDocument(id, { type: "policy" });
    await db().pool().query("UPDATE documents SET applies_to = 'All staff', summary_points = '{One,Two}' WHERE id = $1", [id]);
    const d = await row(id);
    const settings = { date_format: "iso", timezone: "UTC" };
    assert.deepEqual(await docFacts(d, settings), { appliesTo: "All staff", owner: "", lastReviewed: null, points: ["One", "Two"] });
    for (const type of ["knowledge", "technical"]) assert.equal(await docFacts({ ...d, type }, settings), null, type);
    assert.equal(await docFacts({ ...d, branch_of: 1 }, settings), null);
  });

  test("the panel beside sends the box with the document, and nothing of one this person can't read", async () => {
    const open = await doc("published");
    const hidden = await doc("published", secret);
    const draft = await doc("draft");
    for (const id of [open, hidden, draft]) await db().pool().query("UPDATE documents SET type = 'policy', applies_to = 'Only for some' WHERE id = $1", [id]);
    const see = (id: number) => call(besideRoute().GET, request("GET", `/api/documents/${id}/beside`, reader.session), { id: String(id) });
    assert.equal((await see(open)).body.doc.facts.appliesTo, "Only for some");
    for (const id of [hidden, draft]) {
      const r = await see(id);
      assert.equal(r.status, 404);
      assert.ok(!JSON.stringify(r.body).includes("Only for some"));
    }
  });
});
