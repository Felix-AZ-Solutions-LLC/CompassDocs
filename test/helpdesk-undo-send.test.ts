// Helpdesk 1.29.8: Undo on a reply and on a solve (lib/helpdesk/undo-send): nothing the customer can see happens
// until the wait is over; then it goes out exactly once, whatever happens to the process, the ticket or the agent.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-undo-send.test.ts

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

const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.helpdesk-undo-send.virtual.js");
const EE_STUB = path.join(__dirname, "stubs", "ee.helpdesk-undo-send.virtual.js");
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
const attachments = require("../src/lib/helpdesk/attachments") as typeof import("../src/lib/helpdesk/attachments");
const bin = require("../src/lib/helpdesk/recycle-bin") as typeof import("../src/lib/helpdesk/recycle-bin");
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

const STAMP = `hdus-${Date.now()}-${process.pid}`;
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
const look = (who: Person, id: number) => call(pendingRoute.GET as AnyHandler, req(`/api/helpdesk/pending-sends/${id}`, who.session), { id: String(id) });
/** The wait is over. */
const later = () => new Date(Date.now() + 60_000);
const mailed = async () => {
  await new Promise((r) => setTimeout(r, 150));
  return mails.filter((m) => m.to.includes(P.req.email)).length;
};
const statusOf = async (id: number) => (await tickets.getTicketById(id))!.status;
const row = async (id: number) => (await pool().query("SELECT * FROM hd_pending_sends WHERE id = $1", [id])).rows[0];
const customer = (id: number, body = "Still broken here.") =>
  messages.addMessage(id, { kind: "public", body, author: { id: P.req.id, name: P.req.name, email: P.req.email }, via: "portal", asRequester: true });
const countMessages = async (ticketId: number) => Number((await pool().query("SELECT count(*)::int AS n FROM hd_messages WHERE ticket_id = $1", [ticketId])).rows[0].n);
const lastId = async (ticketId: number) => Number((await pool().query("SELECT max(id) AS id FROM hd_messages WHERE ticket_id = $1", [ticketId])).rows[0].id);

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


describe("a reply waits, and can be taken back", () => {
  test("nothing is written or mailed until the wait is over; then it goes like any other", async () => {
    const t = await raise(A, "Waits");
    const n0 = await countMessages(t.id);
    const m0 = await mailed();
    const r = await post(P.sam, t.number, { kind: "public", body: "Try it now.", then_status: "pending", undo: true, client_send_id: `${STAMP}-key-one-1` });
    assert.equal(r.status, 202, JSON.stringify(r.body));
    assert.equal(r.body.pending.seconds, 8);
    assert.equal(await countMessages(t.id), n0);
    const quiet = await tickets.getTicketById(t.id);
    assert.equal(quiet!.status, "new");
    assert.equal(quiet!.first_replied_at, null, "no first reply yet");
    assert.equal(await mailed(), m0);
    // Early: not due, nothing happens.
    await undoSend.deliver(r.body.pending.id);
    assert.equal(await countMessages(t.id), n0);

    await undoSend.deliver(r.body.pending.id, later());
    const done = await tickets.getTicketById(t.id);
    assert.equal(done!.status, "pending");
    assert.ok(done!.first_replied_at);
    assert.equal(await mailed(), m0 + 1);
    const got = await row(r.body.pending.id);
    assert.equal(got.state, "done");
    assert.deepEqual(got.payload, {}, "the text is not kept twice");
    // Once only: the timer, the sweep and another process may all come.
    await Promise.all([undoSend.deliver(r.body.pending.id, later()), undoSend.undoSendSweep(later())]);
    assert.equal((await pool().query("SELECT count(*)::int AS n FROM hd_messages WHERE ticket_id = $1 AND body = 'Try it now.'", [t.id])).rows[0].n, 1);
    assert.equal(await mailed(), m0 + 1);
    // The same Send again (its key): the first one, nothing new.
    const again = await post(P.sam, t.number, { kind: "public", body: "Try it now.", undo: true, client_send_id: `${STAMP}-key-one-1` });
    assert.equal(again.status, 200);
    assert.equal(again.body.duplicate, true);
  });

  test("Undo gives the words and files back, once, to their sender only", async () => {
    const t = await raise(A, "Taken back");
    const f = Number((await fixtureQuery("INSERT INTO hd_attachments (stored_name, filename, mime_type, size, uploaded_by) VALUES ($1, 'log.txt', 'text/plain', 3, $2) RETURNING id", [`${newToken().slice(0, 32)}.txt`, P.sam.id])).rows[0].id);
    const m0 = await mailed();
    const send = { kind: "public", body: "Wrong ticket", attachments: [f], then_status: "solved", undo: true, client_send_id: `${STAMP}-key-two-2` };
    const r = await post(P.sam, t.number, send);
    assert.equal(r.status, 202, JSON.stringify(r.body));
    const id = r.body.pending.id as number;
    const twice = await post(P.sam, t.number, send);
    assert.equal(twice.status, 202);
    assert.equal(twice.body.pending.id, id, "a second click is the same send");
    // The file is spoken for: another reply can't take it, and the clean-up of old uploads leaves it.
    assert.equal((await post(P.sam, t.number, { kind: "public", body: "x", attachments: [f] })).status, 400);
    await pool().query("UPDATE hd_attachments SET created_at = now() - interval '2 days' WHERE id = $1", [f]);
    assert.equal(await attachments.sweepUnboundAttachments(undefined, [f]), 0);

    assert.equal((await look(P.ana, id)).status, 404);
    assert.equal((await undo(P.ana, id)).status, 404);
    assert.equal((await undo(P.req, id)).status, 403);
    const back = await undo(P.sam, id);
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(back.body.taken.body, "Wrong ticket");
    assert.deepEqual(back.body.taken.attachments.map((a: { id: number }) => a.id), [f]);
    assert.equal(back.body.taken.then_status, "solved");
    assert.equal((await undo(P.sam, id)).status, 409);
    await undoSend.undoSendSweep(later());
    assert.equal(await statusOf(t.id), "new");
    assert.equal(await mailed(), m0);
    assert.equal((await pool().query("SELECT 1 FROM hd_messages WHERE ticket_id = $1 AND body = 'Wrong ticket'", [t.id])).rowCount, 0);
    await pool().query("UPDATE hd_attachments SET created_at = now() WHERE id = $1", [f]);
    // Its key is free again.
    assert.equal((await post(P.sam, t.number, { ...send, undo: undefined, then_status: undefined })).status, 201);
  });

  test("too late: once it is going it can't be taken back", async () => {
    const t = await raise(A, "Too late");
    const r = await post(P.sam, t.number, { kind: "public", body: "Gone", undo: true });
    await undoSend.deliver(r.body.pending.id, later());
    const late = await undo(P.sam, r.body.pending.id);
    assert.equal(late.status, 409);
    assert.equal(late.body.error, "Too late: it was sent.");
    assert.equal((await look(P.sam, r.body.pending.id)).body.pending.state, "done");
  });

  test("Undo and the end of the wait together: exactly one of them happens", async () => {
    for (let i = 0; i < 6; i++) {
      const t = await raise(A, `Race ${i}`);
      const r = await post(P.sam, t.number, { kind: "public", body: "Race", undo: true });
      const [u] = await Promise.all([undo(P.sam, r.body.pending.id), undoSend.deliver(r.body.pending.id, later()), undoSend.deliver(r.body.pending.id, later())]);
      const sent = (await pool().query("SELECT count(*)::int AS n FROM hd_messages WHERE ticket_id = $1 AND body = 'Race'", [t.id])).rows[0].n;
      assert.equal(sent, u.status === 200 ? 0 : 1);
    }
  });

  test("what never waits: without `undo`, at 0 seconds, and a plain note", async () => {
    const t = await raise(A, "At once");
    assert.equal((await post(P.sam, t.number, { kind: "public", body: "API client" })).status, 201);
    assert.equal((await post(P.sam, t.number, { kind: "internal", body: "Note", undo: true })).status, 201);
    await settings.saveHelpdeskSettings({ undo_send_seconds: 0 });
    try {
      assert.equal((await post(P.sam, t.number, { kind: "public", body: "Off", undo: true })).status, 201);
      assert.equal((await patch(P.sam, t.number, { status: "solved", undo: true })).status, 200);
    } finally {
      await settings.saveHelpdeskSettings({ undo_send_seconds: 8 });
    }
    assert.equal(await statusOf(t.id), "solved");
  });

  test("a macro's other changes go with the reply, and come back with it", async () => {
    const t = await raise(A, "Macro");
    const then_patch = { priority: "high", tags_add: ["vpn"] };
    const a = await post(P.sam, t.number, { kind: "public", body: "One", undo: true, then_patch });
    await undo(P.sam, a.body.pending.id);
    await undoSend.undoSendSweep(later());
    assert.equal((await tickets.getTicketById(t.id))!.priority, t.priority);
    const b = await post(P.sam, t.number, { kind: "public", body: "Two", undo: true, then_patch });
    await undoSend.deliver(b.body.pending.id, later());
    const now = (await tickets.getTicketById(t.id))!;
    assert.equal(now.priority, "high");
    assert.deepEqual(now.tags, ["vpn"]);
    assert.equal((await post(P.sam, t.number, { kind: "public", body: "Three", undo: true, then_patch: { priority: "loud" } })).status, 400);
  });
});

describe("Solve", () => {
  test("waits, comes back, and is made when the wait is over", async () => {
    const t = await raise(A, "Solve");
    const m0 = await mailed();
    const r = await patch(P.sam, t.number, { status: "solved", undo: true });
    assert.equal(r.status, 202, JSON.stringify(r.body));
    assert.equal((await patch(P.sam, t.number, { status: "solved", undo: true })).body.pending.id, r.body.pending.id, "pressed twice");
    assert.equal(await statusOf(t.id), "new");
    assert.equal((await undo(P.sam, r.body.pending.id)).body.taken.kind, "solve");
    await undoSend.undoSendSweep(later());
    assert.equal(await statusOf(t.id), "new");
    assert.equal(await mailed(), m0);
    const again = await patch(P.sam, t.number, { status: "solved", undo: true });
    await undoSend.deliver(again.body.pending.id, later());
    assert.equal(await statusOf(t.id), "solved");
    assert.equal((await row(again.body.pending.id)).state, "done");
  });

  test("the customer wrote meanwhile: it stays open and its agent is told", async () => {
    const t = await raise(A, "Solve over a message");
    const r = await patch(P.sam, t.number, { status: "solved", undo: true });
    await customer(t.id);
    await undoSend.deliver(r.body.pending.id, later());
    assert.notEqual(await statusOf(t.id), "solved");
    const got = await look(P.sam, r.body.pending.id);
    assert.equal(got.body.pending.state, "failed");
    assert.match(got.body.pending.error, /^Daniel Okafor wrote while it was being solved/);
    const bell = await pool().query("SELECT title, link FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 1", [P.sam.id]);
    assert.deepEqual(bell.rows[0], { title: `#${t.number} wasn't solved`, link: `/desk/tickets/${t.number}` });
  });
});

describe("what happens on the ticket during the wait", () => {
  test("the customer writes: the reply goes, the ticket is not solved, a line says why", async () => {
    const t = await raise(A, "Crossed");
    const r = await post(P.sam, t.number, { kind: "public", body: "All done.", then_status: "solved", undo: true });
    await customer(t.id, "It broke again.");
    await undoSend.deliver(r.body.pending.id, later());
    assert.notEqual(await statusOf(t.id), "solved");
    const said = await pool().query("SELECT kind, body FROM hd_messages WHERE ticket_id = $1 ORDER BY id DESC LIMIT 2", [t.id]);
    assert.deepEqual(said.rows, [
      { kind: "internal", body: "Daniel Okafor wrote while the reply was going out, so the ticket wasn't set to Solved." },
      { kind: "public", body: "All done." },
    ]);
  });

  test("a second agent: sees it on its way, and is warned before sending over it", async () => {
    const t = await raise(A, "Two agents");
    const seen = await lastId(t.id);
    const r = await post(P.sam, t.number, { kind: "public", body: "Sam's answer", undo: true, expect_last_message_id: seen });
    const theirs = (await load(P.ana, t.number)).body.pending_sends;
    assert.equal(theirs.length, 1);
    assert.equal(theirs[0].name, "Sam Lee");
    const clash = await post(P.ana, t.number, { kind: "public", body: "Ana's answer", undo: true, expect_last_message_id: seen });
    assert.equal(clash.status, 409);
    assert.equal(clash.body.newer[0].body, "Sam's answer");
    const anyway = await post(P.ana, t.number, { kind: "public", body: "Ana's answer", undo: true, expect_last_message_id: seen, force: true });
    assert.equal(anyway.status, 202);
    await undoSend.undoSendSweep(later());
    assert.equal((await pool().query("SELECT count(*)::int AS n FROM hd_messages WHERE ticket_id = $1 AND kind = 'public' AND author_id = ANY($2)", [t.id, [P.sam.id, P.ana.id]])).rows[0].n, 2);
    assert.ok(r.body.pending.id < anyway.body.pending.id);
  });

  test("merged, binned or no longer theirs: nothing goes, the text and files stay with their sender", async () => {
    const m0 = await mailed();
    const merged = await raise(A, "Merged away");
    const keep = await raise(A, "Kept");
    const r1 = await post(P.sam, merged.number, { kind: "public", body: "For the merged one", undo: true });
    await pool().query("UPDATE hd_tickets SET merged_into = $2, status = 'closed' WHERE id = $1", [merged.id, keep.id]);
    const binned = await raise(A, "Binned");
    const r2 = await post(P.sam, binned.number, { kind: "public", body: "For the binned one", undo: true });
    await pool().query("UPDATE hd_tickets SET deleted_at = now() WHERE id = $1", [binned.id]);
    const moved = await raise(A, "Moved away");
    const r3 = await post(P.sam, moved.number, { kind: "public", body: "For the other team", undo: true });
    await pool().query("UPDATE hd_tickets SET team_id = $2 WHERE id = $1", [moved.id, teamIds[1]]);
    await undoSend.undoSendSweep(later());
    assert.equal(await mailed(), m0);
    for (const [r, why] of [[r1, /was merged into/], [r2, /deleted/], [r3, /no longer work/]] as const) {
      const got = await row(r.body.pending.id);
      assert.equal(got.state, "failed");
      assert.match(got.error, why);
      assert.match(got.payload.body.body, /^For the/);
      assert.equal((await pool().query("SELECT 1 FROM hd_messages WHERE body = $1", [got.payload.body.body])).rowCount, 0);
    }
    // Put back in the box.
    const back = await undo(P.sam, r1.body.pending.id);
    assert.equal(back.body.taken.body, "For the merged one");
    assert.equal((await row(r1.body.pending.id)).state, "undone");
    void bin;
  });
});

describe("a restart", () => {
  test("during the wait: the sweep of the next process sends it", async () => {
    const t = await raise(A, "Restart");
    const r = await post(P.sam, t.number, { kind: "public", body: "After the restart", undo: true });
    await pool().query("UPDATE hd_pending_sends SET due_at = now() - interval '1 minute' WHERE id = $1", [r.body.pending.id]);
    await undoSend.undoSendSweep();
    assert.equal((await row(r.body.pending.id)).state, "done");
  });

  test("claimed but not posted: it starts over; the process that comes back late posts nothing", async () => {
    const t = await raise(A, "Claimed");
    const r = await post(P.sam, t.number, { kind: "public", body: "Claimed", undo: true });
    await pool().query("UPDATE hd_pending_sends SET state = 'sending', claimed_at = now() - interval '3 minutes', due_at = now() - interval '1 minute' WHERE id = $1", [r.body.pending.id]);
    await undoSend.undoSendSweep();
    assert.equal((await pool().query("SELECT count(*)::int AS n FROM hd_messages WHERE ticket_id = $1 AND body = 'Claimed'", [t.id])).rows[0].n, 1);
  });

  test("posted, and stopped before the email: the sweep finishes it, once", async () => {
    const t = await raise(A, "Half way");
    const m0 = await mailed();
    const r = await post(P.sam, t.number, { kind: "public", body: "Half", then_status: "solved", undo: true });
    const msg = (await pool().query("INSERT INTO hd_messages (ticket_id, author_id, author_name, author_email, kind, body, via) VALUES ($1, $2, 'Sam Lee', '', 'public', 'Half', 'desk') RETURNING id", [t.id, P.sam.id])).rows[0].id;
    await pool().query("UPDATE hd_pending_sends SET state = 'posted', message_id = $2, claimed_at = now() - interval '3 minutes' WHERE id = $1", [r.body.pending.id, msg]);
    await undoSend.undoSendSweep();
    assert.equal(await statusOf(t.id), "solved");
    assert.ok((await mailed()) > m0);
    assert.equal((await row(r.body.pending.id)).state, "done");
    const m1 = await mailed();
    await undoSend.undoSendSweep(later());
    assert.equal(await mailed(), m1);
  });
});
