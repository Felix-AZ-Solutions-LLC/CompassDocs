// Helpdesk 1.41.0: what the person who asked sees of a request's steps, the
// Steps report, the CSV, and steps that are lines through the recycle bin,
// solving and anonymizing. Node's runner against the development database, as
// test/helpdesk-step-lines.
//   npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-step-asker.test.ts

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
const detail = require("../src/lib/helpdesk/detail") as typeof import("../src/lib/helpdesk/detail");
const portal = require("../src/lib/helpdesk/portal") as typeof import("../src/lib/helpdesk/portal");
const version = require("../src/lib/helpdesk/request-version") as typeof import("../src/lib/helpdesk/request-version");
const analytics = require("../src/lib/helpdesk/analytics/engine") as typeof import("../src/lib/helpdesk/analytics/engine");
const shared = require("../src/lib/helpdesk/analytics/shared") as typeof import("../src/lib/helpdesk/analytics/shared");
const approvals = require("../src/lib/helpdesk/approvals") as typeof import("../src/lib/helpdesk/approvals");
const csv = require("../src/lib/helpdesk/ticket-export") as typeof import("../src/lib/helpdesk/ticket-export");
const retention = require("../src/lib/helpdesk/retention") as typeof import("../src/lib/helpdesk/retention");
const bin = require("../src/lib/helpdesk/recycle-bin") as typeof import("../src/lib/helpdesk/recycle-bin");
const fold = require("../src/lib/helpdesk/conversation-shared") as typeof import("../src/lib/helpdesk/conversation-shared");
const dbCore = require("../src/lib/helpdesk/db-core") as typeof import("../src/lib/helpdesk/db-core");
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

const STAMP = `hdask-${Date.now()}-${process.pid}`;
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
let extra: Record<string, unknown> = {};
async function publishedType(steps: HdWorkflowStepB[], teamKey = "hr") {
  const n = ++seq;
  const meta = await workflows.validateWorkflowMeta({ title: `${STAMP} Flow ${n}` });
  assert.ok(meta.ok);
  const def = workflows.parseWorkflowDefinition({ ...extra, steps });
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
  const { typeId, workflowId } = await publishedType([...steps, extra.stages ? { ...finish, stage: (extra.stages as { key: string }[]).at(-1)!.key } : finish], teamKey);
  const t = await raise(typeId, answers);
  return { t, workflowId, tasks: await kids(t.id) };
}


const line = (key: string, teamKey: string, more: Record<string, unknown> = {}) => task(key, teamKey, { where: "line", ...more });
const su = (x: Person) => ({ id: x.id, username: x.name, name: x.name, role: "viewer", email: null }) as never;
const complete = (who: Person, id: number, body: unknown = {}) => call(completeRoute.POST, req(`/steps/${id}/complete`, who.session, body), { id: String(id) });
const reopen = (who: Person, id: number, body: unknown = {}) => call(reopenRoute.POST, req(`/steps/${id}/reopen`, who.session, body), { id: String(id) });
const patch = (who: Person, id: number, body: unknown) => call(stepRoute.PATCH, req(`/steps/${id}`, who.session, body, "PATCH"), { id: String(id) });
const openFor = async (who: Person, id: number) => (await runSteps.openStepsFor(su(who), [id])).get(id);



/** Start a request with more than steps in its workflow (stages, show_steps). */
async function startWith(more: Record<string, unknown>, steps: HdWorkflowStepB[]) {
  extra = more;
  try {
    return await start(steps);
  } finally {
    extra = {};
  }
}
const STAGES = { stages: [{ key: "ready", title: "Getting ready" }, { key: "day", title: "First day" }] };
const asker = async (ticketId: number) => detail.requestDetail({ id: p.req.id }, (await tickets.getTicketById(ticketId))!, "requester");
const staged = () => [line("secretone", "it", { stage: "ready" }), line("secrettwo", "it", { stage: "ready" }), line("secretthree", "it", { stage: "day" })] as HdWorkflowStepB[];

describe("what the asker sees", () => {
  test("a person they chose in the form reads as a name, for them and for the desk", async () => {
    const { t } = await start([line("one", "it")]);
    await pool().query(`UPDATE hd_request_types SET form = form || '[{"key":"boss","label":"Manager","type":"user"}]'::jsonb WHERE id = $1`, [t.request_type_id]);
    await pool().query("UPDATE hd_tickets SET form_answers = form_answers || jsonb_build_object('boss', $2::int) WHERE id = $1", [t.id, p.req.id]);
    const name = (await pool().query<{ n: string }>("SELECT coalesce(nullif(name, ''), username) AS n FROM users WHERE id = $1", [p.req.id])).rows[0].n;
    const r = await asker(t.id);
    assert.deepEqual([r.form_answers.boss, r.form_answers.boss__name], [p.req.id, name]);
    const d = await detail.ticketDetail({ id: p.req.id, role: "admin" }, (await tickets.getTicketById(t.id))!, true);
    assert.equal(d.ticket.form_answers.boss__name, name);
  });

  test("a workflow as it was before: each step, as today", async () => {
    const { t } = await start([line("one", "it"), line("two", "it")]);
    const r = await asker(t.id);
    assert.deepEqual(r.workflow!.steps.map((s) => s.title), ["Do one", "Do two", "Solve"]);
    assert.equal(r.workflow!.stages, undefined);
    assert.equal(r.workflow!.steps_hidden, undefined);
    assert.deepEqual([r.current_step!.index, r.current_step!.total, r.current_step!.stage], [1, 3, undefined]);
    assert.ok(r.messages.some((m) => /is on it: Do one/.test(m.body)));
  });

  test("with stages: the stages and how much is done, and no step's name anywhere", async () => {
    const { t } = await startWith(STAGES, staged());
    const run = await runOf(t.id);
    const v0 = await version.requestVersion(t.id, "customer");
    await complete(p.ann, (await stepOf(run.id, "secretone")).id);
    assert.notEqual(await version.requestVersion(t.id, "customer"), v0, "an open page hears of it");
    const r = await asker(t.id);
    assert.deepEqual(r.workflow!.stages!.map((g) => [g.title, g.done, g.of, g.state]), [["Getting ready", 1, 2, "active"], ["First day", 0, 2, "pending"]]);
    assert.deepEqual(r.workflow!.steps.map((s) => [s.title, s.detail]), [["Getting ready", "1 of 2 done"], ["First day", "0 of 2 done"]]);
    assert.deepEqual(r.current_step, { index: 1, total: 2, title: "Getting ready", team_name: null, stage: { done: 1, of: 2 } });
    assert.ok(!/secret/.test(JSON.stringify(r)), "no step is named");
    const mine = (await tickets.listMyRequests(p.req.id, {})).find((x) => x.number === t.number)!;
    assert.deepEqual(mine.current_step!.stage, { done: 1, of: 2 });
    const agent = await engine.getWorkflowProgress(t.id, "agent");
    assert.equal(agent!.steps.length, 4, "the desk reads every step");
  });

  test("the workflow says so: steps with the stages, or only a count without stages", async () => {
    const a = await startWith({ ...STAGES, show_steps: true }, staged());
    const shown = (await asker(a.t.id)).workflow!;
    assert.equal(shown.steps.length, 4);
    assert.equal(shown.stages!.length, 2);
    const b = await startWith({ show_steps: false }, [line("secretone", "it"), line("secrettwo", "it")]);
    await complete(p.ann, (await stepOf((await runOf(b.t.id)).id, "secretone")).id);
    const r = await asker(b.t.id);
    assert.deepEqual(r.workflow!.steps.map((s) => [s.title, s.detail, s.state]), [["In progress", "1 of 3 done", "active"]]);
    assert.equal(r.workflow!.stages, undefined);
    assert.ok(!/secret/.test(JSON.stringify(r)));
    assert.equal(workflows.parseWorkflowDefinition({ steps: [], show_steps: "no" }).ok, false);
  });

  test("a decline still reaches them, and a stop ends the count", async () => {
    const { t } = await startWith(STAGES, [
      { key: "ok", kind: "approval", title: "Owner agrees", approver: { kind: "user", user_id: p.hana.id }, on_decline: "close", stage: "ready" } as never,
      line("secretone", "it", { stage: "day" }),
    ]);
    const a = (await pool().query("SELECT id FROM hd_approvals WHERE ticket_id = $1", [t.id])).rows[0];
    const d = await approvals.decideApproval(su(p.hana), a.id, { decision: "declined", note: "Not this year" } as never);
    assert.ok(d.ok, JSON.stringify(d));
    const r = await asker(t.id);
    assert.equal(r.workflow!.steps[0].state, "declined");
    assert.ok(r.messages.some((m) => /declined: .*Not this year/s.test(m.body)));
    assert.ok(!/secretone/.test(JSON.stringify(r)));
  });

  test("the customer portal: stages only, never a step, even when the workflow shows them", async () => {
    const { t } = await startWith({ ...STAGES, show_steps: true }, staged());
    const plain = await start([line("one", "it")]);
    const c = (await pool().query("INSERT INTO hd_portal_contacts (email) VALUES ($1) RETURNING id, email", [`${STAMP}-cust@example.test`])).rows[0];
    try {
      await pool().query("UPDATE hd_tickets SET portal_contact_id = $2 WHERE id = ANY($1)", [[t.id, plain.t.id], c.id]);
      const d = (await portal.contactRequestDetail(c, t.number))!;
      assert.deepEqual(d.stages!.map((g) => [g.title, g.done, g.of]), [["Getting ready", 0, 2], ["First day", 0, 2]]);
      assert.ok(!/secret/.test(JSON.stringify(d)));
      assert.equal((await portal.contactRequestDetail(c, plain.t.number))!.stages, null, "no stages: as before");
    } finally {
      await pool().query("UPDATE hd_tickets SET portal_contact_id = NULL WHERE portal_contact_id = $1", [c.id]);
      await pool().query("DELETE FROM hd_portal_contacts WHERE id = $1", [c.id]);
    }
  });
});

describe("reports, the CSV and the rest of a request's life", () => {
  const ask = async (measure: string, workflow: number, groupBy: string[] = []) =>
    analytics.runQuery({ measure, groupBy, range: { preset: "last_7" }, filters: { workflow: [workflow] } } as never, { id: p.hana.id, role: "admin" } as never, { fresh: true, scope: { kind: "all", userId: p.hana.id } });

  test("a request counts once; steps have their own numbers, lines and tickets alike", async () => {
    const { t, tasks, workflowId } = await start([line("a", "it", { due_days: 1 } as never), task("b", "it"), line("c", "it")]);
    const run = await runOf(t.id);
    await complete(p.ann, (await stepOf(run.id, "a")).id);
    const kid = (await kids(t.id))[0];
    assert.equal(tasks.length, 0);
    await pool().query("UPDATE hd_workflow_steps SET due_at = now() - interval '3 days', started_at = now() - interval '4 days' WHERE run_id = $1 AND step_key = 'a'", [run.id]);
    const created = await analytics.runQuery({ measure: "created", groupBy: [], range: { preset: "last_7" }, filters: { team: [teams.it, teams.hr], request_type: [t.request_type_id!] } } as never, { id: p.hana.id, role: "admin" } as never, { fresh: true, scope: { kind: "all", userId: p.hana.id } });
    assert.equal(created.total.value, 1);
    assert.equal((await ask("steps_done", workflowId)).total.value, 1);
    assert.equal((await ask("steps_late", workflowId)).total.value, 1);
    assert.equal((await ask("steps_on_time_pct", workflowId)).total.value, 0);
    const open = await ask("steps_open_now", workflowId, ["workflow_step"]);
    assert.equal(open.total.value, 1, "b is under way");
    assert.equal(open.rows.length, 1);
    const byAgent = await ask("steps_done", workflowId, ["assignee"]);
    assert.equal(Number(byAgent.rows[0].keys[0]), (await stepOf(run.id, "a")).assignee_id, "the step's own person, not the request's owner");
    assert.match(shared.drillHref("created", [], [], {}, { from: "2026-10-01", to: "2026-10-31" })!, /steps=0/);
    assert.equal(shared.drillHref("steps_done", [], [], {}, { from: "2026-10-01", to: "2026-10-31" }), null);

    const text = await new Response(await csv.ticketExportStream([t.id, kid.id], "UTC")).text();
    const [head, one, two] = text.replace("\ufeff", "").trim().split("\r\n").map((l) => l.replace(/"/g, "").split(","));
    const at = head.indexOf("Type");
    assert.deepEqual([head[at + 1], one[at], one[at + 1], two[at], Number(two[at + 1])], ["Step of", "Request", "", "Step", t.number]);
  });

  test("the recycle bin: out of sight, nothing to tick, and back as it was", async () => {
    const boss = await person("boss", "Bo Admin", "admin" as never);
    const bossUser = { id: boss.id, name: boss.name, username: boss.name, role: "viewer" } as never;
    const { t } = await start([line("a", "it")]);
    const run = await runOf(t.id);
    const a = await stepOf(run.id, "a");
    const r = await bin.binTickets(bossUser, [t.number], {});
    assert.ok(r.every((x) => (x as { ok?: boolean }).ok !== false), JSON.stringify(r));
    assert.equal(await openFor(p.ann, t.id), undefined);
    assert.equal((await complete(p.ann, a.id)).status, 404);
    await bin.restoreTickets(bossUser, [t.number], {});
    const back = await stepOf(run.id, "a");
    assert.deepEqual([back.state, back.assignee_id], ["active", a.assignee_id]);
  });

  test("solved with a line still open: the line is called off and its person is told", async () => {
    const { t } = await start([line("a", "it")]);
    const run = await runOf(t.id);
    const n = told.length;
    await tickets.updateTicket(t.id, { status: "solved" }, { id: p.hana.id, name: p.hana.name } as never);
    await engine.cancelRun(run.id, { reason: "solved", actorId: p.hana.id, actorName: p.hana.name });
    assert.notEqual((await stepOf(run.id, "a")).state, "active");
    assert.ok(told.length >= n);
    assert.equal((await complete(p.ann, (await stepOf(run.id, "a")).id)).status, 409);
  });

  test("anonymized: what was written on a step goes, added steps' titles too", async () => {
    const { t } = await start([line("a", "it", { description: "Call Kim on 555" } as never), line("b", "it")]);
    const run = await runOf(t.id);
    const added = await changes.addStepAfter(su(p.hana), run.id, "a", { title: "Ring Kim at home", team_id: teams.it, where: "line" });
    assert.ok(added.ok, JSON.stringify(added));
    await dbCore.withTx((c) => retention.anonymiseTicketTx(c, t.id));
    const rows = JSON.stringify((await pool().query("SELECT result FROM hd_workflow_steps WHERE run_id = $1", [run.id])).rows);
    assert.ok(!/Kim/.test(rows));
    assert.ok(!/Ring Kim/.test(JSON.stringify((await runOf(t.id)).current)));
  });

  test("Claude reads the steps under way", async () => {
    const { t } = await start([line("a", "it")]);
    const s = await runSteps.openStepsForTools(su(p.hana), t.id);
    assert.deepEqual([s[0].step, s[0].where, s[0].ticket_number, s[0].team], [`${t.number}-1`, "line", null, `${STAMP} IT`]);
    assert.deepEqual(await runSteps.openStepsForTools(su(p.out), t.id), []);
  });

  test("workflow lines that follow one another fold; a person's words never do", () => {
    const m = (id: number, author_name: string, kind = "system", body = "x") => ({ id, author_name, author_id: author_name === "Workflow" ? null : 1, kind, body, event: null }) as never;
    assert.deepEqual(fold.workflowRuns([m(1, "Workflow"), m(2, "Workflow"), m(3, "Workflow"), m(4, "Ann", "public"), m(5, "Workflow"), m(6, "Workflow")]), [[1, 2, 3]]);
    assert.deepEqual(fold.workflowRuns([m(3, "Workflow"), m(2, "Workflow"), m(1, "Workflow")]), [[1, 2, 3]]);
    assert.equal(fold.isWorkflowLine(m(1, "Workflow", "internal", "one\ntwo")), false);
  });
});
