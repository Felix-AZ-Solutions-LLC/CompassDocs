// Moving live text into another space needs publish rights there (1.29.0).
//
// A person who may publish in one space and only author in another could move
// a published document across: it was live for the second space's readers with
// nobody there having approved it. Each way a document moves now holds the
// same rule: the editor, a bulk move (and its Undo), and Claude's update_doc.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/move-publish-rights.test.ts

import { call, fixtures, request, withRequest } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

// Undo tokens are signed with a key from the master key: CI has no key file.
process.env.COMPASSDOCS_SECRET_KEY ||= "7c4f0d5e8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const bulkRoute = () => require("../src/app/api/documents/bulk/route") as { POST: any };
const docRoute = () => require("../src/app/api/documents/[id]/route") as { PUT: any };
const mcp = () => require("../src/app/api/mcp/route") as typeof import("../src/app/api/mcp/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `movepub${Date.now()}`;
const fx = fixtures(STAMP);
let home = 0; // publishes here
let away = 0; // authors here, no publishing
let both = 0; // publishes here too
let session = "";
let bearer = "";
let homeRole = 0;
let n = 0;

const at = async (id: number) => (await db().getDocument(id))!.space_id;
const pending = async (id: number) => (await db().listPendingForDocument(id)).map((c) => (c as { space_id?: number | null }).space_id);
const bulk = (body: unknown) => call(bulkRoute().POST, request("POST", "/api/documents/bulk", session, body));
const put = (id: number, body: unknown) => call(docRoute().PUT, request("PUT", `/api/documents/${id}`, session, body), { id: String(id) });
const doc = (status: "draft" | "published", space = home) => fx.doc(space, `${STAMP} ${++n}`, status, "Text.");
const arm = (id: number) => db().pool().query("UPDATE documents SET publish_at = now() + interval '1 day' WHERE id = $1", [id]);

async function claude(args: Record<string, unknown>) {
  const req = new Request("http://app.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.91", host: "app.test" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_doc", arguments: args } }),
  });
  const res = await withRequest(req, () => mcp().POST(req));
  return JSON.parse((await res.json()).result.content[0].text);
}

describe("a move into a space where the person may not publish", () => {
  let awaySlug = "";
  before(async () => {
    await db().getSetting("__schema_bootstrap__");
    assert.equal(await db().getApprovalMode(), "strict");
    home = await fx.space("home");
    away = await fx.space("away");
    both = await fx.space("both");
    awaySlug = (await db().getSpaceById(away))!.slug;
    const pat = await fx.user("pat", "viewer");
    homeRole = await fx.grant("Publisher", pat, ["space.author", "document.update", "document.publish"], home);
    await fx.grant("Publisher too", pat, ["space.author", "document.update", "document.publish"], both);
    await fx.grant("Author", pat, ["space.author", "document.update"], away);
    session = await fx.session(pat);
    bearer = (await db().createApiToken(pat, `${STAMP} pat`)).token;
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

  test("the editor: a published document waits for review where it is; a draft moves", async () => {
    const live = await doc("published");
    const r = await put(live, { space_id: away });
    assert.ok(r.status < 300, JSON.stringify(r.body));
    assert.equal(await at(live), home, "still in its own space");
    assert.deepEqual(await pending(live), [away], "the move is what waits for review");

    const draft = await doc("draft");
    await put(draft, { space_id: away });
    assert.equal(await at(draft), away);
    assert.deepEqual(await pending(draft), []);
  });

  test("bulk: the published one and the scheduled one are skipped and named; the draft moves", async () => {
    const live = await doc("published");
    const armed = await doc("draft");
    await arm(armed);
    const draft = await doc("draft");
    const r = await bulk({ action: "move", ids: [live, armed, draft], space_id: away });
    assert.equal(r.body.updated, 1);
    assert.deepEqual(r.body.skipped.map((s: any) => [s.id, s.reason]), [
      [live, "needs publish rights in the target space"],
      [armed, "needs publish rights in the target space"],
    ]);
    assert.deepEqual([await at(live), await at(armed), await at(draft)], [home, home, away]);
  });

  test("where they may publish, it moves; Undo is held to the same rule", async () => {
    const live = await doc("published");
    const r = await bulk({ action: "move", ids: [live], space_id: both });
    assert.equal(r.body.updated, 1);
    assert.equal(await at(live), both);
    const back = await bulk({ action: "undo", token: r.body.undo });
    assert.equal(back.body.restored, 1);
    assert.equal(await at(live), home);

    const again = await bulk({ action: "move", ids: [live], space_id: both });
    await db().pool().query("DELETE FROM role_permissions WHERE role_id = $1 AND permission = 'document.publish'", [homeRole]);
    const refused = await bulk({ action: "undo", token: again.body.undo });
    await db().pool().query("INSERT INTO role_permissions (role_id, permission) VALUES ($1, 'document.publish')", [homeRole]);
    assert.equal(refused.body.restored, 0);
    assert.equal(refused.body.skipped[0].reason, "needs publish rights in the target space");
    assert.equal(await at(live), both);
  });

  test("Claude: queued for review like the editor, also for a draft with a publish date", async () => {
    const live = await doc("published");
    const a = await claude({ id: live, space: awaySlug });
    assert.equal(a.pending_review, true, JSON.stringify(a));
    assert.equal(await at(live), home);
    assert.deepEqual(await pending(live), [away]);

    const armed = await doc("draft", away);
    await arm(armed);
    const b = await claude({ id: armed, markdown: "Changed." });
    assert.equal(b.pending_review, true, JSON.stringify(b));
    assert.equal((await db().getDocument(armed))!.content, "Text.");
  });
});
