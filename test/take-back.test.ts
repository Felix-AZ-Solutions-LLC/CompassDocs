// Take it back (1.29.0): an Undo restores exactly what was there, through the
// same routes and rights, and tells nobody. Bulk moves (space, category,
// sub-pages and their order), tags and types per document, unpublishing (no
// subscriber notice, no read-confirmation decision, deadlines untouched), the
// editor's Unpublish, a disabled account and a person taken out of a group
// (their read confirmations as they stood), restoring from the Trash (now
// audited), and the token that carries it all.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/take-back.test.ts

import { call, request, fixtures } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { switchOn } from "./support/assign";
import { fixtureQuery } from "./support/retry";

// Undo tokens are signed with a key from the master key: CI has no key file.
process.env.COMPASSDOCS_SECRET_KEY ||= "7c4f0d5e8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const tokens = () => require("../src/lib/undo-token") as typeof import("../src/lib/undo-token");
const tree = () => require("../src/lib/doc-tree") as typeof import("../src/lib/doc-tree");
const bulkRoute = () => require("../src/app/api/documents/bulk/route") as { POST: any };
const docRoute = () => require("../src/app/api/documents/[id]/route") as { PUT: any; DELETE: any };
const trashRoute = () => require("../src/app/api/trash/[id]/route") as { POST: any };
const userRoute = () => require("../src/app/api/admin/users/[id]/route") as { PATCH: any };
const groupRoute = () => require("../src/app/api/admin/groups/[id]/route") as { PATCH: any };
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `takeback${Date.now()}`;
const fx = fixtures(STAMP);
let admin = 0;
let viewer = 0;
let one = 0;
let two = 0;
let session = "";

const sql = async <T = any>(text: string, params: unknown[] = []) => (await db().pool().query(text, params)).rows as T[];
const bulk = (body: unknown, as = session) => call(bulkRoute().POST, request("POST", "/api/documents/bulk", as, body));
const undo = (token: string, as = session) => bulk({ action: "undo", token }, as);
const put = (id: number, body: unknown) => call(docRoute().PUT, request("PUT", `/api/documents/${id}`, session, body), { id: String(id) });

/** Everything a change to a document can touch, but for updated_at. */
const state = async (ids: number[]) =>
  sql(
    `SELECT id, space_id, category_id, parent_id, position, status, type, tags, author, title, content, archive_at,
            ack_required, ack_version_id, ack_revision_at
       FROM documents WHERE id = ANY($1) ORDER BY id`,
    [ids]
  );
const lastAudit = async (action: string) => (await sql("SELECT target_id, target_label, details FROM audit_log WHERE action = $1 AND actor_id = $2 ORDER BY id DESC LIMIT 1", [action, admin]))[0];
const assignments = (where: string, params: unknown[]) =>
  sql(`SELECT id, document_id, user_id, source, assigned_at::text, cycle_started_at::text, due_at::text, reminded_at::text, reminder_count, removed_at::text, removed_reason FROM policy_assignments WHERE ${where} ORDER BY id`, params);
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  await db().getSetting("__schema_bootstrap__");
  admin = await fx.user("admin", "admin");
  viewer = await fx.user("viewer");
  session = await fx.session(admin);
  one = await fx.space("one", "private");
  two = await fx.space("two", "private");
});
after(async () => {
  await fx.cleanup();
  await db().pool().end();
});

describe("the token", () => {
  test("opens for the same person and the same kind of change, for 15 minutes, unaltered", () => {
    const { sealUndo, openUndo, UNDO_TOKEN_MS } = tokens();
    const now = Date.now();
    const t = sealUndo("documents", 7, { a: 1 }, now)!;
    assert.deepEqual(openUndo(t, "documents", 7, now), { a: 1 });
    assert.equal(openUndo(t, "documents", 8, now), null, "someone else's");
    assert.equal(openUndo(t, "user.disable", 7, now), null, "another kind of change");
    assert.equal(openUndo(t, "documents", 7, now + UNDO_TOKEN_MS + 1), null, "too old");
    const [payload, mac] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ k: "documents", u: 7, x: now + 1000, d: { a: 2 } })).toString("base64url");
    assert.equal(openUndo(`${forged}.${mac}`, "documents", 7, now), null, "altered");
    assert.equal(openUndo(`${payload}.`, "documents", 7, now), null);
    for (const junk of [undefined, null, 5, "", ".", "x"]) assert.equal(openUndo(junk, "documents", 7, now), null);
  });
});

test("a server without its encryption key: the change is made and answered, with no Undo", async () => {
  const { resetMasterKeyForTests } = require("../src/lib/secretbox") as typeof import("../src/lib/secretbox");
  const key = process.env.COMPASSDOCS_SECRET_KEY;
  const id = await fx.user("nokey", "viewer");
  const doc = await fx.doc(one, `${STAMP} no key`, "draft", "Text.");
  process.env.COMPASSDOCS_SECRET_KEY = "not a key";
  resetMasterKeyForTests();
  try {
    assert.equal(tokens().sealUndo("documents", admin, {}), undefined);
    assert.equal(tokens().openUndo("eyJ9.eyJ9", "documents", admin), null);
    const off = await call(userRoute().PATCH, request("PATCH", `/api/admin/users/${id}`, session, { status: "disabled" }), { id: String(id) });
    assert.equal(off.status, 200);
    assert.equal(off.body.user.status, "disabled");
    assert.equal(off.body.undo, undefined);
    const moved = await bulk({ action: "move", ids: [doc], space_id: two });
    assert.deepEqual([moved.status, moved.body.updated, moved.body.undo], [200, 1, undefined]);
  } finally {
    process.env.COMPASSDOCS_SECRET_KEY = key;
    resetMasterKeyForTests();
  }
});

describe("bulk changes to documents", () => {
  test("a move: each document's own space, category, byline and place, sub-pages and their order included", async () => {
    const cat = await db().createSpaceCategory(one, "Runbooks");
    const parent = await fx.doc(one, `${STAMP} parent`, "published", "P", { author: "Ana" });
    const kids = [await fx.doc(one, `${STAMP} b`, "published", "1", { author: "Ben" }), await fx.doc(one, `${STAMP} a`, "published", "2", { author: "Cy" })];
    const other = await fx.doc(one, `${STAMP} other`, "draft", "O", { author: "Dee" });
    for (const k of kids) assert.equal(await tree().setParent(k, parent), undefined);
    await db().updateDocument(other, { category_id: cat.id, author: "Dee" });
    const all = [parent, ...kids, other];
    const was = await state(all);
    assert.deepEqual(was.map((d) => d.position).slice(1, 3), [1, 2]);

    // The parent and one of its sub-pages go; the other sub-page is detached.
    const moved = await bulk({ action: "move", ids: [parent, kids[1], other], space_id: two });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.updated, 3);
    const gone = await state(all);
    assert.ok(gone.every((d) => d.parent_id === null));

    const back = await undo(moved.body.undo);
    assert.equal(back.status, 200, back.text);
    assert.deepEqual([back.body.restored, back.body.skipped, back.body.at_top], [3, [], 0]);
    assert.deepEqual(await state(all), was);
    const row = await lastAudit("document.change_undone");
    assert.deepEqual([row.details.change, row.details.restored, row.details.skipped], ["move", 3, 0]);

    // The token is spent: every document has changed since.
    const again = await undo(moved.body.undo);
    assert.deepEqual([again.body.restored, again.body.skipped.length], [0, 3]);
    assert.deepEqual(await state(all), was);
  });

  test("tags and type: each document's own values, not one blanket value", async () => {
    const a = await fx.doc(one, `${STAMP} t1`, "published", "A", { author: "Ana" });
    const b = await fx.doc(one, `${STAMP} t2`, "draft", "B", { author: "Ben" });
    await db().updateDocument(a, { tags: ["hr", "Policy"], type: "sop", author: "Ana" });
    const was = await state([a, b]);
    const removed = await bulk({ action: "remove_tag", ids: [a, b], tag: "policy" });
    assert.equal(removed.body.updated, 1);
    assert.equal(removed.body.skipped[0].reason, "not tagged");
    assert.equal((await undo(removed.body.undo)).body.restored, 1);
    assert.deepEqual(await state([a, b]), was, "the tag is back in its own spelling and place");
    const typed = await bulk({ action: "type", ids: [a, b], type: "policy" });
    assert.equal((await undo(typed.body.undo)).body.restored, 2);
    assert.deepEqual(await state([a, b]), was);
  });

  test("a document someone changed since stays as it is, and is named", async () => {
    const a = await fx.doc(one, `${STAMP} c1`, "published", "A");
    const b = await fx.doc(one, `${STAMP} c2`, "published", "B");
    const tagged = await bulk({ action: "add_tag", ids: [a, b], tag: "new" });
    await rest(5);
    await db().updateDocument(b, { summary: "Someone else's edit", author: "Eve" });
    const back = await undo(tagged.body.undo);
    assert.equal(back.body.restored, 1);
    assert.deepEqual(back.body.skipped, [{ id: b, title: `${STAMP} c2`, reason: "changed since" }]);
    assert.equal((await state([b]))[0].tags, "new");
  });

  test("the same rights as the change: another person's token, and rights lost since, are refused", async () => {
    const editor = await fx.user("editor");
    await fx.grant("editor role", editor, ["space.author", "space.member", "document.update", "document.publish"], one);
    const es = await fx.session(editor);
    const a = await fx.doc(one, `${STAMP} r1`, "draft", "A");
    const tagged = await bulk({ action: "add_tag", ids: [a], tag: "x" }, es);
    assert.equal(tagged.body.updated, 1, tagged.text);
    const foreign = await undo(tagged.body.undo);
    assert.equal(foreign.status, 409, "the token belongs to the person who made the change");
    await sql("DELETE FROM role_assignments WHERE user_id = $1 AND space_id = $2", [editor, one]);
    const late = await undo(tagged.body.undo, es);
    assert.ok(late.status === 403 || late.body.restored === 0, late.text);
    assert.equal((await state([a]))[0].tags, "x");
  });

  test("unpublish: live again without a notice, a decision or a moved deadline; a publish offers no Undo", async () => {
    const reader = await fx.user("reader");
    await fx.groupFor(one, "readers", [reader, viewer]);
    await db().pool().query("INSERT INTO space_subscriptions (space_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [one, viewer]);
    const p = await fx.doc(one, `${STAMP} pol`, "published", "The policy text.", { author: "Ana" });
    await switchOn(p);
    const v1 = (await db().listVersions(p))[0].id;
    await db().recordAcknowledgement(p, reader, "", v1);
    // An editorial fix kept the confirmations: publishing it again by hand
    // would take that decision a second time, and re-ask.
    await db().updateDocument(p, { content: "The policy text!", ackPolicy: "keep", ackReason: "Only a punctuation fix.", author: "Ana" });
    // A deadline that has run out: a republish would date it afresh.
    await fixtureQuery("UPDATE policy_assignments SET due_at = now() - interval '2 days' WHERE document_id = $1", [p]);
    const was = await state([p]);
    const owed = await assignments("document_id = $1", [p]);
    const decisions = (await db().listAckDecisions(p)).length;
    const inbox = async () => (await sql("SELECT id FROM notifications WHERE user_id = $1", [viewer])).length;
    const outbox = async () => (await sql("SELECT id FROM ack_outbox WHERE document_id = $1", [p])).length;
    const noticesBefore = await inbox();
    const queuedBefore = await outbox();

    const down = await bulk({ action: "status", status: "draft", ids: [p] });
    assert.equal((await state([p]))[0].status, "draft");
    const back = await undo(down.body.undo);
    assert.equal(back.body.restored, 1, back.text);
    assert.deepEqual(await state([p]), was);
    assert.deepEqual(await assignments("document_id = $1", [p]), owed);
    assert.equal((await db().listAckDecisions(p)).length, decisions);
    assert.ok(await db().getCurrentAck(p, reader), "the confirmation still counts");
    await rest(300);
    assert.equal(await inbox(), noticesBefore, "subscribers were not told");
    assert.equal(await outbox(), queuedBefore, "nobody was asked again");

    const draft = await fx.doc(one, `${STAMP} d`, "draft", "D");
    const up = await bulk({ action: "status", status: "published", ids: [draft] });
    assert.equal(up.body.updated, 1);
    assert.equal(up.body.undo, undefined, "its notices have gone out");
  });
});

describe("the editor's Unpublish", () => {
  test("offers Undo when unpublishing is all the save did, and puts the scheduled date back too", async () => {
    const id = await fx.doc(one, `${STAMP} e1`, "published", "Text", { author: "Ana" });
    await sql("UPDATE documents SET archive_at = now() + interval '30 days' WHERE id = $1", [id]);
    const was = await state([id]);
    const saved = await put(id, { title: `${STAMP} e1`, content: "Text", status: "draft", publish_at: null, archive_at: null });
    assert.equal(saved.status, 200);
    assert.equal((await state([id]))[0].archive_at, null);
    assert.equal(typeof saved.body.undo, "string");
    assert.equal((await undo(saved.body.undo)).body.restored, 1);
    assert.deepEqual(await state([id]), was);
    const row = await lastAudit("document.change_undone");
    assert.equal(Number(row.target_id), id);
  });

  test("a whole editor save, nested page included, counts as only an unpublish", async () => {
    const parent = await fx.doc(one, `${STAMP} e0`, "published", "Parent");
    const id = await fx.doc(one, `${STAMP} e3`, "published", "Text", { author: "Ana" });
    await db().updateDocument(id, { tags: ["hr", "it"], summary: "Sum", author: "Ana" });
    assert.equal(await tree().setParent(id, parent), undefined);
    const was = await state([id]);
    const full = { space_id: one, category_id: null, title: `${STAMP} e3`, type: "knowledge", summary: "Sum", tags: ["hr", "it"], content: "Text", parent_id: parent, publish_at: null, archive_at: null };
    const saved = await put(id, { ...full, status: "draft", versionNote: "Edited via editor" });
    assert.equal(typeof saved.body.undo, "string", saved.text);
    assert.equal((await undo(saved.body.undo)).body.restored, 1);
    assert.deepEqual(await state([id]), was);
  });

  test("offers none when the save changed anything else, or was not an unpublish", async () => {
    const id = await fx.doc(one, `${STAMP} e2`, "published", "Text");
    assert.equal((await put(id, { summary: "New" })).body.undo, undefined);
    assert.equal((await put(id, { content: "Other text", status: "draft" })).body.undo, undefined);
  });
});

test("restoring from the Trash is audited, and a delete says whether this person may restore", async () => {
  const id = await fx.doc(one, `${STAMP} trash`, "draft", "T");
  const gone = await call(docRoute().DELETE, request("DELETE", `/api/documents/${id}`, session), { id: String(id) });
  assert.deepEqual(gone.body, { ok: true, restorable: true });
  const back = await call(trashRoute().POST, request("POST", `/api/trash/${id}`, session), { id: String(id) });
  assert.equal(back.status, 200);
  const row = await lastAudit("document.restore");
  assert.deepEqual([Number(row.target_id), row.target_label], [id, `${STAMP} trash`]);
});

describe("people", () => {
  let policy = 0;
  let group = 0;
  let sure = 0;
  let owing = 0;
  before(async () => {
    sure = await fx.user("sure");
    owing = await fx.user("owing");
    group = await fx.groupFor(two, "team", [sure, owing]);
    policy = await fx.doc(two, `${STAMP} team policy`, "published", "Read me.");
    await switchOn(policy);
    await db().recordAcknowledgement(policy, sure, "", (await db().listVersions(policy))[0].id);
    await fixtureQuery("UPDATE policy_assignments SET due_at = now() + interval '3 days', reminded_at = now(), reminder_count = 2 WHERE document_id = $1", [policy]);
  });
  const patchUser = (id: number, body: unknown) => call(userRoute().PATCH, request("PATCH", `/api/admin/users/${id}`, session, body), { id: String(id) });
  const patchGroup = (body: unknown) => call(groupRoute().PATCH, request("PATCH", `/api/admin/groups/${group}`, session, body), { id: String(group) });

  test("undoing Disable keeps their confirmations and deadlines; it asks nobody again", async () => {
    for (const id of [sure, owing]) {
      const was = await assignments("user_id = $1", [id]);
      assert.ok(was.length > 0);
      const off = await patchUser(id, { status: "disabled" });
      assert.equal(off.status, 200);
      assert.ok((await assignments("user_id = $1", [id])).every((r) => r.removed_at), "disabling closed what they owed");
      const back = await patchUser(id, { undo: off.body.undo });
      assert.equal(back.status, 200, back.text);
      assert.equal(back.body.user.status, "active");
      assert.deepEqual(await assignments("user_id = $1", [id]), was);
      const row = await lastAudit("user.enable");
      assert.deepEqual([Number(row.target_id), row.details.undo, row.details.policies_reopened], [id, true, was.length]);
      assert.equal((await patchUser(id, { undo: off.body.undo })).status, 409, "already active");
    }
    assert.ok(await db().getCurrentAck(policy, sure), "the confirmation still counts");
  });

  test("a token for one account does not open another, and enabling offers none", async () => {
    const off = await patchUser(sure, { status: "disabled" });
    assert.equal((await patchUser(owing, { undo: off.body.undo })).status, 409);
    assert.equal((await patchUser(sure, { undo: off.body.undo })).status, 200);
    assert.equal((await patchUser(sure, { status: "active" })).body.undo, undefined);
  });

  test("undoing Remove from group: a member again with the same deadlines", async () => {
    for (const id of [sure, owing]) {
      const was = await assignments("user_id = $1", [id]);
      const out = await patchGroup({ removeUserId: id });
      assert.ok(!out.body.members.some((m: { id: number }) => m.id === id));
      assert.ok((await assignments("user_id = $1 AND document_id = $2", [id, policy])).every((r) => r.removed_at), "leaving closed the row");
      const back = await patchGroup({ undo: out.body.undo });
      assert.equal(back.status, 200, back.text);
      assert.ok(back.body.members.some((m: { id: number }) => m.id === id));
      assert.deepEqual(await assignments("user_id = $1", [id]), was);
      const row = await lastAudit("group.member_add");
      assert.equal(row.details.undo, true);
    }
    assert.equal((await patchGroup({ removeUserId: viewer })).body.undo, undefined, "was not a member: nothing to undo");
  });
});

test("dismissing an announcement: Undo puts it back for this person only", async () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const route = require("../src/app/api/announcements/[id]/dismiss/route") as { POST: any; DELETE: any };
  const [{ id }] = await sql("INSERT INTO announcements (title, body, level, created_by, author_name) VALUES ($1, 'x', 'info', $2, 'T') RETURNING id", [`${STAMP} news`, admin]);
  try {
    const mine = async (u: number) => (await sql("SELECT 1 FROM announcement_dismissals WHERE announcement_id = $1 AND user_id = $2", [id, u])).length;
    await db().dismissAnnouncement(id, viewer);
    const url = `/api/announcements/${id}/dismiss`;
    await call(route.POST, request("POST", url, session), { id: String(id) });
    assert.equal(await mine(admin), 1);
    assert.equal((await call(route.DELETE, request("DELETE", url, session), { id: String(id) })).status, 200);
    assert.deepEqual([await mine(admin), await mine(viewer)], [0, 1]);
  } finally {
    await sql("DELETE FROM announcements WHERE id = $1", [id]);
  }
});

test("a related document's link says which side this one is on, so Undo links it the same way", async () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const rel = require("../src/lib/relations") as typeof import("../src/lib/relations");
  const a = await fx.doc(one, `${STAMP} rel a`, "published", "A");
  const b = await fx.doc(one, `${STAMP} rel b`, "published", "B");
  await rel.addRelation(a, b, "supersedes", admin);
  const seen = async (id: number) => (await rel.relationsFor(id, "all" as import("../src/lib/access").SpaceScope, true)).map((r) => [r.label, r.direction]);
  assert.deepEqual(await seen(a), [["Supersedes", "out"]]);
  assert.deepEqual(await seen(b), [["Superseded by", "in"]]);
});
