// Helpdesk 1.43.0: one item of a checklist is someone's, has a due date, a
// note and can be something that can't be done; another team ticks what is
// theirs without getting the ticket; sections; reminders in office hours;
// "My steps"; the queue's "12/40"; and checklists added by a rule, a macro
// and a recurring ticket.
//
// Same harness as test/helpdesk-checklists. Parallel-safe: everything is this
// file's own (STAMP). Dates are far in the future.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-checklist-items.test.ts

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import Module from "node:module";
import path from "node:path";
import { pool, getSetting, createSession, getUserById } from "../src/lib/db";
import { newToken } from "../src/lib/password";
import { fixtureQuery } from "./support/retry";

let currentRequest: Request | null = null;

function cookieJar(): Map<string, string> {
  const jar = new Map<string, string>();
  for (const part of (currentRequest?.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim()));
  }
  return jar;
}

const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.helpdesk-checklist-items.virtual.js");
const EE_STUB = path.join(__dirname, "stubs", "ee.helpdesk-checklist-items.virtual.js");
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
  const loader = Module as unknown as { _resolveFilename: (request: string, parent: { filename?: string } | null, ...rest: unknown[]) => string };
  const resolveFilename = loader._resolveFilename;
  loader._resolveFilename = function (request: string, parent: { filename?: string } | null, ...rest: unknown[]) {
    if (request === "next/headers") return HEADERS_STUB;
    if (request === "@/lib/ee") return EE_STUB;
    if ((request === "./ee" || request === "../ee") && parent?.filename && path.resolve(path.dirname(parent.filename), request) === EE_REAL) return EE_STUB;
    return resolveFilename.call(this, request, parent, ...rest);
  };
}

/* eslint-disable @typescript-eslint/no-require-imports */
const lib = <M>(p: string): M => require(`../src/${p}`) as M;
const checklists = lib<typeof import("../src/lib/helpdesk/checklists")>("lib/helpdesk/checklists");
const items = lib<typeof import("../src/lib/helpdesk/checklist-items")>("lib/helpdesk/checklist-items");
const chase = lib<typeof import("../src/lib/helpdesk/checklist-chase")>("lib/helpdesk/checklist-chase");
const auto = lib<typeof import("../src/lib/helpdesk/checklist-auto")>("lib/helpdesk/checklist-auto");
const shared = lib<typeof import("../src/lib/helpdesk/checklists-shared")>("lib/helpdesk/checklists-shared");
const roles = lib<typeof import("../src/lib/helpdesk/roles")>("lib/helpdesk/roles");
const automations = lib<typeof import("../src/lib/helpdesk/automations")>("lib/helpdesk/automations");
const macros = lib<typeof import("../src/lib/helpdesk/macros")>("lib/helpdesk/macros");
const recurring = lib<typeof import("../src/lib/helpdesk/recurring")>("lib/helpdesk/recurring");
const tickets = lib<typeof import("../src/lib/helpdesk/tickets")>("lib/helpdesk/tickets");
const email = lib<typeof import("../src/lib/helpdesk/email")>("lib/helpdesk/email");
const claude = lib<typeof import("../src/lib/helpdesk/claude-connector")>("lib/helpdesk/claude-connector");
const hdTools = lib<typeof import("../src/lib/mcp/helpdesk-tools")>("lib/mcp/helpdesk-tools");
const itemRoute = lib<{ PATCH: unknown }>("app/api/helpdesk/tickets/[number]/checklists/items/[itemId]/route");
const anyItemRoute = lib<{ PATCH: unknown }>("app/api/helpdesk/checklist-items/[id]/route");
const listsRoute = lib<{ GET: unknown; POST: unknown }>("app/api/helpdesk/tickets/[number]/checklists/route");
const ticketRoute = lib<{ GET: unknown; PATCH: unknown }>("app/api/helpdesk/tickets/[number]/route");
const myStepsRoute = lib<{ GET: unknown }>("app/api/helpdesk/my-steps/route");
const queueRoute = lib<{ GET: unknown }>("app/api/helpdesk/tickets/route");
const countsRoute = lib<{ GET: unknown }>("app/api/helpdesk/counts/route");
/* eslint-enable @typescript-eslint/no-require-imports */

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call(handler: unknown, req: Request, params: Record<string, string> = {}): Promise<{ status: number; body: any }> {
  currentRequest = req;
  try {
    const res = await (handler as Handler)(req, { params: Promise.resolve(params) });
    const text = await res.text();
    let body: any = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: res.status, body };
  } finally {
    currentRequest = null;
  }
}

function req(url: string, session: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Request {
  return new Request(`http://localhost/api/helpdesk${url}`, {
    method,
    headers: { cookie: `compass_session=${session}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const STAMP = `hdci-${Date.now()}-${process.pid}`;
const P: Record<string, { id: number; session: string; name: string }> = {};
const T: Record<string, number> = {};
const ticketIds: number[] = [];

async function person(key: string, deskRole: string | null, team?: string) {
  const name = `${key} ${STAMP}`;
  const r = await fixtureQuery("INSERT INTO users (username, name, email, role, status) VALUES ($1, $2, $3, 'viewer', 'active') RETURNING id", [`${STAMP}-${key}`, name, `${STAMP}-${key}@example.test`]);
  const id = r.rows[0].id as number;
  const session = newToken();
  await createSession(session, id, new Date(Date.now() + 3_600_000).toISOString());
  if (deskRole) await pool().query("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2)", [id, deskRole]);
  if (team) await pool().query("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, 'agent')", [T[team], id]);
  P[key] = { id, session, name };
}

async function ticket(subject: string, over: { team?: string; assignee?: string } = {}): Promise<{ id: number; number: number }> {
  const r = await pool().query(
    "INSERT INTO hd_tickets (subject, requester_id, requester_name, requester_email, team_id, assignee_id, status, source) VALUES ($1, $2, 'Req', $3, $4, $5, 'open', 'portal') RETURNING id, number",
    [`${subject} ${STAMP}`, P.req.id, `${STAMP}-req@example.test`, T[over.team ?? "A"], over.assignee ? P[over.assignee].id : null]
  );
  ticketIds.push(r.rows[0].id);
  return r.rows[0];
}

async function template(name: string, list: Record<string, unknown>[]): Promise<number> {
  return (await checklists.createTemplate({ name: `${name} ${STAMP}`, items: list }, { id: P.admin.id, name: P.admin.name })).id;
}
const put = async (t: { id: number }, list: Record<string, unknown>[], name = "New starter") => {
  await checklists.addChecklistToTicket(t.id, await template(`${name} ${ticketIds.length}`, list), { id: P.agent.id, name: P.agent.name });
  return (await checklists.ticketChecklists(t.id)).at(-1)!;
};
const change = (who: string, n: number, id: number, body: unknown) => call(itemRoute.PATCH, req(`/tickets/${n}/checklists/items/${id}`, P[who].session, body, "PATCH"), { number: String(n), itemId: String(id) });
const changeAny = (who: string, id: number, body: unknown) => call(anyItemRoute.PATCH, req(`/checklist-items/${id}`, P[who].session, body, "PATCH"), { id: String(id) });
const itemOf = async (ticketId: number, id: number) => (await checklists.ticketChecklists(ticketId)).flatMap((c) => c.items).find((i) => i.id === id)!;
const lines = async (ticketId: number) => (await pool().query("SELECT body FROM hd_messages WHERE ticket_id = $1 AND kind = 'internal' ORDER BY id", [ticketId])).rows.map((r) => r.body as string);
const notes = async (who: string) => (await pool().query("SELECT * FROM notifications WHERE user_id = $1 ORDER BY id", [P[who].id])).rows as Record<string, unknown>[];
const mine = async (who: string) => (await call(myStepsRoute.GET, req("/my-steps", P[who].session))).body as import("../src/lib/helpdesk/my-work-shared").HdMyWork;
const user = async (who: string) => (await getUserById(P[who].id))!;

let mailLock: WorkspaceMailLock | null = null;

before(async () => {
  mailLock = await lockWorkspaceMail("shared");
  await getSetting("__schema_bootstrap__");
  roles.setRoleMatrixForTests(roles.HD_DEFAULT_MATRIX);
  email.setHelpdeskTransportForTests(async () => {});
  for (const k of ["A", "Fac"]) T[k] = (await fixtureQuery("INSERT INTO hd_teams (name, position) VALUES ($1, 9500) RETURNING id", [`${STAMP} ${k}`])).rows[0].id;
  await person("agent", "agent", "A");
  await person("agent2", "agent", "A");
  await person("admin", "manager", "A");
  await person("fac", "agent", "Fac");
  await person("fac2", "agent", "Fac");
  await person("out", "agent", "Fac");
  await person("req", null);
});

after(async () => {
  roles.setRoleMatrixForTests(null);
  claude.setClaudeLevelForTests(null);
  email.setHelpdeskTransportForTests(null);
  const users = Object.values(P).map((p) => p.id);
  await pool().query("DELETE FROM hd_recurring WHERE team_id = ANY($1)", [Object.values(T)]);
  await pool().query("DELETE FROM hd_tickets WHERE id = ANY($1) OR team_id = ANY($2)", [ticketIds, Object.values(T)]);
  await pool().query("DELETE FROM hd_automations WHERE name LIKE $1", [`%${STAMP}%`]);
  await pool().query("DELETE FROM hd_macros WHERE title LIKE $1", [`%${STAMP}%`]);
  await pool().query("DELETE FROM hd_checklist_templates WHERE name LIKE $1", [`%${STAMP}%`]);
  await pool().query("DELETE FROM hd_teams WHERE id = ANY($1)", [Object.values(T)]);
  await pool().query("DELETE FROM audit_log WHERE actor_id = ANY($1)", [users]);
  await pool().query("DELETE FROM notifications WHERE user_id = ANY($1)", [users]);
  await pool().query("DELETE FROM sessions WHERE user_id = ANY($1)", [users]);
  await fixtureQuery("DELETE FROM users WHERE id = ANY($1)", [users]);
  await mailLock?.release(email);
  await pool().end();
});

describe("shapes (pure)", () => {
  test("sections keep together, who does it is checked, and a template without either is as it was", () => {
    const r = shared.checkTemplateInput({ name: "x", items: [{ title: "a", section: " Laptop " }, { title: "b", section: "Desk" }, { title: "c", section: "Laptop", assign: { kind: "user", user_id: 4 } }] });
    assert.ok(r.ok);
    assert.deepEqual(r.ok && r.value.items.map((i) => [i.title, i.section]), [["a", "Laptop"], ["c", "Laptop"], ["b", "Desk"]]);
    const old = shared.checkTemplateInput({ name: "x", items: [{ key: "i1", title: "a", required: true }, { key: "i2", title: "b" }] });
    assert.deepEqual(old.ok && old.value.items, [{ key: "i1", title: "a", required: true }, { key: "i2", title: "b" }]);
    const bad = (i: object) => {
      const c = shared.checkTemplateInput({ name: "x", items: [{ title: "a", ...i }] });
      return c.ok ? "" : c.error;
    };
    assert.match(bad({ section: "s".repeat(61) }), /section/);
    assert.match(bad({ assign: { kind: "user", user_id: 0 } }), /person/);
    assert.match(bad({ assign: { kind: "step", step_key: "a" } }), /person/);
  });

  test("what is next: late first, settled left out; how late it reads", () => {
    const i = (id: number, over: object = {}) => ({ id, done: false, cant: null, late: false, ...over });
    const list = [i(1), i(2, { done: true }), i(3, { late: true }), i(4, { cant: { why: "x", by_name: "", at: "" } }), i(5)];
    assert.deepEqual(shared.nextItems(list, 2).map((x) => x.id), [3, 1]);
    assert.equal(shared.lateText("2099-01-04", "2099-01-05"), "1 day late");
    assert.equal(shared.lateText("2099-01-02", "2099-01-05"), "3 days late");
    assert.equal(shared.lateText("2099-01-05", "2099-01-05"), "Late");
    assert.equal(shared.dueText("2099-01-15"), "due Jan 15");
  });
});

describe("one item", () => {
  test("given to a person with a due date and a note: a line each, audited; cleared again", async () => {
    const t = await ticket("Noor Patel starts");
    const c = await put(t, [{ title: "Pair the dock", section: "Desk" }, { title: "Add the printers" }]);
    const it = c.items[0];
    assert.equal(it.section, "Desk");
    assert.equal((await change("agent", t.number, it.id, { assignee_id: P.agent2.id })).status, 403, "giving out is the desk role's to allow, as on a ticket");
    const r = await change("admin", t.number, it.id, { assignee_id: P.agent2.id, due: "2099-01-15", note: "The dock is in the cupboard" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const now = await itemOf(t.id, it.id);
    assert.deepEqual([now.assignee_id, now.due_date, now.note, now.note_by_name, now.late], [P.agent2.id, "2099-01-15", "The dock is in the cupboard", P.admin.name, false]);
    const said = (await lines(t.id)).join("\n");
    assert.match(said, /gave "Pair the dock" .* to agent2/);
    assert.match(said, /set "Pair the dock" .* due Thu Jan 15/);
    assert.match(said, /wrote a note on "Pair the dock"/);
    const a = await pool().query("SELECT details FROM audit_log WHERE action = 'helpdesk.checklist.item_changed' AND actor_id = $1 ORDER BY id DESC LIMIT 1", [P.admin.id]);
    assert.deepEqual(a.rows[0].details.changed.sort(), ["assignee_id", "due_date", "note"]);
    await change("admin", t.number, it.id, { assignee_id: null, due: null, note: "" });
    const off = await itemOf(t.id, it.id);
    assert.deepEqual([off.assignee_id, off.due_date, off.note], [null, null, ""]);
    for (const [body, want] of [[{ due: "soon" }, /day/], [{ cant: " " }, /why/], [{}, /done/], [{ done: true, cant: "x" }, /done/], [{ assignee_id: P.req.id }, /isn't in/]] as const) {
      const no = await change("admin", t.number, it.id, body);
      assert.equal(no.status, 400, JSON.stringify(body));
      assert.match(no.body.error, want);
    }
  });

  test("with the ticket's owner: whoever owns it has it, and it moves with the ticket", async () => {
    const t = await ticket("Goes with the owner", { assignee: "agent" });
    const c = await put(t, [{ title: "Call them on day one", assign: { kind: "request_owner" } }, { title: "For a person", assign: { kind: "user", user_id: P.agent2.id } }]);
    assert.deepEqual(c.items.map((i) => i.assignee_id), [P.agent.id, P.agent2.id]);
    await pool().query("UPDATE hd_tickets SET assignee_id = $2 WHERE id = $1", [t.id, P.agent2.id]);
    assert.equal((await itemOf(t.id, c.items[0].id)).assignee_id, P.agent2.id);
  });

  test("it can't be done: says why, stops holding the solve, its owner is told; a tick takes it back", async () => {
    const t = await ticket("Nothing to give", { assignee: "agent" });
    const c = await put(t, [{ title: "Order the second screen", required: true }]);
    const id = c.items[0].id;
    const blocked = await call(ticketRoute.PATCH, req(`/tickets/${t.number}`, P.agent.session, { status: "solved" }, "PATCH"), { number: String(t.number) });
    assert.equal(blocked.status, 409);
    const was = (await notes("agent")).length;
    assert.equal((await change("agent2", t.number, id, { cant: "Out of stock until March" })).status, 200);
    const now = await itemOf(t.id, id);
    assert.equal(now.cant?.why, "Out of stock until March");
    assert.equal(now.done, false);
    assert.match((await lines(t.id)).join("\n"), /can't be done: Out of stock until March/);
    assert.equal((await notes("agent")).length, was + 1, "the ticket's owner hears");
    assert.equal(await checklists.checklistSolveRefusal(t.id), null);
    await change("agent2", t.number, id, { done: true });
    assert.equal((await itemOf(t.id, id)).cant, null);
    await change("agent2", t.number, id, { done: false });
    await change("agent2", t.number, id, { cant: "Still none" });
    const ok = await call(ticketRoute.PATCH, req(`/tickets/${t.number}`, P.agent.session, { status: "solved" }, "PATCH"), { number: String(t.number) });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
  });
});

describe("another team ticks what is theirs, and gets nothing else", () => {
  let t: { id: number; number: number };
  let theirs = 0;
  let notTheirs = 0;
  before(async () => {
    t = await ticket("Secret plan", { assignee: "agent" });
    const c = await put(t, [{ title: "Give the desk a number", team_id: T.Fac }, { title: "Make the account" }]);
    [theirs, notTheirs] = c.items.map((i) => i.id);
  });

  test("the ticket stays shut; the item opens by itself", async () => {
    assert.equal((await call(ticketRoute.GET, req(`/tickets/${t.number}`, P.fac.session), { number: String(t.number) })).status, 404);
    assert.equal((await call(listsRoute.GET, req(`/tickets/${t.number}/checklists`, P.fac.session), { number: String(t.number) })).status, 404);
    assert.equal((await change("fac", t.number, theirs, { done: true })).status, 404, "the ticket's own route is for who works it");
    assert.equal((await changeAny("fac", notTheirs, { done: true })).status, 404);
    assert.equal((await changeAny("req", theirs, { done: true })).status, 403, "never a requester");
    const r = await changeAny("fac", theirs, { done: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await itemOf(t.id, theirs)).done_by_name, P.fac.name);
    await changeAny("fac", theirs, { done: false });
  });

  test("they take it and give it back, note on it, but don't move it or set its day", async () => {
    assert.equal((await changeAny("fac", theirs, { assignee_id: P.fac.id })).status, 200);
    assert.equal((await itemOf(t.id, theirs)).assignee_id, P.fac.id);
    assert.equal((await changeAny("fac", theirs, { note: "Desk 14" })).status, 200);
    assert.equal((await changeAny("fac", theirs, { due: "2099-01-15" })).status, 403);
    assert.equal((await changeAny("fac", theirs, { team_id: T.A })).status, 403);
    assert.equal((await changeAny("fac", theirs, { assignee_id: "owner" })).status, 403);
    assert.equal((await changeAny("fac", theirs, { assignee_id: null })).status, 200);
    assert.equal((await itemOf(t.id, theirs)).assignee_id, null);
  });

  test("My steps: nobody's yet shows to the team, then to who took it, with no way into the ticket", async () => {
    const before = await mine("fac2");
    const row = before.team.find((e) => e.id === theirs)!;
    assert.deepEqual([row.kind, row.number, row.href, row.title], ["item", t.number, null, "Give the desk a number"]);
    assert.ok(!before.mine.some((e) => e.id === theirs) && !before.team.some((e) => e.id === notTheirs));
    await changeAny("fac2", theirs, { assignee_id: P.fac2.id });
    assert.ok((await mine("fac2")).mine.some((e) => e.id === theirs));
    assert.ok(!(await mine("fac")).team.some((e) => e.id === theirs));
    assert.ok(!(await mine("agent")).team.some((e) => e.id === theirs), "the ticket's own team reads it on the ticket");
    await changeAny("fac2", theirs, { done: true });
    assert.ok(!(await mine("fac2")).mine.some((e) => e.id === theirs));
  });

  test("the connector: their item by its id, and nothing about the ticket", async () => {
    claude.setClaudeLevelForTests("update");
    const ctx = { scopes: ["helpdesk"], origin: "https://docs.test", ip: null } as unknown as Parameters<typeof hdTools.callHelpdeskTool>[3];
    const tool = async (who: string, args: object) => (await hdTools.callHelpdeskTool(await user(who), "hd_update_checklist", args as never, ctx))!;
    const ok = await tool("fac2", { number: t.number, items: [{ id: theirs, done: false, note: "Desk 15" }] });
    const text = (ok.content[0] as { text: string }).text;
    assert.ok(!ok.isError, text);
    assert.match(text, /Desk 15/);
    assert.ok(!/Secret plan|Make the account/.test(text), text);
    assert.ok((await tool("fac2", { number: t.number, items: [{ id: notTheirs, done: true }] })).isError);
    const full = await tool("agent", { number: t.number, items: [{ id: notTheirs, cant_be_done: "No account needed", due: "2099-01-15" }] });
    assert.ok(!full.isError, (full.content[0] as { text: string }).text);
    const it = await itemOf(t.id, notTheirs);
    assert.deepEqual([it.cant?.why, it.due_date], ["No account needed", "2099-01-15"]);
    assert.match((await lines(t.id)).join("\n"), /No account needed via Claude/);
  });
});

describe("reminders, in office hours", () => {
  test("given: told once; the working day before, then late, and the owner when nobody has it; quiet at night", async () => {
    const t = await ticket("Reminders", { assignee: "agent" });
    const c = await put(t, [{ title: "Theirs" }, { title: "Theirs too" }, { title: "Nobody's" }]);
    await change("admin", t.number, c.items[0].id, { assignee_id: P.agent2.id, due: "2099-01-15" });
    await change("admin", t.number, c.items[1].id, { assignee_id: P.agent2.id });
    await change("agent", t.number, c.items[2].id, { due: "2099-01-15" });
    const count = async () => [(await notes("agent2")).length, (await notes("agent")).length];
    const [a2, a1] = await count();
    const sweep = (now: string) => chase.itemSweep({ now: new Date(now), claim: false, ticketIds: [t.id] });
    // Monday at 16:00 UTC: inside the default office hours, in UTC and in the American zones alike.
    await sweep("2099-01-12T16:00:00Z");
    assert.deepEqual(await count(), [a2 + 1, a1], "two items given at once are one notice");
    await sweep("2099-01-12T16:01:00Z");
    assert.deepEqual(await count(), [a2 + 1, a1]);
    await sweep("2099-01-14T04:00:00Z");
    assert.deepEqual(await count(), [a2 + 1, a1], "not at night");
    await sweep("2099-01-14T16:00:00Z");
    assert.deepEqual(await count(), [a2 + 2, a1 + 1], "the working day before: whoever has it, and the owner for nobody's");
    await sweep("2099-01-17T16:00:00Z");
    assert.deepEqual(await count(), [a2 + 2, a1 + 1], "Saturday: quiet");
    await sweep("2099-01-19T16:00:00Z");
    const [b2, b1] = await count();
    assert.equal(b2, a2 + 3, "late, on the next working day");
    assert.ok(b1 > a1 + 1);
    await sweep("2099-01-19T16:30:00Z");
    assert.deepEqual(await count(), [b2, b1], "once");
  });
});

describe("the queue and the sidebar", () => {
  test("a row says how far its checklists are; a ticket without one says nothing", async () => {
    const t = await ticket("Progress");
    const none = await ticket("No list");
    const c = await put(t, [{ title: "a" }, { title: "b" }, { title: "c" }]);
    await change("agent", t.number, c.items[0].id, { done: true });
    await change("agent", t.number, c.items[1].id, { cant: "No" });
    await pool().query("UPDATE hd_ticket_checklist_items SET due_at = now() - interval '1 day', due_date = current_date - 1 WHERE id = $1", [c.items[2].id]);
    const r = await call(queueRoute.GET, req(`/tickets?team=${T.A}&q=${encodeURIComponent(STAMP)}`, P.agent.session));
    assert.equal(r.status, 200);
    const row = (n: number) => r.body.tickets.find((x: { number: number }) => x.number === n);
    assert.deepEqual(row(t.number).checklist, { done: 2, of: 3, late: 1 });
    assert.equal(row(none.number).checklist, undefined);
  });

  test("the sidebar's number: mine, late or due today", async () => {
    const t = await ticket("Counted");
    const c = await put(t, [{ title: "late one" }, { title: "later" }]);
    const count = async () => (await call(countsRoute.GET, req("/counts", P.agent2.session))).body.steps_due as number;
    const was = await count();
    await change("admin", t.number, c.items[0].id, { assignee_id: P.agent2.id });
    await change("admin", t.number, c.items[1].id, { assignee_id: P.agent2.id, due: "2099-01-15" });
    assert.equal(await count(), was, "nothing is due yet");
    await pool().query("UPDATE hd_ticket_checklist_items SET due_at = now() - interval '1 hour' WHERE id = $1", [c.items[0].id]);
    assert.equal(await count(), was + 1);
    const w = await mine("agent2");
    assert.equal(w.mine[0].late, true, "late first");
    assert.equal(w.mine.find((e) => e.id === c.items[0].id)?.href, `/desk/tickets/${t.number}`);
  });
});

describe("added by a rule, a macro and a recurring ticket", () => {
  test("a rule: once per ticket, and not put back when an agent takes it off; listed, and the list can't be deleted", async () => {
    const list = await template("Return", [{ title: "Wipe it", required: true }]);
    const made = await automations.validateAutomationInput({ name: `Returned ${STAMP}`, event: "ticket_updated", conditions: { team_ids: [T.A], subject_contains: [`Coming back ${STAMP}`] }, actions: { checklist_ids: [list] } });
    assert.ok(made.ok, JSON.stringify(made));
    const gone = await automations.validateAutomationInput({ name: "x", event: "ticket_created", conditions: {}, actions: { checklist_ids: [99999999] } });
    assert.ok(!gone.ok && /no longer exists/.test(gone.error));
    const rule = await automations.createAutomation(made.ok ? (made.value as never) : (null as never), null);
    assert.match((await automations.automationsInWords([rule]))[0].then.join(), /add the checklist "Return/);
    const t = await ticket("Coming back");
    const touch = (tags: string[]) => tickets.updateTicket(t.id, { tags }, { id: P.agent.id, name: P.agent.name, role: "viewer" });
    const until = async (want: number) => {
      for (let i = 0; i < 50 && (await checklists.ticketChecklists(t.id)).length !== want; i++) await new Promise((r) => setTimeout(r, 100));
      return checklists.ticketChecklists(t.id);
    };
    await touch(["one"]);
    const [c] = await until(1);
    assert.deepEqual([c.source, c.items[0].required], ["rule", true]);
    assert.match((await lines(t.id)).join("\n"), /The rule Returned .* added the checklist "Return/);
    await checklists.removeChecklist(t.id, c.id, { id: P.agent.id, name: P.agent.name });
    await touch(["one", "two"]);
    await new Promise((r) => setTimeout(r, 800));
    assert.equal((await checklists.ticketChecklists(t.id)).length, 0, "what an agent took off stays off");
    const row = (await checklists.listTemplateRows()).find((x) => x.id === list)!;
    assert.deepEqual(row.added_to, [`Rule Returned ${STAMP}`]);
    await assert.rejects(() => checklists.deleteTemplate(list), /The rule "Returned .* adds it/);
    await automations.deleteAutomation(rule.id);
    assert.ok(await checklists.deleteTemplate(list));
  });

  test("a macro: its preview says so, applying adds it once as the agent; the reply box's own way in", async () => {
    const list = await template("Laptop return", [{ title: "Send a box" }]);
    const input = await macros.validateMacroInput({ title: `Return ${STAMP}`, body: "", actions: { checklist_ids: [list] } });
    assert.ok(input.ok, JSON.stringify(input));
    const m = await macros.createMacro({ title: `Return ${STAMP}`, body: "", actions: { checklist_ids: [list] }, team_id: null } as never, P.admin.id);
    const t = await ticket("With a macro");
    const actor = (await user("agent")) as never;
    const look = await macros.applyMacroAs(actor, t.number, m.id, { preview: true });
    assert.ok(look.ok);
    assert.deepEqual(look.ok && look.result.checklists, [`Laptop return ${STAMP}`]);
    assert.equal((await checklists.ticketChecklists(t.id)).length, 0);
    const done = await macros.applyMacroAs(actor, t.number, m.id, {});
    assert.ok(done.ok, JSON.stringify(done));
    const [c] = await checklists.ticketChecklists(t.id);
    assert.deepEqual([c.source, c.added_by_name], ["macro", P.agent.name]);
    await macros.applyMacroAs(actor, t.number, m.id, {});
    assert.equal((await checklists.ticketChecklists(t.id)).length, 1);
    const t2 = await ticket("From the reply box");
    const post = (who: string, body: unknown) => call(listsRoute.POST, req(`/tickets/${t2.number}/checklists`, P[who].session, body), { number: String(t2.number) });
    assert.equal((await post("fac", { macro_id: m.id })).status, 404, "not a ticket they work");
    const r = await post("agent", { macro_id: m.id });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.checklists[0].source, "macro");
    const does = await macros.macroDoes(m);
    assert.match(does.lines.join(), /Adds the checklist Laptop return/);
  });

  test("a recurring ticket opens with its checklists; an older draft without the field stands", async () => {
    const list = await template("Monthly check", [{ title: "Look at the backups", due_days: 1 }]);
    const base = { team_id: T.A, subject: `Monthly ${STAMP}`, body: "", priority: "normal", pattern: { kind: "daily", time: "09:00" } };
    const v = await recurring.validateRecurringInput({ ...base, checklist_ids: [list] });
    assert.ok(v.ok, JSON.stringify(v));
    const s = await recurring.createRecurring(v.ok ? v.value : (null as never), P.admin.id);
    assert.deepEqual(s.checklist_ids, [list]);
    const row = await recurring.openRecurringNow(s.id, { id: P.admin.id, name: P.admin.name });
    ticketIds.push(row!.id);
    const [c] = await checklists.ticketChecklists(row!.id);
    assert.deepEqual([c.source, c.items.length, !!c.items[0].due_date], ["recurring", 1, true]);
    assert.match((await lines(row!.id)).join("\n"), /The recurring ticket Monthly .* added the checklist/);
    const upd = await recurring.updateRecurring(s.id, { ...recurring.inputOf(s), subject: `Monthly two ${STAMP}` });
    assert.deepEqual(upd?.checklist_ids, [list], "kept when something else changes");
    const old = await recurring.validateRecurringInput(base);
    assert.deepEqual(old.ok && old.value.checklist_ids, []);
    assert.deepEqual((await auto.checklistUses()).filter((u) => u.ids.includes(list)).map(auto.checklistUseInWords), [`Recurring ticket Monthly two ${STAMP}`]);
  });
});

test("an item of before 1.43.0 reads as it did: no section, nobody's, no note", async () => {
  const t = await ticket("Older");
  const c = await put(t, [{ title: "a", required: true }]);
  const { section, assignee_id, with_owner, note, cant, late } = c.items[0];
  assert.deepEqual({ section, assignee_id, with_owner, note, cant, late }, { section: "", assignee_id: null, with_owner: false, note: "", cant: null, late: false });
  assert.equal(items.checkItemPatch({ done: true }).ok, true);
});
