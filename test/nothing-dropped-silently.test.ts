// What a route does with what it can't do, or didn't say: a new document
// keeps its In short and Applies to, a save that goes to review names what
// it doesn't carry, a link between documents is on the record, and a backup
// or a file that isn't there is a 404 with words.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/nothing-dropped-silently.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.COMPASSDOCS_SECRET_KEY ||= "7c4f0d5e8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5";
const disk = mkdtempSync(join(tmpdir(), "compass-silent-"));
process.env.COMPASSDOCS_UPLOAD_DIR = disk;
process.env.COMPASSDOCS_BACKUP_DIR = disk;

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const docs = () => require("../src/app/api/documents/route") as { POST: any };
const one = () => require("../src/app/api/documents/[id]/route") as { PUT: any };
const relations = () => require("../src/app/api/documents/[id]/relations/route") as { POST: any; DELETE: any };
const file = () => require("../src/app/api/attachments/[id]/route") as { GET: any };
const restore = () => require("../src/app/api/backups/[name]/restore/route") as { POST: any };
const spacesV1 = () => require("../src/app/api/v1/spaces/route") as { GET: any };
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `silent${Date.now()}`;
const fx = fixtures(STAMP);
const s = { admin: "", editor: "" };
const id = { admin: 0, editor: 0 };
let home = 0;
let nested: string | undefined;
let n = 0;

const post = (body: object, who: keyof typeof s = "admin") => call(docs().POST, request("POST", "/api/documents", s[who], { space_id: home, title: `${STAMP} ${++n}`, content: "x", ...body }));
const put = (doc: number, body: object, who: keyof typeof s = "editor") => call(one().PUT, request("PUT", `/api/documents/${doc}`, s[who], body), { id: String(doc) });
const doc = (status: "draft" | "published" = "published") => fx.doc(home, `${STAMP} ${++n}`, status, "Text.");
const rows = async <T = any>(text: string, params: unknown[] = []) => (await db().pool().query(text, params)).rows as T[];
const audited = (doc: number) => rows("SELECT action, details FROM audit_log WHERE target_type = 'document' AND target_id = $1 ORDER BY id", [String(doc)]);

describe("nothing is dropped silently", () => {
  before(async () => {
    nested = await db().getSetting("nested_pages_enabled");
    await db().setSetting("nested_pages_enabled", "1");
    assert.equal(await db().getApprovalMode(), "strict");
    home = await fx.space("home");
    for (const k of ["admin", "editor"] as const) s[k] = await fx.session((id[k] = await fx.user(k, k)));
  });
  after(async () => {
    const p = db().pool();
    await p.query("DELETE FROM change_requests WHERE document_id = ANY($1::int[])", [fx.docIds]);
    await p.query("DELETE FROM notifications WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await p.query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[])", [fx.userIds]);
    await p.query("DELETE FROM api_tokens WHERE user_id = ANY($1::int[])", [fx.userIds]);
    if (nested == null) await p.query("DELETE FROM settings WHERE key = 'nested_pages_enabled'");
    else await db().setSetting("nested_pages_enabled", nested);
    await fx.cleanup();
    await p.end();
    rmSync(disk, { recursive: true, force: true });
  });

  test("a new document keeps its In short and Applies to, as a save of one does", async () => {
    for (const [who, status] of [["admin", "published"], ["editor", "draft"]] as const) {
      const made = await post({ status: "published", summary_points: [" Ask first ", "Write it down"], applies_to: " Everyone in Ops " }, who);
      assert.equal(made.status, 201, made.text);
      fx.docIds.push(made.body.doc.id);
      const now = (await db().getDocument(made.body.doc.id))!;
      assert.deepEqual([now.status, now.summary_points, now.applies_to], [status, ["Ask first", "Write it down"], "Everyone in Ops"]);
      assert.deepEqual([made.body.doc.summary_points, made.body.doc.applies_to], [now.summary_points, now.applies_to]);
      assert.equal((await audited(now.id))[0].details.applies_to, "Everyone in Ops");
    }
    const title = `${STAMP} refused`;
    assert.equal((await post({ title, summary_points: Array(6).fill("one too many") })).status, 400);
    assert.equal((await rows("SELECT 1 FROM documents WHERE title = $1", [title])).length, 0, "refused before anything was made");
  });

  test("a save that goes to review says what it doesn't carry", async () => {
    const live = await doc();
    const parent = await doc();
    const [cat] = await rows("INSERT INTO space_categories (space_id, name) VALUES ($1, 'Runbooks') RETURNING id", [home]);
    await rows("UPDATE documents SET archive_at = now() + interval '9 days' WHERE id = $1", [live]);
    const sent = await put(live, { content: "New", category_id: cat.id, parent_id: parent, cover: true, archive_at: null });
    assert.equal(sent.body.pending, true);
    assert.deepEqual(sent.body.not_changed, ["the category", "the parent page", "the cover", "the schedule"]);
    const now = (await db().getDocument(live))!;
    assert.deepEqual([now.category_id, now.parent_id ?? null, now.cover, now.archive_at !== null], [null, null, false, true]);
    // The editor sends every field with every save: as they are, there is nothing to say.
    const same = await put(live, { content: "Newer", category_id: null, parent_id: null, cover: false });
    assert.deepEqual([same.body.pending, same.body.not_changed], [true, undefined]);
  });

  test("a link made and a link taken away are on the record", async () => {
    const [a, b] = [await doc(), await doc()];
    const at = { id: String(a) };
    const made = await call(relations().POST, request("POST", `/api/documents/${a}/relations`, s.editor, { target_id: b, kind: "procedure_for", direction: "in" }), at);
    assert.equal(made.status, 201, made.text);
    const link = { kind: "procedure_for", target_id: b, target: (await db().getDocument(b))!.title, direction: "in" };
    const drop = async (rid: number) => {
      const req = request("DELETE", `/api/documents/${a}/relations?rid=${rid}`, s.editor);
      return call(relations().DELETE, Object.assign(req, { nextUrl: new URL(req.url) }), at);
    };
    const rid = made.body.relations[0].relation_id;
    assert.equal((await drop(rid)).status, 200);
    assert.equal((await drop(rid)).status, 404, "and a link that isn't there writes nothing");
    assert.deepEqual((await audited(a)).map((r) => [r.action, r.details]), [
      ["document.update", { link_added: link }],
      ["document.update", { link_removed: link }],
    ]);
  });

  test("a file missing from the disk is a 404 with words, and one line in the log", async (t) => {
    const on = await doc();
    const stored = `${"ab".repeat(16)}.txt`;
    const [att] = await rows("INSERT INTO attachments (document_id, filename, stored_name, mime_type, size) VALUES ($1, 'plan.txt', $2, 'text/plain', 4) RETURNING id", [on, stored]);
    const get = (more = "") => call(file().GET, request("GET", `/api/attachments/${att.id}${more}`, s.editor), { id: String(att.id) });
    const warned = t.mock.method(console, "warn", () => {});
    for (const more of ["", "", "?preview=1"]) {
      const r = await get(more);
      assert.equal(r.status, 404);
      assert.match(r.body.error, /missing from the server's storage/);
    }
    assert.equal(warned.mock.calls.filter((c) => String(c.arguments[0]).includes(stored)).length, 1);
    writeFileSync(join(disk, stored), "plan");
    assert.deepEqual([(await get()).status, (await get()).text], [200, "plan"]);
  });

  test("restoring a backup that isn't there is a 404 with words", async () => {
    const name = "compassdocs-20200101-000000.dump";
    const { isValidBackupName } = await import("../src/lib/backup");
    assert.ok(isValidBackupName(name), "a name a backup can have");
    const r = await call(restore().POST, request("POST", `/api/backups/${name}/restore`, s.admin), { name });
    assert.equal(r.status, 404, r.text);
    assert.match(r.body.error, /no longer on this server/);
    assert.equal((await rows("SELECT 1 FROM audit_log WHERE target_label = $1", [name])).length, 0);
  });

  test("the public API says how a space's front page looks", async () => {
    await rows("UPDATE spaces SET front_style = 'halves' WHERE id = $1", [home]);
    const { token } = await db().createApiToken(id.admin, STAMP);
    const res = await spacesV1().GET(new Request("http://app.test/api/v1/spaces", { headers: { authorization: `Bearer ${token}` } }));
    assert.equal((await res.json()).items.find((x: { id: number }) => x.id === home).front_style, "halves");
  });
});
