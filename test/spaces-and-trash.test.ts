// Spaces and Trash (1.29.5): pages put in order by hand, bulk changes with
// Undo, the Trash each person sees, files that go with a purged document, the
// draft titles the lookup kept to itself, and a space's front page.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/spaces-and-trash.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { frontStyle } from "../src/lib/space-front-shared";

// Undo tokens are signed with a key from the master key: CI has no key file.
process.env.COMPASSDOCS_SECRET_KEY ||= "5b1e0c9d8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c";
const UPLOADS = mkdtempSync(path.join(tmpdir(), "cd-spaces-"));
process.env.COMPASSDOCS_UPLOAD_DIR = UPLOADS;

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const tree = () => require("../src/lib/doc-tree") as typeof import("../src/lib/doc-tree");
const uploads = () => require("../src/lib/uploads") as typeof import("../src/lib/uploads");
const purged = () => require("../src/lib/purged-files") as typeof import("../src/lib/purged-files");
const store = () => require("../src/lib/file-store") as typeof import("../src/lib/file-store");
const front = () => require("../src/lib/space-front") as typeof import("../src/lib/space-front");
const trash = () => require("../src/lib/trash") as typeof import("../src/lib/trash");
const moveRoute = () => require("../src/app/api/documents/[id]/move/route") as { POST: any };
const bulkRoute = () => require("../src/app/api/documents/bulk/route") as { POST: any };
const docRoute = () => require("../src/app/api/documents/[id]/route") as { DELETE: any };
const lookup = () => require("../src/app/api/documents/lookup/route") as { GET: any };
const trashRoute = () => require("../src/app/api/trash/route") as { GET: any; POST: any };
const trashedRoute = () => require("../src/app/api/trash/[id]/route") as { GET: any; POST: any; DELETE: any };
const attachmentRoute = () => require("../src/app/api/attachments/[id]/route") as { GET: any };
const spaceRoute = () => require("../src/app/api/admin/spaces/[id]/route") as { PATCH: any };
const frontRoute = () => require("../src/app/api/spaces/[id]/front/route") as { GET: any; POST: any };
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `spaces${Date.now()}`;
const fx = fixtures(STAMP);
let home = 0; // the publisher publishes here, the author only writes
let secret = 0; // private: the outsider's
const who = { admin: 0, publisher: 0, author: 0, reader: 0, outsider: 0, blind: 0 };
type Who = keyof typeof who;
const s = {} as Record<Who, string>;
let n = 0;
const page = (status: "draft" | "published" = "published", space = home, title = `page ${++n}`) => fx.doc(space, `${STAMP} ${title}`, status, "Text.");
const sql = async (text: string, params: unknown[] = []) => (await db().pool().query(text, params)).rows as any[];
const doc = async (id: number) => (await sql("SELECT * FROM documents WHERE id = $1", [id]))[0];
const move = (id: number, as: Who, body: unknown) => call(moveRoute().POST, request("POST", `/api/documents/${id}/move`, s[as], body), { id: String(id) });
const bulk = (as: Who, body: unknown) => call(bulkRoute().POST, request("POST", "/api/documents/bulk", s[as], body));
const trashOne = (id: number, as: Who) => call(docRoute().DELETE, request("DELETE", `/api/documents/${id}`, s[as]), { id: String(id) });
const manage = (as: Who, body: unknown, space = home) => call(frontRoute().POST, request("POST", `/api/spaces/${space}/front`, s[as], body), { id: String(space) });
const logged = (action: string, id: number | string) => sql("SELECT actor_id, actor_name, target_label, details FROM audit_log WHERE action = $1 AND target_id = $2 ORDER BY id", [action, String(id)]);
const user = async (as: Who) => ({ id: who[as], role: as === "admin" ? "admin" : "viewer", name: as, username: as }) as any;

describe("spaces and trash", () => {
  let nested: string | null | undefined;
  let mode: string | null | undefined;
  before(async () => {
    nested = await db().getSetting("nested_pages_enabled");
    mode = await db().getSetting("approval_mode");
    await db().setSetting("nested_pages_enabled", "1");
    await db().setSetting("approval_mode", "strict");
    home = await fx.space("home");
    secret = await fx.space("secret", "private");
    who.admin = await fx.user("admin", "admin");
    for (const k of ["publisher", "author", "reader", "outsider", "blind"] as const) who[k] = await fx.user(k);
    const write = ["space.author", "document.read_draft", "document.create", "document.update", "document.move", "document.lookup", "document.delete_draft", "document.restore", "document.review_manage"];
    await fx.grant("Publisher", who.publisher, [...write, "document.publish", "document.delete_published"], home);
    await fx.grant("Author", who.author, write, home);
    // Writes in the space and looks documents up, without the right to read drafts.
    await fx.grant("Blind", who.blind, write.filter((p) => p !== "document.read_draft"), home);
    await fx.groupFor(secret, "secret", [who.outsider]);
    await fx.grant("Outsider", who.outsider, write, secret);
    for (const k of Object.keys(who) as Who[]) s[k] = await fx.session(who[k]);
  });
  after(async () => {
    const p = db().pool();
    for (const [k, v] of [["nested_pages_enabled", nested], ["approval_mode", mode]] as const) {
      if (v == null) await p.query("DELETE FROM settings WHERE key = $1", [k]);
      else await db().setSetting(k, v);
    }
    await p.query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[]) OR target_label LIKE $2", [fx.userIds, `${STAMP}%`]);
    await p.query("DELETE FROM directory_people WHERE name LIKE $1", [`${STAMP}%`]);
    await fx.cleanup();
    await p.end();
    rmSync(UPLOADS, { recursive: true, force: true });
  });

  describe("pages in the order somebody gives them", () => {
    let top = 0;
    const kids: Record<string, number> = {};
    const order = async (parent: number | null, space = home) =>
      (await sql(`SELECT d.id FROM documents d WHERE d.space_id = $1 AND d.parent_id IS NOT DISTINCT FROM $2 AND d.deleted_at IS NULL ORDER BY ${tree().SIBLING_ORDER}`, [space, parent])).map((r) => r.id);
    before(async () => {
      top = await page("published", home, "top");
      for (const t of ["b", "a", "c", "d"]) {
        kids[t] = await page("published", home, `kid ${t}`);
        await sql("UPDATE documents SET parent_id = $2 WHERE id = $1", [kids[t], top]);
      }
    });

    test("pages nobody has placed read by title, and the first move places them all", async () => {
      const { a, b, c, d } = kids;
      assert.deepEqual(await order(top), [a, b, c, d]);
      const r = await move(d, "author", { parent_id: top, before: b });
      assert.equal(r.status, 200, r.text);
      assert.equal(r.body.moved, true);
      assert.deepEqual(await order(top), [a, d, b, c]);
      // A page made since waits at the end, whatever its title.
      const late = await page("published", home, "aaa late");
      await sql("UPDATE documents SET parent_id = $2 WHERE id = $1", [late, top]);
      assert.equal((await order(top)).at(-1), late);
      await sql("DELETE FROM documents WHERE id = $1", [late]);

      const undone = await move(d, "author", { undo: r.body.undo });
      assert.equal(undone.status, 200, undone.text);
      assert.deepEqual(await order(top), [a, b, c, d]);
      assert.ok((await sql("SELECT position FROM documents WHERE parent_id = $1", [top])).every((x) => x.position === 0), "not placed again");
      assert.equal((await logged("document.reorder", d)).length, 1);
      assert.equal((await logged("document.change_undone", d)).length, 1);
    });

    test("where it already is changes nothing; next to itself or a page that isn't there is refused", async () => {
      const { a, b } = kids;
      assert.deepEqual((await move(a, "author", { parent_id: top, before: b })).body, { ok: true, moved: false });
      assert.equal((await move(a, "author", { parent_id: top, before: a })).status, 409);
      assert.equal((await move(a, "author", { parent_id: top, after: top })).status, 409, "not one of that page's");
      assert.equal((await move(a, "author", { parent_id: "x" })).status, 400);
      assert.equal((await move(a, "author", { parent_id: top, before: b, after: b })).status, 400);
    });

    test("under another page, with its own sub-pages, no deeper than three and never under itself", async () => {
      const { a, b, c } = kids;
      const under = await move(c, "author", { parent_id: a });
      assert.equal(under.status, 200, under.text);
      assert.deepEqual(await order(a), [c]);
      assert.match((await move(b, "author", { parent_id: c })).body.error, /3 levels/);
      assert.match((await move(top, "author", { parent_id: a })).body.error, /own sub-page/);
      // Somebody moved another page of the level meanwhile: c still returns to its place.
      const { d } = kids;
      await move(d, "publisher", { parent_id: top, before: a });
      assert.equal((await move(c, "author", { undo: under.body.undo })).status, 200);
      assert.deepEqual(await order(top), [d, a, b, c]);
    });

    test("two people at once each get what they asked for, and the numbers stay whole", async () => {
      const { a, b, c, d } = kids;
      const all = await Promise.all([
        move(a, "author", { parent_id: top, after: c }),
        move(d, "publisher", { parent_id: top, before: b }),
        move(c, "publisher", { parent_id: null }),
        move(b, "author", { parent_id: a }),
      ]);
      assert.ok(all.every((r) => r.status === 200 || r.status === 409), JSON.stringify(all.map((r) => r.body)));
      const left = await sql("SELECT id, parent_id, position FROM documents WHERE id = ANY($1::int[])", [[a, b, c, d]]);
      assert.equal(left.length, 4);
      for (const parent of new Set(left.map((x) => x.parent_id))) {
        const at = (await sql("SELECT position FROM documents WHERE space_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND position > 0", [home, parent])).map((x) => x.position);
        assert.equal(new Set(at).size, at.length, "no two pages in one place");
      }
    });

    test("two moves that would make a circle: one of them is refused", async () => {
      const x = await page();
      const y = await page();
      const both = await Promise.all([move(x, "author", { parent_id: y }), move(y, "publisher", { parent_id: x })]);
      assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
      assert.equal((await sql("SELECT 1 FROM documents WHERE id = ANY($1::int[]) AND parent_id IS NULL", [[x, y]])).length, 1);
    });

    test("only for someone who writes in that space, next to pages they can see, in the same space", async () => {
      const one = await page();
      const two = await page();
      const draft = await page("draft");
      const theirs = await page("published", secret);
      assert.equal((await move(one, "reader", { parent_id: null, before: two })).status, 403);
      assert.equal((await move(one, "outsider", { parent_id: null, before: two })).status, 403);
      assert.equal((await move(theirs, "author", { parent_id: null })).status, 404);
      const across = await move(one, "author", { parent_id: theirs });
      const missing = await move(one, "author", { parent_id: 2_000_000_000 });
      const hidden = await move(one, "blind", { parent_id: draft });
      assert.deepEqual([across.status, missing.status, hidden.status], [409, 409, 409]);
      assert.equal(across.text, missing.text, "a page they can't see answers like one that isn't there");
      assert.equal(hidden.text, missing.text);
      assert.equal((await move(draft, "blind", { parent_id: null })).status, 404);
      // Somebody else's Undo is no Undo.
      const r = await move(one, "author", { parent_id: two });
      assert.equal((await move(one, "publisher", { undo: r.body.undo })).status, 409);
      assert.equal((await doc(one)).parent_id, two);
    });
  });

  describe("bulk changes", () => {
    test("Trash: each by its own right, one row in the log each, and Undo brings back what this person may restore", async () => {
      const live = await page();
      const draft = await page("draft");
      const r = await bulk("author", { action: "trash", ids: [live, draft] });
      assert.equal(r.body.updated, 1, r.text);
      assert.deepEqual(r.body.skipped.map((x: any) => [x.id, x.reason]), [[live, "needs the right to delete it"]]);
      const gone = await doc(draft);
      assert.ok(gone.deleted_at);
      assert.equal(gone.deleted_by, who.author);
      assert.equal(gone.deleted_by_name, `author ${STAMP}`);
      assert.equal((await logged("document.delete", draft)).length, 1);
      const back = await bulk("author", { action: "undo", token: r.body.undo });
      assert.equal(back.body.restored, 1, back.text);
      const again = await doc(draft);
      assert.deepEqual([again.deleted_at, again.deleted_by, again.deleted_by_name], [null, null, ""]);
      assert.equal((await logged("document.restore", draft)).length, 1);
      assert.equal((await bulk("publisher", { action: "trash", ids: [live] })).body.updated, 1);
      assert.equal((await bulk("reader", { action: "trash", ids: [draft] })).status, 403);
    });

    test("category: of the documents' own space, and back", async () => {
      const cat = (await sql("INSERT INTO space_categories (space_id, name) VALUES ($1, $2) RETURNING id", [home, `${STAMP} cat`]))[0].id;
      const far = (await sql("INSERT INTO space_categories (space_id, name) VALUES ($1, $2) RETURNING id", [secret, `${STAMP} far`]))[0].id;
      const a = await page();
      const elsewhere = await page("published", secret);
      assert.equal((await bulk("publisher", { action: "category", ids: [a], category_id: far })).status, 400, "a category they can't see");
      assert.equal((await bulk("publisher", { action: "category", ids: [a], category_id: "1" })).status, 400);
      const r = await bulk("admin", { action: "category", ids: [a, elsewhere], category_id: cat });
      assert.equal(r.body.updated, 1);
      assert.equal(r.body.skipped[0].reason, "in another space");
      assert.equal((await doc(a)).category_id, cat);
      assert.equal((await bulk("admin", { action: "undo", token: r.body.undo })).body.restored, 1);
      assert.equal((await doc(a)).category_id, null);
      // Live text belongs to whoever publishes: the category of a published document does too.
      assert.equal((await bulk("author", { action: "category", ids: [a], category_id: cat })).body.updated, 0);
    });

    test("review schedule: set, taken off and put back to the day it was", async () => {
      const a = await page();
      const b = await page();
      await sql("UPDATE documents SET review_interval_days = 365, review_due_at = '2027-03-04T05:06:07Z', review_reminded_at = '2026-01-01T00:00:00Z' WHERE id = $1", [a]);
      const updated = (await doc(a)).updated_at;
      const r = await bulk("author", { action: "review", ids: [a, b], interval_days: 90 });
      assert.equal(r.body.updated, 2, r.text);
      assert.equal((await doc(a)).review_interval_days, 90);
      assert.equal((await bulk("author", { action: "undo", token: r.body.undo })).body.restored, 2);
      const was = await doc(a);
      assert.equal(was.review_interval_days, 365);
      assert.equal(new Date(was.review_due_at).toISOString(), "2027-03-04T05:06:07.000Z");
      assert.equal(new Date(was.review_reminded_at).toISOString(), "2026-01-01T00:00:00.000Z");
      assert.deepEqual(was.updated_at, updated, "its text wasn't touched");
      assert.equal((await doc(b)).review_due_at, null);
      assert.equal((await bulk("author", { action: "review", ids: [a], interval_days: 7 })).status, 400);

      const off = await bulk("author", { action: "review", ids: [a], interval_days: null });
      await sql("UPDATE documents SET review_interval_days = 30, review_due_at = now() WHERE id = $1", [a]);
      const late = await bulk("author", { action: "undo", token: off.body.undo });
      assert.equal(late.body.restored, 0, "somebody set another since");
      assert.equal((await doc(a)).review_interval_days, 30);
    });
  });

  test("the lookup leaves out the drafts of a space where the person may not read them", async () => {
    const draft = await page("draft", home, "lookupword draft");
    const live = await page("published", home, "lookupword live");
    const find = async (as: Who, extra = "") => (await call(lookup().GET, request("GET", `/api/documents/lookup?q=lookupword&limit=50${extra}`, s[as]))).body.docs.map((d: any) => d.id).sort();
    assert.deepEqual(await find("author"), [draft, live].sort());
    assert.deepEqual(await find("blind"), [live]);
    assert.deepEqual(await find("blind", `&include=${draft}`), [live], "nor by its id");
  });

  describe("the Trash", () => {
    let mine = 0;
    let published = 0;
    let theirs = 0;
    before(async () => {
      mine = await page("draft", home, "bin draft");
      published = await page("published", home, "bin live");
      theirs = await page("published", secret, "bin theirs");
      assert.equal((await trashOne(mine, "author")).status, 200);
      assert.equal((await trashOne(published, "publisher")).status, 200);
      await db().deleteDocument(theirs);
    });
    const listed = async (as: Who) => (await db().listTrashedDocuments({ ...(await trash().trashSeenBy(await user(as))), q: `${STAMP} bin` })).rows;

    test("lists what this person can see, and says who deleted it", async () => {
      assert.deepEqual((await listed("author")).map((d) => [d.id, d.deleted_by]).sort(), [[mine, `author ${STAMP}`], [published, `publisher ${STAMP}`]].sort());
      assert.deepEqual((await listed("blind")).map((d) => d.id), [published], "not a draft's title");
      assert.deepEqual((await listed("outsider")).map((d) => [d.id, d.deleted_by]), [[theirs, ""], [published, `publisher ${STAMP}`]], "their own space, and what is published in the open one");
      const all = await call(trashRoute().GET, request("GET", `/api/trash?q=${STAMP}+bin`, s.author));
      assert.deepEqual(all.body.docs.map((d: any) => [d.id, d.restorable]).sort(), [[mine, true], [published, true]].sort());
      assert.equal(all.text.includes(STAMP), false, "ids only");
      assert.equal((await call(trashRoute().GET, request("GET", "/api/trash", s.reader))).status, 403);
    });

    test("a preview is for whoever may read a draft there", async () => {
      const see = (id: number, as: Who) => call(trashedRoute().GET, request("GET", `/api/trash/${id}`, s[as]), { id: String(id) });
      assert.equal((await see(published, "author")).body.doc.content, "Text.");
      assert.equal((await see(published, "blind")).status, 404);
      assert.equal((await see(theirs, "author")).status, 404);
      assert.equal((await see(published, "reader")).status, 403);
      assert.equal((await see(await page(), "author")).status, 404, "a document that isn't in the Trash");
      const file = await attach(published, "in.txt");
      const get = async (as: Who) => (await call(attachmentRoute().GET, request("GET", `/api/attachments/${file.id}`, s[as]), { id: String(file.id) })).status;
      assert.deepEqual([await get("author"), await get("blind"), await get("reader")], [200, 404, 404], "its pictures go with the preview");
    });

    test("restores several, each in its space, and permanent deletion is for admins and in the log", async () => {
      const act = (as: Who, body: unknown) => call(trashRoute().POST, request("POST", "/api/trash", s[as], body));
      assert.deepEqual((await act("author", { action: "restore", ids: [mine, published, theirs] })).body, { done: 2, skipped: 1 });
      assert.equal((await doc(mine)).deleted_at, null);
      assert.ok((await doc(theirs)).deleted_at);
      assert.equal((await logged("document.restore", published)).length, 1);
      assert.equal((await act("author", { action: "purge", ids: [theirs] })).status, 403);
      assert.equal((await act("author", { action: "restore", ids: [] })).status, 400);
      assert.equal((await act("author", { action: "restore", ids: ["1"] })).status, 400);
      assert.equal((await act("author", { action: "restore", ids: Array.from({ length: 201 }, (_, i) => i + 1) })).status, 400);

      await trashOne(mine, "author");
      await trashOne(published, "publisher");
      assert.deepEqual((await act("admin", { action: "purge", ids: [mine, theirs] })).body, { done: 2, skipped: 0 });
      const one = await call(trashedRoute().DELETE, request("DELETE", `/api/trash/${published}`, s.admin), { id: String(published) });
      assert.equal(one.status, 200);
      for (const id of [mine, theirs, published]) {
        assert.equal(await doc(id), undefined);
        const [row, ...more] = await logged("document.purge", id);
        assert.equal(more.length, 0);
        assert.equal(row.actor_id, who.admin);
        assert.ok(row.target_label.startsWith(STAMP));
      }
      assert.match(JSON.stringify((await logged("document.purge", mine))[0].details), new RegExp(`author ${STAMP}`));
    });

    test("the automatic purge is in the log too, as nobody's", async () => {
      const old = await page("published", home, "bin old");
      await db().deleteDocument(old, { id: who.author, name: "Author" });
      await sql("UPDATE documents SET deleted_at = now() - interval '400 days' WHERE id = $1", [old]);
      assert.ok((await db().purgeExpiredTrash(365)) >= 1);
      const [row] = await logged("document.purge", old);
      assert.equal(row.actor_id, null);
      assert.match(JSON.stringify(row.details), /automatic/);
    });
  });

  async function attach(id: number, name: string): Promise<{ id: number; stored: string }> {
    const stored = await uploads().saveUpload(Buffer.from(name), ".txt");
    const a = await db().createAttachment({ document_id: id, filename: name, stored_name: stored, mime_type: "text/plain", size: name.length, created_by: who.admin });
    return { id: a.id, stored };
  }

  describe("a purged document's files", () => {
    const there = (stored: string) => existsSync(path.join(UPLOADS, stored));
    const waiting = async (stored: string) => (await sql("SELECT tries, last_error FROM purged_files WHERE stored_name = $1", [stored]))[0];

    test("go with it, with the ones a replacement kept and those of its draft branch, and nothing else does", async () => {
      const id = await page();
      const other = await page();
      const now = await attach(id, "now.txt");
      const kept = await uploads().saveUpload(Buffer.from("before"), ".txt");
      await sql("INSERT INTO attachment_versions (attachment_id, version_id, filename, stored_name, mime_type, size) VALUES ($1, 1, 'before.txt', $2, 'text/plain', 6)", [now.id, kept]);
      const branch = (await db().createDocument({ space_id: home, title: `${STAMP} branch`, type: "knowledge", status: "draft", content: "x", summary: "", tags: [], author: "t", branch_of: id })).id;
      const branched = await attach(branch, "branch.txt");
      const others = await attach(other, "other.txt");
      // Another row names one of them: it stays.
      const shared = await attach(id, "shared.txt");
      await sql("INSERT INTO attachment_versions (attachment_id, version_id, filename, stored_name, mime_type) VALUES ($1, 1, 'shared.txt', $2, 'text/plain')", [others.id, shared.stored]);

      await db().deleteDocument(id);
      assert.ok(there(now.stored), "the Trash keeps them");
      assert.equal(await db().purgeDocument(id), true);
      assert.deepEqual([now.stored, kept, branched.stored, others.stored, shared.stored].map(there), [false, false, false, true, true]);
      for (const f of [now.stored, kept, branched.stored, shared.stored]) assert.equal(await waiting(f), undefined);
    });

    test("stay on the list while the store can't be reached, and the purge happens all the same", async () => {
      const id = await page();
      const f = await attach(id, "far.txt");
      await db().deleteDocument(id);
      const real = store().fileStore();
      const del = real.delete;
      real.delete = async () => {
        throw new Error("no route to storage");
      };
      const quiet = console.error;
      console.error = () => {};
      try {
        assert.equal(await db().purgeDocument(id), true);
        assert.equal(await doc(id), undefined);
        assert.match((await waiting(f.stored)).last_error, /no route/);
        assert.ok(there(f.stored));
        // A store that never answers doesn't hold anybody up either.
        real.delete = () => new Promise(() => {});
        const started = Date.now();
        await purged().sweepPurgedFiles(50);
        assert.ok(Date.now() - started < 2_000);
      } finally {
        real.delete = del;
        console.error = quiet;
      }
      await purged().sweepPurgedFiles();
      assert.equal(there(f.stored), false);
      assert.equal(await waiting(f.stored), undefined);
    });

    test("a picture added on a draft branch and merged belongs to the page it is on", async () => {
      const id = await page();
      const branch = (await db().createDocument({ space_id: home, title: `${STAMP} b2`, type: "knowledge", status: "draft", content: "x", summary: "", tags: [], author: "t", branch_of: id })).id;
      const used = await attach(branch, "used.txt");
      const unused = await attach(branch, "unused.txt");
      await sql("UPDATE documents SET content = $2 WHERE id = $1", [id, `![](/api/attachments/${used.id})`]);
      await db().deleteDocument(branch);
      assert.equal((await sql("SELECT document_id FROM attachments WHERE id = $1", [used.id]))[0].document_id, id);
      await db().purgeDocument(branch);
      assert.deepEqual([there(used.stored), there(unused.stored)], [true, false]);
    });

    test("the sub-pages of a purged page are at the top, waiting to be placed", async () => {
      const id = await page();
      const kid = await page();
      await tree().setParent(kid, id);
      await db().deleteDocument(id);
      await db().purgeDocument(id);
      const k = await doc(kid);
      assert.deepEqual([k.parent_id, k.position], [null, 0]);
    });
  });

  describe("a space's front page", () => {
    let docs: { id: number; status: string; updated_at: string }[] = [];
    let space = 0;
    const look = async (as: Who, list = docs) => front().spaceFront(await user(as), space, list);
    before(async () => {
      space = await fx.space("front");
      await fx.grant("Front publisher", who.publisher, ["space.author", "document.read_draft", "document.publish"], space);
      await fx.grant("Front author", who.author, ["space.author", "document.read_draft"], space);
      for (let i = 0; i < 8; i++) await page(i === 7 ? "draft" : "published", space, `front ${i}`);
      docs = await sql("SELECT id, status, updated_at FROM documents WHERE space_id = $1 ORDER BY id", [space]);
      for (const [i, readers] of [[2, [who.reader, who.author]], [4, [who.reader]], [7, [who.author, who.admin, who.publisher]]] as const)
        for (const u of readers) await sql("INSERT INTO doc_views (document_id, user_id) VALUES ($1, $2)", [docs[i].id, u]);
      // One person going back and back isn't many readers.
      for (let i = 0; i < 5; i++) await sql("INSERT INTO doc_views (document_id, user_id) VALUES ($1, $2)", [docs[4].id, who.reader]);
      await sql("UPDATE documents SET updated_at = now() - interval '60 days' WHERE id = $1", [docs[0].id]);
      docs = await sql("SELECT id, status, updated_at FROM documents WHERE space_id = $1 ORDER BY id", [space]);
    });

    test("with nothing pinned, what people read most and what changed; a small space says neither", async () => {
      const f = await look("reader");
      assert.deepEqual(f.pins, []);
      assert.deepEqual(f.popular, [docs[2].id, docs[4].id], "published ones, by how many people");
      assert.equal(f.changed.length, 5);
      assert.ok(!f.changed.includes(docs[0].id) && !f.changed.includes(docs[7].id), "neither an old one nor a draft");
      assert.equal(f.canManage, false);
      const small = await look("reader", docs.slice(0, 5));
      assert.deepEqual([small.popular, small.changed], [[], []]);
    });

    test("pins: for whoever publishes there, in order, at most eight, and Undo puts one back in its place", async () => {
      const pin = (as: Who, id: number, extra = {}) => manage(as, { action: "pin", document_id: id, ...extra }, space);
      assert.equal((await pin("author", docs[1].id)).status, 403);
      assert.equal((await pin("reader", docs[1].id)).status, 403);
      assert.equal((await manage("reader", { action: "pin", document_id: docs[1].id }, secret)).status, 404);
      assert.equal((await pin("publisher", await page())).status, 404, "a document of another space");
      for (const i of [1, 3, 7]) assert.equal((await pin("publisher", docs[i].id)).status, 200);
      assert.equal((await pin("publisher", docs[1].id)).status, 200, "twice changes nothing");
      assert.deepEqual((await look("author")).pins, [docs[1].id, docs[3].id, docs[7].id]);
      assert.deepEqual((await look("author")).popular, [], "pinned: nothing to work out");
      assert.deepEqual((await look("reader", docs.filter((d) => d.status === "published"))).pins, [docs[1].id, docs[3].id], "a pinned draft isn't on a reader's page");

      await manage("publisher", { action: "move", document_id: docs[7].id, dir: -1 }, space);
      assert.deepEqual((await look("author")).pins, [docs[1].id, docs[7].id, docs[3].id]);
      const off = await manage("publisher", { action: "unpin", document_id: docs[7].id }, space);
      assert.equal((await pin("publisher", docs[7].id, { position: off.body.position })).status, 200);
      assert.deepEqual((await look("author")).pins, [docs[1].id, docs[7].id, docs[3].id]);
      assert.equal((await logged("space.pin", space)).length, 4);

      for (const i of [0, 2, 4, 5, 6]) await pin("publisher", docs[i].id);
      const extra = await page("published", space);
      assert.equal((await pin("publisher", extra)).status, 409);
      assert.equal((await manage("publisher", { action: "nope", document_id: extra }, space)).status, 400);
    });

    test("who to ask: worked out, then as chosen, and never someone the directory hides", async () => {
      const worked = await look("reader");
      assert.deepEqual(worked.people.map((p) => p.id), [who.publisher, who.author], "who publishes there first");
      assert.equal(worked.contacts, "auto");
      const seen = (await sql("INSERT INTO directory_people (name, title) VALUES ($1, 'Head of People') RETURNING id", [`${STAMP} Aisha`]))[0].id;
      const hidden = (await sql("INSERT INTO directory_people (name, title, hidden) VALUES ($1, 'Secret', 1) RETURNING id", [`${STAMP} Hidden`]))[0].id;
      const choose = (as: Who, mode: string, people: unknown) => manage(as, { action: "contacts", mode, people }, space);
      assert.equal((await choose("author", "none", [])).status, 403);
      assert.equal((await choose("publisher", "chosen", [])).status, 400);
      assert.equal((await choose("publisher", "chosen", [{ kind: "person", id: hidden }])).status, 409);
      assert.equal((await choose("publisher", "chosen", [{ kind: "person", id: seen }, { kind: "user", id: who.author }])).status, 200);
      const f = await look("admin");
      assert.deepEqual(f.people.map((p) => [p.kind, p.id, p.title, p.href]), [["person", seen, "Head of People", `/directory/${seen}`], ["user", who.author, "", null]]);
      await sql("UPDATE directory_people SET hidden = 1 WHERE id = $1", [seen]);
      assert.deepEqual((await look("admin")).people.map((p) => p.id), [who.author], "hidden since: left out");
      await choose("publisher", "none", []);
      assert.deepEqual((await look("admin")).people, []);
      assert.equal((await logged("space.contacts", space)).length, 2);

      const find = await call(frontRoute().GET, request("GET", `/api/spaces/${space}/front?people=author+${STAMP}`, s.publisher), { id: String(space) });
      assert.deepEqual(find.body.people.map((p: any) => [p.kind, p.id]), [["user", who.author]]);
      assert.equal((await call(frontRoute().GET, request("GET", `/api/spaces/${space}/front?people=a`, s.reader), { id: String(space) })).status, 403);
    });

    test("its style is one of the space's settings: saved, on the record, refused to who can't change them, and never an unknown one", async () => {
      const style = async () => (await db().getSpaceById(space))!.front_style;
      const set = (as: Who, body: unknown) => call(spaceRoute().PATCH, request("PATCH", `/api/admin/spaces/${space}`, s[as], body), { id: String(space) });
      assert.equal(await style(), "blue", "a new space's");
      assert.equal((await db().getSpaceById(space))!.default_view, "front");
      for (const as of ["reader", "author", "publisher"] as const) {
        assert.equal((await set(as, { front_style: "open" })).status, 403, as);
        assert.equal((await look(as)).canStyle, false);
      }
      assert.equal((await look("admin")).canStyle, true);
      assert.equal((await set("admin", { front_style: "halves" })).body.space.front_style, "halves");
      assert.deepEqual((await logged("space.update", space)).at(-1).details, { fields: ["front_style"] });
      assert.equal((await set("admin", { front_style: "stripes" })).status, 400);
      assert.equal(await style(), "halves");
      assert.equal(frontStyle("halves"), "halves");
      for (const odd of ["stripes", "", null, undefined, 3, "__proto__"]) assert.equal(frontStyle(odd), "blue");
      const made = await db().createSpace({ slug: `${STAMP}-made`.toLowerCase(), name: `${STAMP} made`, front_style: "stripes" });
      assert.equal(made.front_style, "blue", "an import with a word nobody knows");
      await sql("DELETE FROM spaces WHERE id = $1", [made.id]);
    });
  });
});
