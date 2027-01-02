// Images placed through the connector or a drop link follow the approval
// workflow (tokens review, F2).
//
// add_image with insert, and a drop link (request_upload), wrote the image
// line straight into the document. On a published document that is an edit
// of live text, and a person whose edits go to review (authoring in the
// space, no document.publish) got it without one, through the connector or
// through a link they minted. The link also kept working after its maker
// lost their rights. Now: such a placement is queued as a change request
// (the image is attached either way), and a link reaches what its maker can
// reach when it is used.
//
// Fixtures: one internal space; Ed may author there and not publish, Pat may
// do both. approval_mode is the default (strict). The upload store is a
// temporary folder.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-image-approval.test.ts

import { call, fixtures, withRequest } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const STAMP = `secimg${Date.now()}`;
const savedDir = process.env.COMPASSDOCS_UPLOAD_DIR;

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const intake = () => require("../src/lib/image-intake") as typeof import("../src/lib/image-intake");
const mcp = () => require("../src/app/api/mcp/route") as typeof import("../src/app/api/mcp/route");
const dropRoute = () => require("../src/app/api/upload-tickets/[token]/route") as typeof import("../src/app/api/upload-tickets/[token]/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const fx = fixtures(STAMP);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 3)]);
const BODY = `Live text ${STAMP}.`;

let space = 0;
let uploadDir = "";
let ed = 0;
let pat = 0;
let edRole = 0;
let edToken = "";
let patToken = "";
let n = 0;

const newDoc = (status: "draft" | "published") => fx.doc(space, `${STAMP} doc ${++n}`, status, BODY);
const content = async (id: number) => (await db().getDocument(id))!.content;
const attachments = async (id: number) => (await db().pool().query("SELECT count(*)::int AS n FROM attachments WHERE document_id = $1", [id])).rows[0].n as number;
const pending = async (id: number) => (await db().listPendingForDocument(id)).map((c) => ({ id: c.id, by: c.created_by, kind: c.kind, content: c.content, note: c.note }));

/** One tools/call through the connector. */
async function tool(bearer: string, name: string, args: Record<string, unknown>): Promise<{ isError: boolean; out: any; text: string }> {
  const req = new Request("http://app.sec.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.90", host: "app.sec.test" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const res = await withRequest(req, () => mcp().POST(req));
  assert.equal(res.status, 200);
  const body = await res.json();
  const text = body.result?.content?.[0]?.text ?? "";
  let out: any = null;
  try {
    out = JSON.parse(text);
  } catch {
    /* a plain sentence */
  }
  return { isError: body.result?.isError === true, out, text };
}

/** Drop a file on a link, as the unauthenticated page does. */
function drop(token: string) {
  const form = new FormData();
  form.append("file", new File([PNG], "shot.png", { type: "image/png" }));
  const req = new Request(`http://app.sec.test/api/upload-tickets/${token}`, { method: "POST", body: form, headers: { host: "app.sec.test", "x-forwarded-for": `198.51.100.${(n++ % 200) + 1}` } });
  return call(dropRoute().POST, req, { token });
}

describe("image placement and the approval workflow", () => {
  before(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), `${STAMP}-`));
    process.env.COMPASSDOCS_UPLOAD_DIR = uploadDir;
    await db().getSetting("__schema_bootstrap__");
    assert.equal(await db().getApprovalMode(), "strict", "the workspace sends edits of published documents to review");
    space = await fx.space("Docs");
    ed = await fx.user("ed", "viewer");
    pat = await fx.user("pat", "viewer");
    edRole = await fx.grant("Author", ed, ["space.author", "document.update"], space);
    await fx.grant("Author and publisher", pat, ["space.author", "document.update", "document.publish"], space);
    edToken = (await db().createApiToken(ed, `${STAMP} ed`)).token;
    patToken = (await db().createApiToken(pat, `${STAMP} pat`)).token;
  });

  after(async () => {
    const p = db().pool();
    await p.query("DELETE FROM api_tokens WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await p.query("DELETE FROM change_requests WHERE document_id = ANY($1::int[])", [fx.docIds]);
    await p.query("DELETE FROM image_upload_tickets WHERE document_id = ANY($1::int[])", [fx.docIds]).catch(() => {});
    await p.query("DELETE FROM notifications WHERE user_id = ANY($1::int[])", [fx.userIds]).catch(() => {});
    await p.query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[])", [fx.userIds]);
    await fx.cleanup();
    await p.end();
    if (savedDir === undefined) delete process.env.COMPASSDOCS_UPLOAD_DIR;
    else process.env.COMPASSDOCS_UPLOAD_DIR = savedDir;
    await rm(uploadDir, { recursive: true, force: true });
  });

  const image = { data: PNG.toString("base64"), alt: "Diagram", filename: "diagram.png" };

  test("the connector: an author who cannot publish gets the placement queued; the live text is unchanged", async () => {
    const id = await newDoc("published");
    const r = await tool(edToken, "add_image", { doc_id: id, insert: "append", ...image });
    assert.equal(r.isError, false, r.text);
    assert.equal(r.out.inserted, false);
    assert.equal(r.out.pending_review, true);
    assert.match(r.out.note, /queued for an approver/);
    assert.equal(await content(id), BODY, "the published text was not touched");
    assert.equal(await attachments(id), 1, "the image is attached, as an attachment added in the app is");
    const queue = await pending(id);
    assert.equal(queue.length, 1);
    assert.deepEqual([queue[0].id, queue[0].by, queue[0].kind, queue[0].note], [r.out.change_request_id, ed, "edit", "Added image"]);
    assert.ok(queue[0].content.startsWith(BODY) && queue[0].content.includes(`![Diagram](/api/attachments/${r.out.attachment_id})`), "what waits for review is the text with the image placed");
  });

  test("the connector: a draft is placed at once, and so is a published document for someone who may publish", async () => {
    const draft = await newDoc("draft");
    const a = await tool(edToken, "add_image", { doc_id: draft, insert: "top", ...image });
    assert.deepEqual([a.out.inserted, a.out.pending_review], [true, undefined]);
    assert.ok((await content(draft)).startsWith("![Diagram](/api/attachments/"));
    assert.deepEqual(await pending(draft), []);

    const live = await newDoc("published");
    const b = await tool(patToken, "add_image", { doc_id: live, insert: "append", ...image });
    assert.deepEqual([b.out.inserted, b.out.pending_review], [true, undefined]);
    assert.ok((await content(live)).includes(`![Diagram](/api/attachments/${b.out.attachment_id})`));
    assert.deepEqual(await pending(live), []);
  });

  test("the connector: attach only (no insert) changes no text and queues nothing, as before", async () => {
    const id = await newDoc("published");
    const r = await tool(edToken, "add_image", { doc_id: id, ...image });
    assert.deepEqual([r.out.inserted, r.out.pending_review], [false, undefined]);
    assert.equal(await content(id), BODY);
    assert.deepEqual(await pending(id), []);
    assert.equal(await attachments(id), 1);
  });

  test("the connector: who may edit pages in one space adds pictures there and nowhere else, and add_file says the same", async () => {
    const elsewhere = await fx.space("Elsewhere");
    const only = await fx.user("only", "viewer");
    await fx.grant("Edits here", only, ["space.author", "document.update", "attachment.upload"], space);
    const token = (await db().createApiToken(only, `${STAMP} only`)).token;
    const here = await newDoc("draft");
    const there = await fx.doc(elsewhere, `${STAMP} there`, "draft", BODY);
    for (const [name, args] of [["add_image", { insert: "append", ...image }], ["add_file", { content: "text", filename: "a.txt" }]] as const) {
      const ok = await tool(token, name, { doc_id: here, ...args });
      assert.equal(ok.isError, false, `${name}: ${ok.text}`);
      const no = await tool(token, name, { doc_id: there, ...args });
      assert.equal(no.isError, true, name);
      assert.match(no.text, /^You don't have permission to upload files to this document\. Ask an admin for authoring access\./, name);
    }
    assert.equal(await attachments(there), 0);
    assert.equal(await content(there), BODY);
  });

  test("a drop link: its maker's rights decide, as for the connector", async () => {
    const id = await newDoc("published");
    const mine = await intake().createUploadTicket({ documentId: id, userId: ed, insert: "append", alt: "Screenshot" });
    const queued = await drop(mine.token);
    assert.equal(queued.status, 200, queued.text);
    assert.deepEqual([queued.body.inserted, queued.body.pending_review], [false, true]);
    assert.equal(await content(id), BODY, "the published text was not touched");
    const queue = await pending(id);
    assert.deepEqual([queue.length, queue[0]?.by, queue[0]?.note], [1, ed, "Added file"]);
    assert.match(queue[0].content, /!\[Screenshot\]\(\/api\/attachments\/\d+\)/);
    assert.equal((await drop(mine.token)).status, 410, "it works once");

    const other = await newDoc("published");
    const pats = await intake().createUploadTicket({ documentId: other, userId: pat, insert: "append", alt: "Screenshot" });
    const placed = await drop(pats.token);
    assert.deepEqual([placed.status, placed.body.inserted, placed.body.pending_review], [200, true, undefined]);
    assert.match(await content(other), /!\[Screenshot\]\(\/api\/attachments\/\d+\)/);

    const draft = await newDoc("draft");
    const onDraft = await intake().createUploadTicket({ documentId: draft, userId: ed, insert: "append", alt: "Screenshot" });
    assert.deepEqual([(await drop(onDraft.token)).body.inserted, await pending(draft)], [true, []], "a draft is not live: placed at once");
  });

  test("a drop link stops working when its maker can no longer edit there, and stores nothing", async () => {
    const id = await newDoc("draft");
    const lost = await intake().createUploadTicket({ documentId: id, userId: ed, insert: "append", alt: "" });
    const disabled = await intake().createUploadTicket({ documentId: id, userId: pat, insert: "append", alt: "" });

    // Ed's authoring role in the space is taken away after the link was made.
    await db().pool().query("DELETE FROM role_assignments WHERE role_id = $1 AND user_id = $2", [edRole, ed]);
    const a = await drop(lost.token);
    assert.equal(a.status, 410);
    assert.equal(a.body.error, "That link no longer works. Ask for a new one.");

    // Pat's account is disabled.
    await db().pool().query("UPDATE users SET status = 'disabled' WHERE id = $1", [pat]);
    const b = await drop(disabled.token);
    assert.equal(b.status, 410);

    assert.equal(await attachments(id), 0, "neither drop stored a file");
    assert.equal(await content(id), BODY);
    assert.equal(intake().ticketState(await intake().getUploadTicket(lost.token)), "ok", "the link was not used up: it works again if the right comes back");

    await db().assignRole({ roleId: edRole, userId: ed, spaceId: space });
    assert.equal((await drop(lost.token)).status, 200);
  });
});
