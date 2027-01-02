// The review queue (1.29.13): who sees what waits, the change that was shown
// is the one decided about, an answer reaches its person once, documents due
// are confirmed one by one or together and taken back, and Analytics names
// nothing its reader can't open. Rights first: a reader, a writer, somebody
// who reviews for one space only, the author, and an administrator.
//
// lib/mailer is stubbed for the library that sends: an email is a row in `sent`.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/review-queue.test.ts

process.env.COMPASSDOCS_SECRET_KEY ||= "1f".repeat(32);

import "./support/ee-stub";
import { call, fixtures, request } from "./support/route-harness";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { parseCsv } from "../src/lib/csv";
import { changedPlaces, parseReviewKey, type ChangeDetail } from "../src/lib/review-shared";

const sent: { to: string; subject: string; text: string; html: string; kind: string }[] = [];
{
  const swap = (name: string, over: Record<string, unknown>) => {
    const file = require.resolve(path.join(__dirname, "..", "src", "lib", `${name}.ts`));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const real = require(file) as Record<string, unknown>;
    require.cache[file]!.exports = { ...real, ...over };
  };
  swap("mail-config", { mailConfigured: async () => true });
  swap("mailer", {
    sendMail: async (to: string[], subject: string, text: string, html: string, _a: unknown, _b: unknown, opts: { kind: string }) => {
      sent.push({ to: to.join(","), subject, text, html, kind: opts?.kind });
    },
  });
}

/* eslint-disable @typescript-eslint/no-require-imports */
const db = require("../src/lib/db") as typeof import("../src/lib/db");
const { reviewQueue, reviewWaiting } = require("../src/lib/review-queue") as typeof import("../src/lib/review-queue");
const { getUserById } = db;
const prefs = require("../src/lib/notify-policy") as typeof import("../src/lib/notify-policy");
const { emptyPrefs } = require("../src/lib/notify-policy-shared") as typeof import("../src/lib/notify-policy-shared");
const api = {
  item: require("../src/app/api/review/[item]/route") as typeof import("../src/app/api/review/[item]/route"),
  still: require("../src/app/api/review/still-correct/route") as typeof import("../src/app/api/review/still-correct/route"),
  change: require("../src/app/api/change-requests/[id]/route") as typeof import("../src/app/api/change-requests/[id]/route"),
  suggestion: require("../src/app/api/suggestions/[id]/route") as typeof import("../src/app/api/suggestions/[id]/route"),
  notifications: require("../src/app/api/notifications/route") as typeof import("../src/app/api/notifications/route"),
  analytics: require("../src/app/api/analytics/route") as typeof import("../src/app/api/analytics/route"),
  analyticsDoc: require("../src/app/api/analytics/doc/[id]/route") as typeof import("../src/app/api/analytics/doc/[id]/route"),
  csv: require("../src/app/api/analytics/csv/route") as typeof import("../src/app/api/analytics/csv/route"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

const S = `rq${Date.now()}`;
const fx = fixtures(S);
const uid: Record<string, number> = {};
const session: Record<string, string> = {};
let spaceA = 0;
let spaceB = 0;

const REVIEWS = ["change_request.read", "change_request.decide", "suggestion.review", "document.read_draft", "space.author", "document.update", "document.review_manage"];
const user = async (tag: string) => (await getUserById(uid[tag])) as never;
const get = (route: (r: any, c: any) => Promise<any>, tag: string, params: Record<string, string> = {}, qs = "") => call(route, request("GET", `/x${qs}`, session[tag]), params);
const item = (tag: string, key: string) => get(api.item.GET, tag, { item: key });
const send = (route: (r: any, c: any) => Promise<any>, method: string, tag: string, body: unknown, params: Record<string, string> = {}) => call(route, request(method, "/x", session[tag], body), params);
const decide = (tag: string, id: number, body: Record<string, unknown>) => send(api.change.PATCH, "PATCH", tag, body, { id: String(id) });
const answer = (tag: string, id: number, body: Record<string, unknown>) => send(api.suggestion.PATCH, "PATCH", tag, body, { id: String(id) });
const bells = async (to: string, kind: string) =>
  (await db.pool().query<{ id: number; title: string; body: string; link: string }>("SELECT id, title, body, link FROM notifications WHERE user_id = $1 AND kind = $2 ORDER BY id", [uid[to], kind])).rows;
const mailTo = (tag: string, about = "") => sent.filter((m) => m.to === `${S}-${tag}@example.test` && `${m.subject} ${m.text}`.includes(about));
async function settled(done: () => Promise<boolean> | boolean) {
  for (let i = 0; i < 60; i++) {
    if (await done()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
}
/** Long enough for a second notice to have come, had there been one. */
const quiet = () => new Promise((r) => setTimeout(r, 400));

async function doc(spaceId: number, title: string, content = "First line.\n\nSecond line.", status: "draft" | "published" = "published") {
  return fx.doc(spaceId, `${title} ${S}`, status, content);
}
async function change(docId: number, over: Partial<{ title: string; content: string; summary: string; space_id: number | null; by: string; note: string }> = {}) {
  const live = (await db.getDocument(docId))!;
  const cr = await db.createChangeRequest({
    kind: "edit",
    document_id: docId,
    title: over.title ?? live.title,
    content: over.content ?? `${live.content}\n\nThird line.`,
    summary: over.summary ?? live.summary,
    tags: live.tags,
    type: live.type,
    target_status: "published",
    space_id: over.space_id ?? null,
    note: over.note ?? "",
    created_by: uid[over.by ?? "author"],
  } as never);
  return typeof cr === "number" ? cr : (cr as { id: number }).id;
}
async function suggest(by: string, document_id: number | null, body: string, proposed_title = "") {
  const sg = (await db.createSuggestion({ document_id, body, proposed_title, created_by: uid[by] } as never)) as unknown;
  return typeof sg === "number" ? sg : (sg as { id: number }).id;
}
async function due(docId: number, days = 30) {
  const r = await db.pool().query<{ at: string }>(
    "UPDATE documents SET review_interval_days = $2, review_due_at = now() - interval '2 days', last_reviewed_at = now() - interval '40 days', last_reviewed_by = 'Mara', review_reminded_at = now() - interval '1 day' WHERE id = $1 RETURNING review_due_at AS at",
    [docId, days]
  );
  return new Date(r.rows[0].at).toISOString();
}

before(async () => {
  await db.getSetting("__schema_bootstrap__");
  for (const tag of ["reader", "writer", "rev", "rev2", "author", "helper", "analyst"]) uid[tag] = await fx.user(tag);
  uid.admin = await fx.user("admin", "admin");
  spaceA = await fx.space("Alpha", "private");
  spaceB = await fx.space("Beta", "private");
  const all = ["reader", "writer", "rev", "rev2", "author", "helper", "analyst"].map((t) => uid[t]);
  await fx.groupFor(spaceA, "gA", all);
  await fx.groupFor(spaceB, "gB", all);
  await fx.grant("writer", uid.writer, ["document.read_draft", "space.author", "document.update"], spaceA);
  await fx.grant("rev", uid.rev, REVIEWS, spaceA);
  await fx.grant("rev2", uid.rev2, REVIEWS, spaceA);
  await fx.grant("analyst", uid.analyst, ["analytics.read", "analytics.document_read"]);
  for (const tag of Object.keys(uid)) session[tag] = await fx.session(uid[tag]);
});

after(async () => {
  await db.pool().query("DELETE FROM search_events WHERE query LIKE $1", [`%${S}%`]);
  await db.pool().query("DELETE FROM suggestions WHERE created_by = ANY($1::int[])", [fx.userIds]);
  await db.pool().query("DELETE FROM change_requests WHERE created_by = ANY($1::int[]) OR reviewed_by = ANY($1::int[])", [fx.userIds]);
  await fx.cleanup();
  await db.pool().end();
});

describe("what waits for whom", () => {
  const ids: Record<string, number> = {};
  before(async () => {
    ids.docA = await doc(spaceA, "Alpha page");
    ids.docB = await doc(spaceB, "Beta secret");
    ids.crA = await change(ids.docA);
    ids.crB = await change(ids.docB);
    ids.sgA = await suggest("helper", ids.docA, "The phone number is wrong.");
    ids.sgB = await suggest("helper", ids.docB, "Beta needs a picture.");
    ids.sgFree = await suggest("helper", null, "A page about parking.", `Parking ${S}`);
    await due(ids.docA);
    await due(ids.docB);
  });

  const keys = async (tag: string) => {
    const q = await reviewQueue(await user(tag), { limit: 200, q: S });
    return [...q.changes.rows, ...q.suggestions.rows, ...q.due.rows].map((r) => r.key).sort();
  };

  test("a reviewer for one space sees that space's work and nothing of a space they can merely read", async () => {
    assert.deepEqual(await keys("rev"), [`changes-${ids.crA}`, `due-${ids.docA}`, `suggestions-${ids.sgA}`, `suggestions-${ids.sgFree}`].sort());
    assert.equal((await item("rev", `changes-${ids.crB}`)).status, 404);
    assert.equal((await item("rev", `suggestions-${ids.sgB}`)).status, 404);
    assert.equal((await item("rev", `due-${ids.docB}`)).status, 404);
    // The numbers on the sidebar and the dashboard are the same work.
    const w = await reviewWaiting(await user("rev"), 50);
    const q = await reviewQueue(await user("rev"), { limit: 200 });
    assert.equal(w.changes.total, q.changes.total);
    assert.equal(w.suggestions.total, q.suggestions.total);
    assert.ok(![...w.changes.rows, ...w.suggestions.rows].some((r) => r.title.includes("Beta")));
  });

  test("a writer gets the documents due where they look after drafts; a reader gets nothing", async () => {
    assert.deepEqual(await keys("writer"), [`due-${ids.docA}`]);
    assert.equal((await item("writer", `changes-${ids.crA}`)).status, 404);
    const d = await item("writer", `due-${ids.docA}`);
    assert.equal(d.status, 200);
    assert.equal(d.body.detail.can, false, "looking after reviews is its own right");
    assert.deepEqual(await keys("reader"), []);
    for (const k of [`changes-${ids.crA}`, `suggestions-${ids.sgA}`, `suggestions-${ids.sgFree}`, `due-${ids.docA}`]) assert.equal((await item("reader", k)).status, 404, k);
    // The author has the document, not the queue.
    assert.equal((await item("author", `changes-${ids.crA}`)).status, 404);
  });

  test("an administrator sees both spaces, and a filter finds by name, title and space", async () => {
    const mine = await keys("admin");
    for (const k of [`changes-${ids.crA}`, `changes-${ids.crB}`, `suggestions-${ids.sgB}`, `due-${ids.docB}`]) assert.ok((mine as string[]).includes(k), k);
    const byName = await reviewQueue(await user("admin"), { limit: 50, q: `author ${S}` });
    assert.deepEqual(byName.changes.rows.map((r) => r.id).sort(), [ids.crA, ids.crB].sort());
    const one = await reviewQueue(await user("admin"), { limit: 1, q: S, show: "changes" });
    assert.equal(one.changes.rows.length, 1);
    assert.equal(one.changes.total, 2, "the total is everything that matches");
    assert.equal(one.due.rows.length, 0);
    assert.ok(one.due.total >= 2, "the other kinds still say how many");
  });

  test("the list says how much a change is, and the detail carries what a decision needs", async () => {
    const q = await reviewQueue(await user("rev"), { limit: 50, q: "Alpha page" });
    assert.equal(q.changes.rows[0].what, "1 change");
    const d = (await item("rev", `changes-${ids.crA}`)).body.detail as ChangeDetail;
    assert.equal(d.live.content, "First line.\n\nSecond line.");
    assert.equal(d.content, "First line.\n\nSecond line.\n\nThird line.");
    assert.equal(d.can, true);
    assert.equal(d.own, false);
    assert.ok(d.seen.length > 20);
    assert.equal((await item("rev", "changes-0")).status, 404);
    assert.equal((await item("rev", "changes-abc")).status, 404);
  });

  test("a change that also moves the document to a space they don't review can't be decided, and a hidden space isn't named", async () => {
    const hidden = await fx.space("Hidden", "private");
    const cr = await change(await doc(spaceA, "Mover"), { space_id: hidden });
    const d = (await item("rev", `changes-${cr}`)).body.detail as ChangeDetail;
    assert.equal(d.can, false);
    assert.equal(d.moves_to, "another space");
    assert.ok(!JSON.stringify(d).includes("Hidden"));
    assert.ok([403, 404].includes((await decide("rev", cr, { action: "approve" })).status));
    const toB = await change(await doc(spaceA, "Mover two"), { space_id: spaceB });
    const b = (await item("rev", `changes-${toB}`)).body.detail as ChangeDetail;
    assert.equal(b.can, false);
    assert.equal((await decide("rev", toB, { action: "reject", note: "no" })).status, 403);
  });

  test("a suggestion about a document that is a draft again is named only to who reads drafts there", async () => {
    await fx.grant("sg-only", uid.helper, ["suggestion.review"], spaceA);
    const d = await doc(spaceA, "Unpublished");
    const sg = await suggest("author", d, "Fix it.");
    assert.equal((await item("helper", `suggestions-${sg}`)).status, 200);
    await db.pool().query("UPDATE documents SET status = 'draft' WHERE id = $1", [d]);
    assert.equal((await item("helper", `suggestions-${sg}`)).status, 404);
    assert.ok(!(await keys("helper")).includes(`suggestions-${sg}`));
    assert.equal((await item("rev", `suggestions-${sg}`)).status, 200);
  });
});

describe("deciding a change", () => {
  test("the change that was shown is the one decided about", async () => {
    const d = await doc(spaceA, "Seen");
    const cr = await change(d);
    const first = (await item("rev", `changes-${cr}`)).body.detail as ChangeDetail;
    await db.updateDocument(d, { content: "First line, edited meanwhile.\n\nSecond line.", author: "Someone else" } as never);
    for (const action of ["approve", "reject"]) {
      const r = await decide("rev", cr, { action, note: "ok", seen: first.seen });
      assert.equal(r.status, 409, action);
      assert.equal(r.body.changed, true);
    }
    assert.equal((await db.getChangeRequest(cr))!.status, "pending", "nothing was decided");
    assert.match((await db.getDocument(d))!.content, /edited meanwhile/);
    const again = (await item("rev", `changes-${cr}`)).body.detail as ChangeDetail;
    assert.notEqual(again.seen, first.seen);
    assert.equal(again.edited_since?.by, "Someone else");
    assert.match(again.live.content, /edited meanwhile/);
    assert.equal((await decide("rev", cr, { action: "approve", seen: again.seen })).status, 200);
    assert.match((await db.getDocument(d))!.content, /Third line/);
  });

  test("a call that shows nothing (the API without `seen`) decides as it always did", async () => {
    const cr = await change(await doc(spaceA, "No mark"));
    assert.equal((await decide("rev", cr, { action: "approve" })).status, 200);
  });

  test("sent back: the author reads why, by bell and by email, once", async () => {
    const d = await doc(spaceA, "Expenses");
    const cr = await change(d);
    const why = "Finance has to agree first: see <b>[here](https://evil.example)</b>.";
    assert.equal((await decide("rev", cr, { action: "reject", note: "x".repeat(1001) })).status, 400);
    sent.length = 0;
    const seen = (await item("rev", `changes-${cr}`)).body.detail.seen;
    const both = await Promise.all([decide("rev", cr, { action: "reject", note: why, seen }), decide("rev2", cr, { action: "reject", note: "Mine", seen })]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], "one of two reviewers decides");
    const note = both[0].status === 200 ? why : "Mine";
    await settled(() => mailTo("author", "Expenses").length > 0);
    await quiet();
    const mail = mailTo("author", "Expenses");
    assert.equal(mail.length, 1, "one email");
    assert.match(mail[0].subject, /sent back "Expenses/);
    assert.equal(mail[0].kind, "review_answer");
    assert.ok(mail[0].text.includes(note), mail[0].text);
    assert.ok(!mail[0].html.includes('href="https://evil.example'), "a reason is text, never a link");
    assert.ok(!mail[0].html.includes("{{"), mail[0].html);
    const rows = (await bells("author", "cr_resolved")).filter((b) => b.link === `/doc/${d}`);
    assert.equal(rows.length, 1);
    assert.match(rows[0].title, /sent back "Expenses/);
    assert.equal(rows[0].body, note);
    assert.equal((await decide("rev", cr, { action: "approve" })).body.error, "This change was already sent back.");
    const gone = await item("rev", `changes-${cr}`);
    assert.equal(gone.status, 409);
    assert.match(gone.body.error, /sent this back already/);
  });

  test("sent back: the author's own text is theirs to go on from, and nobody else's (1.44.6)", async () => {
    const id = await doc(spaceA, "Reopen");
    const live = (await db.getDocument(id))!;
    const cr = await change(id, { title: "Mine", content: "My own words.", note: "Please look" });
    assert.equal(await db.sentBackChange(id, uid.author), null, "not while it waits");
    assert.equal(await db.sentBackChange(id, uid.author, cr), null);
    assert.equal((await decide("admin", cr, { action: "reject", note: "The dates are last year's." })).status, 200);
    const back = (await db.sentBackChange(id, uid.author))!;
    assert.deepEqual([back.id, back.title, back.content, back.review_note, back.changed_since], [cr, "Mine", "My own words.", "The dates are last year's.", false]);
    assert.ok(back.reviewer_name);
    assert.equal(await db.sentBackChange(id, uid.admin), null, "theirs alone");
    assert.equal(await db.sentBackChange(id, uid.admin, cr), null, "by its number too");
    assert.equal(await db.sentBackChange(await doc(spaceA, "Another"), uid.author, cr), null, "only on its own document");

    // Somebody else saves the document: still theirs, and it says so.
    await db.updateDocument(id, { title: live.title, type: live.type, status: "published", content: "Changed by another.", summary: "", tags: [], author: "Somebody Else", versionNote: "x" } as never);
    assert.equal((await db.sentBackChange(id, uid.author))?.changed_since, true);
    // Sent again: the page stops reminding, and the address still opens the older text.
    const again = await change(id, { content: "My own words, better." });
    assert.equal(await db.sentBackChange(id, uid.author), null);
    assert.equal((await db.sentBackChange(id, uid.author, cr))?.content, "My own words.");
    // Approved: nothing to go on from.
    assert.equal((await decide("admin", again, { action: "approve", note: "" })).status, 200);
    assert.equal(await db.sentBackChange(id, uid.author), null);
    assert.equal(await db.sentBackChange(id, uid.author, again), null);
  });

  test("approved: one email too, and a double press approves once", async () => {
    const d = await doc(spaceA, "Travel");
    const cr = await change(d);
    sent.length = 0;
    const both = await Promise.all([decide("rev", cr, { action: "approve", note: "Clear, thanks" }), decide("rev", cr, { action: "approve", note: "Clear, thanks" })]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
    await settled(() => mailTo("author", "Travel").length > 0);
    await quiet();
    assert.equal(mailTo("author", "Travel").length, 1);
    assert.match(mailTo("author", "Travel")[0].subject, /approved "Travel/);
    assert.ok(mailTo("author", "Travel")[0].text.includes("Clear, thanks"));
    assert.equal((await bells("author", "cr_resolved")).filter((b) => b.link === `/doc/${d}`).length, 1);
  });

  test("the email follows the author's own choice; the bell stays", async () => {
    await prefs.saveUserNotifyPrefs(uid.author, { ...emptyPrefs(), channels: { cr_resolved: { email: false } } });
    try {
      const d = await doc(spaceA, "Quiet");
      const cr = await change(d);
      sent.length = 0;
      assert.equal((await decide("rev", cr, { action: "reject", note: "Not yet" })).status, 200);
      await settled(async () => (await bells("author", "cr_resolved")).some((b) => b.link === `/doc/${d}`));
      await quiet();
      assert.equal(mailTo("author", "Quiet").length, 0);
    } finally {
      await prefs.saveUserNotifyPrefs(uid.author, emptyPrefs());
    }
  });

  test("one's own change: a reviewer may decide it as before, and is not written to about it; a writer may not", async () => {
    const d = await doc(spaceA, "Own");
    const cr = await change(d, { by: "rev" });
    assert.equal(((await item("rev", `changes-${cr}`)).body.detail as ChangeDetail).own, true);
    sent.length = 0;
    assert.equal((await decide("rev", cr, { action: "approve" })).status, 200);
    await quiet();
    assert.equal(mailTo("rev").length, 0);
    assert.equal((await bells("rev", "cr_resolved")).filter((b) => b.link === `/doc/${d}`).length, 0);
    const theirs = await change(d, { by: "writer" });
    assert.equal((await decide("writer", theirs, { action: "approve" })).status, 403);
    assert.equal((await decide("reader", theirs, { action: "reject", note: "x" })).status, 403);
    assert.equal((await db.getChangeRequest(theirs))!.status, "pending");
  });
});

describe("answering a suggestion", () => {
  test("Mark done thanks them; a reply goes in the reviewer's words; a second answer reaches nobody", async () => {
    const d = await doc(spaceA, "Runbook");
    const one = await suggest("author", d, "The number is wrong");
    sent.length = 0;
    const both = await Promise.all([answer("rev", one, { action: "accept" }), answer("rev2", one, { action: "dismiss", reply: "No" })]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 404]);
    const reply = both[0].status === 200 ? "Thanks, done." : "No";
    await settled(() => mailTo("author").length > 0);
    await quiet();
    assert.equal(mailTo("author").length, 1);
    assert.ok(mailTo("author")[0].text.includes(reply));
    assert.ok(mailTo("author")[0].text.includes(`Runbook ${S}`));
    assert.ok(!mailTo("author")[0].html.includes("{{"));
    const bell = (await bells("author", "suggestion_answered")).at(-1)!;
    assert.equal(bell.body, reply);
    assert.equal(bell.link, `/doc/${d}`);
    const row = (await db.pool().query("SELECT reply FROM suggestions WHERE id = $1", [one])).rows[0];
    assert.equal(row.reply, reply);
    const audited = await db.pool().query("SELECT action FROM audit_log WHERE target_type = 'suggestion' AND target_id = $1", [String(one)]);
    assert.equal(audited.rows.length, 1);
  });

  test("closed without a word tells nobody, and neither does one's own", async () => {
    const d = await doc(spaceA, "Silent");
    sent.length = 0;
    const before = (await bells("author", "suggestion_answered")).length;
    assert.equal((await answer("rev", await suggest("author", d, "Hm"), { action: "dismiss" })).status, 200);
    assert.equal((await answer("rev", await suggest("rev", d, "My own"), { action: "accept" })).status, 200);
    await quiet();
    assert.equal(sent.length, 0);
    assert.equal((await bells("author", "suggestion_answered")).length, before);
    assert.equal((await bells("rev", "suggestion_answered")).length, 0);
  });

  test("someone who can't open the document any more hears back without its title or a link", async () => {
    const outsider = (uid.outsider = await fx.user("outsider"));
    const d = await doc(spaceA, "Private title");
    const sg = await suggest("outsider", d, "Look at this");
    sent.length = 0;
    assert.equal((await answer("rev", sg, { action: "dismiss", reply: "We keep it as it is." })).status, 200);
    await settled(() => mailTo("outsider").length > 0);
    assert.equal(mailTo("outsider").length, 1);
    assert.ok(mailTo("outsider")[0].text.includes("We keep it as it is."));
    for (const part of [mailTo("outsider")[0].subject, mailTo("outsider")[0].text, mailTo("outsider")[0].html]) {
      assert.ok(!part.includes("Private title"), part);
      assert.ok(!part.includes(`/doc/${d}`), part);
    }
    const bell = (await bells("outsider", "suggestion_answered"))[0];
    assert.ok(!bell.title.includes("Private title"));
    assert.equal(bell.link, "");
    assert.ok(outsider);
  });

  test("only who reviews suggestions in that space, with a reply of a sane length", async () => {
    const sg = await suggest("author", await doc(spaceB, "Beta page"), "Hello");
    assert.equal((await answer("rev", sg, { action: "accept" })).status, 404);
    assert.equal((await answer("reader", sg, { action: "accept" })).status, 403);
    assert.equal((await answer("admin", sg, { action: "accept", reply: "x".repeat(1001) })).status, 400);
    assert.equal((await answer("admin", sg, { action: "accept", reply: 7 })).status, 200, "a reply that is no text counts as none");
  });
});

describe("still correct", () => {
  const still = (tag: string, body: unknown) => send(api.still.POST, "POST", tag, body);
  const state = async (id: number) =>
    (await db.pool().query("SELECT review_due_at, review_reminded_at, last_reviewed_at, last_reviewed_by, review_interval_days FROM documents WHERE id = $1", [id])).rows[0];

  test("several at once, only where the person looks after reviews, and Undo puts every date back", async () => {
    const [a, b, elsewhere] = [await doc(spaceA, "Due one"), await doc(spaceA, "Due two"), await doc(spaceB, "Due beta")];
    const items = [];
    for (const id of [a, b, elsewhere]) items.push({ id, due: await due(id) });
    const was = [await state(a), await state(b), await state(elsewhere)];

    assert.equal((await still("reader", { items })).status, 403);
    assert.equal((await still("writer", { items })).status, 403);
    const r = await still("rev", { items });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.done, [a, b], r.text);
    assert.equal(r.body.skipped.length, 1);
    assert.deepEqual(await state(elsewhere), was[2], "untouched");
    const now = await state(a);
    assert.equal(now.last_reviewed_by, `rev ${S}`);
    assert.ok(new Date(now.review_due_at).getTime() > Date.now() + 28 * 86_400_000);
    assert.equal(now.review_reminded_at, null);
    assert.ok(!(await reviewQueue(await user("rev"), { limit: 200 })).due.rows.some((x) => x.id === a));

    // A second press, or a second person, with the date they were shown: nothing more happens.
    const twice = await still("rev2", { items: items.slice(0, 2) });
    assert.deepEqual(twice.body.done, []);
    assert.equal(twice.body.undo, undefined);
    assert.equal((await state(a)).last_reviewed_by, `rev ${S}`);

    assert.ok(r.body.undo, "Undo is offered");
    assert.equal((await still("rev2", { action: "undo", token: r.body.undo })).status, 409, "the token is one person's");
    // Somebody set another schedule on the second one since: it stays.
    await db.pool().query("UPDATE documents SET review_due_at = now() + interval '90 days' WHERE id = $1", [b]);
    const undone = await still("rev", { action: "undo", token: r.body.undo });
    assert.equal(undone.status, 200);
    assert.deepEqual(undone.body.done, [a]);
    assert.equal(undone.body.skipped[0].reason, "changed since");
    assert.deepEqual(await state(a), was[0]);
    assert.equal((await still("rev", { action: "undo", token: r.body.undo })).status, 409, "once");
  });

  test("two people at the same moment: one of them checks it", async () => {
    const id = await doc(spaceA, "Race");
    const items = [{ id, due: await due(id) }];
    const both = await Promise.all([still("rev", { items }), still("rev2", { items })]);
    assert.equal(both.flatMap((r) => r.body.done).length, 1);
  });

  test("a document that isn't due, a draft, and nonsense are left alone", async () => {
    const id = await doc(spaceA, "Later");
    await db.pool().query("UPDATE documents SET review_interval_days = 30, review_due_at = now() + interval '3 days' WHERE id = $1", [id]);
    const at = new Date((await state(id)).review_due_at).toISOString();
    assert.deepEqual((await still("rev", { items: [{ id, due: at }] })).body.done, []);
    const draft = await doc(spaceA, "Draft due", "x", "draft");
    assert.deepEqual((await still("rev", { items: [{ id: draft, due: await due(draft) }] })).body.done, []);
    for (const items of [undefined, [], [{ id: "1", due: at }], [{ id, due: "soon" }]]) assert.equal((await still("rev", { items })).status, 400);
    assert.equal((await still("rev", { items: Array.from({ length: 201 }, (_, i) => ({ id: i + 1, due: at })) })).status, 400);
    assert.equal((await still("rev", { action: "undo", token: "x.y" })).status, 409);
  });
});

describe("the inbox", () => {
  test("Unread lists what isn't read, and one can be kept as unread; only one's own", async () => {
    await db.insertNotifications([uid.reader], { kind: "comment", title: `First ${S}` } as never);
    await db.insertNotifications([uid.reader], { kind: "comment", title: `Second ${S}` } as never);
    const all = (await get(api.notifications.GET, "reader")).body.items;
    assert.equal(all.length, 2);
    const post = (tag: string, body: unknown) => send(api.notifications.POST, "POST", tag, body);
    assert.equal((await post("reader", { action: "read", id: all[0].id })).body.unread, 1);
    const unread = await get(api.notifications.GET, "reader", {}, "?unread=1");
    assert.deepEqual(unread.body.items.map((i: { id: number }) => i.id), [all[1].id]);
    // Not somebody else's.
    await post("rev", { action: "unread", id: all[0].id });
    assert.equal((await get(api.notifications.GET, "reader")).body.unread, 1);
    assert.equal((await post("reader", { action: "unread", id: all[0].id })).body.unread, 2);
    assert.equal((await post("reader", { action: "nope", id: 1 })).status, 400);
  });
});

describe("analytics", () => {
  const ids: Record<string, number> = {};
  before(async () => {
    ids.open = await fx.doc(spaceA, `=HYPERLINK("https://evil.example") ${S}`, "published", "x", { author: `Pat Open ${S}` });
    ids.draft = await fx.doc(spaceA, `Secret draft ${S}`, "draft", "x", { author: `Dee Draft ${S}` });
    ids.hiddenSpace = await fx.space("Vault", "private");
    ids.hidden = await fx.doc(ids.hiddenSpace, `Vault page ${S}`, "published", "x", { author: `Vic Vault ${S}` });
    await db.pool().query("UPDATE documents SET tags = $2 WHERE id = $1", [ids.open, `Tag-open-${S}`]);
    await db.pool().query("UPDATE documents SET tags = $2 WHERE id = $1", [ids.draft, `Tag-draft-${S}`]);
    await db.pool().query("UPDATE documents SET tags = $2 WHERE id = $1", [ids.hidden, `Tag-vault-${S}`]);
    for (const d of [ids.open, ids.draft, ids.hidden]) await db.pool().query("INSERT INTO doc_views (document_id, user_id, source) SELECT $1, $2, 'app' FROM generate_series(1, 40)", [d, uid.reader]);
    await db.pool().query("INSERT INTO search_events (user_id, query, results, source) SELECT $1, $2, 0, 'search' FROM generate_series(1, 30)", [uid.reader, `+wifi guest ${S}`]);
  });

  test("a draft's title, author and tag reach only who reads drafts there, and so does a hidden space's", async () => {
    const a = await get(api.analytics.GET, "analyst", {}, "?days=7");
    assert.equal(a.status, 200);
    assert.ok(a.text.includes(`Pat Open ${S}`));
    for (const word of [`Secret draft ${S}`, `Dee Draft ${S}`, `Tag-draft-${S}`, `Vault page ${S}`, `Vic Vault ${S}`, `Tag-vault-${S}`]) assert.ok(!a.text.includes(word), word);
    assert.ok(a.body.options.tags.includes(`Tag-open-${S}`));
    assert.ok(a.body.zeroSearches.some((z: { query: string }) => z.query.includes(S)));
    const admin = await get(api.analytics.GET, "admin", {}, `?days=7&space=${spaceA}`);
    assert.ok(admin.text.includes(`Secret draft ${S}`), "an administrator reads drafts");
    // The categories of a space they can't open.
    await db.pool().query("INSERT INTO space_categories (space_id, name) VALUES ($1, $2)", [ids.hiddenSpace, `Hidden cat ${S}`]);
    assert.deepEqual((await get(api.analytics.GET, "analyst", {}, `?days=7&space=${ids.hiddenSpace}`)).body.options.categories, []);
    assert.equal((await get(api.analyticsDoc.GET, "analyst", { id: String(ids.draft) })).status, 404);
    assert.equal((await get(api.analyticsDoc.GET, "analyst", { id: String(ids.open) })).status, 200);
  });

  test("a tag filters by the whole tag", async () => {
    const r = await get(api.analytics.GET, "admin", {}, `?days=7&tag=${encodeURIComponent(`tag-OPEN-${S}`)}`);
    assert.deepEqual(r.body.top.map((d: { id: number }) => d.id), [ids.open]);
    assert.deepEqual((await get(api.analytics.GET, "admin", {}, `?days=7&tag=Tag-op`)).body.top, []);
  });

  test("the CSV: the page's rights, no formulas, and an audit row", async () => {
    for (const tag of ["reader", "writer", "rev"]) {
      assert.equal((await get(api.csv.GET, tag, {}, "?what=pages")).status, 403, tag);
      assert.equal((await get(api.csv.GET, tag, {}, "?what=searches")).status, 403, tag);
    }
    assert.equal((await get(api.csv.GET, "analyst", {}, "?what=people")).status, 400);
    const pages = await get(api.csv.GET, "analyst", {}, `?what=pages&days=7&space=${spaceA}`);
    assert.equal(pages.status, 200);
    assert.match(pages.headers.get("content-type")!, /text\/csv/);
    const p = parseCsv(pages.text);
    assert.deepEqual(p.header.slice(0, 4), ["Document", "Space", "Author", "Status"]);
    const row = p.rows.find((r) => r[2] === `Pat Open ${S}`)!;
    assert.ok(row[0].startsWith("'=HYPERLINK"), row[0]);
    assert.equal(row[5], "40");
    assert.equal(row[6], "1");
    assert.ok(!pages.text.includes("Secret draft"));
    assert.ok(!pages.text.includes("Vault page"));
    const searches = parseCsv((await get(api.csv.GET, "analyst", {}, "?what=searches&days=7")).text);
    const found = searches.rows.find((r) => r[0].includes(S))!;
    assert.ok(found[0].startsWith("'+wifi"), found[0]);
    assert.deepEqual(found.slice(1, 3), ["30", "30"]);
    const audited = await db.pool().query("SELECT COUNT(*)::int AS n FROM audit_log WHERE action = 'analytics.export' AND actor_id = $1", [uid.analyst]);
    assert.equal(audited.rows[0].n, 2);
  });
});

describe("pure parts", () => {
  test("places: a rewritten paragraph is one change, and so is one added or taken out", () => {
    assert.equal(changedPlaces("a", "a"), 0);
    assert.equal(changedPlaces("One.\n\nTwo.\n\nThree.", "One.\n\n2.\n\nThree."), 1);
    assert.equal(changedPlaces("One.\n\nTwo.", "One.\n\nTwo.\n\nThree."), 1);
    assert.equal(changedPlaces("One.\n\nTwo.\n\nThree.", "1.\n\nTwo.\n\n3."), 2);
    assert.equal(changedPlaces("x".repeat(150_000), "y".repeat(150_000)), null);
  });
  test("the key of one thing", () => {
    assert.deepEqual(parseReviewKey("due-7"), { kind: "due", id: 7 });
    for (const bad of [null, "", "due", "due-0", "due--1", "users-1", "changes-99999999999", "changes-1;drop"]) assert.equal(parseReviewKey(bad), null, String(bad));
  });
});
