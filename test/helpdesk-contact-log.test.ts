// Helpdesk 1.30.0: Log contact (lib/helpdesk/contact-log): an agent called, visited or wrote from somewhere else, and
// the ticket stops waiting for a reply; the requester sees and gets nothing; an unanswered voicemail brings it back.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-contact-log.test.ts

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import Module from "node:module";
import path from "node:path";
import { pool, getSetting, createSession } from "../src/lib/db";
import { newToken } from "../src/lib/password";
import { fixtureQuery } from "./support/retry";

// --- The request scope outside Next ------------------------------------------

let currentRequest: Request | null = null;

function cookieJar(): Map<string, string> {
  const jar = new Map<string, string>();
  for (const part of (currentRequest?.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim()));
  }
  return jar;
}

const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.helpdesk-contact-log.virtual.js");
const EE_STUB = path.join(__dirname, "stubs", "ee.helpdesk-contact-log.virtual.js");
const EE_REAL = path.join(__dirname, "..", "src", "lib", "ee");
{
  const headers = new Module(HEADERS_STUB);
  headers.filename = HEADERS_STUB;
  headers.loaded = true;
  headers.exports = {
    headers: async () => new Headers(currentRequest?.headers ?? {}),
    cookies: async () => {
      const jar = cookieJar();
      return {
        get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        has: (name: string) => jar.has(name),
      };
    },
    draftMode: async () => ({ isEnabled: false }),
  };
  require.cache[HEADERS_STUB] = headers;
  const ee = new Module(EE_STUB);
  ee.filename = EE_STUB;
  ee.loaded = true;
  ee.exports = { ee: () => ({ present: true, features: ["helpdesk"] }), eePresent: () => true, featureEnabled: async (f: string) => f === "helpdesk", featureEnforced: async (f: string) => f === "helpdesk", featureEnabledFrom: (f: string) => f === "helpdesk", featureEnforcedFrom: (f: string) => f === "helpdesk" };
  require.cache[EE_STUB] = ee;
  const loader = Module as unknown as { _resolveFilename: (r: string, p: { filename?: string } | null, ...rest: unknown[]) => string };
  const orig = loader._resolveFilename;
  loader._resolveFilename = function (r: string, p: { filename?: string } | null, ...rest: unknown[]) {
    if (r === "next/headers") return HEADERS_STUB;
    if (r === "@/lib/ee") return EE_STUB;
    if ((r === "./ee" || r === "../ee") && p?.filename && path.resolve(path.dirname(p.filename), r) === EE_REAL) return EE_STUB;
    return orig.call(this, r, p, ...rest);
  };
}

/* eslint-disable @typescript-eslint/no-require-imports */
const tickets = require("../src/lib/helpdesk/tickets") as typeof import("../src/lib/helpdesk/tickets");
const roles = require("../src/lib/helpdesk/roles") as typeof import("../src/lib/helpdesk/roles");
const notify = require("../src/lib/helpdesk/notify") as typeof import("../src/lib/helpdesk/notify");
const email = require("../src/lib/helpdesk/email") as typeof import("../src/lib/helpdesk/email");
const undoSend = require("../src/lib/helpdesk/undo-send") as typeof import("../src/lib/helpdesk/undo-send");
const settings = require("../src/lib/helpdesk/settings") as typeof import("../src/lib/helpdesk/settings");
const messages = require("../src/lib/helpdesk/messages") as typeof import("../src/lib/helpdesk/messages");
const firstReply = require("../src/lib/helpdesk/first-reply") as typeof import("../src/lib/helpdesk/first-reply");
const contacts = require("../src/lib/helpdesk/contact-log") as typeof import("../src/lib/helpdesk/contact-log");
const shared = require("../src/lib/helpdesk/contact-shared") as typeof import("../src/lib/helpdesk/contact-shared");
const shutdown = require("../src/lib/shutdown") as typeof import("../src/lib/shutdown");
const pendingRoute = require("../src/app/api/helpdesk/pending-sends/[id]/route") as typeof import("../src/app/api/helpdesk/pending-sends/[id]/route");
const ticketRoute = require("../src/app/api/helpdesk/tickets/[number]/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/route");
const messagesRoute = require("../src/app/api/helpdesk/tickets/[number]/messages/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/messages/route");
/* eslint-enable @typescript-eslint/no-require-imports */

import type { HdTicket } from "../src/lib/helpdesk/types";

type AnyHandler = (req: Request, ctx?: any) => Promise<Response>;

async function call(handler: AnyHandler, req: Request, params?: Record<string, string>): Promise<{ status: number; body: any }> {
  currentRequest = req;
  try {
    const res = params ? await handler(req, { params: Promise.resolve(params) }) : await handler(req);
    let body: any = null;
    try {
      body = await res.clone().json();
    } catch {
      /* not JSON */
    }
    return { status: res.status, body };
  } finally {
    currentRequest = null;
  }
}

function req(url: string, session: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { cookie: `compass_session=${session}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

// --- Fixtures ----------------------------------------------------------------------

const STAMP = `hdcl-${Date.now()}-${process.pid}`;
interface Person {
  id: number;
  session: string;
  name: string;
  email: string;
}
const P: Record<string, Person> = {};
const personIds: number[] = [];
const roleIds: number[] = [];
const teamIds: number[] = [];
const ticketIds: number[] = [];
let A = 0;
let before_: Awaited<ReturnType<typeof settings.getHelpdeskSettings>>;
const mails: { to: string; subject: string }[] = [];

async function person(key: string, name: string): Promise<Person> {
  const addr = `${STAMP}-${key}@example.test`;
  const r = await fixtureQuery(`INSERT INTO users (username, name, email, role, status) VALUES ($1, $2, $3, 'viewer', 'active') RETURNING id`, [`${STAMP}-${key}`, name, addr]);
  const id = r.rows[0].id as number;
  const session = newToken();
  await createSession(session, id, new Date(Date.now() + 3_600_000).toISOString());
  personIds.push(id);
  P[key] = { id, session, name, email: addr };
  return P[key];
}

async function team(name: string, members: [string, "agent" | "lead"][]): Promise<number> {
  const r = await fixtureQuery("INSERT INTO hd_teams (name) VALUES ($1) RETURNING id", [`${STAMP} ${name}`]);
  const id = r.rows[0].id as number;
  teamIds.push(id);
  for (const [k, role] of members) await pool().query("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, $3)", [id, P[k].id, role]);
  return id;
}

async function raise(teamId: number, subject: string): Promise<HdTicket> {
  const t = await tickets.createTicket(
    {
      subject,
      body: "The shared drive opens read-only since this morning.",
      requester: { id: P.req.id, name: P.req.name, email: P.req.email },
      team_id: teamId,
      answers: {} as never,
    } as never,
    { silent: true, actorId: P.req.id, actorName: P.req.name }
  );
  ticketIds.push(t.id);
  return (await tickets.getTicketById(t.id))!;
}

const load = (who: Person, n: number) => call(ticketRoute.GET as AnyHandler, req(`/api/helpdesk/tickets/${n}`, who.session), { number: String(n) });
const post = (who: Person, n: number, body: Record<string, unknown>) =>
  call(messagesRoute.POST as AnyHandler, req(`/api/helpdesk/tickets/${n}/messages`, who.session, body), { number: String(n) });
const patch = (who: Person, n: number, body: Record<string, unknown>) =>
  call(ticketRoute.PATCH as AnyHandler, req(`/api/helpdesk/tickets/${n}`, who.session, body, "PATCH"), { number: String(n) });
const undo = (who: Person, id: number) => call(pendingRoute.DELETE as AnyHandler, req(`/api/helpdesk/pending-sends/${id}`, who.session, undefined, "DELETE"), { id: String(id) });
/** The wait is over. */
const later = () => new Date(Date.now() + 60_000);
const mailed = async () => {
  await new Promise((r) => setTimeout(r, 150));
  return mails.filter((m) => m.to.includes(P.req.email)).length;
};
const statusOf = async (id: number) => (await tickets.getTicketById(id))!.status;
const customer = (id: number, body = "Still broken here.") =>
  messages.addMessage(id, { kind: "public", body, author: { id: P.req.id, name: P.req.name, email: P.req.email }, via: "portal", asRequester: true });

let mailLock: WorkspaceMailLock | null = null;

before(async () => {
  // This file's tickets send helpdesk mail through the workspace's mail configuration (test/support/mail-lock).
  mailLock = await lockWorkspaceMail("shared");
  await getSetting("__schema_bootstrap__");
  await pool().query(roles.HD_ROLES_SCHEMA);
  for (const [k, n] of [
    ["req", "Daniel Okafor"],
    ["sam", "Sam Lee"],
    ["ana", "Ana Kowalski"],
    ["other", "Otto Other"],
  ] as const) {
    await person(k, n);
  }
  const role = await fixtureQuery("INSERT INTO roles (key, name) VALUES ($1, $1) RETURNING id", [`${STAMP}-request`]);
  roleIds.push(role.rows[0].id);
  await fixtureQuery("INSERT INTO role_permissions (role_id, permission) VALUES ($1, 'helpdesk.request')", [role.rows[0].id]);
  for (const id of personIds) await fixtureQuery("INSERT INTO role_assignments (role_id, user_id, scope_type) VALUES ($1, $2, 'global')", [role.rows[0].id, id]);
  for (const [k, r] of [["sam", "agent"], ["ana", "agent"], ["other", "agent"]] as const) {
    await pool().query("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role", [P[k].id, r]);
  }
  A = await team("IT", [["sam", "agent"], ["ana", "agent"]]);
  await team("Facilities", [["other", "agent"]]);
  notify.setAgentDeliverySpyForTests(() => {});
  email.setHelpdeskTransportForTests(async (m) => {
    mails.push(m as never);
  });
  before_ = await settings.getHelpdeskSettings();
  await settings.saveHelpdeskSettings({ undo_send_seconds: 8 });
});

after(async () => {
  // The timers of what still waits: this process is done with them.
  await shutdown.appDrain(Date.now() + 5_000);
  await settings.saveHelpdeskSettings({ undo_send_seconds: before_.undo_send_seconds });
  notify.setAgentDeliverySpyForTests(null);
  email.setHelpdeskTransportForTests(null);
  await pool().query("DELETE FROM hd_attachments WHERE uploaded_by = ANY($1)", [personIds]);
  await pool().query("DELETE FROM hd_ticket_presence WHERE ticket_id = ANY($1) OR user_id = ANY($2)", [ticketIds, personIds]);
  await pool().query("DELETE FROM hd_message_send_ids WHERE ticket_id = ANY($1) OR user_id = ANY($2)", [ticketIds, personIds]);
  await pool().query("DELETE FROM hd_tickets WHERE id = ANY($1)", [ticketIds]);
  await pool().query("DELETE FROM hd_teams WHERE id = ANY($1)", [teamIds]);
  await pool().query("DELETE FROM audit_log WHERE actor_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM notifications WHERE user_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM sessions WHERE user_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM hd_agent_roles WHERE user_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM role_assignments WHERE user_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM roles WHERE id = ANY($1)", [roleIds]);
  await pool().query("DELETE FROM users WHERE id = ANY($1)", [personIds]);
  await mailLock?.release(email);
  await pool().end();
});

/** The queue's own answer: does the ticket stand under Needs a reply, and since when. */
const waits = async (t: HdTicket): Promise<string | null> => {
  const page = await tickets.listTickets({ id: P.sam.id, role: "viewer" as never }, { view: "all", requester_id: P.req.id, groups: true });
  const r = page.rows.find((x) => x.id === t.id) as { reply?: { since: string } | null } | undefined;
  assert.ok(r, "the ticket is in the list");
  return r.reply?.since ?? null;
};
const entries = async (t: HdTicket) => (await messages.listMessages(t.id)).filter((m) => m.contact);
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const age = (id: number, min: number) => pool().query("UPDATE hd_messages SET created_at = now() - make_interval(mins => $2) WHERE ticket_id = $1 AND contact IS NULL", [id, min]);

describe("first reply times stored wrong by 1.30.0 to 1.39.0 (lib/helpdesk/first-reply)", () => {
  /** A ticket opened `opened` minutes ago, stamped as those versions stamped it. */
  const stamped = async (subject: string, opened = 180) => {
    const t = await raise(A, subject);
    await pool().query("UPDATE hd_messages SET created_at = now() - make_interval(mins => $2) WHERE ticket_id = $1", [t.id, opened]);
    await pool().query("UPDATE hd_tickets SET created_at = (SELECT min(created_at) FROM hd_messages WHERE ticket_id = $1), first_replied_at = (SELECT min(created_at) FROM hd_messages WHERE ticket_id = $1) WHERE id = $1", [t.id]);
    return t;
  };
  const say = async (id: number, minsAgo: number, m: Partial<{ author: number | null; email: string; kind: string; via: string; review: string; contact: string; at: string; from: number }> = {}) =>
    (await pool().query(
      `INSERT INTO hd_messages (ticket_id, author_id, author_name, author_email, kind, body, via, review_state, contact, contact_at, merged_from, created_at)
       VALUES ($1, $2, 'x', $3, $4, 'x', $5, $6, $7, $8, $9, date_trunc('milliseconds', now() - make_interval(mins => $10))) RETURNING created_at`,
      [id, m.author === undefined ? P.sam.id : m.author, m.email ?? "", m.kind ?? "public", m.via ?? "desk", m.review ?? null, m.contact ?? null, m.at ?? null, m.from ?? null, minsAgo]
    )).rows[0].created_at as string;
  const stored = async (id: number) => (await pool().query("SELECT first_replied_at AS at, first_replied_at = created_at AS opening FROM hd_tickets WHERE id = $1", [id])).rows[0] as { at: string; opening: boolean };

  const same = (a: string, b: string) => {
    assert.ok(Date.parse(a) > 0, `a time: ${a}`);
    assert.equal(new Date(a).toISOString(), new Date(b).toISOString());
  };

  test("the first real answer's time is put back, and nothing else is touched", async () => {
    const plain = await stamped("Plain");
    await say(plain.id, 170, { author: P.req.id, via: "portal" });
    await say(plain.id, 165, { author: null, email: "someone@example.test", via: "email" });
    await say(plain.id, 160, { review: "returned" });
    await say(plain.id, 155, { kind: "internal" });
    const answer = await say(plain.id, 120);
    await say(plain.id, 60);
    const auto = await stamped("Automatic");
    const macro = await say(auto.id, 179, { author: null, via: "system" });
    const called = await stamped("Called before");
    await say(called.id, 100, { kind: "internal", contact: "call", at: ago(240) });
    await say(called.id, 50);
    const rang = await stamped("Rang");
    const at = ago(90);
    await say(rang.id, 80, { kind: "internal", contact: "call", at });
    const silent = await stamped("No answer left");
    const kept = await raise(A, "Kept");
    const merged = await stamped("Merged");
    await pool().query("UPDATE hd_messages SET ticket_id = $2, merged_from = $3 WHERE ticket_id = $1", [merged.id, kept.id, merged.number]);
    const moved = await say(kept.id, 130, { from: merged.number });
    await pool().query("UPDATE hd_tickets SET merged_into = $2 WHERE id = $1", [merged.id, kept.id]);
    const right = await raise(A, "Right already");
    assert.equal((await post(P.sam, right.number, { kind: "internal", body: "Rang.", contact: { how: "call" } })).status, 201);
    const before = (await stored(right.id)).at;

    assert.ok((await firstReply.repairFirstReplies(pool())) >= 4);
    same((await stored(plain.id)).at, answer);
    same((await stored(auto.id)).at, macro);
    same((await stored(rang.id)).at, at);
    same((await stored(merged.id)).at, moved);
    assert.equal((await stored(called.id)).opening, true, "called before it was opened");
    assert.equal((await stored(silent.id)).opening, true, "nothing to read it from");
    same((await stored(right.id)).at, before);
    // Again: nothing left to do for these.
    await firstReply.repairFirstReplies(pool());
    same((await stored(plain.id)).at, answer);
  });
});

describe("logging a call", () => {
  test("it answers the ticket, first reply and all, and the requester gets nothing", async () => {
    const t = await raise(A, "Called");
    await customer(t.id);
    const m0 = await mailed();
    assert.ok(await waits(t));
    const r = await post(P.sam, t.number, { kind: "internal", body: "Talked it through, restarting fixed it.", contact: { how: "call" } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const now = (await tickets.getTicketById(t.id))!;
    assert.equal(now.status, "open");
    assert.ok(now.first_replied_at, "it is the first reply");
    assert.equal(await waits(t), null);
    assert.equal(await mailed(), m0);
    const [e] = await entries(t);
    assert.equal(e.kind, "internal");
    assert.equal(e.contact, "call");
    assert.equal(e.contact_until, null);
    // They write again: it waits again, from then.
    await customer(t.id);
    assert.ok(await waits(t));
  });

  test("written down later, it answers what they wrote up to then, and no more", async () => {
    const t = await raise(A, "Later");
    await pool().query("UPDATE hd_tickets SET created_at = now() - interval '3 hours', first_reply_due = now() - interval '1 hour', first_reply_breached_at = now() - interval '1 hour' WHERE id = $1", [t.id]);
    await age(t.id, 180);
    const at = ago(120);
    await customer(t.id, "One more thing.");
    assert.equal((await post(P.sam, t.number, { kind: "internal", body: "Rang back.", contact: { how: "call", at } })).status, 201);
    assert.ok(await waits(t), "the later message still waits");
    const now = (await pool().query("SELECT first_replied_at, first_reply_breached_at FROM hd_tickets WHERE id = $1", [t.id])).rows[0];
    assert.equal(new Date(now.first_replied_at).toISOString(), at);
    assert.equal(now.first_reply_breached_at, null, "it was in time");
  });

  test("a call before the ticket was opened counts from its opening", async () => {
    const t = await raise(A, "Before");
    assert.equal((await post(P.sam, t.number, { kind: "internal", body: "They rang first.", contact: { how: "call", at: ago(60) } })).status, 201);
    const now = (await pool().query("SELECT first_replied_at = created_at AS same FROM hd_tickets WHERE id = $1", [t.id])).rows[0];
    assert.equal(now.same, true);
  });

  test("an ordinary reply is the first reply when it is sent, not when the ticket was opened", async () => {
    const t = await raise(A, "Slow answer");
    await pool().query("UPDATE hd_tickets SET created_at = now() - interval '3 hours', first_reply_due = now() - interval '1 hour', first_reply_breached_at = now() - interval '1 hour' WHERE id = $1", [t.id]);
    await age(t.id, 180);
    assert.equal((await post(P.sam, t.number, { kind: "public", body: "Sorry for the wait." })).status, 201);
    const now = (await pool().query("SELECT first_replied_at > now() - interval '1 minute' AS just_now, first_replied_at > first_reply_due AS late, first_reply_breached_at IS NOT NULL AS breached FROM hd_tickets WHERE id = $1", [t.id])).rows[0];
    assert.deepEqual(now, { just_now: true, late: true, breached: true });
  });

  test("what it needs", async () => {
    const t = await raise(A, "Refused");
    const no = async (body: Record<string, unknown>) => (await post(P.sam, t.number, { kind: "internal", body: "x", ...body })).status;
    assert.equal(await no({ body: "", contact: { how: "call" } }), 400);
    assert.equal(await no({ body: "", contact: { how: "visit" } }), 400);
    assert.equal(await no({ contact: { how: "fax" } }), 400);
    assert.equal(await no({ kind: "public", contact: { how: "call" } }), 400);
    assert.equal(await no({ contact: { how: "call", at: new Date(Date.now() + 3_600_000).toISOString() } }), 400);
    assert.equal(await no({ contact: { how: "call", at: ago(60 * 24 * 40) } }), 400);
    assert.equal(await no({ contact: { how: "call", at: "yesterday" } }), 400);
    assert.equal((await entries(t)).length, 0);
    // A chat or their own email says enough by itself.
    assert.equal(await no({ body: "", contact: { how: "chat" } }), 201);
    assert.equal(await no({ body: "", contact: { how: "email" } }), 201);
    assert.equal((await post(P.other, t.number, { kind: "internal", body: "x", contact: { how: "call" } })).status, 404);
  });

  test("Undo: nothing is logged, and how and when come back with the words", async () => {
    const t = await raise(A, "Undone");
    await customer(t.id);
    const at = ago(30);
    const r = await post(P.sam, t.number, { kind: "internal", body: "Wrong ticket", then_status: "pending", contact: { how: "visit", at }, undo: true });
    assert.equal(r.status, 202, JSON.stringify(r.body));
    assert.ok(await waits(t));
    const back = await undo(P.sam, r.body.pending.id);
    assert.equal(back.status, 200);
    assert.deepEqual(back.body.taken.contact, { how: "visit", at });
    assert.equal(await statusOf(t.id), "new");
    assert.equal((await entries(t)).length, 0);

    // Let through, "just now" is when it was logged, not when the wait ended.
    const s0 = Date.now();
    const r2 = await post(P.sam, t.number, { kind: "internal", body: "Right ticket", then_status: "solved", contact: { how: "call" }, undo: true });
    const s1 = Date.now();
    const shown = await load(P.sam, t.number);
    assert.equal(shown.body.pending_sends[0].contact.how, "call");
    await undoSend.deliver(r2.body.pending.id, later());
    const [e] = await entries(t);
    const when = Date.parse(e.contact_at!);
    assert.ok(when >= s0 && when <= s1);
    assert.equal(await statusOf(t.id), "solved");
  });
});

describe("a voicemail", () => {
  test("waits on them until the next working day, then needs a reply again, once", async () => {
    const t = await raise(A, "Voicemail");
    const opened = (await messages.listMessages(t.id))[0].created_at;
    assert.equal((await post(P.sam, t.number, { kind: "internal", body: "", contact: { how: "voicemail" }, then_status: "pending" })).status, 201);
    assert.equal(await statusOf(t.id), "pending");
    assert.equal(await waits(t), null);
    const [e] = await entries(t);
    const until = Date.parse(e.contact_until!);
    assert.ok(until > Date.now() && until < Date.now() + 5 * 86_400_000);
    await contacts.contactSweep(new Date(until - 60_000));
    assert.equal(await statusOf(t.id), "pending", "not yet");

    const due = new Date(until + 1000);
    await Promise.all([contacts.contactSweep(due), contacts.contactSweep(due)]);
    assert.equal(await statusOf(t.id), "open");
    assert.equal(await waits(t), new Date(opened).toISOString(), "waiting since they wrote, not since the voicemail");
    await contacts.contactSweep(due);
    const said = (await messages.listMessages(t.id)).filter((m) => /No answer to the voicemail/.test(m.body));
    assert.equal(said.length, 1);
    assert.equal(said[0].kind, "internal", "agents only");
    assert.ok((await entries(t))[0].contact_lapsed_at);
  });

  test("answered, called again or solved in the meantime: nothing comes back", async () => {
    const vm = { kind: "internal", body: "", contact: { how: "voicemail" }, then_status: "pending" };
    const due = new Date(Date.now() + 10 * 86_400_000);
    const wrote = await raise(A, "They wrote");
    await post(P.sam, wrote.number, vm);
    await customer(wrote.id);
    const called = await raise(A, "Reached after all");
    await post(P.sam, called.number, vm);
    await post(P.ana, called.number, { kind: "internal", body: "Got them.", contact: { how: "call" }, then_status: "pending" });
    const solved = await raise(A, "Solved");
    await post(P.sam, solved.number, { ...vm, then_status: "solved" });
    assert.equal((await entries(solved))[0].contact_until, null);
    await contacts.contactSweep(due);
    assert.equal(await statusOf(called.id), "pending");
    assert.equal(await waits(called), null);
    assert.equal(await statusOf(solved.id), "solved");
    for (const t of [wrote, called, solved]) assert.ok((await entries(t)).every((e) => !e.contact_lapsed_at && !e.contact_until), t.subject);
  });
});

test("the ticket's chip: the latest answer, while it stands", () => {
  const at = (min: number) => new Date(Date.UTC(2027, 0, 4, 9, min)).toISOString();
  const said = (min: number, x: object = {}) => ({ kind: "public", via: "desk", created_at: at(min), ...x });
  const call = (min: number, x: object = {}) => ({ kind: "internal", via: "desk", created_at: at(min), contact: "call" as const, contact_at: at(min), ...x });
  assert.ok(shared.latestContact([said(0), call(5)]));
  assert.equal(shared.latestContact([said(0), call(5), said(9)]), null);
  assert.equal(shared.latestContact([said(0), said(7), call(9, { contact_at: at(3) })]), null, "they wrote after the call");
  assert.ok(shared.latestContact([said(10), call(12, { contact_at: at(1) })]), "a call from before the ticket was opened");
  assert.ok(shared.latestContact([said(0), call(5), said(9, { review_state: "pending" })]), "a reply held for review wasn't sent");
  assert.equal(shared.latestContact([said(0), call(5, { contact: "voicemail", contact_lapsed_at: at(30) })]), null);
});
