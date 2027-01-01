// Helpdesk 1.41.0: late steps chased and the steps of someone away or gone
// covered (lib/helpdesk/step-chase). Node's runner against the development
// database, as test/helpdesk-step-lines; the clock is the test's.
//   npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-step-chase.test.ts

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import Module from "node:module";
import path from "node:path";
import { pool, getSetting, createSession } from "../src/lib/db";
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

const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.helpdesk-workflow-steps.virtual.js");
const EE_STUB = path.join(__dirname, "stubs", "ee.helpdesk-workflow-steps.virtual.js");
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
  const loader = Module as unknown as { _resolveFilename: (r: string, p: { filename?: string } | null, ...rest: unknown[]) => string };
  const resolveFilename = loader._resolveFilename;
  loader._resolveFilename = function (request: string, parent: { filename?: string } | null, ...rest: unknown[]) {
    if (request === "next/headers") return HEADERS_STUB;
    if (request === "@/lib/ee") return EE_STUB;
    if ((request === "./ee" || request === "../ee") && parent?.filename && path.resolve(path.dirname(parent.filename), request) === EE_REAL) return EE_STUB;
    return resolveFilename.call(this, request, parent, ...rest);
  };
}

/* eslint-disable @typescript-eslint/no-require-imports */
const engine = require("../src/lib/helpdesk/engine") as typeof import("../src/lib/helpdesk/engine");
const workflows = require("../src/lib/helpdesk/workflows") as typeof import("../src/lib/helpdesk/workflows");
const requestTypes = require("../src/lib/helpdesk/request-types") as typeof import("../src/lib/helpdesk/request-types");
const tickets = require("../src/lib/helpdesk/tickets") as typeof import("../src/lib/helpdesk/tickets");
const messages = require("../src/lib/helpdesk/messages") as typeof import("../src/lib/helpdesk/messages");
const email = require("../src/lib/helpdesk/email") as typeof import("../src/lib/helpdesk/email");
const outcomeRoute = require("../src/app/api/helpdesk/tickets/[number]/task-outcome/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/task-outcome/route");
const ticketRoute = require("../src/app/api/helpdesk/tickets/[number]/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/route");
const store = require("../src/lib/helpdesk/assignment/store") as typeof import("../src/lib/helpdesk/assignment/store");
const assignShared = require("../src/lib/helpdesk/assignment/shared") as typeof import("../src/lib/helpdesk/assignment/shared");
const notify = require("../src/lib/helpdesk/notify") as typeof import("../src/lib/helpdesk/notify");
const webhooks = require("../src/lib/helpdesk/webhooks") as typeof import("../src/lib/helpdesk/webhooks");
const sorted = require("../src/lib/helpdesk/sorted") as typeof import("../src/lib/helpdesk/sorted");
const waits = require("../src/lib/helpdesk/business-waits-shared") as typeof import("../src/lib/helpdesk/business-waits-shared");
const runSteps = require("../src/lib/helpdesk/run-steps") as typeof import("../src/lib/helpdesk/run-steps");
const changes = require("../src/lib/helpdesk/run-changes") as typeof import("../src/lib/helpdesk/run-changes");
const stepRoute = require("../src/app/api/helpdesk/steps/[id]/route") as typeof import("../src/app/api/helpdesk/steps/[id]/route");
const completeRoute = require("../src/app/api/helpdesk/steps/[id]/complete/route") as typeof import("../src/app/api/helpdesk/steps/[id]/complete/route");
const reopenRoute = require("../src/app/api/helpdesk/steps/[id]/reopen/route") as typeof import("../src/app/api/helpdesk/steps/[id]/reopen/route");
const checklists = require("../src/lib/helpdesk/checklists") as typeof import("../src/lib/helpdesk/checklists");
const viewOf = require("../src/lib/helpdesk/steps-view") as typeof import("../src/lib/helpdesk/steps-view");
const context = require("../src/lib/helpdesk/task-context") as typeof import("../src/lib/helpdesk/task-context");
const stepsRoute = require("../src/app/api/helpdesk/tickets/[number]/steps/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/steps/route");
const planRoute = require("../src/app/api/helpdesk/runs/[id]/plan/route") as typeof import("../src/app/api/helpdesk/runs/[id]/plan/route");
const addRoute = require("../src/app/api/helpdesk/runs/[id]/steps/route") as typeof import("../src/app/api/helpdesk/runs/[id]/steps/route");
const skipRoute = require("../src/app/api/helpdesk/runs/[id]/skip/route") as typeof import("../src/app/api/helpdesk/runs/[id]/skip/route");
const backRoute = require("../src/app/api/helpdesk/runs/[id]/send-back/route") as typeof import("../src/app/api/helpdesk/runs/[id]/send-back/route");
const tickRoute = require("../src/app/api/helpdesk/steps/[id]/checklist/[itemId]/route") as typeof import("../src/app/api/helpdesk/steps/[id]/checklist/[itemId]/route");
const chase = require("../src/lib/helpdesk/step-chase") as typeof import("../src/lib/helpdesk/step-chase");
const runStepsLib = require("../src/lib/helpdesk/run-steps") as typeof import("../src/lib/helpdesk/run-steps");
const slaNotify = require("../src/lib/helpdesk/notify") as typeof import("../src/lib/helpdesk/notify");
const placeOf = require("../src/lib/helpdesk/workflow-steps-shared") as typeof import("../src/lib/helpdesk/workflow-steps-shared");
/* eslint-enable @typescript-eslint/no-require-imports */

import type { HdFormField, HdStatus, HdTicket } from "../src/lib/helpdesk/types";

const HD_STATUSES: readonly string[] = ["new", "open", "pending", "on_hold", "solved", "closed"] satisfies readonly HdStatus[];
import type { HdWorkflowStepB } from "../src/lib/helpdesk/types";

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call(handler: unknown, req: Request, params: Record<string, string>): Promise<{ status: number; body: any }> {
  currentRequest = req;
  try {
    const res = await (handler as Handler)(req, { params: Promise.resolve(params) });
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      /* none */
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

// --- Fixtures ----------------------------------------------------------------------

const STAMP = `hdcha-${Date.now()}-${process.pid}`;
interface Person {
  id: number;
  session: string;
  name: string;
}
const p: Record<string, Person> = {};
const personIds: number[] = [];
const teams: Record<string, number> = {};
const workflowIds: number[] = [];
const typeIds: number[] = [];
const ticketIds: number[] = [];

async function person(key: string, name: string, deskRole?: "agent" | "team_lead"): Promise<Person> {
  const r = await fixtureQuery(`INSERT INTO users (username, name, email, role, status) VALUES ($1, $2, $3, 'viewer', 'active') RETURNING id`, [
    `${STAMP}-${key}`,
    name,
    `${STAMP}-${key}@example.test`,
  ]);
  const id = r.rows[0].id as number;
  const session = newToken();
  await createSession(session, id, new Date(Date.now() + 3_600_000).toISOString());
  if (deskRole) await pool().query("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2)", [id, deskRole]);
  personIds.push(id);
  p[key] = { id, session, name };
  return p[key];
}

async function team(key: string, name: string, members: [string, "agent" | "lead"][]) {
  const r = await pool().query("INSERT INTO hd_teams (name) VALUES ($1) RETURNING id", [`${STAMP} ${name}`]);
  teams[key] = r.rows[0].id;
  for (const [k, role] of members) await pool().query("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, $3)", [teams[key], p[k].id, role]);
  // Whatever the time the tests run at: a team gives work out in its office hours only, unless told otherwise.
  await settings(key, { respect_shift: 0 });
}

const FORM: HdFormField[] = [
  { key: "needs_laptop", label: "Needs a laptop", type: "checkbox" },
  { key: "start_date", label: "Start date", type: "date" },
];

let seq = 0;
async function publishedType(steps: HdWorkflowStepB[], teamKey = "hr") {
  const n = ++seq;
  const meta = await workflows.validateWorkflowMeta({ title: `${STAMP} Flow ${n}` });
  assert.ok(meta.ok);
  const def = workflows.parseWorkflowDefinition({ steps });
  assert.ok(def.ok, !def.ok ? def.error : "");
  if (!meta.ok || !def.ok) throw new Error("bad fixture");
  const wf = await workflows.createWorkflow(meta.value, def.value);
  workflowIds.push(wf.id);
  const input = await requestTypes.validateRequestTypeInput({ title: `${STAMP} Type ${n}`, team_id: teams[teamKey], form: FORM, workflow_id: wf.id });
  assert.ok(input.ok, !input.ok ? input.error : "");
  if (!input.ok) throw new Error("bad fixture");
  const rt = await requestTypes.createRequestType(input.value);
  typeIds.push(rt.id);
  const pub = await workflows.publishWorkflow(wf.id);
  assert.ok(pub.ok, !pub.ok ? pub.error : "");
  return { workflowId: wf.id, typeId: rt.id };
}

async function raise(typeId: number, answers: Record<string, unknown>): Promise<HdTicket> {
  const t = await tickets.createTicket(
    {
      subject: `${STAMP} new starter`,
      body: "Kim starts soon.",
      requester: { id: p.req.id, name: p.req.name, email: `${STAMP}@example.test` },
      request_type_id: typeId,
      answers: answers as never,
    },
    { silent: true, actorId: p.req.id, actorName: p.req.name }
  );
  ticketIds.push(t.id);
  return (await tickets.getTicketById(t.id))!;
}

const runOf = async (ticketId: number) => (await pool().query("SELECT * FROM hd_workflow_runs WHERE ticket_id = $1 ORDER BY id DESC LIMIT 1", [ticketId])).rows[0];
const stepOf = async (runId: number, key: string) => (await pool().query("SELECT * FROM hd_workflow_steps WHERE run_id = $1 AND step_key = $2", [runId, key])).rows[0];
const kids = async (ticketId: number) => (await pool().query("SELECT * FROM hd_tickets WHERE parent_ticket_id = $1 ORDER BY id", [ticketId])).rows;
const row = async (id: number) => (await pool().query("SELECT * FROM hd_tickets WHERE id = $1", [id])).rows[0];
const lines = async (ticketId: number, kind = "system") =>
  (await pool().query("SELECT body FROM hd_messages WHERE ticket_id = $1 AND kind = $2 ORDER BY id", [ticketId, kind])).rows.map((r) => r.body as string);
const outcome = (who: Person, number: number, body: unknown) => call(outcomeRoute.POST, req(`/tickets/${number}/task-outcome`, who.session, body), { number: String(number) });

const told: { userId: number; event: string; number: number; title: string }[] = [];
const toldAbout = (number: number) => told.filter((x) => x.number === number);
const ruleIds: number[] = [];
const hookIds: number[] = [];

async function settings(teamKey: string, patch: Record<string, unknown>) {
  const v = assignShared.validateTeamAssignment(patch, await store.getTeamAssignment(teams[teamKey]));
  assert.ok(v.ok, v.ok ? "" : v.error);
  if (v.ok) await store.saveTeamAssignment(v.value, null);
}

let mailLock: WorkspaceMailLock | null = null;

before(async () => {
  // This file sends helpdesk mail through the workspace's mail configuration (test/support/mail-lock).
  mailLock = await lockWorkspaceMail("shared");
  await getSetting("__schema_bootstrap__");
  await person("req", "Rhea Requester");
  await person("ann", "Ann Lee", "agent");
  await person("ben", "Ben Okoro", "agent");
  await person("hana", "Hana HR Lead", "team_lead");
  await person("out", "Oscar Other Desk", "agent");
  await team("it", "IT", [["ann", "agent"], ["ben", "agent"]]);
  await team("byhand", "By hand", [["ann", "agent"], ["ben", "agent"]]);
  await team("hr", "HR", [["hana", "lead"]]);
  await team("other", "Other", [["out", "agent"]]);
  await settings("it", { mode: "round_robin", include_roles: ["agent"] });
  notify.setAgentDeliverySpyForTests((userId, event, payload) => told.push({ userId, event, number: payload.ticketNumber, title: payload.title }));
  webhooks.setWebhookAutoSendForTests(false);
  const dp = await pool().query("INSERT INTO directory_people (name, email, office, department) VALUES ($1, $2, 'London', 'Sales') RETURNING id", [
    `${STAMP} Rhea`,
    `${STAMP}-dp@example.test`,
  ]);
  await pool().query("UPDATE users SET directory_person_id = $2 WHERE id = $1", [p.req.id, dp.rows[0].id]);
  email.setHelpdeskTransportForTests(async () => {});
});

after(async () => {
  notify.setAgentDeliverySpyForTests(null);
  webhooks.setWebhookAutoSendForTests(true);
  email.setHelpdeskTransportForTests(null);
  const children = await pool().query("SELECT id FROM hd_tickets WHERE parent_ticket_id = ANY($1)", [ticketIds]);
  const all = [...ticketIds, ...children.rows.map((r) => r.id as number)];
  await pool().query("UPDATE hd_tickets SET workflow_run_id = NULL, parent_ticket_id = NULL WHERE id = ANY($1)", [all]);
  await pool().query("DELETE FROM hd_workflow_runs WHERE ticket_id = ANY($1)", [all]);
  await pool().query("DELETE FROM hd_tickets WHERE id = ANY($1)", [all]);
  await pool().query("DELETE FROM hd_automations WHERE id = ANY($1)", [ruleIds]);
  await pool().query("DELETE FROM hd_webhooks WHERE id = ANY($1)", [hookIds]);
  await pool().query("DELETE FROM hd_request_types WHERE id = ANY($1)", [typeIds]);
  await pool().query("DELETE FROM hd_workflows WHERE id = ANY($1)", [workflowIds]);
  await pool().query("DELETE FROM hd_teams WHERE id = ANY($1)", [Object.values(teams)]);
  await pool().query("DELETE FROM audit_log WHERE actor_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM notifications WHERE user_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM sessions WHERE user_id = ANY($1)", [personIds]);
  const dps = await pool().query("SELECT directory_person_id AS id FROM users WHERE id = ANY($1) AND directory_person_id IS NOT NULL", [personIds]);
  await fixtureQuery("DELETE FROM users WHERE id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM directory_people WHERE id = ANY($1)", [dps.rows.map((r) => r.id)]);
  await mailLock?.release(email);
  await pool().end();
});


const task = (key: string, teamKey: string, more: Record<string, unknown> = {}): HdWorkflowStepB => ({ key, kind: "task", title: `Do ${key}`, team_id: teams[teamKey], ...more }) as HdWorkflowStepB;
const finish: HdWorkflowStepB = { key: "done", kind: "finish", title: "Solve", csat: false };
const actor = (x: Person) => ({ id: x.id, name: x.name });
async function start(steps: HdWorkflowStepB[], answers: Record<string, unknown> = {}, teamKey = "hr") {
  const { typeId, workflowId } = await publishedType([...steps, finish], teamKey);
  const t = await raise(typeId, answers);
  return { t, workflowId, tasks: await kids(t.id) };
}


const line = (key: string, teamKey: string, more: Record<string, unknown> = {}) => task(key, teamKey, { where: "line", ...more });
const su = (x: Person) => ({ id: x.id, username: x.name, name: x.name, role: "viewer", email: null }) as never;
const complete = (who: Person, id: number, body: unknown = {}) => call(completeRoute.POST, req(`/steps/${id}/complete`, who.session, body), { id: String(id) });
const reopen = (who: Person, id: number, body: unknown = {}) => call(reopenRoute.POST, req(`/steps/${id}/reopen`, who.session, body), { id: String(id) });
const patch = (who: Person, id: number, body: unknown) => call(stepRoute.PATCH, req(`/steps/${id}`, who.session, body, "PATCH"), { id: String(id) });
const openFor = async (who: Person, id: number) => (await runSteps.openStepsFor(su(who), [id])).get(id);


/** One minute of the sweep over one run, at a moment; `times` processes at once. */
const sweep = async (runId: number, at: string, times = 1) => {
  const r = await Promise.all(Array.from({ length: times }, () => chase.stepSweep({ now: new Date(at), claim: false, runIds: [runId] })));
  return r.reduce((a, b) => ({ soon: a.soon + b.soon, late: a.late + b.late, owners: a.owners + b.owners, covered: a.covered + b.covered }));
};
const since = async (run: () => Promise<unknown>) => {
  const n = told.length;
  await run();
  return told.slice(n).map((x) => `${Object.entries(p).find(([, v]) => v.id === x.userId)?.[0]}:${x.event}`).sort();
};
const due = (id: number, at: string | null, started = "2030-06-03T09:00:00Z") =>
  pool().query("UPDATE hd_workflow_steps SET due_at = $2, started_at = $3, due_soon_at = NULL, late_at = NULL, owner_late_at = NULL WHERE id = $1", [id, at, started]);
const own = (ticketId: number, who: Person | null) => pool().query("UPDATE hd_tickets SET assignee_id = $2 WHERE id = $1", [ticketId, who?.id ?? null]);

describe("late steps are chased", () => {
  // The workspace's own calendar decides the hours; these tests read them rather than assume them.
  let hours: Awaited<ReturnType<typeof import("../src/lib/helpdesk/calendars").hoursForTeam>>;
  before(async () => {
    hours = await (await import("../src/lib/helpdesk/calendars")).hoursForTeam(teams.it);
  });
  const shift = async (day: string, n: number, at: "open" | "close") => (await import("../src/lib/helpdesk/business-waits-shared")).shiftBusinessDays(day, n, hours, at).at!;
  const iso = (ms: number) => new Date(ms).toISOString();

  test("the working day before, then once when it is late, and the request's owner once; never twice with two processes", async () => {
    const { t } = await start([line("a", "it", { assign: { kind: "user", user_id: p.ann.id } })]);
    await own(t.id, p.hana);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    await due(a.id, "2030-06-12T17:00:00Z"); // a Wednesday
    const dayBefore = (await shift("2030-06-12", -1, "open")) + 3_600_000;
    assert.deepEqual(await since(() => sweep(run.id, iso(dayBefore - 2 * 86_400_000))), [], "two days before: nothing");
    assert.deepEqual(await since(() => sweep(run.id, iso(dayBefore), 2)), ["ann:sla_warning"]);
    assert.deepEqual(await since(() => sweep(run.id, iso(dayBefore + 60_000))), []);
    const dayItself = (await shift("2030-06-12", 0, "close")) - 60_000;
    assert.deepEqual(await since(() => sweep(run.id, iso(dayItself))), [], "the day isn't over");
    const night = (await shift("2030-06-12", 0, "close")) + 5 * 3_600_000;
    assert.deepEqual(await since(() => sweep(run.id, iso(night))), [], "never at night");
    const next = (await shift("2030-06-12", 1, "open")) + 60_000;
    assert.deepEqual(await since(() => sweep(run.id, iso(next), 2)), ["ann:sla_breach", "hana:sla_breach"]);
    assert.deepEqual(await since(() => sweep(run.id, iso(next + 86_400_000))), []);
  });

  test("nobody has it: the team hears; the owner who has it himself hears once; done or deleted: nobody", async () => {
    const { t } = await start([line("a", "byhand")]);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    await due(a.id, "2030-06-12T17:00:00Z");
    const next = iso((await shift("2030-06-12", 1, "open")) + 60_000);
    assert.deepEqual(await since(() => sweep(run.id, next)), ["ann:sla_breach", "ben:sla_breach"]);
    await own(t.id, p.ann);
    await pool().query("UPDATE hd_workflow_steps SET assignee_id = $2 WHERE id = $1", [a.id, p.ann.id]);
    await due(a.id, "2030-06-12T17:00:00Z");
    assert.deepEqual(await since(() => sweep(run.id, next)), ["ann:sla_breach"]);
    await due(a.id, "2030-06-12T17:00:00Z");
    await pool().query("UPDATE hd_tickets SET deleted_at = now() WHERE id = $1", [t.id]);
    assert.deepEqual(await since(() => sweep(run.id, next)), [], "in the recycle bin");
    await pool().query("UPDATE hd_tickets SET deleted_at = NULL WHERE id = $1", [t.id]);
    await complete(p.ann, a.id);
    assert.deepEqual(await since(() => sweep(run.id, next)), []);
  });

  test("a step that starts on the day before says so itself; a new date is chased again; an off preference is kept", async () => {
    const { t } = await start([line("a", "it", { assign: { kind: "user", user_id: p.ann.id } })]);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    const open = await shift("2030-06-12", -1, "open");
    await due(a.id, "2030-06-12T17:00:00Z", iso(open + 60_000));
    assert.deepEqual(await since(() => sweep(run.id, iso(open + 3_600_000))), []);
    assert.equal((await patch(p.ann, a.id, { due: "2030-06-19" })).status, 200);
    await pool().query("UPDATE hd_workflow_steps SET started_at = '2030-06-03T09:00:00Z' WHERE id = $1", [a.id]);
    assert.deepEqual(await since(async () => sweep(run.id, iso((await shift("2030-06-19", -1, "open")) + 60_000))), ["ann:sla_warning"]);
  });

  test("a step with its own ticket: the same notices, and its target's own notice stays quiet", async () => {
    const { t, tasks } = await start([task("a", "it", { assign: { kind: "user", user_id: p.ann.id } })]);
    await own(t.id, p.hana);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    await pool().query("UPDATE hd_tickets SET resolve_due = '2030-06-12T17:00:00Z' WHERE id = $1", [tasks[0].id]);
    await due(a.id, null);
    assert.deepEqual(await since(() => slaNotify.onSlaEvent(tasks[0].id, "breach", "resolve")), []);
    assert.deepEqual(await since(async () => sweep(run.id, iso((await shift("2030-06-12", 1, "open")) + 60_000))), ["ann:sla_breach", "hana:sla_breach"]);
  });

  test("a day is late when the day's work is over, an hour when it has passed", () => {
    const nine = { ...hours };
    assert.ok(runStepsLib.lateFrom("2030-06-12T17:00:00Z", null, nine) >= Date.parse("2030-06-12T17:00:00Z"));
    assert.equal(runStepsLib.lateFrom("2030-06-12T15:30:00Z", null, nine), Date.parse("2030-06-12T15:30:00Z"));
    assert.equal(runStepsLib.lateFrom("2030-06-12T17:00:00Z", "America/Phoenix", nine), Date.parse("2030-06-12T17:00:00Z"));
  });
});

describe("cover for someone away or gone", () => {
  const away = (who: Person, kind: string, at: string) =>
    pool().query("INSERT INTO hd_agent_prefs (user_id, availability, updated_at) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET availability = $2, updated_at = $3", [who.id, kind, at]);
  after(async () => {
    await pool().query("UPDATE users SET status = 'active' WHERE id = ANY($1)", [personIds]);
    await pool().query("DELETE FROM hd_agent_prefs WHERE user_id = ANY($1)", [personIds]);
  });

  test("away more than a working day: the next person, one line, the owner told; less, or the switch off: it stays", async () => {
    const { t } = await start([line("a", "it", { assign: { kind: "user", user_id: p.ann.id } })]);
    await own(t.id, p.hana);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    await away(p.ann, "offline", "2030-06-03T09:00:00Z"); // a Monday
    await settings("it", { reassign_when_away: false });
    await sweep(run.id, "2030-06-06T15:00:00Z");
    assert.equal((await stepOf(run.id, "a")).assignee_id, p.ann.id, "the team doesn't move work on");
    await settings("it", { reassign_when_away: true });
    await sweep(run.id, "2030-06-03T15:00:00Z");
    assert.equal((await stepOf(run.id, "a")).assignee_id, p.ann.id, "away a few hours");
    const heard = await since(() => sweep(run.id, "2030-06-06T15:00:00Z", 2));
    assert.equal((await stepOf(run.id, "a")).assignee_id, p.ben.id);
    assert.deepEqual(heard, ["ben:task_assigned", "hana:mention_or_note"]);
    assert.equal((await lines(t.id, "internal")).filter((x) => /Ann Lee is away, so "Do a" went to Ben Okoro/.test(x)).length, 1);
    await away(p.ann, "available", "2030-06-07T09:00:00Z");
    assert.equal(a.team_id, teams.it);
  });

  test("an account switched off: the next person, or back to a team that shares out by hand", async () => {
    const one = await start([line("a", "it", { assign: { kind: "user", user_id: p.ann.id } })]);
    const two = await start([line("a", "byhand", { assign: { kind: "user", user_id: p.ann.id } })]);
    const three = await start([task("a", "it", { assign: { kind: "user", user_id: p.ann.id } })]);
    await pool().query("UPDATE users SET status = 'disabled' WHERE id = $1", [p.ann.id]);
    try {
      for (const x of [one, two, three]) await sweep((await runOf(x.t.id)).id, "2030-06-06T15:00:00Z", 2);
      assert.equal((await stepOf((await runOf(one.t.id)).id, "a")).assignee_id, p.ben.id);
      assert.equal((await stepOf((await runOf(two.t.id)).id, "a")).assignee_id, null);
      assert.equal((await row(three.tasks[0].id)).assignee_id, p.ben.id);
      for (const x of [one, two, three]) assert.equal((await lines(x.t.id, "internal")).filter((l) => /has no account any more/.test(l)).length, 1);
    } finally {
      await pool().query("UPDATE users SET status = 'active' WHERE id = $1", [p.ann.id]);
    }
  });

  test("a deleted person and a deleted team are noticed once", async () => {
    await person("tmp", "Tove Temp", "agent");
    await pool().query("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, 'agent')", [teams.it, p.tmp.id]);
    const { t } = await start([line("a", "it", { assign: { kind: "user", user_id: p.tmp.id } })]);
    await own(t.id, p.hana);
    const run = await runOf(t.id);
    await fixtureQuery("DELETE FROM users WHERE id = $1", [p.tmp.id]);
    await sweep(run.id, "2030-06-06T15:00:00Z");
    assert.ok([p.ann.id, p.ben.id].includes((await stepOf(run.id, "a")).assignee_id));
    await team("gone", "Gone", [["ann", "agent"]]);
    const g = await start([line("a", "gone")]);
    await own(g.t.id, p.hana);
    const grun = await runOf(g.t.id);
    await pool().query("DELETE FROM hd_teams WHERE id = $1", [teams.gone]);
    assert.deepEqual(await since(() => sweep(grun.id, "2030-06-06T15:00:00Z", 2)), ["hana:mention_or_note"]);
    assert.equal((await lines(g.t.id, "internal")).filter((l) => /was deleted, so/.test(l)).length, 1);
    const s = await stepOf(grun.id, "a");
    assert.equal((await patch(p.hana, s.id, { team_id: teams.it })).status, 200);
    assert.ok((await stepOf(grun.id, "a")).assignee_id, "and another team takes it");
  });
});
