// Helpdesk 1.41.0: steps that are lines in the request (lib/helpdesk/engine
// startLine, lib/helpdesk/run-steps, lib/helpdesk/run-changes). Node's runner
// against the development database, as test/helpdesk-workflow-steps.
//   npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-step-lines.test.ts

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
const assignment = require("../src/lib/helpdesk/assignment/engine") as typeof import("../src/lib/helpdesk/assignment/engine");
const calendars = require("../src/lib/helpdesk/calendars") as typeof import("../src/lib/helpdesk/calendars");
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
const hold = require("../src/lib/helpdesk/hold-until") as typeof import("../src/lib/helpdesk/hold-until");
const viewOf = require("../src/lib/helpdesk/steps-view") as typeof import("../src/lib/helpdesk/steps-view");
const context = require("../src/lib/helpdesk/task-context") as typeof import("../src/lib/helpdesk/task-context");
const stepsRoute = require("../src/app/api/helpdesk/tickets/[number]/steps/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/steps/route");
const planRoute = require("../src/app/api/helpdesk/runs/[id]/plan/route") as typeof import("../src/app/api/helpdesk/runs/[id]/plan/route");
const addRoute = require("../src/app/api/helpdesk/runs/[id]/steps/route") as typeof import("../src/app/api/helpdesk/runs/[id]/steps/route");
const skipRoute = require("../src/app/api/helpdesk/runs/[id]/skip/route") as typeof import("../src/app/api/helpdesk/runs/[id]/skip/route");
const backRoute = require("../src/app/api/helpdesk/runs/[id]/send-back/route") as typeof import("../src/app/api/helpdesk/runs/[id]/send-back/route");
const tickRoute = require("../src/app/api/helpdesk/steps/[id]/checklist/[itemId]/route") as typeof import("../src/app/api/helpdesk/steps/[id]/checklist/[itemId]/route");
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

const STAMP = `hdlin-${Date.now()}-${process.pid}`;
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

describe("a step that is a line", () => {
  test("starts without a ticket, gets an owner the team's way, and they hear once", async () => {
    const { t, tasks } = await start([line("a", "it"), line("b", "it")]);
    assert.equal(tasks.length, 0);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    assert.equal(a.state, "active");
    assert.equal(a.is_line, true);
    assert.ok([p.ann.id, p.ben.id].includes(a.assignee_id), "someone in the team has it");
    assert.deepEqual(toldAbout(t.number).filter((x) => x.userId === a.assignee_id).length, 1, JSON.stringify(toldAbout(t.number)));
    const s = (await openFor(p.hana, t.id))!;
    assert.equal(s.of, 3);
    assert.equal(s.done, 0);
    assert.deepEqual(s.steps.map((x) => [x.key, x.n, x.ref, x.where, x.ticket_number, x.assignee_id]), [["a", 1, `${t.number}-1`, "line", null, a.assignee_id]]);
  });

  test("started while the team is closed it waits; once it opens the sweep gives it out and they hear once", async () => {
    await team("night", "Night", [["ann", "agent"]]);
    await settings("night", { mode: "round_robin", respect_shift: 1 });
    const cal = (await pool().query("INSERT INTO hd_calendars (name, timezone, schedule) VALUES ($1, 'UTC', $2) RETURNING id", [`${STAMP} shut`, JSON.stringify(Array.from({ length: 7 }, () => []))])).rows[0].id;
    try {
      await pool().query("UPDATE hd_teams SET calendar_id = $2 WHERE id = $1", [teams.night, cal]);
      calendars.invalidateCalendarCache();
      const { t } = await start([line("a", "night")]);
      const run = await runOf(t.id);
      const a = await stepOf(run.id, "a");
      assert.equal(a.assignee_id, null);
      assert.ok(a.queued_since, "it waits to be given out");
      const open = () => assignment.assignmentSweep(new Date(Date.now() + 60_000), { teamIds: [teams.night] });
      await open();
      assert.equal((await stepOf(run.id, "a")).assignee_id, null, "still closed");
      await settings("night", { respect_shift: 0 });
      const before = toldAbout(t.number).filter((x) => x.userId === p.ann.id).length;
      await open();
      await open();
      assert.equal((await stepOf(run.id, "a")).assignee_id, p.ann.id);
      assert.equal(toldAbout(t.number).filter((x) => x.userId === p.ann.id).length, before + 1);
    } finally {
      await pool().query("UPDATE hd_teams SET calendar_id = NULL WHERE id = $1", [teams.night]);
      await pool().query("DELETE FROM hd_calendars WHERE id = $1", [cal]);
      calendars.invalidateCalendarCache();
    }
  });

  test("its owner ticks it and the next one starts; the tick can be taken back", async () => {
    const { t } = await start([line("a", "it"), line("b", "it")]);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    const r = await complete(p.ann, a.id);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await stepOf(run.id, "a")).state, "done");
    assert.equal((await stepOf(run.id, "b")).state, "active");
    assert.equal((await complete(p.ann, a.id)).status, 409);
    const back = await reopen(p.hana, a.id, { note: "Wrong account" });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    const again = await stepOf(run.id, "a");
    assert.equal(again.state, "active");
    assert.equal(again.assignee_id, a.assignee_id, "it stays with who had it");
    assert.equal((await stepOf(run.id, "b")).state, "active", "what was under way stays open");
    assert.equal((await runOf(t.id)).state, "running");
    await complete(p.ann, a.id);
    await complete(p.ann, (await stepOf(run.id, "b")).id);
    assert.equal((await runOf(t.id)).state, "done");
    assert.equal((await row(t.id)).status, "solved");
  });

  test("hand-off fields are asked for, and can't be done puts the request on hold until it is tried again", async () => {
    const { t } = await start([line("a", "it", { outputs: [{ key: "serial", label: "Serial number", type: "text", required: true }] })]);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    const miss = await complete(p.ann, a.id);
    assert.equal(miss.status, 400);
    assert.equal(miss.body.missing_keys[0], "serial");
    assert.equal((await complete(p.ann, a.id, { outcome: "cant_do" })).status, 400, "why is needed");
    assert.equal((await complete(p.ann, a.id, { outcome: "cant_do", note: "No stock" })).status, 200);
    assert.equal((await runOf(t.id)).state, "blocked");
    assert.equal((await openFor(p.hana, t.id))!.steps[0].state, "failed");
    const r = await engine.retryStep({ id: p.hana.id, name: p.hana.name, username: p.hana.name } as never, run.id, "a");
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal((await stepOf(run.id, "a")).state, "active");
    assert.equal((await complete(p.ann, a.id, { outputs: { serial: "X1" } })).status, 200);
    assert.equal((await runOf(t.id)).state, "done");
  });

  test("someone outside both teams gets 404 and no progress; the step's own team sees only its step", async () => {
    const { t } = await start([line("a", "it"), line("b", "other")]);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    for (const r of [await complete(p.out, a.id), await reopen(p.out, a.id), await patch(p.out, a.id, { assignee_id: p.out.id })]) assert.equal(r.status, 404);
    assert.equal(await openFor(p.out, t.id), undefined);
    assert.deepEqual((await openFor(p.ben, t.id))!.steps.map((x) => x.key), ["a"]);
    assert.equal((await complete(p.req, a.id)).status, 403);
  });

  test("another person, team and day", async () => {
    const { t } = await start([line("a", "it")]);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    const other = a.assignee_id === p.ann.id ? p.ben : p.ann;
    assert.equal((await patch(p.hana, a.id, { assignee_id: p.out.id })).status, 400, "not in the team");
    const before = told.length;
    assert.equal((await patch(p.hana, a.id, { assignee_id: other.id, due: "2030-01-15" })).status, 200);
    const now = await stepOf(run.id, "a");
    assert.equal(now.assignee_id, other.id);
    assert.ok(now.due_at);
    assert.deepEqual(told.slice(before).map((x) => x.userId), [other.id]);
    assert.equal((await patch(p.hana, a.id, { team_id: teams.other })).status, 200);
    const moved = await stepOf(run.id, "a");
    assert.equal(moved.team_id, teams.other);
    assert.equal(moved.result.transfers.length, 1);
    assert.equal((await complete(p.ann, a.id)).status, 404, "no longer theirs");
  });
});

describe("one request changed while it runs", () => {
  test("decide ahead, skip, take the skip back, add and send back", async () => {
    const { t } = await start([line("a", "it"), line("b", "it"), line("c", "it")]);
    const run = await runOf(t.id);
    const u = su(p.hana);
    assert.ok((await changes.planStep(u, run.id, "b", { assignee_id: p.ben.id, due: "2030-02-01" })).ok);
    assert.equal((await changes.planStep(u, run.id, "b", { assignee_id: p.out.id })).ok, false);
    assert.equal((await changes.planStep(u, run.id, "a", { assignee_id: p.ben.id })).ok, false, "it has started");
    assert.ok((await changes.skipStepNow(u, run.id, "c", "Not needed")).ok);
    assert.ok((await changes.unskipStep(u, run.id, "c")).ok);
    assert.ok((await changes.skipStepNow(u, run.id, "c")).ok);
    const add = await changes.addStepAfter(u, run.id, "a", { title: "Order a badge", team_id: teams.it });
    assert.ok(add.ok && add.key, JSON.stringify(add));
    const key = add.ok ? add.key! : "";
    await complete(p.ann, (await stepOf(run.id, "a")).id);
    assert.equal((await stepOf(run.id, key)).state, "active");
    assert.equal(await stepOf(run.id, "b"), undefined);
    assert.equal((await openFor(p.hana, t.id))!.steps[0].n, 5, "a new step takes the next free number");
    await complete(p.ann, (await stepOf(run.id, key)).id);
    const b = await stepOf(run.id, "b");
    assert.equal(b.assignee_id, p.ben.id);
    assert.ok(new Date(b.due_at).toISOString().startsWith("2030-02-01"));
    assert.ok((await changes.sendBackTo(u, run.id, "a", "Check the name")).ok);
    assert.equal((await stepOf(run.id, "a")).state, "active");
    await complete(p.ann, (await stepOf(run.id, "a")).id);
    await complete(p.ann, b.id);
    assert.equal((await runOf(t.id)).state, "done");
    assert.equal((await changes.sendBackTo(u, run.id, "a")).ok, false, "it has ended");
  });

  test("a step with its own ticket: skipped, its ticket closes; sent back, the same ticket opens", async () => {
    const { t, tasks } = await start([task("a", "it"), task("b", "it")]);
    const run = await runOf(t.id);
    const u = su(p.hana);
    await outcome(p.ann, tasks[0].number, { outcome: "done" });
    const b = (await kids(t.id))[1];
    assert.ok((await changes.sendBackTo(u, run.id, "a")).ok);
    assert.equal((await row(tasks[0].id)).status, "open");
    assert.equal((await kids(t.id)).length, 2, "no new ticket");
    assert.ok((await changes.skipStepNow(u, run.id, "b")).ok);
    assert.equal((await row(b.id)).status, "closed");
    await outcome(p.ann, tasks[0].number, { outcome: "done" });
    assert.equal((await runOf(t.id)).state, "done");
  });

  test("an approval can't be skipped, and the last step neither", async () => {
    const { t } = await start([line("a", "it")]);
    const run = await runOf(t.id);
    assert.equal((await changes.skipStepNow(su(p.hana), run.id, "done")).ok, false);
  });
});

describe("the Steps tab", () => {
  const see = (who: Person, n: number) => call(stepsRoute.GET, req(`/tickets/${n}/steps`, who.session), { number: String(n) });
  const onRun = (route: { POST?: unknown; PATCH?: unknown }, who: Person, runId: number, body: unknown) =>
    call(route.POST ?? route.PATCH, req(`/runs/${runId}/x`, who.session, body, route.POST ? "POST" : "PATCH"), { id: String(runId) });

  test("lists every step with who, when and how it stands, and what is next", async () => {
    const { t, tasks } = await start(
      [line("a", "it", { description: "Mind the **gap**" }), task("b", "it", { assign: { kind: "user", user_id: p.ben.id }, due: { field: "start_date", offset_days: -2 } }), line("c", "other")],
      { start_date: "2030-06-20" }
    );
    assert.equal(tasks.length, 0);
    const r = await see(p.hana, t.number);
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.done, r.body.of, r.body.next, r.body.can_change], [0, 4, "Do a", true]);
    const [a, b, c, done] = r.body.steps;
    assert.deepEqual([a.state, a.where, a.can_finish, a.can_skip, a.description], ["active", "line", true, true, "Mind the **gap**"]);
    assert.deepEqual([b.state, b.assignee_name, b.can_assign, b.can_finish], ["pending", "Ben Okoro", true, false]);
    assert.match(b.due, /Jun 18/);
    assert.deepEqual([c.team_id, c.who, done.kind, done.can_skip], [teams.other, "", "finish", false]);

    // The step's own team: the same list, its own step to finish, nothing to change about the rest.
    const mate = await see(p.ben, t.number);
    assert.equal(mate.status, 200);
    assert.equal(mate.body.can_change, false);
    assert.deepEqual(mate.body.steps.map((x: { can_finish: boolean; can_skip: boolean; can_assign: boolean }) => [x.can_finish, x.can_skip, x.can_assign]), [[true, false, true], [false, false, false], [false, false, false], [false, false, false]]);
    assert.equal((await see(p.out, t.number)).status, 404, "its step hasn't started");
    assert.equal((await see(p.req, t.number)).status, 403);
    // And the request is theirs to read, as a task team's is.
    assert.ok(await context.getWorkflowContext(su(p.ben), t.number));
    assert.equal(await context.getWorkflowContext(su(p.out), t.number), null);

    const a1 = await stepOf((await runOf(t.id)).id, "a");
    await complete(p.ann, a1.id);
    const b1 = (await kids(t.id))[0];
    const own = await see(p.ben, b1.number);
    assert.equal(own.body.here, "b");
    assert.equal(own.body.request.number, t.number);
    assert.equal(own.body.steps[0].done_by, "Ann Lee");
  });

  test("a step that waits says for what: the step before it, an approval, a day, the asker", async () => {
    const { t } = await start(
      [
        task("a", "it"),
        { key: "both", kind: "parallel", title: "Together", steps: [line("b", "it"), line("c", "it")] } as never,
        { key: "ok", kind: "approval", title: "Ready to go", approver: { kind: "user", user_id: p.hana.id }, on_decline: "close" } as never,
        { key: "day", kind: "wait", title: "Two days before", until: { field: "start_date", offset_days: -2 } } as never,
        line("d", "it"),
      ],
      { start_date: "2040-06-20" }
    );
    const run = await runOf(t.id);
    const waits = async () => Object.fromEntries((await viewOf.getStepsView(su(p.hana), t.number))!.steps.map((x) => [x.key, x.detail]));
    assert.deepEqual(await waits(), { a: "", b: 'Waits for "Do a"', c: 'Waits for "Do a"', ok: 'Waits for "Do b" and "Do c"', day: 'Waits for the approval "Ready to go"', d: "Waits until Jun 18, 2040", done: 'Waits for "Do d"' });

    // Its own ticket waits for the asker, then until a day: the list and the request's history say so.
    const a = (await kids(t.id))[0];
    await tickets.updateTicket(a.id, { status: "pending" }, actor(p.ann), { silent: true });
    assert.equal((await waits()).a, "Waiting for Rhea Requester");
    assert.ok((await lines(t.id, "internal")).includes("Waiting for Rhea Requester: Do a."));
    assert.match((await engine.getWorkflowProgress(t.id, "agent"))!.steps[0].detail, /waiting for the requester/);
    assert.doesNotMatch((await engine.getWorkflowProgress(t.id))!.steps[0].detail, /waiting/);
    await hold.holdUntil(a.id, actor(p.ann), new Date("2040-06-01T09:00:00Z"));
    assert.equal((await waits()).a, "On hold until Jun 1, 2040");
    assert.match((await lines(t.id, "internal")).at(-1)!, /^On hold until .*Jun 2040.*: Do a\.$/);

    assert.equal((await outcome(p.ann, a.number, { outcome: "done" })).status, 200);
    for (const k of ["b", "c"]) assert.equal((await complete(p.ann, (await stepOf(run.id, k)).id)).status, 200);
    assert.equal((await waits()).ok, "Waiting for approval from Hana HR Lead");
    const ask = (await pool().query("SELECT id FROM hd_approvals WHERE run_id = $1", [run.id])).rows[0].id;
    assert.ok((await engine.decide(ask, su(p.hana), "approved", "", async () => true)).ok);
    assert.equal((await waits()).day, "Waiting until Jun 18, 2040");
  });

  test("changes to one request need the right to work it", async () => {
    const { t } = await start([line("a", "it"), line("b", "it")]);
    const run = await runOf(t.id);
    for (const [route, body] of [
      [planRoute, { step_key: "b", assignee_id: p.ben.id }],
      [addRoute, { after: "a", title: "More", team_id: teams.it }],
      [skipRoute, { step_key: "b" }],
      [backRoute, { step_key: "a" }],
    ] as const) {
      assert.equal((await onRun(route, p.ben, run.id, body)).status, 404, "the step's team doesn't change the request");
      assert.equal((await onRun(route, p.req, run.id, body)).status, 403);
    }
    assert.equal((await onRun(planRoute, p.hana, run.id, { step_key: "b", due: "2031-02-30" })).status, 400);
    assert.equal((await onRun(planRoute, p.hana, run.id, { step_key: "b", assignee_id: p.ben.id, due: "2031-02-03" })).status, 200);
    assert.equal((await onRun(addRoute, p.hana, run.id, { after: "a", title: "More", team_id: teams.it })).status, 200);
    assert.equal((await onRun(skipRoute, p.hana, run.id, { step_key: "b" })).status, 200);
    let v = (await viewOf.getStepsView(su(p.hana), t.number))!;
    assert.deepEqual(v.steps.map((x) => [x.key, x.n, x.state, x.ahead, x.added]), [["a", 1, "active", false, false], ["added_4", 4, "pending", false, true], ["b", 2, "skipped", true, false], ["done", 3, "pending", false, false]]);
    assert.equal((await onRun(skipRoute, p.hana, run.id, { step_key: "b", undo: true })).status, 200);
    v = (await viewOf.getStepsView(su(p.hana), t.number))!;
    const b = v.steps.find((x) => x.key === "b")!;
    assert.deepEqual([b.state, b.assignee_name, b.planned], ["pending", "Ben Okoro", true]);
  });

  test("a step's checklist is ticked by its team, holds the step, and leaves the request alone", async () => {
    const tpl = (await checklists.createTemplate({ name: `${STAMP} list`, items: [{ title: "Label it", required: true }] }, { id: p.hana.id, name: p.hana.name })).id;
    try {
      const { t } = await start([line("a", "it", { checklist_ids: [tpl] })]);
      const run = await runOf(t.id);
      const a = await stepOf(run.id, "a");
      const before = (await lines(t.id, "internal")).length;
      assert.deepEqual((await openFor(p.ben, t.id))!.steps[0].checklist, { done: 0, of: 1 });
      assert.equal((await complete(p.ann, a.id)).status, 409, "a required item is open");
      const item = (await viewOf.getStepsView(su(p.ann), t.number))!.steps[0].checklists[0].items[0];
      const tick = (who: Person, body: unknown) => call(tickRoute.PATCH, req(`/steps/${a.id}/checklist/${item.id}`, who.session, body, "PATCH"), { id: String(a.id), itemId: String(item.id) });
      assert.equal((await tick(p.out, { done: true })).status, 404);
      assert.equal((await tick(p.ann, { done: true })).status, 200);
      assert.equal((await lines(t.id, "internal")).length, before, "no line in the request for a tick");
      assert.equal((await complete(p.ann, a.id)).status, 200);
    } finally {
      await pool().query("DELETE FROM hd_checklist_templates WHERE id = $1", [tpl]);
    }
  });
});
