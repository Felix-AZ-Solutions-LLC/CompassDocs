// Bounce handling against the database: a bounce that comes in through the
// inbound pipeline (processInboundEmail) is recorded on the email it is about
// (lib/helpdesk/bounce-record), and on nothing else.
//
//   - a sent outbox row for an agent's reply, then its bounce: the row is
//     marked (and stays `sent`), the message's delivery says it bounced, the
//     outcome is bounce_recorded, no ticket and no message is created,
//     nothing is mailed back, the assignee and the reply's author are told
//     once, and the audit log has one entry;
//   - the same bounce again changes nothing; a delay, then a failure, ends
//     failed, and a later delay never undoes it; a second failure for another
//     recipient adds that recipient and tells the agents once more;
//   - the match is the check: an unknown Message-ID, a recipient the email
//     was not sent to, no recipient named on an email to two people, an email
//     that never went out and one sent more than 30 days ago are all dropped
//     as automatic mail (ignored_auto), exactly as before;
//   - a Resend is its own row with its own Message-ID; a Retry makes what
//     came back before history;
//   - an email with no ticket (a digest) is marked in the outbox, with no
//     ticket effects and no notice;
//   - an out-of-office reply and a success report keep today's behavior;
//   - the desk event, the audit label and the "Last messages" words exist.
//
// Fixtures are this file's own (its accounts, its team, its tickets, the
// outbox rows this process queued), so it runs beside the other files on the
// shared database. Nothing is sent: the outbox rows are marked sent by hand,
// and helpdesk mail goes to a transport that only records it.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-bounce.test.ts

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import { pool, getSetting } from "../src/lib/db";
import { newToken } from "../src/lib/password";
import { fixtureQuery } from "./support/retry";

process.env.COMPASSDOCS_SECRET_KEY ||= "7c4f0d5e8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5";
process.env.COMPASSDOCS_BASE_URL = "https://docs.example.test";

// --- Request scope and licence stubs (as test/helpdesk-channels.test.ts) -------------------

const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.helpdesk-bounce.virtual.js");
const EE_STUB = path.join(__dirname, "stubs", "ee.helpdesk-bounce.virtual.js");
const EE_REAL = path.join(__dirname, "..", "src", "lib", "ee");
{
  const headers = new Module(HEADERS_STUB);
  headers.filename = HEADERS_STUB;
  headers.loaded = true;
  headers.exports = {
    headers: async () => new Headers(),
    cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }),
    draftMode: async () => ({ isEnabled: false }),
  };
  require.cache[HEADERS_STUB] = headers;
  const ee = new Module(EE_STUB);
  ee.filename = EE_STUB;
  ee.loaded = true;
  ee.exports = {
    ee: () => ({ present: true, features: ["helpdesk"] }),
    eePresent: () => true,
    enterpriseLicensed: async () => false,
    featureEnabled: async (f: string) => f === "helpdesk",
    featureEnforced: async (f: string) => f === "helpdesk",
    featureEnabledFrom: (f: string) => f === "helpdesk",
    featureEnforcedFrom: (f: string) => f === "helpdesk",
  };
  require.cache[EE_STUB] = ee;
  const loader = Module as unknown as { _resolveFilename: (request: string, parent: { filename?: string } | null, ...rest: unknown[]) => string };
  const resolveFilename = loader._resolveFilename;
  loader._resolveFilename = function (request: string, parent: { filename?: string } | null, ...rest: unknown[]) {
    if (request === "next/headers") return HEADERS_STUB;
    if (request === "@/lib/ee") return EE_STUB;
    if ((request === "./ee" || request === "../ee" || request === "../../ee") && parent?.filename && path.resolve(path.dirname(parent.filename), request) === EE_REAL) return EE_STUB;
    return resolveFilename.call(this, request, parent, ...rest);
  };
}

// The modules under test load after the stubs.
/* eslint-disable @typescript-eslint/no-require-imports */
const inbound = require("../src/lib/helpdesk/inbound") as typeof import("../src/lib/helpdesk/inbound");
const bounceLib = require("../src/lib/helpdesk/bounce") as typeof import("../src/lib/helpdesk/bounce");
const parse = require("../src/lib/helpdesk/inbound-parse") as typeof import("../src/lib/helpdesk/inbound-parse");
const email = require("../src/lib/helpdesk/email") as typeof import("../src/lib/helpdesk/email");
const notifyMod = require("../src/lib/helpdesk/notify") as typeof import("../src/lib/helpdesk/notify");
const tickets = require("../src/lib/helpdesk/tickets") as typeof import("../src/lib/helpdesk/tickets");
const messages = require("../src/lib/helpdesk/messages") as typeof import("../src/lib/helpdesk/messages");
const access = require("../src/lib/helpdesk/access") as typeof import("../src/lib/helpdesk/access");
const record = require("../src/lib/helpdesk/bounce-record") as typeof import("../src/lib/helpdesk/bounce-record");
const outbox = require("../src/lib/mail-outbox") as typeof import("../src/lib/mail-outbox");
const outboxShared = require("../src/lib/mail-outbox-shared") as typeof import("../src/lib/mail-outbox-shared");
const mailM365 = require("../src/lib/mail-m365") as typeof import("../src/lib/mail-m365");
const labels = require("../src/lib/audit-labels") as typeof import("../src/lib/audit-labels");
const prefsShared = require("../src/lib/helpdesk/notify-prefs-shared") as typeof import("../src/lib/helpdesk/notify-prefs-shared");
const policy = require("../src/lib/notify-policy-shared") as typeof import("../src/lib/notify-policy-shared");
const m365Shared = require("../src/lib/helpdesk/m365-mail-shared") as typeof import("../src/lib/helpdesk/m365-mail-shared");
/* eslint-enable @typescript-eslint/no-require-imports */

import type { InboundEmail } from "../src/lib/helpdesk/inbound-parse";
import type { HelpdeskOutgoingMail } from "../src/lib/helpdesk/email";

// --- Fixtures ---------------------------------------------------------------------------

const STAMP = `hdbounce${Date.now().toString(36)}${Math.floor(Math.random() * 1e5)}`;
const DOMAIN = `${STAMP}.acme.example.com`;
const HELP = `help@${DOMAIN}`;
const CARA = `cara@${STAMP}.customer.example.com`;
const BOB = `bob@${STAMP}.customer.example.com`;
const DAEMON = `mailer-daemon@mx.${DOMAIN}`;
type Person = { id: number; name: string; email: string };
const U: Record<"assignee" | "author" | "admin", Person> = {} as never;
let teamId = 0;
const ticketIds: number[] = [];
const mail: HelpdeskOutgoingMail[] = [];
const deliveries: { userId: number; event: string; title: string; body: string; url: string }[] = [];
let mailLock: WorkspaceMailLock | null = null;

const by = () => ({ actor: { id: U.admin.id, name: U.admin.name, role: "admin" as const } });
const row = async (id: number) => (await pool().query("SELECT * FROM mail_outbox WHERE id = $1", [id])).rows[0];
const audits = async (ids: number[]) =>
  (await pool().query("SELECT actor_name, target_type, target_id, target_label, details FROM audit_log WHERE action = 'helpdesk.email_bounced' AND (details->>'email')::bigint = ANY($1::bigint[]) ORDER BY id", [ids])).rows as {
    actor_name: string;
    target_type: string;
    target_id: string;
    target_label: string;
    details: Record<string, unknown>;
  }[];
const bells = async (userId: number) => (await pool().query("SELECT kind, title, body, link FROM notifications WHERE user_id = $1 ORDER BY id", [userId])).rows as { kind: string; title: string; body: string; link: string }[];
const bounced = () => deliveries.filter((d) => d.event === "reply_bounced");
/** Tickets a bounce could have opened: by this file's stamp in the subject, or from the mail system's address. */
const ticketCount = async () => (await pool().query("SELECT count(*)::int AS n FROM hd_tickets WHERE subject LIKE $1 OR requester_email = $2", [`%${STAMP}%`, DAEMON])).rows[0].n as number;
const messageCount = async (ticketId: number) => (await pool().query("SELECT count(*)::int AS n FROM hd_messages WHERE ticket_id = $1", [ticketId])).rows[0].n as number;
const delivery = async (ticketId: number, messageId: number) => (await messages.listMessages(ticketId, { mailState: true })).find((m) => m.id === messageId)!.mail_delivery;

/** A ticket from an outside requester, assigned, with one public reply by another agent. */
async function ticketWithReply(subject: string, requester = CARA): Promise<{ id: number; number: number; subject: string; token: string; messageId: number }> {
  const t = await tickets.createTicket(
    { subject: `${STAMP} ${subject}`, body: "It does not work.", requester: { id: null, name: "Cara Customer", email: requester }, via: "email", source: "email", team_id: teamId } as never,
    { silent: true }
  );
  ticketIds.push(t.id);
  await pool().query("UPDATE hd_tickets SET assignee_id = $2 WHERE id = $1", [t.id, U.assignee.id]);
  const added = await messages.addMessage(t.id, { kind: "public", body: "Please try again now.", author: { id: U.author.id, name: U.author.name, email: U.author.email }, via: "desk" }, { silent: true });
  const token = (await email.ensureReplyToken(t.id))!;
  return { id: t.id, number: t.number, subject: t.subject, token, messageId: added!.message.id };
}

/**
 * An email in the outbox as the app queues one (the same enqueueMime, a real
 * MIME with its Message-ID), then marked as gone out by hand: nothing here
 * sends mail. Answers the row's id and the Message-ID it carries.
 */
async function outboxEmail(o: {
  to: string[];
  subject: string;
  /** The ticket reply it carries; without it, a workspace email. */
  reply?: { id: number; token: string; messageId: number };
  kind?: string;
  status?: "sent" | "queued" | "failed" | "uncertain" | "accepted";
}): Promise<{ id: number; messageId: string }> {
  const tail = randomBytes(6).toString("hex");
  const messageId = o.reply ? `<hd.${o.reply.token}.${tail}@${DOMAIN}>` : `<${tail}.${STAMP}@${DOMAIN}>`;
  const mime = await mailM365.buildMime({
    from: `"Acme Help" <${HELP}>`,
    to: o.to,
    subject: o.subject,
    text: "Please try again now.",
    messageId,
    headers: { "Auto-Submitted": "auto-generated", ...(o.reply ? { "X-CompassDocs-Helpdesk": "1" } : {}) },
  });
  const id = await outbox.enqueueMime(
    mime,
    { recipients: o.to, subject: o.subject },
    {
      kind: o.kind ?? (o.reply ? "helpdesk_reply" : "digest"),
      ref: o.reply ? { type: "hd_message", id: o.reply.messageId } : null,
      ticketId: o.reply?.id ?? null,
      transport: "smtp",
      envelopeFrom: HELP,
    }
  );
  const status = o.status ?? "sent";
  if (status !== "queued") {
    await pool().query("UPDATE mail_outbox SET status = $2, posted_at = now(), sent_at = CASE WHEN $2 = 'sent' THEN now() END, last_error = CASE WHEN $2 = 'failed' THEN 'Refused.' ELSE '' END WHERE id = $1", [id, status]);
  }
  assert.equal((await row(id)).message_id, messageId, "the row keeps the Message-ID the MIME carries, angle brackets and all");
  return { id, messageId };
}

/** A bounce as the generic webhook hands one over: the notice, the delivery-status part and the original's headers. */
function bounce(o: {
  /** The Message-ID of the email it claims to be about. */
  about: string;
  rcpt?: string[];
  action?: "failed" | "delayed" | "relayed";
  status?: string;
  diagnostic?: string;
  subject?: string;
}): InboundEmail {
  const action = o.action ?? "failed";
  const status = o.status ?? (action === "failed" ? "5.1.1" : action === "delayed" ? "4.4.1" : "2.0.0");
  const diagnostic = o.diagnostic ?? (action === "failed" ? "550 5.1.1 User unknown in virtual mailbox table" : action === "delayed" ? "connect to mx: Connection timed out" : "250 2.0.0 Ok");
  const fields = [`Reporting-MTA: dns; mx.${DOMAIN}`, "", ...(o.rcpt ?? [CARA]).flatMap((r) => [`Final-Recipient: rfc822; ${r}`, `Action: ${action}`, `Status: ${status}`, `Diagnostic-Code: smtp; ${diagnostic}`, ""])];
  return {
    provider: "generic",
    from: { email: DAEMON, name: "Mail Delivery System" },
    to: [{ email: HELP, name: "" }],
    cc: [],
    recipients: [],
    subject: o.subject ?? (action === "delayed" ? `Delayed Mail (still being retried) ${STAMP}` : `Undelivered Mail Returned to Sender ${STAMP}`),
    text: "This is the mail system. Your message could not be delivered to one or more recipients.",
    html: "",
    stripped: "",
    messageId: `${newToken()}@mx.${DOMAIN}`,
    inReplyTo: "",
    references: [],
    headers: { "content-type": 'multipart/report; report-type=delivery-status; boundary="x"', "auto-submitted": "auto-replied" },
    files: [
      { name: "", type: "message/delivery-status", data: Buffer.from(fields.join("\n")) },
      { name: "", type: "text/rfc822-headers", data: Buffer.from(`From: "Acme Help" <${HELP}>\nMessage-ID: ${o.about}\nSubject: Re: your request\n`) },
    ],
  };
}

const take = (e: InboundEmail) => inbound.processInboundEmail(e, { outsideSenders: true, origin: "https://docs.example.test", ip: "203.0.113.61" });

before(async () => {
  // The inbound pipeline reads the workspace's mail configuration, and a file that owns it clears the outbox (test/support/mail-lock).
  mailLock = await lockWorkspaceMail("shared");
  await getSetting("__schema_bootstrap__");
  const names = { assignee: "Ana Kowalski", author: "Tariq Aziz", admin: "Mina Park" };
  for (const [k, name] of Object.entries(names) as [keyof typeof U, string][]) {
    const addr = `${STAMP}-${k}@example.test`;
    const r = await fixtureQuery(`INSERT INTO users (username, name, email, role, status, timezone) VALUES ($1, $2, $3, $4, 'active', 'UTC') RETURNING id`, [`${STAMP}-${k}`, name, addr, k === "admin" ? "admin" : "viewer"]);
    U[k] = { id: r.rows[0].id, name, email: addr };
  }
  for (const k of ["assignee", "author"] as const) {
    await fixtureQuery(`INSERT INTO role_assignments (role_id, user_id, scope_type, space_id) SELECT r.id, $1, 'global', NULL FROM roles r WHERE r.key = 'helpdesk-agent'`, [U[k].id]);
  }
  teamId = (await fixtureQuery("INSERT INTO hd_teams (name, position) VALUES ($1, 9970) RETURNING id", [`${STAMP} Support`])).rows[0].id;
  await pool().query("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, 'agent'), ($1, $3, 'agent')", [teamId, U.assignee.id, U.author.id]);
  // No worker: the rows this file queues are marked by hand and never sent.
  outbox.setOutboxForTests({ autoDrain: false });
  email.setHelpdeskTransportForTests(async (m) => {
    mail.push(m);
  });
  notifyMod.setAgentDeliverySpyForTests((userId, event, p) => deliveries.push({ userId, event, title: p.title, body: p.body, url: p.url }));
  inbound.resetInboundRateLimitsForTests();
});

after(async () => {
  notifyMod.setAgentDeliverySpyForTests(null);
  outbox.setOutboxForTests(null);
  const ids = Object.values(U).map((u) => u.id);
  const mine = outbox.ownOutboxRowsForTests();
  await pool().query("DELETE FROM audit_log WHERE action = 'helpdesk.email_bounced' AND (details->>'email')::bigint = ANY($1::bigint[])", [mine]);
  await pool().query("DELETE FROM audit_log WHERE actor_id = ANY($1) OR target_label LIKE $2", [ids, `%${STAMP}%`]);
  await pool().query("DELETE FROM mail_outbox WHERE id = ANY($1::bigint[])", [mine]);
  const all = (await pool().query("SELECT id FROM hd_tickets WHERE team_id = $1 OR id = ANY($2) OR subject LIKE $3", [teamId, ticketIds, `%${STAMP}%`])).rows.map((r) => r.id);
  await pool().query("DELETE FROM hd_tickets WHERE id = ANY($1)", [all]);
  await pool().query("DELETE FROM hd_teams WHERE id = $1", [teamId]);
  await pool().query("DELETE FROM notifications WHERE user_id = ANY($1)", [ids]);
  await pool().query("DELETE FROM role_assignments WHERE user_id = ANY($1)", [ids]);
  await fixtureQuery("DELETE FROM users WHERE id = ANY($1)", [ids]);
  await mailLock?.release(email);
  await pool().end();
});

// --- A ticket reply that bounced -----------------------------------------------------------

describe("a ticket reply that came back", () => {
  let t: Awaited<ReturnType<typeof ticketWithReply>>;
  let sent: { id: number; messageId: string };
  let theBounce: InboundEmail;

  test("the bounce is recorded on the email; the reply says it bounced; nothing else happens", async () => {
    t = await ticketWithReply("Projector in room 4");
    sent = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject}`, reply: t });
    const before = { tickets: await ticketCount(), messages: await messageCount(t.id) };
    const was = await delivery(t.id, t.messageId);
    assert.deepEqual([was?.state, was?.to, "bounce" in (was ?? {})], ["sent", CARA, false], "sent, and nothing came back yet");
    mail.length = 0;
    deliveries.length = 0;

    theBounce = bounce({ about: sent.messageId });
    const r = await take(theBounce);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true, outcome: "bounce_recorded" }, "the webhook's provider learns nothing about the ticket");
    assert.deepEqual(r.why, { code: "bounce", detail: "failed", ticket: t.number }, "for the Microsoft 365 intake's Last messages");

    // The outbox row: marked, and still sent.
    const o = await row(sent.id);
    assert.deepEqual([o.status, o.bounce_kind, o.bounce_status, o.bounce_reason, o.bounce_rcpt], ["sent", "failed", "5.1.1", "The address doesn't exist.", [CARA]]);
    assert.equal(o.bounce_detail, "550 5.1.1 User unknown in virtual mailbox table");
    assert.ok(o.bounced_at && new Date(o.bounced_at).getTime() >= new Date(o.queued_at).getTime(), "when it came back");
    assert.ok(o.mime, "its content is still there for Send again");

    // The reply's delivery line.
    const d = await delivery(t.id, t.messageId);
    assert.deepEqual([d?.state, d?.can_resend], ["sent", true], "the state stays sent, and Send again stays");
    assert.deepEqual(
      { ...d?.bounce, at: undefined },
      { kind: "failed", rcpt: [CARA], status: "5.1.1", reason: "The address doesn't exist.", detail: "550 5.1.1 User unknown in virtual mailbox table", at: undefined }
    );
    assert.ok(d?.bounce?.at && !Number.isNaN(Date.parse(d.bounce.at)));
    assert.equal(outboxShared.bounceWords(d!.bounce!), `Bounced: The address doesn't exist. (${CARA})`);
    assert.equal((await messages.listMessages(t.id)).find((m) => m.id === t.messageId)!.mail_delivery, undefined, "only the agent's view asks");
    const forRequester = access.requesterMessages(await messages.listMessages(t.id, { mailState: true })).find((m) => m.id === t.messageId) as { mail_delivery?: unknown };
    assert.equal(forRequester.mail_delivery, undefined, "never the requester's");

    // No ticket, no message, nothing sent back.
    assert.deepEqual({ tickets: await ticketCount(), messages: await messageCount(t.id) }, before);
    assert.deepEqual(mail, [], "nothing is mailed to anyone");
    assert.equal((await pool().query("SELECT count(*)::int AS n FROM hd_messages WHERE email_message_id = $1", [theBounce.messageId])).rows[0].n, 0);

    // The assignee and the reply's author hear, once each.
    assert.deepEqual(bounced().map((x) => x.userId).sort(), [U.assignee.id, U.author.id].sort());
    assert.equal(bounced()[0].title, `Email bounced on #${t.number}: ${t.subject}`);
    assert.equal(bounced()[0].body, `${CARA} didn't get it. The address doesn't exist.`);
    assert.equal(bounced()[0].url, `/desk/tickets/${t.number}#message-${t.messageId}`);
    for (const who of [U.assignee, U.author]) {
      assert.deepEqual(await bells(who.id), [{ kind: "hd_ticket", title: `Email bounced on #${t.number}: ${t.subject}`, body: `${CARA} didn't get it. The address doesn't exist.`, link: `/desk/tickets/${t.number}#message-${t.messageId}` }], who.name);
    }

    // The audit log.
    const [a, ...more] = await audits([sent.id]);
    assert.equal(more.length, 0);
    assert.deepEqual([a.actor_name, a.target_type, a.target_id, a.target_label], ["inbound email", "helpdesk_ticket", String(t.id), `#${t.number} ${t.subject}`]);
    assert.deepEqual(a.details, {
      ticket: t.number,
      message: t.messageId,
      email: sent.id,
      recipient: CARA,
      kind: "failed",
      status: "5.1.1",
      reason: "The address doesn't exist.",
      mail_kind: "helpdesk_reply",
      subject: `Re: ${t.subject}`,
    });
  });

  test("the same bounce as the webhook reads it (the generic JSON, parsed, then the pipeline)", async () => {
    const body = {
      from: `Mail Delivery System <${DAEMON}>`,
      to: HELP,
      subject: "Undelivered Mail Returned to Sender",
      text: "This is the mail system. Your message could not be delivered to one or more recipients.",
      message_id: `<${newToken()}@mx.${DOMAIN}>`,
      headers: { "Content-Type": 'multipart/report; report-type=delivery-status; boundary="x"', "Auto-Submitted": "auto-replied" },
      attachments: [
        { filename: "", content_type: "message/delivery-status", content: Buffer.from(`Reporting-MTA: dns; mx.${DOMAIN}\n\nFinal-Recipient: rfc822; ${CARA}\nAction: failed\nStatus: 5.1.1\n`).toString("base64") },
        { filename: "", content_type: "text/rfc822-headers", content: Buffer.from(`Message-ID: ${sent.messageId}\n`).toString("base64") },
      ],
    };
    const parsed = await parse.parseInboundRequest(new Request("http://localhost/api/helpdesk/inbound/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    const r = await take(parsed);
    assert.deepEqual([r.status, r.body, r.why], [200, { ok: true, outcome: "bounce_recorded" }, { code: "bounce", detail: "failed", ticket: t.number }]);
    assert.equal((await audits([sent.id])).length, 1, "the one already recorded: nothing new");
  });

  test("the same bounce again changes nothing, whether the provider retries it or the server sends a second copy", async () => {
    const o = await row(sent.id);
    deliveries.length = 0;
    for (const again of [theBounce, bounce({ about: sent.messageId })]) {
      const r = await take(again);
      assert.deepEqual([r.body.outcome, r.why?.ticket], ["bounce_recorded", t.number], "still a bounce of that email, never a ticket");
    }
    const now = await row(sent.id);
    assert.deepEqual([now.bounced_at, now.bounce_kind, now.bounce_rcpt, now.updated_at], [o.bounced_at, "failed", [CARA], o.updated_at]);
    assert.deepEqual(bounced(), [], "nobody is told twice");
    assert.equal((await bells(U.assignee.id)).length, 1);
    assert.equal((await audits([sent.id])).length, 1);
    assert.equal(await ticketCount(), 1);
  });

  test("Outbox, Sent: the row carries the bounce, and Bounced filters to it; Resend stays", async () => {
    const all = await outbox.outboxList({ q: CARA });
    const listed = all.rows.find((x) => x.id === sent.id)!;
    assert.deepEqual([listed.status, listed.ticket_number, listed.can_resend, listed.bounce?.kind, listed.bounce?.reason, listed.bounce?.rcpt], ["sent", t.number, true, "failed", "The address doesn't exist.", [CARA]]);
    assert.match(listed.bounce!.at, /^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
    const plain = await outboxEmail({ to: [CARA], subject: `${STAMP} never bounced`, reply: t });
    const onlyBounced = await outbox.outboxList({ q: CARA, status: "bounced" });
    assert.deepEqual(onlyBounced.rows.map((x) => x.id), [sent.id]);
    assert.ok((await outbox.outboxList({ q: CARA, status: "sent" })).rows.some((x) => x.id === sent.id), "it is still a sent email");
    assert.equal((await outbox.outboxList({ q: CARA })).rows.find((x) => x.id === plain.id)!.bounce, null);
    await pool().query("DELETE FROM mail_outbox WHERE id = $1", [plain.id]);
  });

  test("Send again makes a new email with its own Message-ID; a bounce lands on the copy it names, and the line follows the newest copy", async () => {
    const copy = await outbox.resendOutboxMessage(sent.id, by(), { audited: false });
    const c = await row(copy.id);
    assert.deepEqual([Number(c.resent_from), c.status, c.bounce_kind], [sent.id, "queued", ""]);
    assert.notEqual(c.message_id, sent.messageId);
    assert.match(c.message_id, new RegExp(`^<hd\\.${t.token}\\.`), "the ticket's token stays in it");
    // The copy waits to go: the line speaks of it, not of the old bounce.
    let d = await delivery(t.id, t.messageId);
    assert.deepEqual([d?.state, d?.bounce], ["sending", undefined]);
    await pool().query("UPDATE mail_outbox SET status = 'sent', posted_at = now(), sent_at = now() WHERE id = $1", [copy.id]);
    d = await delivery(t.id, t.messageId);
    assert.deepEqual([d?.state, d?.bounce], ["sent", undefined], "sent again, and nothing came back for the copy");
    // The first copy's bounce arrives once more: it names the first row, which is unchanged, and the copy stays clean.
    await take(bounce({ about: sent.messageId }));
    assert.equal((await row(copy.id)).bounce_kind, "");
    // The copy comes back too.
    deliveries.length = 0;
    const r = await take(bounce({ about: c.message_id, status: "5.2.2", diagnostic: "552 5.2.2 Mailbox full" }));
    assert.equal(r.body.outcome, "bounce_recorded");
    assert.deepEqual([(await row(copy.id)).bounce_kind, (await row(copy.id)).bounce_status, (await row(sent.id)).bounce_status], ["failed", "5.2.2", "5.1.1"]);
    d = await delivery(t.id, t.messageId);
    assert.equal(outboxShared.bounceWords(d!.bounce!), `Bounced: The mailbox is full. (${CARA})`);
    assert.equal(bounced().length, 2, "a new email that came back: the two agents are told about it");
  });
});

// --- Order and repeats ---------------------------------------------------------------------

describe("delays, failures and more than one recipient", () => {
  test("a delay tells nobody; a failure replaces it; a later delay never undoes the failure", async () => {
    const t = await ticketWithReply("Badge reader");
    const sent = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject}`, reply: t });
    deliveries.length = 0;

    const first = await take(bounce({ about: sent.messageId, action: "delayed" }));
    assert.deepEqual([first.body.outcome, first.why], ["bounce_recorded", { code: "bounce", detail: "delayed", ticket: t.number }]);
    let o = await row(sent.id);
    assert.deepEqual([o.status, o.bounce_kind, o.bounce_status, o.bounce_reason, o.bounce_rcpt], ["sent", "delayed", "4.4.1", "Delivery is delayed; the mail server is still trying.", [CARA]]);
    let d = await delivery(t.id, t.messageId);
    assert.equal(outboxShared.bounceWords(d!.bounce!), `Delayed: Delivery is delayed; the mail server is still trying. (${CARA})`);
    assert.deepEqual(bounced(), [], "a delay is not an error: nobody is told");
    assert.deepEqual((await audits([sent.id])).map((a) => [a.details.kind, a.details.status]), [["delayed", "4.4.1"]]);
    const delayedAt = new Date(o.bounced_at).getTime();

    const second = await take(bounce({ about: sent.messageId, status: "5.4.1", diagnostic: "554 5.4.1 Recipient address rejected: Access denied" }));
    assert.deepEqual(second.why, { code: "bounce", detail: "failed", ticket: t.number });
    o = await row(sent.id);
    assert.deepEqual([o.bounce_kind, o.bounce_status, o.bounce_reason, o.bounce_rcpt], ["failed", "5.4.1", "The recipient's mail server couldn't be reached.", [CARA]]);
    assert.ok(new Date(o.bounced_at).getTime() > delayedAt, "the failure's own time");
    assert.deepEqual(bounced().map((x) => x.userId).sort(), [U.assignee.id, U.author.id].sort(), "the failure is told, once");
    assert.deepEqual((await audits([sent.id])).map((a) => a.details.kind), ["delayed", "failed"]);

    const third = await take(bounce({ about: sent.messageId, action: "delayed" }));
    assert.deepEqual([third.body.outcome, third.why?.detail], ["bounce_recorded", "delayed"]);
    const end = await row(sent.id);
    assert.deepEqual([end.bounce_kind, end.bounce_status, end.bounced_at], ["failed", "5.4.1", o.bounced_at], "it ends failed");
    d = await delivery(t.id, t.messageId);
    assert.equal(d?.bounce?.kind, "failed");
    assert.equal(bounced().length, 2);
    assert.equal((await audits([sent.id])).length, 2, "the late delay wrote nothing");
  });

  test("a second failure for another recipient of the same email adds that recipient, and tells the agents about that one only", async () => {
    const t = await ticketWithReply("Shared printer");
    const sent = await outboxEmail({ to: [CARA, BOB], subject: `Re: ${t.subject}`, reply: t });
    deliveries.length = 0;
    await take(bounce({ about: sent.messageId, rcpt: [CARA] }));
    assert.deepEqual((await row(sent.id)).bounce_rcpt, [CARA]);
    assert.equal(bounced().length, 2);
    await take(bounce({ about: sent.messageId, rcpt: [BOB.toUpperCase()], status: "5.2.2", diagnostic: "552 5.2.2 Mailbox full" }));
    const o = await row(sent.id);
    assert.deepEqual([o.bounce_kind, o.bounce_rcpt, o.bounce_status], ["failed", [CARA, BOB], "5.1.1"], "the recipient is added; the first reason stays");
    assert.equal(bounced().length, 4, "one more each, for the new recipient");
    assert.equal(bounced()[3].body, `${BOB} didn't get it. The mailbox is full.`);
    assert.deepEqual((await audits([sent.id])).map((a) => [a.details.recipient, a.details.status]), [[CARA, "5.1.1"], [BOB, "5.2.2"]]);
    // Both again, in one report: nothing new.
    await take(bounce({ about: sent.messageId, rcpt: [CARA, BOB] }));
    assert.equal(bounced().length, 4);
    assert.equal((await audits([sent.id])).length, 2);
    const d = await delivery(t.id, t.messageId);
    assert.equal(outboxShared.bounceWords(d!.bounce!), `Bounced: The address doesn't exist. (${CARA}, ${BOB})`);
  });

  test("a bounce that names no recipient counts for an email with exactly one", async () => {
    const t = await ticketWithReply("Door code");
    const one = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject}`, reply: t });
    const two = await outboxEmail({ to: [CARA, BOB], subject: `Re: ${t.subject} (both)`, reply: t });
    const nameless = (about: string): InboundEmail => ({ ...bounce({ about }), text: "Delivery has failed.", files: [{ name: "", type: "text/rfc822-headers", data: Buffer.from(`Message-ID: ${about}\n`) }] });
    assert.equal((await take(nameless(one.messageId))).body.outcome, "bounce_recorded");
    assert.deepEqual([(await row(one.id)).bounce_kind, (await row(one.id)).bounce_rcpt, (await row(one.id)).bounce_status], ["failed", [CARA], ""]);
    assert.equal((await row(one.id)).bounce_reason, "The recipient's mail server returned it.");
    const r = await take(nameless(two.messageId));
    assert.deepEqual([r.body.outcome, r.why?.code], ["ignored_auto", "auto"], "two recipients and none named: which one is not known");
    assert.equal((await row(two.id)).bounce_kind, "");
  });
});

// --- The match is the check ----------------------------------------------------------------

describe("a bounce that matches nothing is automatic mail, as before", () => {
  test("an unknown Message-ID, a recipient the email was not sent to, an email that never went out, one that is too old", async () => {
    const t = await ticketWithReply("VPN token");
    const sent = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject}`, reply: t });
    const waiting = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject} (waiting)`, reply: t, status: "queued" });
    const failed = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject} (failed)`, reply: t, status: "failed" });
    const old = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject} (old)`, reply: t });
    await pool().query("UPDATE mail_outbox SET sent_at = now() - interval '31 days', posted_at = now() - interval '31 days', created_at = now() - interval '31 days' WHERE id = $1", [old.id]);
    const before = { tickets: await ticketCount(), messages: await messageCount(t.id) };
    mail.length = 0;
    deliveries.length = 0;
    const forged: [string, InboundEmail][] = [
      ["a Message-ID the outbox never had", bounce({ about: `<hd.${t.token}.000000000000@${DOMAIN}>` })],
      ["a recipient the email was not sent to", bounce({ about: sent.messageId, rcpt: [`mallory@${STAMP}.elsewhere.example.com`] })],
      ["an email still waiting to go", bounce({ about: waiting.messageId })],
      ["an email that failed to go", bounce({ about: failed.messageId })],
      ["an email sent 31 days ago", bounce({ about: old.messageId })],
      ["no Message-ID at all", { ...bounce({ about: sent.messageId }), files: [] }],
    ];
    for (const [what, e] of forged) {
      const r = await take(e);
      assert.equal(r.status, 200, what);
      assert.deepEqual(r.body, { ok: true, outcome: "ignored_auto" }, what);
      assert.deepEqual(r.why, { code: "auto", detail: "Auto-Submitted: auto-replied" }, what);
    }
    for (const id of [sent.id, waiting.id, failed.id, old.id]) {
      const o = await row(id);
      assert.deepEqual([o.bounce_kind, o.bounced_at, o.bounce_rcpt], ["", null, []], `row ${id}`);
    }
    assert.deepEqual({ tickets: await ticketCount(), messages: await messageCount(t.id) }, before);
    assert.deepEqual([mail.length, bounced().length, (await audits([sent.id, waiting.id, failed.id, old.id])).length], [0, 0, 0]);
    assert.equal((await delivery(t.id, t.messageId))?.bounce, undefined);
    // Asked directly, the recorder answers null for each.
    assert.equal(await record.recordBounce({ kind: "failed", recipients: [CARA], status: "5.1.1", reason: "x", detail: "", messageIds: [] }), null);
    assert.equal(await record.recordBounce({ kind: "failed", recipients: [BOB], status: "5.1.1", reason: "x", detail: "", messageIds: [sent.messageId.slice(1, -1)] }), null);
  });

  test("the Message-ID is compared without angle brackets and in any letter case; one handed over but not yet confirmed counts", async () => {
    const t = await ticketWithReply("Keycard");
    for (const status of ["uncertain", "accepted"] as const) {
      const sent = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject} (${status})`, reply: t, status });
      const r = await take(bounce({ about: sent.messageId.toUpperCase().replace(/^<|>$/g, "") }));
      assert.equal(r.body.outcome, "bounce_recorded", status);
      assert.deepEqual([(await row(sent.id)).status, (await row(sent.id)).bounce_kind], [status, "failed"], "the status is left alone");
    }
  });

  test("a Retry makes what came back before history", async () => {
    const t = await ticketWithReply("Scanner");
    const sent = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject}`, reply: t, status: "uncertain" });
    await take(bounce({ about: sent.messageId, action: "delayed" }));
    assert.equal((await delivery(t.id, t.messageId))?.bounce?.kind, "delayed");
    await new Promise((r) => setTimeout(r, 15));
    await outbox.retryOutboxMessage(sent.id, by(), { audited: false });
    assert.equal((await delivery(t.id, t.messageId))?.bounce, undefined, "queued again: the old delay no longer counts");
    await pool().query("UPDATE mail_outbox SET status = 'sent', posted_at = now(), sent_at = now() WHERE id = $1", [sent.id]);
    assert.equal((await delivery(t.id, t.messageId))?.bounce, undefined, "sent again, and nothing came back since");
    assert.equal((await outbox.outboxList({ q: `Re: ${t.subject}`, status: "bounced" })).rows.length, 0);
    // What comes back now is recorded afresh, a delay included (the old one does not stand in its way).
    await take(bounce({ about: sent.messageId, action: "delayed" }));
    assert.equal((await delivery(t.id, t.messageId))?.bounce?.kind, "delayed");
    assert.equal((await audits([sent.id])).length, 2);
  });
});

// --- Mail with no ticket, and mail that is no bounce ------------------------------------------

describe("workspace email, and automatic mail that is no bounce", () => {
  test("a digest that came back is marked in the outbox: no ticket, no notice", async () => {
    const reader = `reader@${STAMP}.customer.example.com`;
    const sent = await outboxEmail({ to: [reader], subject: `${STAMP} Your weekly digest`, kind: "digest" });
    const before = await ticketCount();
    mail.length = 0;
    deliveries.length = 0;
    const r = await take(bounce({ about: sent.messageId, rcpt: [reader], status: "5.2.2", diagnostic: "552 5.2.2 Mailbox full" }));
    assert.deepEqual(r.body, { ok: true, outcome: "bounce_recorded" });
    assert.deepEqual(r.why, { code: "bounce", detail: "failed" }, "no ticket to name");
    const o = await row(sent.id);
    assert.deepEqual([o.status, o.ticket_id, o.bounce_kind, o.bounce_reason, o.bounce_rcpt], ["sent", null, "failed", "The mailbox is full.", [reader]]);
    const listed = (await outbox.outboxList({ q: reader, status: "bounced" })).rows;
    assert.deepEqual(listed.map((x) => [x.id, x.kind, x.ticket_number, x.bounce?.kind]), [[sent.id, "digest", null, "failed"]]);
    assert.deepEqual([await ticketCount(), mail.length, deliveries.length], [before, 0, 0]);
    const [a] = await audits([sent.id]);
    assert.deepEqual([a.target_type, a.target_id, a.target_label, a.details.ticket, a.details.message, a.details.recipient, a.details.mail_kind], ["settings", "mail", "Email outbox", null, null, reader, "digest"]);
  });

  test("a ticket's notice to an agent that came back is marked, and tells nobody", async () => {
    const t = await ticketWithReply("Agent notice");
    const sent = await outboxEmail({ to: [U.assignee.email], subject: `Assigned to you: ${t.subject}`, reply: t, kind: "helpdesk_notice" });
    deliveries.length = 0;
    const r = await take(bounce({ about: sent.messageId, rcpt: [U.assignee.email] }));
    assert.deepEqual([r.body.outcome, r.why?.ticket], ["bounce_recorded", t.number]);
    assert.equal((await row(sent.id)).bounce_kind, "failed");
    assert.deepEqual(bounced(), [], "only mail for the requester tells the agents");
  });

  test("an out-of-office reply and a success report keep today's behavior", async () => {
    const t = await ticketWithReply("Out of office");
    const sent = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject}`, reply: t });
    const before = { tickets: await ticketCount(), messages: await messageCount(t.id) };
    const oof: InboundEmail = {
      ...bounce({ about: sent.messageId }),
      from: { email: CARA, name: "Cara Customer" },
      subject: `Automatic reply: Re: ${t.subject}`,
      text: "I am out of the office until Monday.",
      inReplyTo: sent.messageId.slice(1, -1),
      references: [sent.messageId.slice(1, -1)],
      headers: { "auto-submitted": "auto-replied", "x-auto-response-suppress": "All" },
      files: [],
    };
    const a = await take(oof);
    assert.deepEqual([a.body.outcome, a.why], ["ignored_auto", { code: "auto", detail: "Auto-Submitted: auto-replied" }]);
    const b = await take(bounce({ about: sent.messageId, action: "relayed" }));
    assert.deepEqual([b.body.outcome, b.why?.code], ["ignored_auto", "auto"], "relayed is a success report");
    assert.equal((await row(sent.id)).bounce_kind, "");
    assert.deepEqual({ tickets: await ticketCount(), messages: await messageCount(t.id) }, before);
  });

  test("a person's reply that carries a delivery-status attachment is their reply, not a bounce (security review, input F10)", async () => {
    // Cara answers the desk's reply and attaches the bounce she got from somewhere else. The attached report
    // names the desk's email by its Message-ID and no recipient, and that email went to one person: read as a
    // bounce, it matched (bounce-record's "the only recipient there is") and her reply was dropped.
    const t = await ticketWithReply("Forwarded report");
    const sent = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject}`, reply: t });
    const before = { tickets: await ticketCount(), messages: await messageCount(t.id) };
    deliveries.length = 0;
    const attached = bounce({ about: sent.messageId, rcpt: [] }).files;
    const reply: InboundEmail = {
      ...bounce({ about: sent.messageId }),
      from: { email: CARA, name: "Cara Customer" },
      subject: `Re: ${t.subject}`,
      text: "This is what came back when I forwarded it to my colleague. See attached.",
      inReplyTo: sent.messageId.slice(1, -1),
      references: [sent.messageId.slice(1, -1)],
      headers: { "content-type": 'multipart/mixed; boundary="y"' },
      files: attached,
    };
    assert.equal(bounceLib.bounceSignal(reply), null, "the message itself is no report");
    assert.equal(bounceLib.parseBounce(reply), null);
    // (The workspace trusts addresses here, so her reply threads onto her ticket by its In-Reply-To.)
    const r = await inbound.processInboundEmail(reply, { outsideSenders: true, trustUnverified: true, origin: "https://docs.example.test", ip: "203.0.113.61" });
    assert.deepEqual(r.body, { ok: true, outcome: "appended", ticket: t.number }, "it is a reply on her ticket, not a recorded bounce");
    const hers = (await pool().query("SELECT count(*)::int AS n FROM hd_messages WHERE ticket_id = $1 AND kind = 'public' AND author_email = $2 AND body LIKE '%what came back%'", [t.id, CARA])).rows[0].n;
    assert.equal(hers, 1, "her reply is on the ticket");
    assert.ok((await messageCount(t.id)) > before.messages);
    assert.equal(await ticketCount(), before.tickets);
    assert.deepEqual([(await row(sent.id)).bounce_kind, (await row(sent.id)).bounce_rcpt], ["", []], "nothing was recorded on the desk's email");
    assert.deepEqual(bounced(), [], "and no agent was told a reply bounced");
    // The same attachment from the mail system itself is the bounce it is.
    const real = await take({ ...bounce({ about: sent.messageId, rcpt: [] }), headers: {} });
    assert.equal(real.body.outcome, "bounce_recorded");
    assert.equal((await row(sent.id)).bounce_kind, "failed");
  });

  test("the desk's own mail coming back is still a loop, before anything is read as a bounce", async () => {
    const t = await ticketWithReply("Loop");
    const sent = await outboxEmail({ to: [CARA], subject: `Re: ${t.subject}`, reply: t });
    const r = await take({ ...bounce({ about: sent.messageId }), headers: { ...bounce({ about: sent.messageId }).headers, "x-compassdocs-helpdesk": "1" } });
    assert.deepEqual([r.body.outcome, r.why?.code], ["ignored_loop", "loop"]);
    assert.equal((await row(sent.id)).bounce_kind, "");
  });
});

// --- The catalog ------------------------------------------------------------------------------

describe("the words around it", () => {
  test("the desk event: on for the bell and push, no email of its own", () => {
    assert.ok(prefsShared.HD_NOTIFY_EVENTS.includes("reply_bounced"));
    assert.deepEqual(prefsShared.HD_NOTIFY_EVENT_INFO.reply_bounced.defaults, { push: true, email: false, bell: true });
    assert.equal(prefsShared.HD_NOTIFY_EVENT_INFO.reply_bounced.email, false);
    const ev = policy.NOTIFY_EVENTS.find((e) => e.id === "desk_reply_bounced");
    assert.ok(ev, "in the workspace's notification catalog");
    assert.deepEqual([ev.section, ev.channels.bell, ev.channels.email, ev.templates], ["desk", true, undefined, undefined]);
  });

  test("the audit label, and the Microsoft 365 intake's Last messages line", () => {
    assert.ok(labels.hasActionLabel("helpdesk.email_bounced"));
    assert.equal(labels.actionLabel("helpdesk.email_bounced"), "Recorded a bounced email");
    const line = (over: Record<string, unknown>) =>
      m365Shared.m365LineWords({ at: "", sender_domain: "", check: "", reason: "", outcome: "bounce_recorded", message_id: "", reason_code: "bounce", reason_detail: "failed", ticket: null, ticket_address: "", user: null, next_try_at: null, error: "", error_code: "", overrides: [], can_take_in: false, ...over });
    assert.deepEqual(line({ ticket: 1047 }), { text: "A bounce: recorded on #1047." });
    assert.deepEqual(line({ reason_detail: "delayed", ticket: 1047 }), { text: "A delay notice: recorded on #1047." });
    assert.deepEqual(line({}), { text: "A bounce: recorded on the email in the Outbox." });
    assert.ok(!("bounce" in m365Shared.M365_TAKE_IN_RULES), "a recorded bounce is never offered Take in anyway");
  });
});
