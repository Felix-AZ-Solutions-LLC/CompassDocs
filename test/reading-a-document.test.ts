// Reading a document (1.29.3): breadcrumbs that keep a draft's title to those
// who may read it, a file replaced behind its address, a copy, what changed
// since the last read, and editing a comment.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/reading-a-document.test.ts

import { call, fixtures, request, withRequest } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Undo tokens are signed with a key from the master key: CI has no key file.
process.env.COMPASSDOCS_SECRET_KEY ||= "5b1e0c9d8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c";
const UPLOADS = mkdtempSync(path.join(tmpdir(), "cd-reading-"));
process.env.COMPASSDOCS_UPLOAD_DIR = UPLOADS;

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const tree = () => require("../src/lib/doc-tree") as typeof import("../src/lib/doc-tree");
const auth = () => require("../src/lib/auth") as typeof import("../src/lib/auth");
const since = () => require("../src/lib/since-read") as typeof import("../src/lib/since-read");
const visibility = () => require("../src/lib/handbook-visibility") as typeof import("../src/lib/handbook-visibility");
const tagHref = () => (require("../src/lib/search-query") as typeof import("../src/lib/search-query")).tagSearchHref;
const facts = () => require("../src/lib/policy-facts") as typeof import("../src/lib/policy-facts");
const attach = () => require("../src/app/api/documents/[id]/attachments/route") as { POST: any };
const swap = () => require("../src/app/api/documents/[id]/attachments/[att]/route") as { PUT: any; POST: any };
const file = () => require("../src/app/api/attachments/[id]/route") as { GET: any; PATCH: any; DELETE: any };
const duplicate = () => require("../src/app/api/documents/[id]/duplicate/route") as { POST: any };
const markdown = () => require("../src/app/api/documents/[id]/markdown/route") as { GET: any };
const comments = () => require("../src/app/api/documents/[id]/comments/route") as { GET: any; POST: any };
const comment = () => require("../src/app/api/comments/[id]/route") as { PATCH: any };
const search = () => require("../src/app/api/search/route") as { GET: any };
const mcp = () => require("../src/app/api/mcp/route") as { POST: any };
const track = () => require("../src/app/api/track/route") as { POST: any };
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `reading${Date.now()}`;
const fx = fixtures(STAMP);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("....JFIF.........")]);

let home = 0; // the publisher publishes here, the author only writes
let away = 0; // private: the outsider's own space
let hidden = 0; // private: nobody here but an admin
const who = { admin: 0, publisher: 0, author: 0, reader: 0, outsider: 0 };
const s = { admin: "", publisher: "", author: "", reader: "", outsider: "" };
type Who = keyof typeof who;
let n = 0;
const page = (status: "draft" | "published" = "published", content = "Text.", space = home) => fx.doc(space, `${STAMP} page ${++n}`, status, content);

function form(name: string, body: Buffer | string, type = "text/plain") {
  const f = new FormData();
  f.append("file", new File([typeof body === "string" ? body : new Uint8Array(body)], name, { type }));
  return f;
}
async function add(doc: number, name: string, body: Buffer | string, type = "text/plain", as: Who = "admin"): Promise<number> {
  const r = await call(attach().POST, request("POST", `/api/documents/${doc}/attachments`, s[as], form(name, body, type)), { id: String(doc) });
  assert.ok(r.status < 300, r.text);
  return r.body.attachment.id;
}
const get = (id: number, as: Who, query = "", headers: Record<string, string> = {}) => call(file().GET, request("GET", `/api/attachments/${id}${query}`, s[as], undefined, headers), { id: String(id) });
const put = (doc: number, id: number, as: Who, f: FormData) => call(swap().PUT, request("PUT", `/api/documents/${doc}/attachments/${id}`, s[as], f), { id: String(doc), att: String(id) });
const back = (doc: number, id: number, as: Who, undo: unknown) => call(swap().POST, request("POST", `/api/documents/${doc}/attachments/${id}`, s[as], { undo }), { id: String(doc), att: String(id) });
const rename = (id: number, as: Who, filename: unknown) => call(file().PATCH, request("PATCH", `/api/attachments/${id}`, s[as], { filename }), { id: String(id) });
const copy = (doc: number, as: Who, body: unknown = {}) => call(duplicate().POST, request("POST", `/api/documents/${doc}/duplicate`, s[as], body), { id: String(doc) });

describe("reading a document", () => {
  let nested: string | null | undefined;
  before(async () => {
    nested = await db().getSetting("nested_pages_enabled");
    await db().setSetting("nested_pages_enabled", "1");
    home = await fx.space("home");
    away = await fx.space("away", "private");
    hidden = await fx.space("hidden", "private");
    who.admin = await fx.user("admin", "admin");
    who.publisher = await fx.user("publisher");
    who.author = await fx.user("author");
    who.reader = await fx.user("reader");
    who.outsider = await fx.user("outsider");
    const write = ["space.author", "document.read_draft", "document.create", "document.update", "attachment.upload", "attachment.delete"];
    await fx.grant("Publisher", who.publisher, [...write, "document.publish"], home);
    await fx.grant("Author", who.author, write, home);
    await fx.groupFor(away, "away", [who.outsider]);
    await fx.grant("Away", who.outsider, write, away);
    for (const k of Object.keys(who) as Who[]) s[k] = await fx.session(who[k]);
  });
  after(async () => {
    const p = db().pool();
    if (nested == null) await p.query("DELETE FROM settings WHERE key = 'nested_pages_enabled'");
    else await db().setSetting("nested_pages_enabled", nested);
    await p.query("DELETE FROM acknowledgements WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await p.query("DELETE FROM api_tokens WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await p.query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[])", [fx.userIds]);
    await fx.cleanup();
    await p.end();
    rmSync(UPLOADS, { recursive: true, force: true });
  });

  describe("the pages above, as far as the reader may see", () => {
    let top = 0;
    let draft = 0;
    let leaf = 0;
    before(async () => {
      top = await page();
      draft = await fx.doc(home, `${STAMP} secret plan`, "draft", "Text.");
      leaf = await fx.doc(home, `${STAMP} leafword`, "published", `${STAMP}leaf text.`);
      assert.equal(await tree().setParent(draft, top), undefined);
      assert.equal(await tree().setParent(leaf, draft), undefined);
    });

    test("a draft parent and what is above it are left out for a reader, and there for a writer", async () => {
      const find = visibility().FIND_EVERYTHING;
      const ids = async (includeDrafts: boolean | number[]) => (await tree().ancestorsOf(leaf, { includeDrafts, find })).map((a) => a.id);
      assert.deepEqual(await ids(true), [draft, top], "nearest first");
      assert.deepEqual(await ids(false), []);
      assert.deepEqual(await ids([home]), [draft, top]);
      assert.deepEqual(await ids([away]), []);
      assert.equal(await tree().depthOf(leaf), 3, "the depth is the true one");
    });

    test("search and Claude say the same", async () => {
      for (const [as, sees] of [["reader", false], ["author", true]] as const) {
        const r = await call(search().GET, request("GET", `/api/search?q=${STAMP}leaf`, s[as]));
        assert.equal(r.status, 200);
        assert.ok(r.text.includes("leafword"), r.text.slice(0, 400));
        const hit = (r.body.results ?? r.body.hits).find((h: any) => h.id === leaf);
        assert.equal(JSON.stringify(hit).includes("secret plan"), sees, `${as}: ${JSON.stringify(hit)}`);

        const token = (await db().createApiToken(who[as], `${STAMP} ${as}`)).token;
        const req = new Request("http://app.test/api/mcp", {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.93", host: "app.test" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "read_doc", arguments: { id: leaf } } }),
        });
        const said = await (await (withRequest(req, () => mcp().POST(req)) as Promise<Response>)).text();
        assert.ok(said.includes("leafword"), said.slice(0, 300));
        assert.equal(said.includes("secret plan"), sees, `Claude, ${as}`);
      }
    });
  });

  describe("replacing a file", () => {
    test("the address stays, the bytes and name are the new ones, and an earlier version still has the old", async () => {
      const doc = await page("published", "See it.");
      const id = await add(doc, "guide.txt", "old");
      const before = (await db().listVersions(doc))[0].id;
      const first = await get(id, "reader");
      assert.equal(first.text, "old");
      assert.match(first.headers.get("cache-control")!, /no-cache/);
      const tag = first.headers.get("etag")!;
      assert.equal((await get(id, "reader", "", { "if-none-match": tag })).status, 304);

      const r = await put(doc, id, "publisher", form("guide-2.txt", "newer"));
      assert.equal(r.status, 200, r.text);
      const now = await get(id, "reader", "", { "if-none-match": tag });
      assert.equal(now.status, 200, "a kept copy of the old one is not good any more");
      assert.equal(now.text, "newer");
      assert.match(now.headers.get("content-disposition")!, /guide-2\.txt/);

      const versions = await db().listVersions(doc);
      assert.match(versions[0].note, /Replaced the file guide\.txt with guide-2\.txt/);
      assert.equal(versions[0].content, "See it.");
      assert.equal((await get(id, "reader", `?at=${before}`)).text, "old");
      assert.equal((await get(id, "reader", `?at=${versions[0].id}`)).text, "newer");

      // Undone: as it was, and no version that says otherwise. Once.
      const u = await back(doc, id, "publisher", r.body.undo);
      assert.equal(u.status, 200, u.text);
      assert.equal((await get(id, "reader")).text, "old");
      assert.equal((await db().listVersions(doc))[0].id, before);
      assert.ok((await back(doc, id, "publisher", r.body.undo)).status >= 400);
      // Somebody else's token does nothing.
      const again: { body: any } = await put(doc, id, "publisher", form("x.txt", "x"));
      assert.ok((await back(doc, id, "admin", again.body.undo)).status >= 400);
      assert.equal((await get(id, "reader")).text, "x");
    });

    test("who may: attaching and deleting here, and publishing where the page is live", async () => {
      const live = await page();
      const a = await add(live, "a.txt", "a");
      assert.equal((await put(live, a, "reader", form("b.txt", "b"))).status, 403);
      assert.equal((await put(live, a, "author", form("b.txt", "b"))).status, 403);
      assert.equal((await put(live, a, "outsider", form("b.txt", "b"))).status, 403);
      assert.equal((await get(a, "reader")).text, "a");
      const draft = await page("draft");
      const b = await add(draft, "a.txt", "a", "text/plain", "author");
      assert.equal((await put(draft, b, "author", form("b.txt", "b"))).status, 200);
      // Through another page's address: not found.
      assert.equal((await put(live, b, "admin", form("c.txt", "c"))).status, 404);
      const secret = await page("published", "x", hidden);
      const c = await add(secret, "a.txt", "a");
      assert.equal((await put(secret, c, "publisher", form("b.txt", "b"))).status, 404);
    });

    test("a page people confirm keeps its files, and so does one another confirmed page shows", async () => {
      const doc = await page();
      const id = await add(doc, "a.txt", "a");
      await db().pool().query("UPDATE documents SET ack_required = 1 WHERE id = $1", [doc]);
      const r = await put(doc, id, "admin", form("b.txt", "b"));
      assert.equal(r.status, 409);
      assert.match(r.body.error, /confirm/);
      await db().pool().query("UPDATE documents SET ack_required = 0 WHERE id = $1", [doc]);
      const other = await page("published", `[file](/api/attachments/${id})`);
      await db().pool().query("UPDATE documents SET ack_required = 1 WHERE id = $1", [other]);
      assert.equal((await put(doc, id, "admin", form("b.txt", "b"))).status, 409);
      // Another file whose number only starts the same is not that file.
      await db().pool().query("UPDATE documents SET content = $2 WHERE id = $1", [other, `[file](/api/attachments/${id}9)`]);
      assert.equal((await put(doc, id, "admin", form("b.txt", "b"))).status, 200);
      assert.equal((await get(id, "reader")).text, "b");
    });

    test("a picture stays a picture; an empty file is refused; nothing refused is kept", async () => {
      const doc = await page();
      const id = await add(doc, "shot.png", PNG, "image/png");
      const kept = readdirSync(UPLOADS).length;
      assert.equal((await put(doc, id, "admin", form("shot.png", "not a picture", "image/png"))).status, 400);
      assert.equal((await put(doc, id, "admin", form("empty.png", "", "image/png"))).status, 400);
      assert.equal(readdirSync(UPLOADS).length, kept);
      assert.equal((await put(doc, id, "admin", form("shot.jpg", JPG, "image/jpeg"))).status, 200);
      assert.equal((await get(id, "reader")).headers.get("content-type"), "image/jpeg");
      const listed = (await db().listAttachments(doc))[0];
      assert.ok(listed.replaced, "the page knows to ask for the new one");
      // Deleting it takes the earlier file along.
      const r = await call(file().DELETE, request("DELETE", `/api/attachments/${id}`, s.admin), { id: String(id) });
      assert.equal(r.status, 200);
      assert.equal(readdirSync(UPLOADS).length, kept - 1);
    });

    test("renaming keeps the ending, needs edit rights, and says what it was", async () => {
      const doc = await page();
      const id = await add(doc, "scan0001.txt", "a");
      const r = await rename(id, "author", "Onboarding guide");
      assert.equal(r.status, 200, r.text);
      assert.equal(r.body.attachment.filename, "Onboarding guide.txt");
      assert.equal(r.body.was, "scan0001.txt");
      assert.equal((await rename(id, "author", "../../etc/passwd")).body.attachment.filename, "passwd.txt");
      assert.equal((await rename(id, "author", "   ")).status, 400);
      assert.equal((await rename(id, "author", 7)).status, 400);
      assert.equal((await rename(id, "reader", "Mine")).status, 403);
    });
  });

  // 1.36.0 (lib/attached-pdf, components/files/AttachedPdf).
  describe("a PDF on the page", () => {
    const PDF = "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF";
    const choose = (id: number, as: Who, on_page: unknown) => call(file().PATCH, request("PATCH", `/api/attachments/${id}`, s[as], { on_page }), { id: String(id) });
    const shown = async (doc: number) => (await db().listAttachments(doc)).map((a) => a.on_page);

    test("the choice is the editor's, for a PDF only, and a copy of the page keeps it", async () => {
      const doc = await page();
      const id = await add(doc, "form.pdf", PDF, "application/pdf");
      const word = await add(doc, "form.txt", "a");
      assert.deepEqual(await shown(doc), [null, null], "nobody chose");
      assert.equal((await choose(id, "reader", true)).status, 403);
      assert.equal((await choose(id, "author", "yes")).status, 400);
      assert.equal((await choose(word, "author", true)).status, 400);
      const r = await choose(id, "author", true);
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.body.attachment, { id, on_page: true });
      assert.equal((await db().getAttachment(id))!.filename, "form.pdf", "the name is not touched");
      const copied = await copy(doc, "author");
      assert.ok((await shown(copied.body.doc.id)).includes(true));
      const secret = await add(await page("published", "x", hidden), "form.pdf", PDF, "application/pdf");
      assert.equal((await choose(secret, "author", true)).status, 404);
    });

    test("its frame is the file's own address: who can't read the page gets nothing, and only our pages may frame it", async () => {
      const draft = await page("draft");
      const id = await add(draft, "form.pdf", PDF, "application/pdf");
      for (const as of ["reader", "outsider"] as Who[]) assert.equal((await get(id, as, "?preview=pdf")).status, 404, as);
      const secret = await add(await page("published", "x", hidden), "form.pdf", PDF, "application/pdf");
      assert.equal((await get(secret, "author", "?preview=pdf")).status, 404);
      const r = await get(id, "author", "?preview=pdf");
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("content-type"), "application/pdf");
      assert.match(r.headers.get("content-security-policy") ?? "", /frame-ancestors 'self'/);
    });

    test("a file that only calls itself a PDF is never framed", async () => {
      const doc = await page();
      await add(doc, "form.pdf", "<h1>not one</h1>", "application/pdf");
      const { AttachedPdf } = require("../src/components/files/AttachedPdf") as typeof import("../src/components/files/AttachedPdf"); // eslint-disable-line @typescript-eslint/no-require-imports
      assert.equal(await AttachedPdf({ files: await db().listAttachments(doc) }), null);
      await add(doc, "real.pdf", PDF, "application/pdf");
      const made = (await AttachedPdf({ files: await db().listAttachments(doc) })) as unknown[];
      assert.equal(made.length, 1);
    });
  });

  describe("a copy", () => {
    test("a draft beside it, with its files its own, and nothing that was decided about it", async () => {
      const top = await page();
      const doc = await page("published", "placeholder");
      const pic = await add(doc, "shot.png", PNG, "image/png");
      const text = `# Steps\n\n![shot](/api/attachments/${pic} "w=50%")\n\n[else](/api/attachments/999999991)`;
      await db().pool().query("UPDATE documents SET content = $2, ack_required = 1, tags = '[\"release\"]' WHERE id = $1", [doc, text]);
      await facts().setPolicyFacts(doc, { summary_points: ["One thing"], applies_to: "Everyone" } as never);
      await tree().setParent(doc, top);

      const r = await copy(doc, "author");
      assert.equal(r.status, 201, r.text);
      const made = (await db().getDocument(r.body.doc.id))!;
      const was = (await db().getDocument(doc))!;
      assert.equal(made.title, `Copy of ${was.title}`);
      assert.equal(made.status, "draft");
      assert.equal(made.parent_id, top);
      assert.equal(made.ack_required, 0);
      assert.deepEqual(made.tags, was.tags);
      assert.deepEqual((await facts().getPolicyFacts(made.id)).summary_points, ["One thing"]);
      const files = await db().listAttachments(made.id);
      assert.equal(files.length, 1);
      assert.notEqual(files[0].stored_name, (await db().listAttachments(doc))[0].stored_name);
      assert.equal(made.content, text.replace(`/${pic} `, `/${files[0].id} `));
      const versions = await db().listVersions(made.id);
      assert.equal(versions.length, 1);
      assert.equal(versions[0].content, made.content);
      // The original's file can go: the copy has its own.
      await call(file().DELETE, request("DELETE", `/api/attachments/${pic}`, s.admin), { id: String(pic) });
      assert.equal((await get(files[0].id, "author")).status, 200);
    });

    test("only what they may read, only where they may write", async () => {
      const live = await page();
      assert.equal((await copy(live, "reader")).status, 403);
      assert.equal((await copy(live, "outsider")).status, 403, "reads it, writes elsewhere: not here");
      const r = await copy(live, "outsider", { space_id: away });
      assert.equal(r.status, 201, r.text);
      assert.equal(r.body.doc.space_id, away);
      assert.equal((await copy(live, "author", { space_id: away })).status, 400, "a space they can't see");
      assert.equal((await copy(live, "author", { space_id: "x" })).status, 400);
      const draft = await page("draft");
      assert.equal((await copy(draft, "outsider", { space_id: away })).status, 404, "a draft they can't read");
      const secret = await page("published", "x", hidden);
      assert.equal((await copy(secret, "author", { space_id: home })).status, 404);
    });

    test("a file missing from storage is said, and doesn't stop the copy", async () => {
      const doc = await page();
      await add(doc, "gone.txt", "a");
      rmSync(path.join(UPLOADS, (await db().listAttachments(doc))[0].stored_name));
      const r = await copy(doc, "admin");
      assert.equal(r.status, 201, r.text);
      assert.deepEqual(r.body.missing, ["gone.txt"]);
    });
  });

  test("a tag's link lists what carries that tag, in the spaces the reader can open", async () => {
    const tag = `${STAMP} on call`;
    const [a, b, c] = [await page(), await page(), await page("published", "x", hidden)];
    await db().pool().query("UPDATE documents SET tags = 'other,' || $2 WHERE id = ANY($1::int[])", [[a, c], tag]);
    await db().pool().query("UPDATE documents SET tags = $2 || 's' WHERE id = $1", [b, tag]);
    const url = new URL(tagHref()(tag), "http://x");
    const r = await call(search().GET, request("GET", `/api/search?${new URLSearchParams({ q: url.searchParams.get("q")! })}`, s.reader));
    assert.deepEqual(r.body.hits.map((h: any) => h.id), [a]);
  });

  test("the text as a Markdown file, for whoever can read it", async () => {
    const doc = await page("published", "Body.");
    const ask = (id: number, as: Who) => call(markdown().GET, request("GET", `/api/documents/${id}/markdown`, s[as]), { id: String(id) });
    const r = await ask(doc, "reader");
    assert.equal(r.status, 200);
    assert.match(r.text, /^# reading.*\n\nBody\.\n$/);
    assert.match(r.headers.get("content-disposition")!, /^attachment; .*\.md$/);
    const title = (await db().getDocument(doc))!.title;
    await db().pool().query("UPDATE documents SET content = $2 WHERE id = $1", [doc, `# ${title}\n\nBody.`]);
    assert.equal((await ask(doc, "reader")).text, `# ${title}\n\nBody.\n`, "its own heading is not doubled");
    assert.equal((await ask(await page("draft"), "reader")).status, 404);
    assert.equal((await ask(await page("published", "x", hidden), "reader")).status, 404);
  });

  describe("since you last read it", () => {
    const at = async (doc: number, user: Who, minutes: number) =>
      void (await db().pool().query("INSERT INTO doc_views (document_id, user_id, source, viewed_at) VALUES ($1, $2, 'app', now() - $3 * interval '1 minute')", [doc, who[user], minutes]));
    const version = async (doc: number, by: Who | null, minutes: number, author = "Somebody") =>
      (
        await db().pool().query(
          `INSERT INTO doc_versions (document_id, title, content, author, note, published_by, created_at)
           VALUES ($1, 't', 'c', $2, '', $3, now() - $4 * interval '1 minute') RETURNING id`,
          [doc, author, by && who[by], minutes]
        )
      ).rows[0].id as number;
    const ask = async (doc: number, as: Who, support = false) => {
      const user = (await withRequest(request("GET", "/", s[as]), () => auth().getCurrentUser()))!;
      return since().changedSinceRead(support ? ({ ...user, support: { any: "thing" } } as never) : user, (await db().getDocument(doc))!, await db().listVersions(doc));
    };
    const made = async () => {
      const doc = await page();
      await db().pool().query("UPDATE doc_versions SET created_at = now() - interval '100 minutes' WHERE document_id = $1", [doc]);
      return { doc, first: (await db().listVersions(doc))[0].id };
    };

    test("counts what others changed after the last visit, from the version read then", async () => {
      const { doc, first } = await made();
      assert.equal(await ask(doc, "reader"), null, "one version");
      const second = await version(doc, "publisher", 50);
      const third = await version(doc, "publisher", 40);
      assert.equal(await ask(doc, "reader"), null, "never read it");
      await at(doc, "reader", 90);
      await at(doc, "reader", 120);
      assert.deepEqual(await ask(doc, "reader"), { count: 2, from: first });
      await at(doc, "reader", 45);
      assert.deepEqual(await ask(doc, "reader"), { count: 1, from: second });
      await at(doc, "reader", 5);
      assert.equal(await ask(doc, "reader"), null);
      assert.ok(third);
    });

    test("never for their own edits, nor in a support session", async () => {
      const { doc } = await made();
      await at(doc, "publisher", 90);
      await at(doc, "admin", 90);
      const own = await version(doc, "publisher", 50);
      assert.equal(await ask(doc, "publisher"), null);
      assert.equal((await ask(doc, "admin"))?.count, 1);
      assert.equal(await ask(doc, "admin", true), null);
      // Theirs, published by somebody else: the byline says whose words they are.
      const approved = await version(doc, "admin", 40, `publisher ${STAMP}`);
      assert.equal(await ask(doc, "publisher"), null);
      await version(doc, "admin", 30);
      assert.deepEqual(await ask(doc, "publisher"), { count: 1, from: approved });
      assert.ok(own);
    });

    test("a visit is recorded for a reader", async () => {
      const doc = await page();
      const r = await call(track().POST, request("POST", "/api/track", s.reader, { docId: doc }));
      assert.ok(r.body.viewId, r.text);
    });
  });

  describe("editing a comment", () => {
    const say = (doc: number, as: Who, body: string, mention_ids: number[] = []) =>
      call(comments().POST, request("POST", `/api/documents/${doc}/comments`, s[as], { body, mention_ids }), { id: String(doc) });
    const edit = (id: number, as: Who, body: unknown, mention_ids: unknown = []) => call(comment().PATCH, request("PATCH", `/api/comments/${id}`, s[as], { body, mention_ids }), { id: String(id) });

    test("your own only; it says edited; the same bounds as a new one", async () => {
      const doc = await page();
      const made = await say(doc, "reader", "Frist");
      assert.ok(made.status < 300, made.text);
      const id = made.body.comment.id;
      assert.equal(made.body.comment.edited_at, null);
      const r = await edit(id, "reader", "  First ");
      assert.equal(r.status, 200, r.text);
      assert.equal(r.body.comment.body, "First");
      assert.ok(r.body.comment.edited_at);
      assert.equal((await edit(id, "admin", "Their words")).status, 403, "an admin removes, never rewrites");
      assert.equal((await edit(id, "author", "Their words")).status, 403);
      assert.equal((await edit(id, "reader", "   ")).status, 400);
      assert.equal((await edit(id, "reader", "x".repeat(4001))).status, 400);
      const list = await call(comments().GET, request("GET", `/api/documents/${doc}/comments`, s.author), { id: String(doc) });
      assert.equal(list.body.comments[0].body, "First");
      assert.ok(list.body.comments[0].edited_at);
      // Not on a page they can no longer open, nor once it is removed.
      await db().pool().query("UPDATE documents SET space_id = $2 WHERE id = $1", [doc, hidden]);
      assert.equal((await edit(id, "reader", "Again")).status, 404);
      await db().pool().query("UPDATE documents SET space_id = $2 WHERE id = $1", [doc, home]);
      await db().softDeleteDocComment(id, "x");
      assert.equal((await edit(id, "reader", "Again")).status, 404);
    });

    test("somebody mentioned by the edit is told once", async () => {
      const doc = await page();
      const id = (await say(doc, "reader", `@author ${STAMP} look`, [who.author])).body.comment.id as number;
      const ids = async () =>
        (await db().pool().query("SELECT user_id FROM doc_comment_mentions WHERE comment_id = $1 ORDER BY user_id", [id])).rows;
      const first = await ids();
      assert.deepEqual(first.map((r) => r.user_id), [who.author]);
      const one = await db().updateDocComment(id, who.reader, `@author ${STAMP} @publisher ${STAMP} look`, [who.author, who.publisher]);
      assert.deepEqual(one!.added, [who.publisher]);
      const two = await db().updateDocComment(id, who.reader, "nobody", []);
      assert.deepEqual(two!.added, []);
      const three = await db().updateDocComment(id, who.reader, `@publisher ${STAMP}`, [who.publisher]);
      assert.deepEqual(three!.added, [], "told already");
    });
  });
});
