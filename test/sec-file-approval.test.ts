// The two rules of test/sec-image-approval.test.ts (tokens review, F2) for
// every way the connector adds a file since 1.29.1: add_file's content, url
// and command, the waiting file tray, a link for a named file, and Undo.
//
//  1. Text that lands in a published page (a picture, a link to the file, a
//     code block) waits for an approver when the person may not publish in
//     THAT page's space; the file is attached either way. A right to publish
//     somewhere else counts for nothing.
//  2. What was asked for earlier reaches what the person can reach when the
//     file comes, not when it was asked for. A refusal stores nothing and
//     does not use the request up.
//
// Fixtures: spaces A and B. Ed authors in A without publishing there, and may
// publish in B; Pat does both in A. approval_mode is the default (strict).
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-file-approval.test.ts

import { call, fixtures, request, withRequest } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const STAMP = `secfile${Date.now()}`;
const savedDir = process.env.COMPASSDOCS_UPLOAD_DIR;

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const files = () => require("../src/lib/file-requests") as typeof import("../src/lib/file-requests");
const mcp = () => require("../src/app/api/mcp/route") as typeof import("../src/app/api/mcp/route");
const linkRoute = () => require("../src/app/api/upload-tickets/[token]/route") as typeof import("../src/app/api/upload-tickets/[token]/route");
const uploadRoute = () => require("../src/app/api/file-requests/upload/route") as typeof import("../src/app/api/file-requests/upload/route");
const trayRoute = () => require("../src/app/api/file-requests/[id]/route") as typeof import("../src/app/api/file-requests/[id]/route");
const undoRoute = () => require("../src/app/api/attachments/[id]/undo/route") as typeof import("../src/app/api/attachments/[id]/undo/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const fx = fixtures(STAMP);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 3)]);
const PDF = Buffer.from("%PDF-1.4\n%%EOF\n");
const BODY = `Live text ${STAMP}.`;
const AUTHOR = ["space.author", "document.update", "attachment.upload", "attachment.delete"];

let A = 0;
let B = 0;
let uploadDir = "";
let ed = 0;
let pat = 0;
let edRole = 0;
let n = 0;
const tokens: Record<number, string> = {};
const sessions: Record<number, string> = {};

const newDoc = (status: "draft" | "published", space = A) => fx.doc(space, `${STAMP} doc ${++n}`, status, BODY);
const content = async (id: number) => (await db().getDocument(id))!.content;
const attached = async (id: number) => (await db().pool().query("SELECT count(*)::int AS n FROM attachments WHERE document_id = $1", [id])).rows[0].n as number;
const pending = async (id: number) => (await db().listPendingForDocument(id)).map((c) => ({ id: c.id, by: c.created_by, kind: c.kind, content: c.content }));
const ip = () => `198.51.100.${(n++ % 200) + 1}`;

async function tool(who: number, name: string, args: Record<string, unknown>): Promise<{ isError: boolean; out: any; text: string }> {
  const req = new Request("http://app.sec.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${tokens[who]}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.90", host: "app.sec.test" },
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

const form = (buf: Buffer, name: string) => {
  const f = new FormData();
  f.append("file", new File([new Uint8Array(buf)], name));
  return f;
};

/** The three ways a file asked for earlier arrives. `ask` answers with how to send it, and its request id. */
const WAYS: Record<string, (who: number, doc: number, inText: "none" | "show") => Promise<{ id: number; send: () => Promise<{ status: number; body: any }> }>> = {
  command: async (who, doc, inText) => {
    const r = await tool(who, "add_file", { doc_id: doc, how: "command", filename: "shot.png", in_text: inText });
    assert.equal(r.isError, false, r.text);
    const token = /Bearer (cdu_[\w-]+)/.exec(r.out.command)![1];
    return {
      id: r.out.request_id,
      send: () => call(uploadRoute().PUT, new Request("http://app.sec.test/api/file-requests/upload", { method: "PUT", headers: { authorization: `Bearer ${token}`, "x-forwarded-for": ip() }, body: new Uint8Array(PNG) })),
    };
  },
  tray: async (who, doc, inText) => {
    const r = await tool(who, "add_file", { doc_id: doc, how: "ask_person", filename: "shot.png", in_text: inText });
    assert.equal(r.isError, false, r.text);
    const id = String(r.out.request_id);
    return { id: r.out.request_id, send: () => call(trayRoute().POST, request("POST", `/api/file-requests/${id}`, sessions[who], form(PNG, "shot.png")), { id }) };
  },
  link: async (who, doc, inText) => {
    const r = await tool(who, "request_upload", { doc_id: doc, filename: "shot.png", insert: inText === "show" ? "append" : "none" });
    assert.equal(r.isError, false, r.text);
    const token = r.out.upload_url.split("/upload/")[1];
    return { id: r.out.request_id, send: () => call(linkRoute().POST, new Request(`http://app.sec.test/api/upload-tickets/${token}`, { method: "POST", headers: { "x-forwarded-for": ip() }, body: form(PNG, "shot.png") }), { token }) };
  },
};
const undo = (who: number, id: number) => call(undoRoute().POST, request("POST", `/api/attachments/${id}/undo`, sessions[who]), { id: String(id) });

describe("files from the connector and the approval workflow", () => {
  before(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), `${STAMP}-`));
    process.env.COMPASSDOCS_UPLOAD_DIR = uploadDir;
    await db().getSetting("__schema_bootstrap__");
    assert.equal(await db().getApprovalMode(), "strict");
    A = await fx.space("A");
    B = await fx.space("B");
    ed = await fx.user("ed", "viewer");
    pat = await fx.user("pat", "viewer");
    edRole = await fx.grant("Author", ed, AUTHOR, A);
    await fx.grant("Publisher elsewhere", ed, [...AUTHOR, "document.publish"], B);
    await fx.grant("Author and publisher", pat, [...AUTHOR, "document.publish"], A);
    for (const id of [ed, pat]) {
      tokens[id] = (await db().createApiToken(id, `${STAMP} ${id}`)).token;
      sessions[id] = await fx.session(id);
    }
  });

  after(async () => {
    const p = db().pool();
    await p.query("DELETE FROM api_tokens WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await p.query("DELETE FROM file_requests WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await p.query("DELETE FROM change_requests WHERE document_id = ANY($1::int[])", [fx.docIds]);
    await p.query("DELETE FROM notifications WHERE user_id = ANY($1::int[])", [fx.userIds]).catch(() => {});
    await p.query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[])", [fx.userIds]);
    await fx.cleanup();
    await p.end();
    if (savedDir === undefined) delete process.env.COMPASSDOCS_UPLOAD_DIR;
    else process.env.COMPASSDOCS_UPLOAD_DIR = savedDir;
    await rm(uploadDir, { recursive: true, force: true });
  });

  const code = { filename: "fix.sql", content: "select 1;" };

  test("add_file: a link, a code block and a block alone are queued for an author who cannot publish here", async () => {
    for (const [in_text, files, waits] of [
      ["show", 1, /\[fix\.sql\]\(\/api\/attachments\/\d+\)/],
      ["code", 1, /```sql\nselect 1;\n```/],
      ["code_only", 0, /```sql\nselect 1;\n```/],
    ] as const) {
      const id = await newDoc("published");
      const r = await tool(ed, "add_file", { doc_id: id, ...code, in_text });
      assert.equal(r.isError, false, r.text);
      assert.deepEqual([r.out.in_text, r.out.pending_review], [false, true], in_text);
      assert.equal(await content(id), BODY, "the published text was not touched");
      assert.equal(await attached(id), files);
      const queue = await pending(id);
      assert.deepEqual([queue.length, queue[0].id, queue[0].by, queue[0].kind], [1, r.out.change_request_id, ed, "edit"]);
      assert.ok(queue[0].content.startsWith(BODY));
      assert.match(queue[0].content, waits);
    }
  });

  test("add_file: at once on a draft, for someone who may publish here, and in the space where Ed may", async () => {
    for (const [who, id] of [
      [ed, await newDoc("draft")],
      [pat, await newDoc("published")],
      [ed, await newDoc("published", B)],
    ] as const) {
      const r = await tool(who, "add_file", { doc_id: id, ...code, in_text: "code" });
      assert.deepEqual([r.out.in_text, r.out.pending_review], [true, undefined], r.text);
      assert.match(await content(id), /select 1;/);
      assert.deepEqual(await pending(id), []);
    }
  });

  test("a draft with a publish date goes live by itself, so it counts as published, for add_image too", async () => {
    const id = await newDoc("draft");
    await db().pool().query("UPDATE documents SET publish_at = now() + interval '1 day' WHERE id = $1", [id]);
    assert.equal((await tool(ed, "add_file", { doc_id: id, ...code, in_text: "code" })).out.pending_review, true);
    assert.equal((await tool(ed, "add_image", { doc_id: id, data: PNG.toString("base64"), insert: "append" })).out.pending_review, true);
    assert.equal(await content(id), BODY);
    const p = await db().pool().query("SELECT target_status FROM change_requests WHERE document_id = $1", [id]);
    assert.deepEqual(p.rows.map((r) => r.target_status), ["draft", "draft"], "approving the text does not publish it early");
  });

  test("attach only changes no text and queues nothing", async () => {
    const id = await newDoc("published");
    const r = await tool(ed, "add_file", { doc_id: id, ...code });
    assert.deepEqual([r.out.in_text, r.out.pending_review], [false, undefined]);
    assert.deepEqual([await content(id), await attached(id), (await pending(id)).length], [BODY, 1, 0]);
  });

  for (const way of Object.keys(WAYS)) {
    test(`${way}: queued for Ed on a published page, placed for Pat`, async () => {
      const id = await newDoc("published");
      const a = await (await WAYS[way](ed, id, "show")).send();
      assert.equal(a.status, 200, JSON.stringify(a.body));
      assert.deepEqual([await content(id), await attached(id), (await pending(id)).length], [BODY, 1, 1]);
      const other = await newDoc("published");
      assert.equal((await (await WAYS[way](pat, other, "show")).send()).status, 200);
      assert.match(await content(other), /!\[shot\.png\]\(\/api\/attachments\/\d+\)/);
      assert.equal((await pending(other)).length, 0);
    });

    test(`${way}: rights lost since, then a disabled account: nothing is stored, and it works again if the right comes back`, async () => {
      const id = await newDoc("draft");
      const mine = await WAYS[way](ed, id, "none");
      await db().pool().query("DELETE FROM role_assignments WHERE role_id = $1 AND user_id = $2", [edRole, ed]);
      try {
        const a = await mine.send();
        assert.equal(a.status, way === "link" ? 410 : 403, JSON.stringify(a.body));
        if (way === "link") assert.equal(a.body.error, "That link no longer works. Ask for a new one.", "a stranger with the link learns nothing else");
        await db().pool().query("UPDATE users SET status = 'disabled' WHERE id = $1", [ed]);
        assert.ok((await mine.send()).status >= 400);
      } finally {
        await db().pool().query("UPDATE users SET status = 'active' WHERE id = $1", [ed]);
        await db().assignRole({ roleId: edRole, userId: ed, spaceId: A });
      }
      assert.equal(await attached(id), 0);
      assert.equal(files().requestState((await files().requestOf(ed, mine.id))!), "waiting");
      sessions[ed] = await fx.session(ed);
      assert.equal((await mine.send()).status, 200);
    });

    test(`${way}: the right to publish is the one held when the file comes`, async () => {
      const id = await newDoc("published");
      const mine = await WAYS[way](pat, id, "show");
      const { rows } = await db().pool().query("DELETE FROM role_permissions rp USING role_assignments ra WHERE ra.role_id = rp.role_id AND ra.user_id = $1 AND rp.permission = 'document.publish' RETURNING rp.role_id", [pat]);
      try {
        assert.equal((await mine.send()).status, 200);
      } finally {
        for (const r of rows) await db().pool().query("INSERT INTO role_permissions (role_id, permission) VALUES ($1, 'document.publish')", [r.role_id]);
      }
      assert.deepEqual([await content(id), (await pending(id)).length], [BODY, 1]);
    });
  }

  test("a right to upload in another space is no right here", async () => {
    const id = await newDoc("published");
    const { rows } = await db().pool().query("DELETE FROM role_permissions WHERE role_id = $1 AND permission = 'attachment.upload' RETURNING role_id", [edRole]);
    assert.equal(rows.length, 1);
    try {
      const r = await tool(ed, "add_file", { doc_id: id, ...code });
      assert.equal(r.isError, true, r.text);
    } finally {
      await db().pool().query("INSERT INTO role_permissions (role_id, permission) VALUES ($1, 'attachment.upload')", [edRole]);
    }
    assert.equal(await attached(id), 0);
  });

  test("Undo while it waits: the request is withdrawn with the file", async () => {
    const id = await newDoc("published");
    const r = await tool(ed, "add_file", { doc_id: id, ...code, in_text: "show" });
    const u = await undo(ed, r.out.attachment_id);
    assert.equal(u.status, 200, u.text);
    assert.deepEqual([await attached(id), (await pending(id)).length, await content(id)], [0, 0, BODY]);
    const cr = (await db().getChangeRequest(r.out.change_request_id))!;
    assert.equal(cr.status, "rejected");
    assert.equal(await db().approveChangeRequest(cr.id, pat, "Pat"), false, "nobody can approve a link to a file that is gone");
  });

  test("Undo after approval: not by someone whose edits go to review, and by a publisher the text goes too", async () => {
    const id = await newDoc("published");
    const r = await tool(ed, "add_file", { doc_id: id, ...code, in_text: "show" });
    assert.ok(await db().approveChangeRequest(r.out.change_request_id, pat, "Pat"));
    const live = await content(id);
    assert.match(live, /\[fix\.sql\]/);
    const no = await undo(ed, r.out.attachment_id);
    assert.equal(no.status, 409);
    assert.match(no.body.error, /go to review/);
    assert.deepEqual([await content(id), await attached(id)], [live, 1], "nothing changed");
    const yes = await undo(pat, r.out.attachment_id);
    assert.deepEqual([yes.status, yes.body.text_removed], [200, true], yes.text);
    assert.deepEqual([(await content(id)).trimEnd(), await attached(id)], [BODY, 0]);
  });

  test("Undo is asked in the page's own space, and someone else's waiting change is an approver's to end", async () => {
    const id = await newDoc("published");
    const pats = await tool(pat, "add_file", { doc_id: id, ...code });
    const { rows } = await db().pool().query("DELETE FROM role_permissions WHERE role_id = $1 AND permission = 'attachment.delete' RETURNING role_id", [edRole]);
    assert.equal(rows.length, 1);
    try {
      assert.equal((await undo(ed, pats.out.attachment_id)).status, 403, "the right to delete in B does not reach A");
    } finally {
      await db().pool().query("INSERT INTO role_permissions (role_id, permission) VALUES ($1, 'attachment.delete')", [edRole]);
    }
    const eds = await tool(ed, "add_file", { doc_id: id, ...code, in_text: "show" });
    assert.equal((await undo(pat, eds.out.attachment_id)).status, 409);
    assert.equal((await pending(id)).length, 1);
  });

  test("the tray's sentence tells the truth about review", async () => {
    const id = await newDoc("published");
    await WAYS.tray(ed, id, "show");
    const [w] = (await files().waitingFilesFor(ed)).filter((x) => x.target_url === `/doc/${id}`);
    assert.match(w.outcome, /waits for an approver/);
  });
});
