// Helpdesk 1.41.0: Start a workflow on the desk with no ticket first, and who
// may (lib/helpdesk/workflow-starters, workflow-desk-start).
//
//   no list     desk Admins alone start one on the desk; a ticket's … menu,
//               New ticket and Claude go by the desk role as before
//   the list    its groups and desk Admins, whatever the desk role, by every
//               way; an Agent not in it by none
//   one's own   a workflow with its own groups, or for desk Admins only
//   desk access being listed gives nothing without a desk role
//   live        out of the group while the window is open: refused, nothing
//               written; a deleted group never opens the list back up
//   offered     published with steps, with or without a request type; a type
//               limited to other groups; a switched-off type's questions;
//               the person's desk departments and All departments only
//   the request the requester's own, in the type's team; its starter reads it
//               and nothing more; the note, the audit, the files; once per key
//   settings    who may change the lists, the counts, the audit, copies and
//               put-back workflows keep theirs
//
// Parallel-safe: the desk's list is the workspace's, so this file holds the
// workspace lock alone; everything else is its own (STAMP).
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-workflow-starters.test.ts

import { test, before, after, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import { Client } from "pg";
import { pool, getSetting, createSession } from "../src/lib/db";
import { newToken } from "../src/lib/password";
import { fixtureQuery } from "./support/retry";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";

let currentRequest: Request | null = null;
function cookieJar(): Map<string, string> {
  const jar = new Map<string, string>();
  for (const part of (currentRequest?.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim()));
  }
  return jar;
}
const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.helpdesk-wfd.virtual.js");
const EE_STUB = path.join(__dirname, "stubs", "ee.helpdesk-wfd.virtual.js");
const EE_REAL = path.join(__dirname, "..", "src", "lib", "ee");
const edition = { present: true, features: ["helpdesk"] as string[] };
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
  ee.exports = { ee: () => edition, eePresent: () => true, featureEnabled: async (f: string) => edition.features.includes(f), featureEnforced: async (f: string) => edition.features.includes(f), featureEnabledFrom: (f: string) => edition.features.includes(f), featureEnforcedFrom: (f: string) => edition.features.includes(f) };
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
const tickets = require("../src/lib/helpdesk/tickets") as typeof import("../src/lib/helpdesk/tickets");
const roles = require("../src/lib/helpdesk/roles") as typeof import("../src/lib/helpdesk/roles");
const rolesShared = require("../src/lib/helpdesk/roles-shared") as typeof import("../src/lib/helpdesk/roles-shared");
const notify = require("../src/lib/helpdesk/notify") as typeof import("../src/lib/helpdesk/notify");
const email = require("../src/lib/helpdesk/email") as typeof import("../src/lib/helpdesk/email");
const workflows = require("../src/lib/helpdesk/workflows") as typeof import("../src/lib/helpdesk/workflows");
const requestTypes = require("../src/lib/helpdesk/request-types") as typeof import("../src/lib/helpdesk/request-types");
const dd = require("../src/lib/helpdesk/desk-departments") as typeof import("../src/lib/helpdesk/desk-departments");
const st = require("../src/lib/helpdesk/workflow-starters") as typeof import("../src/lib/helpdesk/workflow-starters");
const ws = require("../src/lib/helpdesk/workflow-start") as typeof import("../src/lib/helpdesk/workflow-start");
const deleted = require("../src/lib/helpdesk/deleted-settings") as typeof import("../src/lib/helpdesk/deleted-settings");
const engine = require("../src/lib/helpdesk/engine") as typeof import("../src/lib/helpdesk/engine");
const auditLabels = require("../src/lib/audit-labels") as typeof import("../src/lib/audit-labels");
const { getUserById } = require("../src/lib/db") as typeof import("../src/lib/db");
const { toSessionUser } = require("../src/lib/auth") as typeof import("../src/lib/auth");
const desk = require("../src/app/api/helpdesk/workflow-starts/route") as typeof import("../src/app/api/helpdesk/workflow-starts/route");
const listRoute = require("../src/app/api/helpdesk/admin/workflow-starters/route") as typeof import("../src/app/api/helpdesk/admin/workflow-starters/route");
const ownRoute = require("../src/app/api/helpdesk/admin/workflows/[id]/starters/route") as typeof import("../src/app/api/helpdesk/admin/workflows/[id]/starters/route");
const copyRoute = require("../src/app/api/helpdesk/admin/workflows/[id]/duplicate/route") as typeof import("../src/app/api/helpdesk/admin/workflows/[id]/duplicate/route");
const startRoute = require("../src/app/api/helpdesk/tickets/[number]/start-workflow/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/start-workflow/route");
const typesRoute = require("../src/app/api/helpdesk/tickets/request-types/route") as typeof import("../src/app/api/helpdesk/tickets/request-types/route");
const ticketsRoute = require("../src/app/api/helpdesk/tickets/route") as typeof import("../src/app/api/helpdesk/tickets/route");
const ticketRoute = require("../src/app/api/helpdesk/tickets/[number]/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/route");
const taskContext = require("../src/lib/helpdesk/task-context") as typeof import("../src/lib/helpdesk/task-context");
/* eslint-enable @typescript-eslint/no-require-imports */

import type { HdFormField, HdWorkflowStep } from "../src/lib/helpdesk/types";

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
async function call(handler: unknown, who: string, url: string, method = "GET", body?: unknown, params: Record<string, string> = {}): Promise<{ status: number; body: any }> {
  const req = new Request(`http://localhost/api/helpdesk${url}`, {
    method,
    headers: { cookie: `compass_session=${P[who].session}`, "content-type": "application/json", host: "localhost" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  currentRequest = req;
  const res = await (handler as Handler)(req, { params: Promise.resolve(params) });
  const raw = await res.text();
  try {
    return { status: res.status, body: JSON.parse(raw) };
  } catch {
    return { status: res.status, body: null };
  }
}

// --- Fixtures ------------------------------------------------------------------------------

const STAMP = `hdwd-${Date.now()}-${process.pid}`;
interface Person {
  id: number;
  name: string;
  session: string;
}
const P: Record<string, Person> = {};
const T: Record<string, number> = {};
const D: Record<string, number> = {};
const G: Record<string, number> = {};
const RT: Record<string, number> = {};
const WF: Record<string, number> = {};
const userIds: number[] = [];
const roleIds: number[] = [];
let mailLock: WorkspaceMailLock | null = null;
let before0: { set: boolean; group_ids: number[] } = { set: false, group_ids: [] };

async function person(key: string, name: string, deskRole: string | null, teams: string[] = [], groups: string[] = []) {
  const r = await fixtureQuery(`INSERT INTO users (username, name, email, role, status) VALUES ($1, $2, $3, 'viewer', 'active') RETURNING id`, [`${STAMP}-${key}`, name, `${STAMP}-${key}@example.test`]);
  const id = r.rows[0].id as number;
  userIds.push(id);
  const session = newToken();
  await createSession(session, id, new Date(Date.now() + 3_600_000).toISOString());
  const role = await fixtureQuery("INSERT INTO roles (key, name) VALUES ($1, $1) RETURNING id", [`${STAMP}-req-${key}`]);
  roleIds.push(role.rows[0].id);
  await fixtureQuery("INSERT INTO role_permissions (role_id, permission) VALUES ($1, 'helpdesk.request')", [role.rows[0].id]);
  await fixtureQuery("INSERT INTO role_assignments (role_id, user_id, scope_type) VALUES ($1, $2, 'global')", [role.rows[0].id, id]);
  if (deskRole) await pool().query("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role", [id, deskRole]);
  for (const t of teams) await pool().query("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, 'agent') ON CONFLICT DO NOTHING", [T[t], id]);
  P[key] = { id, name, session };
  for (const g of groups) await join(key, g);
}
const join = (who: string, g: string) => pool().query("INSERT INTO group_members (group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [G[g], P[who].id]);
const leave = (who: string, g: string) => pool().query("DELETE FROM group_members WHERE group_id = $1 AND user_id = $2", [G[g], P[who].id]);

const WAIT: HdWorkflowStep[] = [{ key: "w", kind: "wait", title: "Give it a day", until: { after_hours: 24 } } as HdWorkflowStep];
const FORM: HdFormField[] = [{ key: "who", label: "New person's name", type: "text", required: true }];

async function flow(key: string, opts: { dept?: string; publish?: boolean; steps?: HdWorkflowStep[] } = {}) {
  const meta = await workflows.validateWorkflowMeta({ title: `${STAMP} ${key}`, description: `${key} does this.` });
  assert.ok(meta.ok);
  const def = workflows.parseWorkflowDefinition({ trigger: {}, steps: opts.steps ?? WAIT });
  assert.ok(def.ok, !def.ok ? def.error : "");
  const wf = await workflows.createWorkflow(meta.value, def.value, opts.dept ? D[opts.dept] : null);
  WF[key] = wf.id;
  if (opts.publish ?? true) assert.ok((await workflows.publishWorkflow(wf.id)).ok);
}
async function type(key: string, wf: string, opts: { team?: string | null; groups?: string[]; active?: boolean; form?: HdFormField[] } = {}) {
  const input = await requestTypes.validateRequestTypeInput({
    title: `${STAMP} ${key}`,
    team_id: opts.team === null ? null : T[opts.team ?? "A"],
    form: opts.form ?? FORM,
    workflow_id: WF[wf],
    visibility: opts.groups ? "groups" : "all",
    group_ids: (opts.groups ?? []).map((g) => G[g]),
    active: opts.active ?? true,
  });
  assert.ok(input.ok, !input.ok ? input.error : "");
  RT[key] = (await requestTypes.createRequestType(input.value, null)).id;
}

const key = () => `k${newToken().replace(/[^A-Za-z0-9]/g, "").slice(0, 30)}`;
const list = (...g: string[]) => st.saveDeskStartList(g.map((x) => G[x]));
const own = (wf: string, by: "desk" | "groups" | "admins", ...g: string[]) => st.saveWorkflowStartRule(WF[wf], by, g.map((x) => G[x]));
const open = (who: string, requester?: string) => call(desk.GET, who, `/workflow-starts${requester ? `?requester_id=${P[requester].id}` : ""}`);
const go = (who: string, body: Record<string, unknown>) => call(desk.POST, who, "/workflow-starts", "POST", { client_start_id: key(), ...body });
const mine = (b: any): string[] => (b?.workflows ?? []).filter((w: any) => w.title.startsWith(STAMP)).map((w: any) => w.title.slice(STAMP.length + 1)).sort();
const ticket = async (n: number) => (await pool().query("SELECT * FROM hd_tickets WHERE number = $1", [n])).rows[0];
const msgs = async (id: number) => (await pool().query("SELECT id, kind, body, author_id FROM hd_messages WHERE ticket_id = $1 ORDER BY id", [id])).rows;
const count = async () => Number((await pool().query("SELECT count(*) AS n FROM hd_tickets WHERE source_ref->'desk_workflow_start' IS NOT NULL AND requester_id = ANY($1)", [userIds])).rows[0].n);
const user = async (who: string) => toSessionUser((await getUserById(P[who].id))!);
async function raise(team = "A") {
  const t = await tickets.createTicket({ subject: `${STAMP} laptop`, body: "Help", requester: { id: P.req.id, name: P.req.name, email: "" }, team_id: T[team] }, { silent: true });
  return t.number;
}
const fromTicket = async (who: string, n: number, type: string) =>
  call(startRoute.POST, who, `/tickets/${n}/start-workflow`, "POST", { request_type_id: RT[type], answers: { who: "Lee" }, client_start_id: key() }, { number: String(n) });
const newTicket = (who: string, type: string, extra: Record<string, unknown> = {}) =>
  call(ticketsRoute.POST, who, "/tickets", "POST", { subject: `${STAMP} new`, request_type_id: RT[type], answers: { who: "Lee" }, requester_id: P.req.id, ...extra });

before(async () => {
  mailLock = await lockWorkspaceMail("exclusive");
  await getSetting("__schema_bootstrap__");
  before0 = await st.deskStartList();
  roles.setRoleMatrixForTests(rolesShared.HD_DEFAULT_MATRIX);
  D.IT = (await dd.createDeskDepartment(`${STAMP} IT`)).id;
  D.HR = (await dd.createDeskDepartment(`${STAMP} HR`)).id;
  for (const [k, d] of [["A", "IT"], ["B", "HR"]]) T[k] = (await fixtureQuery("INSERT INTO hd_teams (name, position, desk_department_id) VALUES ($1, 9481, $2) RETURNING id", [`${STAMP} ${k}`, D[d]])).rows[0].id;
  for (const g of ["Starters", "Payroll", "Engineering"]) G[g] = (await fixtureQuery("INSERT INTO groups (name) VALUES ($1) RETURNING id", [`${STAMP} ${g}`])).rows[0].id;
  await person("req", "Daniel Okafor", null);
  await person("listed", "Nico Newbie", "newbie", ["A"], ["Starters"]);
  await person("agent", "Sam Lee", "agent", ["A"]);
  await person("payroll", "Priya Natarajan", "agent", ["B"], ["Payroll"]);
  await person("nodesk", "Rosa Outsider", null, [], ["Starters"]);
  await person("admin", "Ada Admin", "admin");
  await person("manager", "Mona Manager", "manager", ["A"]);
  await flow("Bare");
  await flow("Starter");
  await type("Starter", "Starter");
  await flow("Limited");
  await type("Limited", "Limited", { groups: ["Engineering"] });
  await flow("Hidden");
  await type("Hidden", "Hidden", { active: false });
  await flow("HrOnly", { dept: "HR" });
  await flow("Draft", { publish: false });
  await flow("Across");
  await type("Across", "Across", { team: "B" });
  notify.setAgentDeliverySpyForTests(() => {});
  email.setHelpdeskTransportForTests(async () => {});
});

beforeEach(async () => {
  await list();
  for (const w of Object.keys(WF)) await own(w, "desk");
  await join("listed", "Starters");
});

after(async () => {
  notify.setAgentDeliverySpyForTests(null);
  email.setHelpdeskTransportForTests(null);
  roles.setRoleMatrixForTests(null);
  await st.saveDeskStartList(before0.group_ids);
  const all = (await pool().query("SELECT id FROM hd_tickets WHERE requester_id = ANY($1)", [userIds])).rows.map((r) => r.id as number);
  await pool().query("UPDATE hd_tickets SET workflow_run_id = NULL, parent_ticket_id = NULL WHERE id = ANY($1)", [all]);
  await pool().query("DELETE FROM hd_workflow_runs WHERE ticket_id = ANY($1)", [all]);
  await pool().query("DELETE FROM hd_attachments WHERE uploaded_by = ANY($1)", [userIds]);
  await pool().query("DELETE FROM hd_tickets WHERE id = ANY($1)", [all]);
  await pool().query("DELETE FROM hd_request_types WHERE title LIKE $1", [`${STAMP}%`]);
  await pool().query("DELETE FROM hd_workflows WHERE title LIKE $1", [`%${STAMP}%`]);
  await pool().query("DELETE FROM hd_teams WHERE id = ANY($1)", [Object.values(T)]);
  await pool().query("DELETE FROM hd_desk_departments WHERE id = ANY($1)", [Object.values(D)]);
  await pool().query("DELETE FROM groups WHERE name LIKE $1", [`${STAMP}%`]);
  for (const q of [
    "DELETE FROM audit_log WHERE actor_id = ANY($1)",
    "DELETE FROM notifications WHERE user_id = ANY($1)",
    "DELETE FROM sessions WHERE user_id = ANY($1)",
    "DELETE FROM hd_agent_roles WHERE user_id = ANY($1)",
    "DELETE FROM role_assignments WHERE user_id = ANY($1)",
  ]) await pool().query(q, [userIds]);
  await pool().query("DELETE FROM roles WHERE id = ANY($1)", [roleIds]);
  await fixtureQuery("DELETE FROM users WHERE id = ANY($1)", [userIds]);
  await mailLock?.release(email);
  await pool().end();
});

// --- Who ------------------------------------------------------------------------------------

describe("no list yet", () => {
  test("only a desk Admin starts one on the desk", async () => {
    for (const who of ["listed", "agent", "manager"]) {
      assert.equal((await open(who)).status, 403, who);
      assert.equal((await go(who, { workflow_id: WF.Bare, subject: "x" })).status, 403, who);
    }
    const o = await open("admin");
    assert.equal(o.status, 200);
    assert.deepEqual([o.body.list_set, o.body.can_choose], [false, true]);
    assert.ok(mine(o.body).includes("Bare"));
  });

  test("the ways there were go by the desk role, as before", async () => {
    const n = await raise();
    const o = await call(startRoute.GET, "agent", `/tickets/${n}/start-workflow`, "GET", undefined, { number: String(n) });
    const titles = o.body.types.map((x: any) => x.title);
    assert.ok(titles.includes(`${STAMP} Starter`));
    assert.ok(!titles.includes(`${STAMP} Limited`), "the requester isn't in its group");
    assert.equal((await fromTicket("listed", n, "Starter")).status, 403, "a Newbie");
    assert.equal((await fromTicket("agent", n, "Limited")).status, 409);
    assert.equal((await fromTicket("agent", n, "Starter")).status, 200);
    assert.equal((await newTicket("agent", "Starter")).status, 201);
    assert.equal((await newTicket("listed", "Starter")).status, 403);
    assert.equal(await st.mayStartFromTicket(await user("agent"), T.A), true, "Claude's suggestion asks this");
    assert.equal(await st.mayStartFromTicket(await user("listed"), T.A), false);
  });
});

describe("the desk's list", () => {
  test("a listed group and desk Admins, whatever the desk role; nobody else", async () => {
    await list("Starters");
    const r = await go("listed", { workflow_id: WF.Starter, request_type_id: RT.Starter, requester_id: P.req.id, answers: { who: "Lee" } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.started, true);
    assert.equal((await open("agent")).status, 403);
    assert.equal((await go("agent", { workflow_id: WF.Bare, subject: "x" })).status, 403);
    assert.equal((await go("admin", { workflow_id: WF.Bare, subject: "x" })).status, 201);
  });

  test("in the group but with no desk role: nothing", async () => {
    await list("Starters");
    for (const r of [await open("nodesk"), await go("nodesk", { workflow_id: WF.Bare, subject: "x" })]) assert.ok([401, 403, 404].includes(r.status), String(r.status));
    assert.equal(st.mayStartOnDesk(await st.starterOf(await user("nodesk"))), false);
  });

  test("it decides the ways there were too: a ticket, New ticket, Claude", async () => {
    await list("Starters");
    const n = await raise();
    assert.equal((await fromTicket("agent", n, "Starter")).status, 403, "an Agent not in it");
    assert.equal((await newTicket("agent", "Starter")).status, 403);
    assert.equal(await st.mayStartFromTicket(await user("agent"), T.A), false);
    const types = await call(typesRoute.GET, "agent", `/tickets/request-types?requester_id=${P.req.id}`);
    assert.equal(types.status, 200, "New ticket still lists the types with no workflow");
    assert.ok(!types.body.request_types.some((x: any) => x.title === `${STAMP} Starter`));
    assert.equal(await st.mayStartFromTicket(await user("listed"), T.A), true);
    const o = await call(startRoute.GET, "listed", `/tickets/${n}/start-workflow`, "GET", undefined, { number: String(n) });
    assert.ok(o.body.types.some((x: any) => x.title === `${STAMP} Limited`), "a type limited to groups the requester isn't in");
    assert.equal((await fromTicket("listed", n, "Limited")).status, 200);
    assert.equal((await newTicket("listed", "Starter")).status, 201);
  });

  test("into another team's queue from a ticket or New ticket, and they read it as its starter", async () => {
    await list("Starters");
    const r = await newTicket("listed", "Across");
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.href, `/desk/requests/${r.body.ticket.number}`);
    assert.equal((await ticket(r.body.ticket.number)).team_id, T.B);
    assert.equal((await newTicket("listed", "Starter", { team_id: T.B })).status, 403, "only the type's own team");
    const n = (await newTicket("listed", "Starter")).body.ticket.number;
    const from = await fromTicket("listed", n, "Across");
    assert.equal(from.status, 200, JSON.stringify(from.body));
    assert.equal(from.body.mode, "new");
    assert.equal(from.body.href, `/desk/requests/${from.body.request.number}`);
    await list();
    assert.equal((await newTicket("agent", "Across")).status, 403, "no list: an agent's own teams, as before");
  });

  test("a deleted group leaves the list set, naming nobody: desk Admins only", async () => {
    G.Gone = (await fixtureQuery("INSERT INTO groups (name) VALUES ($1) RETURNING id", [`${STAMP} Gone`])).rows[0].id;
    await list("Gone");
    await pool().query("DELETE FROM groups WHERE id = $1", [G.Gone]);
    assert.deepEqual(await st.deskStartList(), { set: true, group_ids: [] });
    assert.equal((await fromTicket("agent", await raise(), "Starter")).status, 403);
    assert.equal((await go("admin", { workflow_id: WF.Bare, subject: "x" })).status, 201);
  });
});

describe("a workflow's own choice", () => {
  test("its own groups instead of the desk's", async () => {
    await list("Starters");
    await own("Bare", "groups", "Payroll");
    assert.equal((await go("listed", { workflow_id: WF.Bare, subject: "x" })).status, 403);
    assert.equal((await go("payroll", { workflow_id: WF.Bare, subject: "x" })).status, 201);
    assert.deepEqual(mine((await open("payroll")).body), ["Bare"]);
    assert.ok(!mine((await open("listed")).body).includes("Bare"));
  });

  test("with no desk list, it governs that workflow only", async () => {
    await own("Starter", "groups", "Payroll");
    const n = await raise();
    assert.equal((await fromTicket("agent", n, "Starter")).status, 403);
    assert.equal((await newTicket("agent", "Starter")).status, 403);
    await type("Free", "Bare");
    assert.equal((await newTicket("agent", "Free")).status, 201, "the rest by the desk role");
    await pool().query("DELETE FROM hd_request_types WHERE id = $1", [RT.Free]);
  });

  test("desk Admins only", async () => {
    await list("Starters");
    await own("Bare", "admins");
    assert.equal((await go("listed", { workflow_id: WF.Bare, subject: "x" })).status, 403);
    assert.equal((await go("admin", { workflow_id: WF.Bare, subject: "x" })).status, 201);
  });
});

describe("taken out while the window is open", () => {
  test("refused inside the start, and nothing is written; back in, the same key works", async () => {
    await list("Starters");
    const before = await count();
    const k = key();
    // Another start with this key is under way, so ours waits at its first write, past every earlier check.
    const other = new Client({ connectionString: process.env.DATABASE_URL });
    await other.connect();
    await other.query("BEGIN");
    await other.query("INSERT INTO hd_workflow_desk_starts (user_id, client_start_id) VALUES ($1, $2)", [P.listed.id, k]);
    const waiting = go("listed", { workflow_id: WF.Bare, subject: "x", client_start_id: k });
    for (let i = 0; i < 200; i++) {
      const w = await pool().query("SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE 'INSERT INTO hd_workflow_desk_starts%' AND datname = current_database()");
      if (w.rowCount) break;
      await new Promise((r) => setTimeout(r, 25));
    }
    await leave("listed", "Starters");
    await other.query("ROLLBACK");
    await other.end();
    const r = await waiting;
    assert.equal(r.status, 403, JSON.stringify(r.body));
    assert.match(r.body.error, /not in a group/);
    assert.equal(await count(), before);
    await join("listed", "Starters");
    assert.equal((await go("listed", { workflow_id: WF.Bare, subject: "x", client_start_id: k })).status, 201);
  });
});

// --- What ------------------------------------------------------------------------------------

describe("what is offered", () => {
  test("published with steps, in the person's desk departments or All departments", async () => {
    await list("Starters", "Payroll");
    assert.deepEqual(mine((await open("listed")).body), ["Across", "Bare", "Hidden", "Limited", "Starter"]);
    assert.ok(mine((await open("payroll")).body).includes("HrOnly"));
    assert.equal((await go("listed", { workflow_id: WF.HrOnly, subject: "x" })).status, 409, "another department's");
    assert.equal((await go("payroll", { workflow_id: WF.HrOnly, subject: "x" })).status, 201);
    assert.equal((await go("admin", { workflow_id: WF.Draft, subject: "x" })).status, 409, "not published");
  });

  test("no request type: a title and a note; the run is the requester's request", async () => {
    await list("Starters");
    assert.equal((await go("listed", { workflow_id: WF.Bare })).status, 400, "a title");
    const r = await go("listed", { workflow_id: WF.Bare, subject: "Move to floor 3", body: "Four desks.", requester_id: P.req.id });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const t = await ticket(r.body.request.number);
    assert.deepEqual([t.subject, t.requester_id, t.request_type_id, t.team_id, t.source], ["Move to floor 3", P.req.id, null, T.A, "desk"]);
    const run = (await pool().query("SELECT * FROM hd_workflow_runs WHERE ticket_id = $1", [t.id])).rows;
    assert.equal(run.length, 1);
    assert.deepEqual([run[0].workflow_id, run[0].started_by], [WF.Bare, P.listed.id]);
    const m = await msgs(t.id);
    assert.deepEqual([m[0].kind, m[0].body, m[0].author_id], ["public", "Four desks.", P.listed.id]);
    assert.ok(m.some((x) => x.kind === "internal" && x.body.startsWith(`Workflow started by Nico Newbie: ${STAMP} Bare (version 1)`)), JSON.stringify(m));
    assert.ok(await engine.getWorkflowProgress(t.id, "requester"), "the requester follows it");
    const a = (await pool().query("SELECT * FROM audit_log WHERE action = 'helpdesk.workflow_run.started' AND actor_id = $1 ORDER BY id DESC LIMIT 1", [P.listed.id])).rows[0];
    const d = typeof a.details === "string" ? JSON.parse(a.details) : a.details;
    assert.deepEqual([a.target_id, d.mode, d.workflow_id], [String(t.number), "desk", WF.Bare]);
  });

  test("a type limited to groups the requester isn't in, and a switched-off type's questions", async () => {
    await list("Starters");
    const o = (await open("listed", "req")).body.workflows;
    assert.equal(o.find((w: any) => w.workflow_id === WF.Hidden).form.length, 1);
    for (const k of ["Limited", "Hidden"]) {
      const bad = await go("listed", { workflow_id: WF[k], request_type_id: RT[k], requester_id: P.req.id, answers: {} });
      assert.equal(bad.status, 400, "its questions are checked");
      const r = await go("listed", { workflow_id: WF[k], request_type_id: RT[k], requester_id: P.req.id, answers: { who: "Lee" } });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal((await ticket(r.body.request.number)).request_type_id, RT[k]);
    }
    assert.equal((await go("listed", { workflow_id: WF.Bare, request_type_id: RT.Limited, answers: { who: "x" } })).status, 409, "a type that doesn't start it");
  });

  test("only for an active account that may use Get help", async () => {
    await list("Starters");
    await pool().query("UPDATE users SET status = 'disabled' WHERE id = $1", [P.req.id]);
    try {
      assert.equal((await open("listed", "req")).status, 400);
      assert.equal((await go("listed", { workflow_id: WF.Bare, subject: "x", requester_id: P.req.id })).status, 400);
    } finally {
      await pool().query("UPDATE users SET status = 'active' WHERE id = $1", [P.req.id]);
    }
  });

  test("no directory value the starter may not see is prefilled", async () => {
    await list("Starters");
    const f = `hdwd_${process.pid}`;
    await pool().query("INSERT INTO directory_fields (key, label, visibility) VALUES ($1, 'Secret', 'admins')", [f]);
    const dp = (await pool().query("INSERT INTO directory_people (name, email, department, custom) VALUES ($1, $2, 'Finance', $3::jsonb) RETURNING id", [STAMP, `${STAMP}-dp@example.test`, JSON.stringify({ [f]: "S3CRET" })])).rows[0].id;
    try {
      await pool().query("UPDATE users SET directory_person_id = $2 WHERE id = $1", [P.req.id, dp]);
      await pool().query("UPDATE hd_request_types SET form = $2::jsonb WHERE id = $1", [
        RT.Starter,
        JSON.stringify([...FORM, { key: "d", label: "Department", type: "text", default_from: "directory:department" }, { key: "s", label: "Secret", type: "text", default_from: `directory:${f}` }]),
      ]);
      const o = (await open("listed", "req")).body.workflows.find((w: any) => w.workflow_id === WF.Starter);
      assert.deepEqual(o.defaults, { d: "Finance" });
    } finally {
      await pool().query("UPDATE hd_request_types SET form = $2::jsonb WHERE id = $1", [RT.Starter, JSON.stringify(FORM)]);
      await pool().query("UPDATE users SET directory_person_id = NULL WHERE id = $1", [P.req.id]);
      await pool().query("DELETE FROM directory_people WHERE id = $1", [dp]);
      await pool().query("DELETE FROM directory_fields WHERE key = $1", [f]);
    }
  });
});

describe("the start", () => {
  test("a double press: one request, the other answers duplicate; and again later", async () => {
    await list("Starters");
    const before = await count();
    const k = key();
    const b = { workflow_id: WF.Bare, subject: "Twice", client_start_id: k };
    const both = await Promise.all([go("listed", b), go("listed", b)]);
    const again = await go("listed", b);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 201], JSON.stringify(both.map((r) => r.body)));
    assert.equal(new Set([...both, again].map((r) => r.body.request.number)).size, 1);
    assert.equal(again.body.duplicate, true);
    assert.equal(await count(), before + 1);
    assert.equal((await go("listed", { ...b, client_start_id: "short" })).status, 400);
  });

  test("the files go on its first message", async () => {
    await list("Starters");
    const f = (await pool().query("INSERT INTO hd_attachments (filename, mime_type, stored_name, size, uploaded_by) VALUES ('plan.pdf', 'application/pdf', $1, 10, $2) RETURNING id", [`${STAMP}.pdf`, P.listed.id])).rows[0].id;
    const r = await go("listed", { workflow_id: WF.Bare, subject: "With a file", attachments: [Number(f)] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const a = (await pool().query("SELECT ticket_id, message_id FROM hd_attachments WHERE id = $1", [f])).rows[0];
    const t = await ticket(r.body.request.number);
    assert.deepEqual([a.ticket_id, Number(a.message_id)], [t.id, Number((await msgs(t.id))[0].id)]);
    assert.equal((await go("payroll", { workflow_id: WF.Bare, subject: "x", attachments: [Number(f)] })).status, 403);
    assert.equal((await go("admin", { workflow_id: WF.Bare, subject: "x", attachments: [Number(f)] })).status, 400, "someone else's file");
  });

  test("another team's request: its starter reads it, and can't work it", async () => {
    await list("Starters");
    const r = await go("listed", { workflow_id: WF.Across, request_type_id: RT.Across, requester_id: P.req.id, answers: { who: "Lee" } });
    const n = r.body.request.number as number;
    assert.equal((await ticket(n)).team_id, T.B);
    assert.equal(r.body.href, `/desk/requests/${n}`);
    const c = await taskContext.getWorkflowContext(await user("listed"), n);
    assert.ok(c);
    assert.deepEqual([c.viewer.started_it, c.viewer.can_work_request], [true, false]);
    assert.ok(c.messages.every((m) => m.kind !== "internal"));
    assert.equal(await taskContext.getWorkflowContext(await user("agent"), n), null, "nobody else on their team");
    const g = await call(ticketRoute.GET, "listed", `/tickets/${n}`, "GET", undefined, { number: String(n) });
    assert.equal(g.status, 404, "not the ticket itself");
    assert.ok((await open("listed")).body.recent.some((x: any) => x.number === n && x.href === `/desk/requests/${n}`), "and finds it again");
  });
});

// --- Settings ---------------------------------------------------------------------------------

describe("changing the lists", () => {
  test("the right to edit workflows; with several desk departments the desk's list is a desk Admin's", async () => {
    assert.equal((await call(listRoute.GET, "agent", "/admin/workflow-starters")).status, 403);
    assert.equal((await call(listRoute.PUT, "agent", "/admin/workflow-starters", "PUT", { group_ids: [] })).status, 403);
    assert.equal((await call(listRoute.PUT, "manager", "/admin/workflow-starters", "PUT", { group_ids: [G.Starters] })).status, 403);
    assert.equal((await call(ownRoute.PUT, "agent", "/x", "PUT", { start_by: "admins" }, { id: String(WF.Bare) })).status, 403);
    const r = await call(listRoute.PUT, "admin", "/admin/workflow-starters", "PUT", { group_ids: [G.Starters, G.Starters] });
    assert.deepEqual(r.body, { set: true, group_ids: [G.Starters] });
    assert.equal((await call(listRoute.PUT, "admin", "/admin/workflow-starters", "PUT", { group_ids: [2_000_000_000] })).status, 400);
    assert.deepEqual((await call(listRoute.PUT, "admin", "/admin/workflow-starters", "PUT", { group_ids: [] })).body, { set: false, group_ids: [] });
    const a = (await pool().query("SELECT details FROM audit_log WHERE action = 'helpdesk.workflow_starters.updated' AND actor_id = $1 ORDER BY id LIMIT 1", [P.admin.id])).rows[0].details;
    const d = typeof a === "string" ? JSON.parse(a) : a;
    assert.deepEqual([d.groups, d.was], [[`${STAMP} Starters`], []]);
    for (const k of ["helpdesk.workflow_starters.updated", "helpdesk.workflow.starters_updated"]) assert.ok(auditLabels.hasActionLabel(k), k);
  });

  test("each group says how many can't open the desk; each workflow its own choice", async () => {
    const r = await call(ownRoute.PUT, "admin", "/x", "PUT", { start_by: "groups", group_ids: [G.Payroll] }, { id: String(WF.Bare) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await call(ownRoute.PUT, "admin", "/x", "PUT", { start_by: "groups", group_ids: [] }, { id: String(WF.Bare) })).status, 400);
    assert.equal((await call(ownRoute.PUT, "admin", "/x", "PUT", { start_by: "everyone" }, { id: String(WF.Bare) })).status, 400);
    const b = (await call(listRoute.GET, "admin", "/admin/workflow-starters")).body;
    const g = b.groups.find((x: any) => x.id === G.Starters);
    assert.deepEqual([g.members, g.no_desk], [2, 1]);
    const w = b.workflows.find((x: any) => x.id === WF.Bare);
    assert.deepEqual([w.start_by, w.group_ids], ["groups", [G.Payroll]]);
  });

  test("a copy, and a deleted workflow put back, keep their own list", async () => {
    await own("Bare", "groups", "Payroll");
    const c = await call(copyRoute.POST, "admin", "/x", "POST", {}, { id: String(WF.Bare) });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const copy = c.body.workflow.id as number;
    assert.deepEqual((await st.workflowStartRules([copy])).get(copy), { start_by: "groups", group_ids: [G.Payroll] });
    const gone = await workflows.deleteWorkflow(copy, { id: P.admin.id, name: "Ada" });
    assert.ok(gone?.kept);
    const back = await deleted.restoreDeletedSetting(await user("admin"), gone.kept as number);
    assert.ok(back.ok, JSON.stringify(back));
    assert.deepEqual((await st.workflowStartRules([copy])).get(copy), { start_by: "groups", group_ids: [G.Payroll] });
  });

  test("the sweep forgets a desk start's key after a day", async () => {
    await pool().query("INSERT INTO hd_workflow_desk_starts (user_id, client_start_id, created_at) VALUES ($1, 'old-old-old-old-old', now() - interval '2 days')", [P.admin.id]);
    await ws.sweepStartIds();
    assert.equal((await pool().query("SELECT 1 FROM hd_workflow_desk_starts WHERE client_start_id = 'old-old-old-old-old'")).rowCount, 0);
  });
});
