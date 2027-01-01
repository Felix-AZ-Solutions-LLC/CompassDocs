// Helpdesk 1.40.0, workflow steps people can work: every step's ticket gets an
// owner (its team's own way, or who the step says), a start that rules and
// webhooks can see, open steps closed with their request, a due date that is
// never before the start, and "Step 4 of 16 of #1003".
//
// Same harness as test/helpdesk-workflow-teams.test.ts. Parallel-safe: every
// team, type, workflow, rule and account is this file's own.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-workflow-steps.test.ts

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

const STAMP = `hdwfs-${Date.now()}-${process.pid}`;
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
  // At any hour: out of office hours a step waits in the queue, and these tests would only pass from nine to five on a weekday.
  await settings("it", { mode: "round_robin", include_roles: ["agent"], respect_shift: 0 });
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

// --- 1. Steps get an owner ------------------------------------------------------------

describe("a step's ticket gets an owner", () => {
  test("its team's own way, with one notice to that person", async () => {
    const { tasks } = await start([task("a", "it")]);
    const a = await row(tasks[0].id);
    assert.ok([p.ann.id, p.ben.id].includes(a.assignee_id), "someone in the team has it");
    const got = toldAbout(a.number);
    assert.equal(got.length, 1, JSON.stringify(got));
    assert.equal(got[0].userId, a.assignee_id);
  });

  test("a team that shares out by hand: nobody has it, and the whole team hears once", async () => {
    const { tasks } = await start([task("a", "byhand")]);
    const a = await row(tasks[0].id);
    assert.equal(a.assignee_id, null);
    assert.deepEqual(toldAbout(a.number).map((x) => x.userId).sort(), [p.ann.id, p.ben.id].sort());
  });

  test("an assignment rule never moves a step its author gave to a team", async () => {
    // scope_team_id: this file's own team, so no ticket another file makes meanwhile can match.
    const ins = await pool().query("INSERT INTO hd_assignment_rules (name, position, scope_team_id, conditions, action) VALUES ($1, -1000, $2, $3, $4) RETURNING id", [
      `${STAMP} take all`,
      teams.it,
      JSON.stringify({ match: "all", rules: [] }),
      JSON.stringify({ team_id: teams.other }),
    ]);
    try {
      const plain = await tickets.createTicket({ subject: `${STAMP} plain`, body: "Hello", requester: { id: p.req.id, name: p.req.name, email: "" }, source: "desk", team_id: teams.it }, { silent: true } as never);
      ticketIds.push(plain.id);
      assert.equal((await row(plain.id)).team_id, teams.other, "the rule does move an ordinary ticket");
      const { tasks } = await start([task("a", "it")]);
      assert.equal((await row(tasks[0].id)).team_id, teams.it);
    } finally {
      await pool().query("DELETE FROM hd_assignment_rules WHERE id = $1", [ins.rows[0].id]);
    }
  });

  test("marking a task done makes it that person's when it was nobody's", async () => {
    const { tasks } = await start([task("a", "byhand")]);
    const r = await outcome(p.ben, tasks[0].number, { outcome: "done" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const a = await row(tasks[0].id);
    assert.equal(a.status, "solved");
    assert.equal(a.assignee_id, p.ben.id);
  });

  test("an owner is left alone when someone else marks it done", async () => {
    const { tasks } = await start([task("a", "byhand", { assign: { kind: "user", user_id: p.ann.id } })]);
    await outcome(p.ben, tasks[0].number, { outcome: "done" });
    assert.equal((await row(tasks[0].id)).assignee_id, p.ann.id);
  });
});

// --- 2. Who does it -------------------------------------------------------------------

describe("who does it", () => {
  test("a named person, told once", async () => {
    const { tasks } = await start([task("a", "it", { assign: { kind: "user", user_id: p.ben.id } })]);
    const a = await row(tasks[0].id);
    assert.equal(a.assignee_id, p.ben.id);
    assert.equal(a.status, "new", "theirs, and not begun");
    assert.deepEqual(toldAbout(a.number).map((x) => x.userId), [p.ben.id]);
  });

  test("a named person who can't take the team's tickets: the team's way, and a line says why", async () => {
    const { tasks } = await start([task("a", "it", { assign: { kind: "user", user_id: p.out.id } })]);
    const a = await row(tasks[0].id);
    assert.ok([p.ann.id, p.ben.id].includes(a.assignee_id));
    assert.ok((await lines(a.id, "internal")).some((l) => l.startsWith("Oscar Other Desk isn't in ") && l.endsWith("so the team's usual way decides who does it.")));
  });

  test("the request's owner", async () => {
    await settings("hr", { mode: "manual" });
    const { t, tasks } = await start([task("first", "byhand"), task("second", "hr", { assign: { kind: "request_owner" } })]);
    await tickets.updateTicket(t.id, { assignee_id: p.hana.id }, actor(p.hana));
    await outcome(p.ann, tasks[0].number, { outcome: "done" });
    const second = (await kids(t.id))[1];
    assert.equal(second.assignee_id, p.hana.id);
  });

  test("the person who did an earlier step", async () => {
    const { t, tasks } = await start([task("first", "byhand"), task("second", "it", { assign: { kind: "step", step_key: "first" } })]);
    await outcome(p.ben, tasks[0].number, { outcome: "done" });
    assert.equal((await kids(t.id))[1].assignee_id, p.ben.id);
  });

  test("the definition: kept as written, refused when wrong, and absent for the team's usual way", async () => {
    const parse = (assign: unknown) => workflows.parseWorkflowDefinition({ steps: [task("a", "it", { assign }), finish] });
    const usual = parse({ kind: "team" });
    assert.ok(usual.ok && !("assign" in usual.value.steps[0]));
    const named = parse({ kind: "user", user_id: p.ann.id, extra: 1 });
    assert.ok(named.ok);
    if (named.ok) assert.deepEqual((named.value.steps[0] as { assign?: unknown }).assign, { kind: "user", user_id: p.ann.id });
    for (const bad of [{ kind: "user" }, { kind: "step" }, { kind: "boss" }, "ann"]) assert.equal(parse(bad).ok, false, JSON.stringify(bad));
    const meta = await workflows.validateWorkflowMeta({ title: `${STAMP} later` });
    assert.ok(meta.ok);
    const v = await workflows.checkWorkflowRefs({ trigger: {}, steps: [task("a", "it", { assign: { kind: "step", step_key: "b" } }), task("b", "it"), finish] } as never, FORM);
    assert.equal(v.ok, false);
    if (!v.ok) assert.match(v.error, /that step isn't a task before it/);
  });
});

// --- 3. Rules and the webhook ------------------------------------------------------------

describe("a step's start is seen", () => {
  const rule = async (name: string, conditions: unknown, actions: unknown) => {
    const r = await pool().query("INSERT INTO hd_automations (name, event, conditions, actions, active, published) VALUES ($1, 'ticket_created', $2, $3, 1, 1) RETURNING id", [`${STAMP} ${name}`, JSON.stringify(conditions), JSON.stringify(actions)]);
    ruleIds.push(r.rows[0].id);
  };

  test("only the rules that name Workflow run, and the webhook says whose step it is", async () => {
    await rule("steps", { sources: ["workflow"], team_ids: [teams.byhand] }, { tags_add: ["from-step"] });
    await rule("requests", { team_ids: [teams.byhand] }, { tags_add: ["from-request"] });
    const h = await pool().query("INSERT INTO hd_webhooks (name, url, events, team_ids, secret_sealed) VALUES ($1, 'https://hooks.example.test/x', '{ticket.created}', $2, 'sealed') RETURNING id", [`${STAMP} hook`, [teams.byhand]]);
    hookIds.push(h.rows[0].id);
    const { t, tasks } = await start([task("a", "byhand")]);
    assert.deepEqual((await row(tasks[0].id)).tags, ["from-step"]);
    const sent = await pool().query("SELECT payload FROM hd_webhook_deliveries WHERE hook_id = $1", [hookIds[0]]);
    assert.equal(sent.rowCount, 1);
    const body = typeof sent.rows[0].payload === "string" ? JSON.parse(sent.rows[0].payload) : sent.rows[0].payload;
    assert.deepEqual(body.ticket.parent, { number: t.number, ref: String(t.number), step: "a" });
  });
});

// --- 4. Solving a request with steps still open ------------------------------------------

describe("the request is solved first", () => {
  test("its open steps close with a line, and their owners hear", async () => {
    const { t, tasks } = await start([{ key: "both", kind: "parallel", title: "Get ready", steps: [task("a", "byhand", { assign: { kind: "user", user_id: p.ann.id } }), task("b", "byhand")] } as HdWorkflowStepB]);
    told.length = 0;
    await tickets.updateTicket(t.id, { status: "solved" }, actor(p.hana));
    for (const k of tasks) {
      const a = await row(k.id);
      assert.equal(a.status, "closed");
      assert.equal(a.solved_at, null, "nobody did it");
      assert.ok((await lines(k.id)).includes(`Closed: request #${t.number} was solved before this step was done, so it isn't needed any more.`));
    }
    assert.deepEqual(told.filter((x) => tasks.some((k) => k.number === x.number)).map((x) => [x.userId, x.title]), [[p.ann.id, `Not needed any more: #${t.number}-1`]]);
    assert.equal((await runOf(t.id)).state, "cancelled");
  });

  test("the requester takes \"This is sorted\" back: the steps are open again", async () => {
    const { t, tasks } = await start([task("a", "byhand", { assign: { kind: "user", user_id: p.ann.id } })]);
    const by = { userId: p.req.id, contactId: null, name: p.req.name };
    const s = await sorted.markSorted((await tickets.getTicketById(t.id))! as never, by as never);
    assert.ok(s.ok, JSON.stringify(s));
    assert.equal((await row(tasks[0].id)).status, "closed");
    const u = await sorted.undoSorted(t.id, by as never);
    assert.ok(u.ok, JSON.stringify(u));
    const a = await row(tasks[0].id);
    assert.equal(a.status, "new");
    assert.equal(a.closed_at, null);
    assert.equal((await runOf(t.id)).state, "running");
    assert.equal((await stepOf((await runOf(t.id)).id, "a")).state, "active", "not taken for done");
  });

  test("stopped by hand, its tasks close too, as the question says, and the page knows the run has ended", async () => {
    const { t, tasks } = await start([task("a", "byhand", { assign: { kind: "user", user_id: p.ann.id } })]);
    await engine.cancelRun((await runOf(t.id)).id, { reason: "cancelled", actorName: p.hana.name });
    assert.equal((await row(tasks[0].id)).status, "closed");
    assert.ok((await lines(tasks[0].id)).includes(`Closed: the workflow of request #${t.number} was stopped before this step was done, so it isn't needed any more.`));
    const d = await call(ticketRoute.GET, req(`/tickets/${tasks[0].number}`, p.ann.session), { number: String(tasks[0].number) });
    assert.equal(d.status, 200);
    assert.equal((d.body.detail ?? d.body).step.live, false);
  });
});

// --- 7. Never due before it starts --------------------------------------------------------

describe("late starts", () => {
  const hours = { timezone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00", holidays: [] };
  test("the end of the working day it starts on, or of the next one", () => {
    assert.equal(waits.lateStartDue(new Date("2026-12-02T10:00:00Z"), hours).toISOString(), "2026-12-02T17:00:00.000Z");
    assert.equal(waits.lateStartDue(new Date("2026-12-02T18:00:00Z"), hours).toISOString(), "2026-12-03T17:00:00.000Z", "after hours");
    assert.equal(waits.lateStartDue(new Date("2026-12-05T10:00:00Z"), hours).toISOString(), "2026-12-07T17:00:00.000Z", "a Saturday");
  });

  test("a step due before its request was sent", async () => {
    const { t, tasks } = await start([task("a", "byhand", { due: { field: "start_date", offset_days: -10 } })], { start_date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) });
    const a = await row(tasks[0].id);
    assert.ok(Date.parse(a.resolve_due) > Date.parse(a.created_at), `${a.resolve_due} is after ${a.created_at}`);
    assert.ok((await lines(a.id, "internal")).some((l) => l.startsWith("Started late: ")));
    const progress = await engine.getWorkflowProgress(t.id, "agent");
    assert.match(progress!.steps[0].detail ?? "", /started late$/);
  });
});

// --- 8. Step 4 of 16 of #1003 --------------------------------------------------------------

describe("a step says where it belongs", () => {
  test("places: a group's tasks each count, the group doesn't", () => {
    const m = placeOf.stepPlaces([{ key: "ok", kind: "approval" }, { key: "g", kind: "parallel", steps: [{ key: "a" }, { key: "b" }] }, { key: "z", kind: "finish" }]);
    assert.deepEqual([...m], [["ok", { n: 1, of: 4 }], ["a", { n: 2, of: 4 }], ["b", { n: 3, of: 4 }], ["z", { n: 4, of: 4 }]]);
  });

  test("the queue row and the search by the request's number, within what the agent may see", async () => {
    const { t, tasks } = await start([task("a", "byhand")]);
    const find = async (who: Person) => (await tickets.listTickets({ id: who.id, role: "viewer" } as never, { view: "open", q: String(t.number) } as never)).rows;
    const mine = await find(p.ann);
    assert.deepEqual(mine.map((r) => r.number), [tasks[0].number], "the step, not the request of another team");
    assert.deepEqual(mine[0].step, { n: 1, of: 2, parent: t.number });
    assert.deepEqual(await find(p.out), []);
  });

  test("a stopped workflow's row says so", async () => {
    const { t, tasks } = await start([task("a", "byhand")]);
    await outcome(p.ann, tasks[0].number, { outcome: "cant_do", note: "No stock" });
    const r = (await tickets.listTickets({ id: p.hana.id, role: "viewer" } as never, { view: "open", q: String(t.number) } as never)).rows.find((x) => x.number === t.number);
    assert.equal(r?.workflow_blocked, true);
  });
});

// --- The test run --------------------------------------------------------------------------

test("the test run: who does it, a late start, and each warning once", async () => {
  const { workflowId } = await start([task("a", "it", { assign: { kind: "user", user_id: p.ben.id }, due: { field: "start_date", offset_days: -3 } }), task("b", "it", { due: { field: "start_date", offset_days: 0 } })]);
  const at = new Date("2026-12-02T10:00:00Z");
  const run = async (answers: Record<string, string>) => {
    const r = await workflows.simulateWorkflow((await workflows.getWorkflow(workflowId))!.definition, { answers, requester_id: p.req.id, now: at }, p.hana);
    assert.ok(r.ok, JSON.stringify(r));
    return r.ok ? r.value : (null as never);
  };
  const late = await run({ start_date: "2026-12-03" });
  assert.match(late.steps[0].outcome, /, done by Ben Okoro/);
  assert.ok(late.steps[0].warnings.some((w) => w.includes('say "started late"')));
  const none = await run({});
  assert.equal(none.warnings.length, new Set(none.warnings).size);
});

test("the test run says when a team shares nothing out, and only then", async () => {
  const { workflowId } = await start([task("a", "byhand"), task("b", "byhand", { assign: { kind: "user", user_id: p.ann.id } }), task("c", "it")]);
  const r = await workflows.simulateWorkflow((await workflows.getWorkflow(workflowId))!.definition, { answers: {}, requester_id: p.req.id, now: new Date() }, p.hana);
  assert.ok(r.ok, JSON.stringify(r));
  const waits = r.ok ? r.value.steps.slice(0, 3).map((s) => s.warnings.some((w) => w.includes("doesn't share its tickets out"))) : [];
  assert.deepEqual(waits, [true, false, false]);
});
