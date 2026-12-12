// Per-space permissions are asked for the document's own space, a suggestion
// is attached only to a document its writer can read, and the newsletter's
// public image route serves only newsletter images (tokens review F3, F4, F5).
//
// F3  POST /api/suggestions took any document id: the answer told whether
//     the document existed, the suggestion landed in that space's review
//     queue and the webhook carried the document's title.
// F4  analytics.document_read, suggestion.review and the share-link
//     permissions are per space, but three routes only asked "in some
//     space" (the guard runs before the document is loaded) and never again.
// F5  /api/newsletter/assets/[name] served any image in the upload store,
//     without a sign-in, to whoever knew its stored name.
//
// Fixtures: a private space and two internal ones. Rita is a plain viewer.
// Sam holds the analytics, review and share permissions in space A only, and
// may author in A and B. No administrator account.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-space-permissions.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const STAMP = `secsp${Date.now()}`;
const savedDir = process.env.COMPASSDOCS_UPLOAD_DIR;

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const uploads = () => require("../src/lib/uploads") as typeof import("../src/lib/uploads");
/* eslint-enable @typescript-eslint/no-require-imports */

const fx = fixtures(STAMP);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]);

let priv = 0;
let spaceA = 0;
let spaceB = 0;
const doc = { secret: 0, a: 0, b: 0, bDraft: 0 };
let rita = "";
let ritaId = 0;
let sam = "";
let samId = 0;
let news = "";
let uploadDir = "";
let savedShare: string | undefined;

const suggestionsFor = async (documentId: number | null) =>
  (await db().pool().query("SELECT id FROM suggestions WHERE created_by = ANY($1::int[]) AND document_id IS NOT DISTINCT FROM $2", [fx.userIds, documentId])).rows.map((r) => r.id as number);

before(async () => {
  uploadDir = await mkdtemp(join(tmpdir(), `${STAMP}-`));
  process.env.COMPASSDOCS_UPLOAD_DIR = uploadDir;
  await db().getSetting("__schema_bootstrap__");
  priv = await fx.space("Private", "private");
  spaceA = await fx.space("A");
  spaceB = await fx.space("B");
  doc.secret = await fx.doc(priv, `${STAMP} Board minutes`, "published", "Secret.");
  doc.a = await fx.doc(spaceA, `${STAMP} Guide A`, "published", "A.");
  doc.b = await fx.doc(spaceB, `${STAMP} Guide B`, "published", "B.");
  doc.bDraft = await fx.doc(spaceB, `${STAMP} Draft B`, "draft", "Not yet.");
  ritaId = await fx.user("rita", "viewer");
  rita = await fx.session(ritaId);
  samId = await fx.user("sam", "viewer");
  await fx.grant("Analyst of A", samId, ["space.author", "analytics.document_read", "suggestion.review", "document.share_read", "document.share_create", "document.share_revoke"], spaceA);
  await fx.grant("Author of B", samId, ["space.author"], spaceB);
  sam = await fx.session(samId);
  const newsId = await fx.user("nora", "viewer");
  await fx.grant("Newsletter writer", newsId, ["newsletter.use"]);
  news = await fx.session(newsId);
  savedShare = await db().getSetting("share_links_enabled");
  await db().setSetting("share_links_enabled", "1");
});

after(async () => {
  if (savedShare === undefined) await db().pool().query("DELETE FROM settings WHERE key = 'share_links_enabled'");
  else await db().setSetting("share_links_enabled", savedShare);
  await db().pool().query("DELETE FROM suggestions WHERE created_by = ANY($1::int[])", [fx.userIds]);
  await db().pool().query("DELETE FROM newsletters WHERE subject LIKE $1", [`${STAMP}%`]);
  await db().pool().query("DELETE FROM newsletter_assets WHERE created_by = ANY($1::int[]) OR stored_name = ANY($2::text[])", [fx.userIds, backfilled]);
  await db().pool().query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[])", [fx.userIds]);
  await fx.cleanup();
  await db().pool().end();
  if (savedDir === undefined) delete process.env.COMPASSDOCS_UPLOAD_DIR;
  else process.env.COMPASSDOCS_UPLOAD_DIR = savedDir;
  await rm(uploadDir, { recursive: true, force: true });
});
const backfilled: string[] = [];

describe("suggestions (F3)", () => {
  const suggest = (session: string, body: Record<string, unknown>) =>
    call((require("../src/app/api/suggestions/route") as typeof import("../src/app/api/suggestions/route")).POST, request("POST", "/api/suggestions", session, body)); // eslint-disable-line @typescript-eslint/no-require-imports

  test("a suggestion cannot be attached to a document its writer cannot read", async () => {
    const missing = await suggest(rita, { document_id: 2_000_000_000, body: "Typo." });
    assert.equal(missing.status, 404);
    for (const [why, id] of [
      ["a published document of a private space", doc.secret],
      ["a draft she has no draft right for", doc.bDraft],
    ] as const) {
      const res = await suggest(rita, { document_id: id, body: "Typo in the second line." });
      assert.equal(res.status, 404, why);
      assert.deepEqual(res.body, missing.body, `${why}: the same answer as for a document that is not there`);
      assert.deepEqual(await suggestionsFor(id), [], `${why}: nothing reached its review queue`);
    }
  });

  test("a readable document, and a suggestion without a document, work as before", async () => {
    const on = await suggest(rita, { document_id: doc.b, body: "Add the new address." });
    assert.equal(on.status, 201);
    assert.deepEqual(await suggestionsFor(doc.b), [on.body.id]);
    const fresh = await suggest(rita, { proposed_title: `${STAMP} A page about parking`, body: "We need one." });
    assert.equal(fresh.status, 201);
    assert.deepEqual(await suggestionsFor(null), [fresh.body.id]);
  });
});

describe("per-space permissions are asked for the document's space (F4)", () => {
  test("document analytics: held in A, refused for a document of B", async () => {
    const { GET } = require("../src/app/api/analytics/doc/[id]/route") as typeof import("../src/app/api/analytics/doc/[id]/route"); // eslint-disable-line @typescript-eslint/no-require-imports
    const get = (id: number) => call(GET, request("GET", `/api/analytics/doc/${id}`, sam), { id: String(id) });
    assert.equal((await get(doc.a)).status, 200);
    const other = await get(doc.b);
    assert.equal(other.status, 403);
    assert.ok(!other.text.includes("Guide B"));
    assert.equal((await get(doc.secret)).status, 404, "outside his spaces altogether: not found, as before");
  });

  test("reviewing a suggestion: held in A, not found for one on a document of B; one without a document as before", async () => {
    const { PATCH } = require("../src/app/api/suggestions/[id]/route") as typeof import("../src/app/api/suggestions/[id]/route"); // eslint-disable-line @typescript-eslint/no-require-imports
    const mk = async (documentId: number | null) => db().createSuggestion({ document_id: documentId, proposed_title: documentId ? "" : `${STAMP} idea`, body: "Please fix.", created_by: ritaId });
    const resolve = (id: number) => call(PATCH, request("PATCH", `/api/suggestions/${id}`, sam, { action: "dismiss" }), { id: String(id) });
    const [onA, onB, free] = [await mk(doc.a), await mk(doc.b), await mk(null)];
    const statusOf = async (id: number) => (await db().pool().query("SELECT status FROM suggestions WHERE id = $1", [id])).rows[0].status;

    assert.equal((await resolve(onB)).status, 404);
    assert.equal(await statusOf(onB), "open", "the suggestion in B is untouched");
    assert.equal((await resolve(onA)).status, 200);
    assert.equal(await statusOf(onA), "dismissed");
    assert.equal((await resolve(free)).status, 200, "no document, no space: the guard's answer stands");
  });

  test("share links: held in A, refused for a document of B he may edit", async () => {
    const route = require("../src/app/api/documents/[id]/share/route") as typeof import("../src/app/api/documents/[id]/share/route"); // eslint-disable-line @typescript-eslint/no-require-imports
    const at = (id: number) => ({ id: String(id) });
    assert.equal((await call(route.GET, request("GET", `/api/documents/${doc.a}/share`, sam), at(doc.a))).status, 200);
    for (const [method, handler] of [["GET", route.GET], ["POST", route.POST], ["DELETE", route.DELETE]] as const) {
      const res = await call(handler, request(method, `/api/documents/${doc.b}/share`, sam, method === "POST" ? {} : undefined), at(doc.b));
      assert.equal(res.status, 403, `${method} on a document of B`);
    }
    assert.equal((await db().pool().query("SELECT count(*)::int AS n FROM doc_shares WHERE document_id = $1", [doc.b])).rows[0].n, 0, "no public link was minted for B");
    const made = await call(route.POST, request("POST", `/api/documents/${doc.a}/share`, sam, {}), at(doc.a));
    assert.equal(made.status, 201, "in A, where he holds it, a link is made as before");
    assert.equal((await call(route.DELETE, request("DELETE", `/api/documents/${doc.a}/share`, sam), at(doc.a))).status, 200);
  });
});

describe("the newsletter's public image route (F5)", () => {
  const serve = (name: string) =>
    call((require("../src/app/api/newsletter/assets/[name]/route") as typeof import("../src/app/api/newsletter/assets/[name]/route")).GET, request("GET", `/api/newsletter/assets/${name}`, null), { name }); // eslint-disable-line @typescript-eslint/no-require-imports

  test("an image uploaded for a newsletter is served without a sign-in; any other stored image is not", async () => {
    const { POST } = require("../src/app/api/newsletter/assets/route") as typeof import("../src/app/api/newsletter/assets/route"); // eslint-disable-line @typescript-eslint/no-require-imports
    const form = new FormData();
    form.append("file", new File([PNG], "banner.png", { type: "image/png" }));
    const up = await call(POST, request("POST", "/api/newsletter/assets", news, form));
    assert.equal(up.status, 201);
    const name = String(up.body.url).split("/").pop()!;
    const got = await serve(name);
    assert.equal(got.status, 200);
    assert.equal(got.headers.get("content-type"), "image/png");

    // What a document attachment, a logo or a helpdesk file is in the store: an image under a random name.
    const other = await uploads().saveUpload(PNG, ".png");
    assert.equal(await uploads().uploadExists(other), true);
    assert.equal((await serve(other)).status, 404, "its name alone no longer opens it");
    assert.equal((await serve("0".repeat(32) + ".png")).status, 404);
  });

  test("images already in use before the upgrade are recorded once: what a newsletter refers to, never an attachment", async () => {
    const legacy = await uploads().saveUpload(PNG, ".png");
    const attachment = await uploads().saveUpload(PNG, ".jpg");
    const unreferenced = await uploads().saveUpload(PNG, ".gif");
    backfilled.push(legacy, attachment, unreferenced);
    await db().pool().query("INSERT INTO attachments (document_id, filename, stored_name, mime_type, size) VALUES ($1, 'scan.jpg', $2, 'image/jpeg', 72)", [doc.secret, attachment]);
    await db().pool().query("INSERT INTO newsletters (subject, body, status) VALUES ($1, $2, 'sent')", [
      `${STAMP} March news`,
      `![banner](/api/newsletter/assets/${legacy})\n\n![x](https://docs.example.test/api/newsletter/assets/${attachment})`,
    ]);
    for (const n of [legacy, attachment, unreferenced]) assert.equal((await serve(n)).status, 404, "not served before the backfill");
    await db().backfillNewsletterAssets(db().pool());
    assert.equal((await serve(legacy)).status, 200, "the sent newsletter's image keeps loading in its readers' inboxes");
    assert.equal((await serve(attachment)).status, 404, "a document attachment is never made public by a reference to it");
    assert.equal((await serve(unreferenced)).status, 404);
    // Running it again changes nothing.
    assert.equal(await db().backfillNewsletterAssets(db().pool()), 0);
  });
});
