// News (1.29.11): who reads, writes, approves and sends announcements and
// newsletters, the number that is asked about before anything is mailed, and
// that nobody is mailed twice: a double click, two servers, a restart, a retry.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/news.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";

process.env.COMPASSDOCS_SECRET_KEY ||= "7c4f0d5e8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = require("../src/lib/db") as typeof import("../src/lib/db");
const lib = require("../src/lib/announcements") as typeof import("../src/lib/announcements");
const news = require("../src/lib/news") as typeof import("../src/lib/news");
const delivery = require("../src/lib/newsletter-delivery") as typeof import("../src/lib/newsletter-delivery");
const scheduler = require("../src/lib/newsletter-scheduler") as typeof import("../src/lib/newsletter-scheduler");
const helpdeskEmail = require("../src/lib/helpdesk/email") as typeof import("../src/lib/helpdesk/email");
const { MailSendError } = require("../src/lib/mail-m365") as typeof import("../src/lib/mail-m365");
const outbox = require("../src/lib/mail-outbox") as typeof import("../src/lib/mail-outbox");
const policy = require("../src/lib/notify-policy") as typeof import("../src/lib/notify-policy");
const labels = require("../src/lib/audit-labels") as typeof import("../src/lib/audit-labels");
const R = {
  list: require("../src/app/api/admin/announcements/route") as any,
  one: require("../src/app/api/admin/announcements/[id]/route") as any,
  reach: require("../src/app/api/admin/announcements/reach/route") as any,
  go: require("../src/app/api/admin/announcements/[id]/send/route") as any,
  dismiss: require("../src/app/api/announcements/[id]/dismiss/route") as any,
  nl: require("../src/app/api/newsletter/[id]/route") as any,
  nlSubmit: require("../src/app/api/newsletter/[id]/submit/route") as any,
  nlDecide: require("../src/app/api/newsletter/[id]/decision/route") as any,
  nlSend: require("../src/app/api/newsletter/[id]/send/route") as any,
  nlSchedule: require("../src/app/api/newsletter/[id]/schedule/route") as any,
  nlDelivery: require("../src/app/api/newsletter/[id]/delivery/route") as any,
  nlDismiss: require("../src/app/api/newsletter/[id]/dismiss/route") as any,
};
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `news${Date.now().toString(36)}`;
const fx = fixtures(STAMP);
type Who = "admin" | "writer" | "author" | "approver" | "inside" | "muted" | "outside";
const id = {} as Record<Who, number>;
const cookie = {} as Record<Who, string>;
let group = 0;
let empty = 0;
let mailLock: WorkspaceMailLock | null = null;
const SMTP = ["smtp_host", "smtp_from"];
let saved: { key: string; value: string }[] = [];
let outboxFrom = 0;

let mailed: { to: string; subject: string; text: string; html: string }[] = [];
let behave: (to: string) => void | Promise<void> = () => {};
const sender = async (to: string[], subject: string, text: string, html?: string) => {
  await behave(to[0]);
  mailed.push({ to: to[0], subject, text, html: html ?? "" });
};
const sql = async <T = any>(text: string, params: unknown[] = []) => (await db.pool().query(text, params)).rows as T[];
const mine = (title: string) => mailed.filter((m) => m.subject.includes(title));
const address = (who: Who) => `${STAMP}-${who}@example.test`;
const twice = (list: { to: string }[]) => list.map((m) => m.to).filter((a, i, all) => all.indexOf(a) !== i);

const post = (as: Who, body: object) => call(R.list.POST, request("POST", "/api/admin/announcements", cookie[as], body));
const edit = (as: Who, n: number, body: object) => call(R.one.PATCH, request("PATCH", `/api/admin/announcements/${n}`, cookie[as], body), { id: String(n) });
const go = (as: Who, n: number, body: object) => call(R.go.POST, request("POST", `/api/admin/announcements/${n}/send`, cookie[as], body), { id: String(n) });
const nl = (as: Who, route: any, method: string, n: number, body?: object) => call(route[method], request(method, `/api/newsletter/${n}`, cookie[as], body), { id: String(n) });
const feed = async (who: Who, opts: { kind?: "all" | "notices" | "newsletters"; q?: string } = {}) => (await news.newsFor(id[who], { q: STAMP, ...opts })).items.map((i) => i.title);
const board = async (who: Who) => (await db.listActiveAnnouncementsFor(id[who])).map((a) => a.title).filter((t) => t.includes(STAMP));
const title = (t: string) => `${t} ${STAMP}`;
const forGroup = { audience: "groups", group_ids: 0 as unknown };
const rowsOf = (n: number) => sql<{ email: string; state: string }>("SELECT email, state FROM announcement_deliveries WHERE announcement_id = $1 ORDER BY email", [n]);

async function newsletter(t: string, status: string, mode: "all" | "groups" = "groups"): Promise<number> {
  const [r] = await sql("INSERT INTO newsletters (subject, body, author_name, created_by, status, mode, group_ids) VALUES ($1, 'Hello **all**', 'Author', $2, $3, $4, $5) RETURNING id", [
    title(t),
    id.author,
    status,
    mode,
    mode === "groups" ? String(group) : "",
  ]);
  return r.id;
}

before(async () => {
  await db.getSetting("__schema_bootstrap__");
  mailLock = await lockWorkspaceMail("exclusive");
  saved = await sql("SELECT key, value FROM settings WHERE key = ANY($1)", [SMTP]);
  // The notes to approvers and authors go to the outbox and stay there: nothing is sent, and they go at the end.
  outbox.setOutboxForTests({ autoDrain: false });
  outboxFrom = Number((await sql("SELECT COALESCE(max(id), 0) AS n FROM mail_outbox"))[0].n);
  await db.setSetting("smtp_host", "smtp.example.test");
  await db.setSetting("smtp_from", "news@example.test");
  id.admin = await fx.user("admin", "admin");
  for (const w of ["writer", "author", "approver", "inside", "muted", "outside"] as const) id[w] = await fx.user(w);
  for (const w of Object.keys(id) as Who[]) cookie[w] = await fx.session(id[w]);
  await fx.grant("announcer", id.writer, ["announcement.manage"]);
  await db.setUserNewsletterRole(id.author, "contributor");
  await db.setUserNewsletterRole(id.approver, "approver");
  await policy.ensureNotifySchema();
  await sql("INSERT INTO user_notify_prefs (user_id, prefs) VALUES ($1, $2)", [id.muted, JSON.stringify({ channels: { announcement: { email: false }, newsletter: { email: false } } })]);
  const space = await fx.space("s", "private");
  group = await fx.groupFor(space, "Phoenix office", [id.inside, id.muted]);
  empty = await fx.groupFor(await fx.space("s2", "private"), "Nobody", []);
  forGroup.group_ids = [group];
  lib.setAnnouncementSenderForTests(sender as never);
  delivery.setNewsletterSenderForTests(sender as never);
});
beforeEach(() => {
  mailed = [];
  behave = () => {};
});
after(async () => {
  lib.setAnnouncementSenderForTests(null);
  delivery.setNewsletterSenderForTests(null);
  await sql("DELETE FROM announcements WHERE title LIKE $1", [`%${STAMP}%`]);
  await sql("DELETE FROM newsletters WHERE subject LIKE $1", [`%${STAMP}%`]);
  await sql("DELETE FROM mail_outbox WHERE id > $1", [outboxFrom]);
  outbox.setOutboxForTests(null);
  await sql("DELETE FROM settings WHERE key = ANY($1)", [SMTP]);
  for (const s of saved) await db.setSetting(s.key, s.value);
  await mailLock?.release(helpdeskEmail);
  await fx.cleanup();
  await db.pool().end();
});

describe("announcements: who writes and who reads", () => {
  test("only the announcements section posts, counts, changes, sends or deletes", async () => {
    const made = await post("writer", { title: title("Rights"), body: "x", ...forGroup });
    assert.equal(made.status, 201, made.text);
    const n = made.body.announcement.id;
    for (const who of ["inside", "outside", "author", "approver"] as const) {
      assert.equal((await post(who, { title: title("No"), body: "x" })).status, 403, who);
      assert.equal((await call(R.list.GET, request("GET", "/x", cookie[who]))).status, 403);
      assert.equal((await call(R.reach.GET, request("GET", "/x?audience=all", cookie[who]))).status, 403);
      assert.equal((await edit(who, n, { title: "Mine" })).status, 403);
      assert.equal((await go(who, n, { action: "retry" })).status, 403);
      assert.equal((await call(R.one.DELETE, request("DELETE", "/x", cookie[who]), { id: String(n) })).status, 403);
    }
    assert.equal((await call(R.list.GET, request("GET", "/x", cookie.admin))).status, 200);
    assert.equal((await call(R.one.DELETE, request("DELETE", "/x", cookie.admin), { id: String(n) })).status, 200);
  });

  test("one for a group is on its members' dashboards and in their News, and nowhere else", async () => {
    const t = title("Fire drill");
    const { announcement } = (await post("writer", { title: t, body: "At noon.", level: "warning", ...forGroup })).body;
    assert.deepEqual(await board("inside"), [t]);
    assert.deepEqual(await feed("inside"), [t]);
    assert.deepEqual((await news.noticeFor(id.inside, announcement.id))?.groups, [`${STAMP} Phoenix office`]);
    for (const who of ["outside", "writer", "admin"] as const) {
      assert.deepEqual(await board(who), [], who);
      assert.deepEqual(await feed(who), [], who);
      assert.equal(await news.noticeFor(id[who], announcement.id), null);
      assert.equal((await call(R.dismiss.POST, request("POST", "/x", cookie[who]), { id: String(announcement.id) })).status, 404);
    }
    assert.deepEqual(await feed("inside", { q: "noon" }), [t], "searched by its words");
    assert.deepEqual((await news.newsFor(id.outside, { q: "at noon" })).items.filter((i) => i.id === announcement.id), []);
    // Dismissed: off the dashboard, still in News.
    assert.equal((await call(R.dismiss.POST, request("POST", "/x", cookie.inside), { id: String(announcement.id) })).status, 200);
    assert.deepEqual([await board("inside"), await feed("inside")], [[], [t]]);
    // Its group is gone: nobody's, never everybody's.
    await sql("DELETE FROM announcement_groups WHERE announcement_id = $1", [announcement.id]);
    assert.deepEqual([await feed("inside"), await feed("outside")], [[], []]);
  });

  test("one written before 1.29.11 is still everyone's, and one taken down is nobody's until it is put back", async () => {
    const t = title("Old one");
    const [{ id: old }] = await sql("INSERT INTO announcements (title, body, created_by, author_name, created_at) VALUES ($1, 'x', $2, 'T', now() - interval '90 days') RETURNING id", [t, id.admin]);
    assert.ok((await feed("outside")).includes(t));
    assert.equal((await edit("writer", old, { archived: true })).status, 200);
    assert.ok(!(await feed("outside")).includes(t));
    assert.equal((await edit("writer", old, { archived: false })).status, 200);
    // Off the dashboards is not out of News.
    assert.equal((await edit("writer", old, { ended: true })).status, 200);
    assert.deepEqual([(await board("outside")).includes(t), (await feed("outside")).includes(t)], [false, true]);
    await sql("DELETE FROM announcements WHERE id = $1", [old]);
  });
});

describe("the number that is asked about", () => {
  test("counts who the email reaches, sends nothing until it is said back, and asks again when it moved", async () => {
    const reach = async () => (await call(R.reach.GET, request("GET", `/x?audience=groups&groups=${group}`, cookie.writer))).body;
    assert.deepEqual(await reach(), { people: 2, emails: 1 }, "the one who turned it off sees it and isn't mailed");
    const t = title("Counted");
    const body = { title: t, body: "x", ...forGroup, email: true };
    for (const email_people of [undefined, 2, "1", true]) {
      const r = await post("writer", { ...body, email_people });
      assert.deepEqual([r.status, r.body.ask, r.body.people], [409, true, 1], String(email_people));
    }
    // Somebody joins between the question and the answer.
    await db.setGroupMembers(group, [id.inside, id.muted, id.outside]);
    const moved = await post("writer", { ...body, email_people: 1 });
    assert.deepEqual([moved.status, moved.body.people], [409, 2]);
    assert.deepEqual([mailed.length, (await feed("inside")).includes(t)], [0, false], "nothing was posted either");
    const ok = await post("writer", { ...body, email_people: 2 });
    assert.deepEqual([ok.status, ok.body.emailed], [201, 2]);
    assert.deepEqual(mine(t).map((m) => m.to).sort(), [address("inside"), address("outside")]);
    await db.setGroupMembers(group, [id.inside, id.muted]);
    const nobody = await post("writer", { ...body, group_ids: [empty], email_people: 0 });
    assert.equal(nobody.status, 409);
    assert.match(nobody.body.error, /Nobody/);
    // An account turned off is neither counted nor mailed.
    await sql("UPDATE users SET status = 'disabled' WHERE id = $1", [id.inside]);
    assert.deepEqual(await reach(), { people: 1, emails: 0 });
    await sql("UPDATE users SET status = 'active' WHERE id = $1", [id.inside]);
  });

  test("a newsletter's too, and only for whoever may send it", async () => {
    const n = await newsletter("Counted issue", "approved");
    for (const who of ["author", "inside", "outside", "writer"] as const) assert.equal((await nl(who, R.nlSend, "GET", n)).status, 403, who);
    assert.deepEqual((await nl("approver", R.nlSend, "GET", n)).body, { people: 1 });
    const none = await nl("approver", R.nlSend, "POST", n, {});
    assert.deepEqual([none.status, none.body.people], [409, 1]);
    await db.setGroupMembers(group, [id.inside, id.muted, id.outside]);
    assert.deepEqual([(await nl("approver", R.nlSend, "POST", n, { people: 1 })).body.people, mailed.length], [2, 0]);
    await db.setGroupMembers(group, [id.inside, id.muted]);
    const ok = await nl("approver", R.nlSend, "POST", n, { people: 1 });
    assert.deepEqual([ok.status, ok.body.newsletter.status, ok.body.queued], [200, "sent", 1], ok.text);
    assert.deepEqual(mine("Counted issue").map((m) => m.to), [address("inside")]);
  });
});

describe("nobody is mailed twice", () => {
  const many = async (n: number) => {
    const ids: number[] = [];
    for (let i = 0; i < n; i++) ids.push(await fx.user(`p${Date.now().toString(36)}${i}`));
    await db.setGroupMembers(group, ids);
    return ids.length;
  };
  after(() => db.setGroupMembers(group, [id.inside, id.muted]));

  test("Post pressed twice is one announcement and one email each", async () => {
    const people = await many(6);
    const t = title("Pressed twice");
    const body = { title: t, body: "x", ...forGroup, email: true, email_people: people, key: `key-${STAMP}` };
    const both = await Promise.all([post("writer", body), post("writer", body), post("writer", body)]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 200, 201]);
    assert.equal(new Set(both.map((r) => r.body.announcement.id)).size, 1);
    const again = await post("writer", body);
    assert.deepEqual([again.status, again.body.already, again.body.emailed], [200, true, 0]);
    assert.deepEqual([mine(t).length, twice(mine(t))], [people, []]);
    // Somebody else's form may have the same key.
    assert.equal((await post("admin", { ...body, title: title("Theirs"), email: false })).status, 201);
  });

  test("a server that stopped half way: the rest goes, the one in between is never sent again", async () => {
    const people = await many(5);
    const t = title("Stopped");
    const [{ id: n }] = await sql("INSERT INTO announcements (title, body, created_by, audience, state, posted_at, mail_state, mail_claimed_until) VALUES ($1, 'x', $2, 'groups', 'posted', now(), 'sending', now() + interval '1 minute') RETURNING id", [t, id.writer]);
    const emails = (await sql<{ email: string }>("SELECT email FROM users u JOIN group_members m ON m.user_id = u.id WHERE m.group_id = $1 ORDER BY email", [group])).map((r) => r.email);
    for (const [i, e] of emails.entries()) await sql("INSERT INTO announcement_deliveries (announcement_id, email, state) VALUES ($1, $2, $3)", [n, e, i === 0 ? "sent" : i === 1 ? "sending" : "queued"]);
    await lib.announcementTick();
    assert.equal(mine(t).length, 0, "its hold isn't over yet");
    await sql("UPDATE announcements SET mail_claimed_until = now() - interval '1 second' WHERE id = $1", [n]);
    await Promise.all([lib.announcementTick(), lib.announcementTick()]);
    assert.deepEqual(mine(t).map((m) => m.to).sort(), emails.slice(2));
    assert.deepEqual((await rowsOf(n)).map((r) => r.state), ["sent", "unsure", ...Array(people - 2).fill("sent")]);
    // Trying again has nothing to try: what may have gone out isn't failed.
    assert.equal((await go("writer", n, { action: "retry" })).status, 409);
  });

  test("retry sends only what was refused", async () => {
    const people = await many(4);
    const t = title("Refused");
    const emails = (await sql<{ email: string }>("SELECT email FROM users u JOIN group_members m ON m.user_id = u.id WHERE m.group_id = $1 ORDER BY email", [group])).map((r) => r.email);
    behave = (to) => {
      if (to === emails[0]) throw new MailSendError("No such mailbox.", { status: 400 } as never);
      if (to === emails[1]) throw new Error("connection terminated unexpectedly");
    };
    const r = await post("writer", { title: t, body: "x", ...forGroup, email: true, email_people: people });
    const n = r.body.announcement.id;
    assert.deepEqual((await rowsOf(n)).map((x) => x.state), ["failed", "unsure", "sent", "sent"]);
    const [seen] = (await call(R.list.GET, request("GET", "/x", cookie.writer))).body.announcements.filter((a: any) => a.id === n);
    assert.deepEqual([seen.mail.sent, seen.mail.failed, seen.mail.unsure, seen.mail.error], [2, 1, 1, "No such mailbox."]);
    behave = () => {};
    mailed = [];
    const both = await Promise.all([go("writer", n, { action: "retry" }), go("writer", n, { action: "retry" })]);
    assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]);
    assert.deepEqual(mine(t).map((m) => m.to), [emails[0]]);
  });

  test("a newsletter: Send pressed three times at once, then again, and once by two approvers", async () => {
    const people = await many(6);
    const n = await newsletter("Send thrice", "approved");
    const all = await Promise.all((["approver", "approver", "admin"] as const).map((w) => nl(w, R.nlSend, "POST", n, { people })));
    assert.deepEqual(all.map((r) => r.status).sort(), [200, 409, 409], all.map((r) => r.text).join());
    assert.deepEqual([mine("Send thrice").length, twice(mine("Send thrice"))], [people, []]);
    assert.equal((await nl("approver", R.nlSend, "POST", n, { people })).status, 409);
    assert.equal(mine("Send thrice").length, people);
    const [sent] = await sql("SELECT status, sent_count, readers FROM newsletters WHERE id = $1", [n]);
    assert.deepEqual([sent.status, sent.sent_count, sent.readers], ["sent", people, "groups"]);
    assert.equal((await sql("SELECT count(*)::int AS n FROM newsletter_comments WHERE newsletter_id = $1 AND kind = 'sent'", [n]))[0].n, 1);
  });

  test("a newsletter whose server stopped: the rest goes on the next minute, once", async () => {
    await many(4);
    const n = await newsletter("Half sent", "approved");
    const emails = (await sql<{ email: string }>("SELECT email FROM users u JOIN group_members m ON m.user_id = u.id WHERE m.group_id = $1 ORDER BY email", [group])).map((r) => r.email);
    await delivery.startNewsletterSend(n, { subject: title("Half sent"), text: "x", html: "x", from: "", attachments: [] }, emails, { audience: "g", paced: false });
    await sql("UPDATE newsletter_deliveries SET state = 'sending' WHERE newsletter_id = $1 AND email = $2", [n, emails[0]]);
    await Promise.all([delivery.runUnpacedSend(n), delivery.runUnpacedSend(n), delivery.newsletterDeliveryTick()]);
    assert.deepEqual(mine("Half sent").map((m) => m.to).sort(), emails.slice(1));
    const v = (await delivery.newsletterDelivery(n))!;
    assert.deepEqual([v.state, v.sent, v.unsure, v.failed], ["done", 3, 1, 0]);
    assert.equal((await db.getNewsletter(n))!.status, "sent");
  });

  test("scheduled ones come due on two servers at the same moment", async () => {
    const people = await many(12);
    const t = title("Two servers");
    const made = await post("writer", { title: t, body: "x", ...forGroup, email: true, publish_at: new Date(Date.now() + 120_000).toISOString() });
    assert.equal(made.status, 201, made.text);
    const issue = await newsletter("Two servers issue", "approved");
    assert.equal((await nl("approver", R.nlSchedule, "POST", issue, { at: new Date(Date.now() + 120_000).toISOString() })).status, 200);
    await lib.announcementTick();
    await scheduler.sendDueNewsletters();
    assert.deepEqual([mailed.filter((m) => m.subject.includes(STAMP)).length, await feed("inside")].flat().filter((x) => x === t), [], "not yet");
    await sql("UPDATE announcements SET publish_at = now() - interval '1 second' WHERE id = $1", [made.body.announcement.id]);
    await sql("UPDATE newsletters SET scheduled_at = now() - interval '1 second' WHERE id = $1", [issue]);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "news-"));
    const out = path.join(dir, "sent");
    const start = path.join(dir, "start");
    fs.writeFileSync(out, "");
    const child = () =>
      new Promise<void>((resolve, reject) => {
        const p = spawn("npx", ["tsx", "--tsconfig", "./tsconfig.test.json", "test/support/news-tick.ts", out, start], { cwd: path.join(__dirname, ".."), env: process.env, stdio: ["ignore", "inherit", "inherit"] });
        p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
      });
    const both = [child(), child()];
    for (let i = 0; i < 600 && fs.readdirSync(dir).filter((f) => f.endsWith(".ready")).length < 2; i++) await new Promise((r) => setTimeout(r, 50));
    fs.writeFileSync(start, "");
    await Promise.all(both);
    const lines = fs.readFileSync(out, "utf8").trim().split("\n").map((l) => l.split("\t"));
    for (const subject of [t, title("Two servers issue")]) {
      const to = lines.filter((l) => l[1].includes(subject)).map((l) => ({ to: l[0] }));
      assert.deepEqual([to.length, twice(to)], [people, []], subject);
    }
    assert.equal((await db.getNewsletter(issue))!.status, "sent");
    assert.equal((await sql("SELECT count(*)::int AS n FROM audit_log WHERE action = 'announcement.posted' AND target_id = $1", [made.body.announcement.id]))[0].n, 1);
    fs.rmSync(dir, { recursive: true, force: true });
    // A minute later nothing is left to do.
    await lib.announcementTick();
    await scheduler.sendDueNewsletters();
    assert.deepEqual([mine(t).length, mine("Two servers issue").length], [0, 0]);
  });
});

describe("a scheduled announcement until it goes", () => {
  const later = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
  test("is nobody's to read, can be moved, changed, canceled and put back, and goes once", async () => {
    const t = title("Later");
    assert.equal((await post("writer", { title: t, body: "x", ...forGroup, publish_at: later(-5) })).status, 400);
    const n = (await post("writer", { title: t, body: "x", ...forGroup, expires_days: 2, email: true, publish_at: later(60) })).body.announcement.id;
    assert.deepEqual([(await board("inside")).includes(t), (await feed("inside")).includes(t)], [false, false]);
    assert.equal(await news.noticeFor(id.inside, n), null);
    assert.equal((await edit("writer", n, { title: title("Later still"), publish_at: later(90), email: true })).status, 200);
    const [r] = await sql("SELECT title, edited_at, expires_at - publish_at = interval '2 days' AS days FROM announcements WHERE id = $1", [n]);
    assert.deepEqual([r.title, r.edited_at, r.days], [title("Later still"), null, true], "nothing was read yet, so it isn't edited; it still shows two days");
    assert.equal((await edit("writer", n, { archived: true })).status, 200);
    await sql("UPDATE announcements SET publish_at = now() - interval '1 minute' WHERE id = $1", [n]);
    await lib.announcementTick();
    assert.deepEqual([mailed.length, (await sql("SELECT state FROM announcements WHERE id = $1", [n]))[0].state], [0, "scheduled"], "canceled stays canceled");
    assert.equal((await edit("writer", n, { archived: false })).status, 409, "its time has passed");
    assert.equal((await edit("writer", n, { publish_at: later(30) })).status, 200, "a new time puts it back");
    // Now, by hand, asked about like any other.
    assert.deepEqual([(await go("writer", n, { action: "post" })).status, mailed.length], [409, 0]);
    const now = await Promise.all([go("writer", n, { action: "post", email_people: 1 }), go("writer", n, { action: "post", email_people: 1 })]);
    assert.deepEqual(now.map((x) => x.status).sort(), [200, 409]);
    await lib.announcementTick();
    assert.deepEqual(mine("Later still").map((m) => m.to), [address("inside")]);
    assert.equal((await edit("writer", n, { publish_at: later(30) })).status, 409, "posted: its time is over");
    for (const action of ["announcement.scheduled", "announcement.unscheduled", "announcement.edited", "announcement.posted", "announcement.ended", "announcement.email_retried"]) assert.ok(labels.hasActionLabel(action), action);
  });
});

describe("editing an announcement", () => {
  test("changes what everyone reads, says so, mails nobody, and never overwrites another person's change", async () => {
    const t = title("Tpyo");
    const n = (await post("writer", { title: t, body: "x", ...forGroup, email: true, email_people: 1 })).body.announcement.id;
    assert.equal(mine(t).length, 1);
    mailed = [];
    const ok = await edit("admin", n, { title: title("Typo"), body: "See **here**.", base_version: 1 });
    assert.deepEqual([ok.status, ok.body.announcement.title, !!ok.body.announcement.edited_at, ok.body.announcement.version], [200, title("Typo"), true, 2]);
    await lib.announcementTick();
    assert.equal(mailed.length, 0);
    assert.ok((await board("inside")).includes(title("Typo")));
    const late = await edit("writer", n, { body: "Mine", base_version: 1 });
    assert.deepEqual([late.status, late.body.conflict, late.body.announcement.body], [409, true, "See **here**."]);
    // Another audience: the old one stops reading it at once.
    assert.equal((await edit("writer", n, { audience: "groups", group_ids: [empty], base_version: 2 })).status, 200);
    assert.deepEqual([(await board("inside")).includes(title("Typo")), mailed.length], [false, 0]);
    assert.equal((await edit("writer", n, { audience: "groups", group_ids: [] })).status, 400, "no groups is not everyone");
    // A mention card is its reader's, not the section's.
    const [{ id: card }] = await sql("INSERT INTO announcements (title, body, target_user_id) VALUES ($1, 'x', $2) RETURNING id", [title("Mention"), id.inside]);
    assert.equal((await edit("admin", card, { title: "x" })).status, 404);
  });
});

describe("newsletters: write, approve, send, read", () => {
  test("a contributor writes and submits, and can't approve, send or schedule; each step counts once", async () => {
    const n = await newsletter("Steps", "draft");
    assert.equal((await nl("outside", R.nlSubmit, "POST", n, {})).status, 403);
    const two = await Promise.all([nl("author", R.nlSubmit, "POST", n, {}), nl("author", R.nlSubmit, "POST", n, {})]);
    assert.equal(two.filter((r) => r.status === 200).length, 1);
    assert.equal((await sql("SELECT count(*)::int AS n FROM newsletter_comments WHERE newsletter_id = $1 AND kind = 'submitted'", [n]))[0].n, 1);
    const read = (await db.getNewsletter(n))!.updated_at;
    assert.equal((await nl("author", R.nlDecide, "POST", n, { action: "approve" })).status, 403);
    // The author changes it while the approver reads: what is approved is what was read.
    await new Promise((r) => setTimeout(r, 5));
    assert.equal((await nl("author", R.nl, "PATCH", n, { body: "Something else" })).status, 200);
    const stale = await nl("approver", R.nlDecide, "POST", n, { action: "approve", base_updated_at: read });
    assert.deepEqual([stale.status, stale.body.changed], [409, true]);
    const fresh = (await db.getNewsletter(n))!.updated_at;
    assert.equal((await nl("approver", R.nlDecide, "POST", n, { action: "approve", base_updated_at: fresh })).status, 200);
    assert.equal((await nl("author", R.nlSend, "POST", n, { people: 1 })).status, 403);
    assert.equal((await nl("author", R.nlSchedule, "POST", n, { at: new Date(Date.now() + 600_000).toISOString() })).status, 403);
    // Changed after the sender opened it: not sent.
    const opened = (await db.getNewsletter(n))!.updated_at;
    await new Promise((r) => setTimeout(r, 5));
    await nl("approver", R.nl, "PATCH", n, { subject: title("Steps, fixed") });
    const late = await nl("approver", R.nlSend, "POST", n, { people: 1, base_updated_at: opened });
    assert.deepEqual([late.status, late.body.people, mailed.length], [409, undefined, 0]);
    assert.equal((await nl("approver", R.nlSend, "POST", n, { people: 1, base_updated_at: (await db.getNewsletter(n))!.updated_at })).status, 200);
    assert.equal((await nl("approver", R.nl, "PATCH", n, { subject: "x" })).status, 403, "sent is sent");
  });

  test("read by the people it went to, on its page, in News and on the dashboard; not by the others", async () => {
    const n = await newsletter("For Phoenix", "approved");
    assert.equal((await nl("inside", R.nl, "GET", n)).status, 404, "not before it is sent");
    assert.equal((await nl("approver", R.nlSend, "POST", n, { people: 1 })).status, 200);
    const t = title("For Phoenix");
    for (const [who, may] of [["inside", true], ["outside", false], ["writer", false], ["author", true], ["approver", true], ["admin", true]] as const) {
      assert.equal((await nl(who, R.nl, "GET", n)).status, may ? 200 : 404, who);
      assert.equal((await feed(who)).includes(t), who === "inside", `${who}'s News has what was for them`);
      assert.equal((await db.listDashboardNewslettersFor(id[who])).some((x) => x.id === n), who === "inside", who);
    }
    const page = (await nl("inside", R.nl, "GET", n)).body;
    assert.deepEqual([page.comments, page.approver_ids, page.newsletter.group_ids, page.newsletter.audience, page.newsletter.sent_count], [[], [], "", "", 0], "a reader gets the piece, not how it was sent");
    assert.equal((await nl("inside", R.nlDelivery, "GET", n)).body.delivery, null, "nor who it didn't reach");
    assert.equal((await nl("outside", R.nlDelivery, "GET", n)).status, 404);
    assert.equal((await nl("author", R.nlDelivery, "GET", n)).body.delivery.sent, 1);
    assert.equal((await nl("outside", R.nlDismiss, "POST", n)).status, 404);
    assert.equal((await nl("inside", R.nlDismiss, "POST", n)).status, 200);
    assert.deepEqual([(await db.listDashboardNewslettersFor(id.inside)).some((x) => x.id === n), (await feed("inside")).includes(t)], [false, true]);
    assert.equal((await nl("inside", R.nlDismiss, "DELETE", n)).status, 200);
    assert.ok((await db.listDashboardNewslettersFor(id.inside)).some((x) => x.id === n));
  });

  test("one sent to a group before 1.29.11 keeps its address open to everyone, as in the emails already sent", async () => {
    const n = await newsletter("Old issue", "sent");
    await sql("UPDATE newsletters SET sent_at = now() - interval '60 days' WHERE id = $1", [n]);
    assert.equal((await nl("outside", R.nl, "GET", n)).status, 200);
    assert.deepEqual([(await feed("outside")).includes(title("Old issue")), (await feed("inside")).includes(title("Old issue"))], [false, true]);
  });

  test("a schedule can be moved or canceled until it goes, and a send by hand uses it up", async () => {
    const n = await newsletter("Planned", "approved");
    const at = (min: number) => ({ at: new Date(Date.now() + min * 60_000).toISOString() });
    assert.equal((await nl("approver", R.nlSchedule, "POST", n, at(10))).status, 200);
    assert.equal((await nl("approver", R.nlSchedule, "POST", n, at(20))).status, 200);
    assert.equal((await nl("approver", R.nlSchedule, "POST", n, { at: null })).status, 200);
    await scheduler.sendDueNewsletters();
    assert.equal(mine("Planned").length, 0);
    assert.equal((await nl("approver", R.nlSchedule, "POST", n, at(10))).status, 200);
    assert.equal((await nl("approver", R.nlSend, "POST", n, { people: 1 })).status, 200);
    assert.equal((await db.getNewsletter(n))!.scheduled_at, null);
    await scheduler.sendDueNewsletters();
    assert.equal(mine("Planned").length, 1);
  });

  test("a scheduled one that can't go says why once, and waits for a person", async () => {
    const n = await newsletter("No mail", "approved");
    await sql("UPDATE newsletters SET scheduled_at = now() - interval '1 second', group_ids = $2 WHERE id = $1", [n, String(empty)]);
    await Promise.all([scheduler.sendDueNewsletters(), scheduler.sendDueNewsletters()]);
    await scheduler.sendDueNewsletters();
    const notes = await sql("SELECT body FROM newsletter_comments WHERE newsletter_id = $1", [n]);
    assert.deepEqual(notes.map((c) => c.body), ["Scheduled send failed: No recipients matched."]);
    const row = (await db.getNewsletter(n))!;
    assert.deepEqual([row.status, row.scheduled_at], ["approved", null]);
  });
});
