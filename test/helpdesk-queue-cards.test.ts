// Helpdesk 1.41.0: the desk's queue as cards (lib/helpdesk/queue-cards): a
// request and the open steps that put it in a list are one card. What each
// view and count holds, for who works the request and who works a step only;
// what that second person may read and search; the setting that puts each step
// back on its own card; and a step found by its number (lib/helpdesk/ticket-lookup).
//
// Same harness as test/helpdesk-step-lines. Parallel-safe: every team, type,
// workflow and account is this file's own, and counts are read for its people.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-queue-cards.test.ts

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

const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.helpdesk-queue-cards.virtual.js");
const EE_STUB = path.join(__dirname, "stubs", "ee.helpdesk-queue-cards.virtual.js");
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
const lookup = require("../src/lib/helpdesk/ticket-lookup") as typeof import("../src/lib/helpdesk/ticket-lookup");
const listRoute = require("../src/app/api/helpdesk/tickets/route") as typeof import("../src/app/api/helpdesk/tickets/route");
const countsRoute = require("../src/app/api/helpdesk/counts/route") as typeof import("../src/app/api/helpdesk/counts/route");
const prefsRoute = require("../src/app/api/helpdesk/me/notification-prefs/route") as typeof import("../src/app/api/helpdesk/me/notification-prefs/route");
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

const STAMP = `hdcards-${Date.now()}-${process.pid}`;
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


const line = (key: string, teamKey: string, more: Record<string, unknown> = {}) => task(key, teamKey, { where: "line", ...more });
const both = (...steps: HdWorkflowStepB[]): HdWorkflowStepB => ({ key: "both", kind: "parallel", steps }) as HdWorkflowStepB;
const u = (x: Person) => ({ id: x.id, role: "viewer" }) as never;
type F = NonNullable<Parameters<typeof tickets.listTickets>[1]>;
const list = (who: Person, f: F) => tickets.listTickets(u(who), { cards: "folded", sort: "created", limit: 100, ...f });
/** The cards of this test's own requests, as "subject's number: its steps' keys". */
const shown = async (who: Person, f: F, ids: number[]) => {
  const r = await list(who, f);
  return r.rows.filter((x) => ids.includes(x.id)).map((x) => ({ id: x.id, steps: x.steps?.items.map((i) => i.key) ?? null, others: x.steps?.others, reason: x.steps?.reason, only: !!x.steps_only }));
};
const counts = (who: Person, cards: "folded" | "own" | "plain" = "folded") => tickets.countViews(u(who), cards);
const own = (id: number, steps: string[] | null, others = 0, reason = false, only = false) => ({ id, steps, others, reason, only });

/** One new starter for HR: two steps for IT at once (a ticket and a line), one for By hand, one to come. */
async function starter() {
  const r = await start([both(task("badge", "other"), task("laptop", "it"), line("mail", "it"), line("desk", "byhand")), line("tour", "hr")]);
  const run = await runOf(r.t.id);
  const of = async (k: string) => stepOf(run.id, k);
  return { ...r, run, laptop: r.tasks.find((t) => t.source_ref.step_key === "laptop")!, badge: r.tasks.find((t) => t.source_ref.step_key === "badge")!, mail: await of("mail"), desk: await of("desk") };
}

describe("one card for a request and its steps", () => {
  test("who works the request and who works a step see one card each, with their own steps", async () => {
    const x = await starter();
    const id = [x.t.id, ...x.tasks.map((t) => t.id)];
    // HR's lead: the request is theirs; no step of their team is open, so they see them all.
    assert.deepEqual(await shown(p.hana, { view: "open" }, id), [own(x.t.id, ["badge", "laptop", "mail", "desk"])]);
    // Ann is in IT and By hand: three steps, and one with another team.
    assert.deepEqual(await shown(p.ann, { view: "open" }, id), [own(x.t.id, ["laptop", "mail", "desk"], 1, true, true)]);
    assert.deepEqual(await shown(p.ann, { view: { team_id: teams.it } }, id), [own(x.t.id, ["laptop", "mail"], 2, true, true)]);
    assert.deepEqual(await shown(p.ann, { view: "open", team_id: teams.byhand }, id), [own(x.t.id, ["desk"], 3, true, true)]);
    assert.deepEqual(await shown(p.out, { view: "open" }, id), [own(x.t.id, ["badge"], 3, true, true)]);
    const r = (await list(p.ann, { view: "open" })).rows.find((t) => t.id === x.t.id)!;
    assert.deepEqual([r.steps!.done, r.steps!.of], [0, 6]);
    assert.equal(r.steps!.items[0].ref, `${x.t.number}-2`);
    assert.equal(r.steps!.items[0].ticket_number, x.laptop.number);
  });

  test("My open, Unassigned, Overdue, In a workflow: the request's own, or a step's", async () => {
    const x = await starter();
    const id = [x.t.id, ...x.tasks.map((t) => t.id)];
    const mine = [x.laptop, { ...x.mail, source_ref: { step_key: "mail" } }].filter((s) => s.assignee_id === p.ben.id).map((s) => s.source_ref.step_key);
    assert.ok(mine.length, "round robin gave Ben one of the two");
    assert.deepEqual(await shown(p.ben, { view: "mine" }, id), [own(x.t.id, mine, 4 - mine.length, true, true)]);
    // Nobody has the one By hand, and nobody owns the request.
    assert.deepEqual(await shown(p.ben, { view: "unassigned" }, id), [own(x.t.id, ["desk"], 3, true, true)]);
    assert.deepEqual(await shown(p.hana, { view: "unassigned" }, id), [own(x.t.id, ["badge", "laptop", "mail", "desk"])]);
    assert.deepEqual(await shown(p.hana, { view: "mine" }, id), []);
    await pool().query("UPDATE hd_tickets SET assignee_id = $2 WHERE id = $1", [x.t.id, p.hana.id]);
    assert.deepEqual((await shown(p.hana, { view: "mine" }, id)).map((r) => r.id), [x.t.id]);
    assert.deepEqual(await shown(p.hana, { view: "unassigned" }, id), []);
    assert.deepEqual((await shown(p.ben, { view: "workflow" }, id)).map((r) => r.id), [x.t.id]);

    assert.deepEqual(await shown(p.ben, { view: "overdue" }, id), []);
    await pool().query("UPDATE hd_workflow_steps SET due_at = now() - interval '3 days' WHERE id = $1", [x.mail.id]);
    assert.deepEqual(await shown(p.ben, { view: "overdue" }, id), [own(x.t.id, ["mail"], 3, true, true)]);
    assert.deepEqual(await shown(p.out, { view: "overdue" }, id), []);
  });

  test("each count is what its list holds", async () => {
    await starter();
    await starter();
    for (const who of [p.ann, p.ben, p.hana, p.out]) {
      for (const cards of ["folded", "own"] as const) {
        const c = await counts(who, cards);
        for (const v of ["mine", "unassigned", "open", "overdue", "workflow", "waiting", "solved_week", "parked"] as const) {
          const l = await list(who, { view: v, cards });
          assert.equal(c.views[v], l.total, `${who.name} ${cards} ${v}`);
          assert.equal((await list(who, { view: v, cards, countOnly: true })).total, l.total);
          assert.equal((await list(who, { view: v, cards, groups: true })).total, l.total);
        }
        for (const t of c.teams) assert.equal(t.open, (await list(who, { view: { team_id: t.team_id }, cards })).total, `${who.name} ${cards} ${t.name}`);
      }
    }
  });

  test("a page is a page of cards, each on one page only", async () => {
    await starter();
    for (const sort of ["due", "priority", "updated", "created"] as const) {
      const all = (await list(p.ann, { view: "open", sort })).rows.map((r) => r.id);
      const paged: number[] = [];
      for (let o = 0; o < all.length; o++) paged.push(...(await list(p.ann, { view: "open", sort, limit: 1, offset: o })).rows.map((r) => r.id));
      assert.deepEqual(paged, all, sort);
      assert.equal(new Set(all).size, all.length);
    }
  });

  test("due first: the soonest of a card's steps, whichever that is", async () => {
    const a = await starter();
    const b = await starter();
    await pool().query("UPDATE hd_workflow_steps SET due_at = now() + interval '1 hour' WHERE id = $1", [b.mail.id]);
    await pool().query("UPDATE hd_workflow_steps SET due_at = now() + interval '2 hours' WHERE id = $1", [a.mail.id]);
    await pool().query("UPDATE hd_tickets SET resolve_due = now() + interval '9 days' WHERE id = ANY($1)", [[a.t.id, a.laptop.id, b.t.id, b.laptop.id]]);
    const order = async () => (await shown(p.ann, { view: { team_id: teams.it }, sort: "due" }, [a.t.id, b.t.id])).map((r) => r.id);
    assert.deepEqual(await order(), [b.t.id, a.t.id]);
    // The request's own due says nothing about where it sits for someone who has only steps.
    await pool().query("UPDATE hd_tickets SET resolve_due = now() - interval '1 hour' WHERE id = $1", [a.t.id]);
    assert.deepEqual(await order(), [b.t.id, a.t.id]);
  });

  test("a finished step folds no more: its ticket is found under its own number, and counts in Solved this week", async () => {
    const x = await starter();
    await outcome(p.ann, x.laptop.number, { outcome: "done" });
    const id = [x.t.id, ...x.tasks.map((t) => t.id)];
    assert.deepEqual(await shown(p.ann, { view: { team_id: teams.it } }, id), [own(x.t.id, ["mail"], 2, true, true)]);
    const solved = (await list(p.ann, { view: "solved_week" })).rows.find((r) => r.id === x.laptop.id)!;
    assert.equal(solved.step_ref, `${x.t.number}-2`);
    assert.equal((await list(p.hana, { view: "open" })).rows.find((r) => r.id === x.t.id)!.steps!.done, 1);
  });

  test("a stopped or finished run, a binned request and a step of an old run fold nothing", async () => {
    const x = await starter();
    await pool().query("UPDATE hd_tickets SET deleted_at = now() WHERE id = $1", [x.t.id]);
    assert.deepEqual(await shown(p.ann, { view: "open" }, [x.t.id]), []);
    assert.equal((await list(p.ann, { view: "open" })).rows.some((r) => r.id === x.laptop.id), true, "the step's ticket is a card of its own, as before");
    await pool().query("UPDATE hd_tickets SET deleted_at = NULL WHERE id = $1", [x.t.id]);
    await pool().query("UPDATE hd_workflow_runs SET state = 'cancelled' WHERE id = $1", [x.run.id]);
    const r = await list(p.ann, { view: "open" });
    assert.equal(r.rows.some((t) => t.id === x.t.id), false);
    assert.equal(r.rows.some((t) => t.id === x.laptop.id), true);
  });
});

describe("someone who has a step and not the request", () => {
  test("gets what a step's team reads of it, and nothing else", async () => {
    const x = await starter();
    await pool().query("UPDATE hd_tickets SET tags = '{secret}', priority = 'urgent', category = 'Payroll', assignee_id = $2 WHERE id = $1", [x.t.id, p.hana.id]);
    const r = (await list(p.out, { view: "open", groups: true })).rows.find((t) => t.id === x.t.id)!;
    assert.equal(r.steps_only, true);
    assert.equal(r.subject, x.t.subject);
    assert.equal(r.requester_name, p.req.name);
    const { priority, category, tags, assignee_id, assignee_name, team_id, team_name, due_label, requester_id } = r;
    assert.deepEqual({ priority, category, tags, assignee_id, assignee_name, team_id, team_name, due_label, requester_id }, {
      priority: "normal", category: "", tags: [], assignee_id: null, assignee_name: null, team_id: null, team_name: null, due_label: "", requester_id: null,
    });
    assert.equal(r.group, undefined, "nor that its requester waits for a reply");
    assert.doesNotMatch(JSON.stringify(r), /secret|Payroll|urgent/);
    assert.ok(!JSON.stringify(r.steps).includes("Do laptop"), "another team's step is a number, not a name");
  });

  test("can't find it by what they can't read", async () => {
    const x = await starter();
    await pool().query("UPDATE hd_tickets SET tags = '{secret}' WHERE id = $1", [x.t.id]);
    const ids = [x.t.id, ...x.tasks.map((t) => t.id)];
    for (const f of [{ tag: "secret" }, { q: "Kim starts soon" }, { requester_id: p.req.id }, { q: `${STAMP}@example.test` }] as F[]) {
      assert.deepEqual(await shown(p.out, { view: "open", ...f }, ids), [], JSON.stringify(f));
      assert.equal((await shown(p.hana, { view: "open", ...f }, ids)).length, 1, JSON.stringify(f));
    }
    // Their step's own words, and the request's number, do find it.
    assert.equal((await shown(p.out, { view: "open", q: "Do badge" }, ids)).length, 1);
    assert.equal((await shown(p.out, { view: "open", q: String(x.t.number) }, ids)).length, 1);
  });

  test("somebody with neither sees no card", async () => {
    const x = await start([line("a", "it")]);
    assert.deepEqual(await shown(p.out, { view: "open" }, [x.t.id]), []);
    assert.deepEqual(await shown(p.out, { q: `${x.t.number}-1` }, [x.t.id]), []);
  });
});

describe("steps as their own cards", () => {
  test("each open step is a card, a line too, as is the request", async () => {
    const x = await starter();
    const rows = (await list(p.ann, { view: "open", cards: "own" })).rows.filter((r) => r.number === x.t.number || r.parent_ticket_id === x.t.id);
    assert.deepEqual(
      rows.map((r) => [r.step_ref, r.line_step ? "line" : "ticket", r.line_step ? r.number : 0]).sort(),
      [[`${x.t.number}-2`, "ticket", 0], [`${x.t.number}-3`, "line", x.t.number], [`${x.t.number}-4`, "line", x.t.number]]
    );
    const mail = rows.find((r) => r.line_step === x.mail.id)!;
    assert.equal(mail.subject, `Do mail: ${x.t.subject}`);
    assert.deepEqual(mail.step, { n: 3, of: 6, parent: x.t.number });
    assert.equal(mail.assignee_id, x.mail.assignee_id);
    assert.equal(rows.every((r) => !r.steps), true);
  });

  test("is the person's own setting, read by the list and the counts", async () => {
    const x = await start([line("a", "byhand"), line("b", "byhand")]);
    const get = async () => (await call(listRoute.GET, req("/tickets?view=open&cards=1&groups=1", p.ann.session), {})).body.tickets.filter((r: any) => r.number === x.t.number);
    assert.deepEqual((await get()).map((r: any) => [!!r.line_step, r.steps?.items.length ?? null]), [[false, 1]]);
    assert.equal((await call(prefsRoute.PUT, req("/me/notification-prefs", p.ann.session, { queue_steps: "sideways" }, "PUT"), {})).status, 400);
    assert.equal((await call(prefsRoute.PUT, req("/me/notification-prefs", p.ann.session, { queue_steps: "own" }, "PUT"), {})).status, 200);
    assert.deepEqual((await get()).map((r: any) => [!!r.line_step, r.steps?.items.length ?? null]), [[true, null]]);
    const c = (await call(countsRoute.GET, req("/counts", p.ann.session), {})).body;
    assert.equal(c.views.open, (await list(p.ann, { view: "open", cards: "own" })).total);
    // A list that asks for no cards (the finder, exports, the API, Claude) is tickets only.
    const plain = (await call(listRoute.GET, req(`/tickets?view=all&q=${x.t.number}`, p.hana.session), {})).body.tickets;
    assert.deepEqual(plain.map((r: any) => [r.number, r.steps ?? null]), [[x.t.number, null]]);
    await call(prefsRoute.PUT, req("/me/notification-prefs", p.ann.session, { queue_steps: "folded" }, "PUT"), {});
  });
});

describe("a step by its number", () => {
  test("typed any way, in any list, by who may see it", async () => {
    const x = await starter();
    const ids = [x.t.id, ...x.tasks.map((t) => t.id)];
    const find = async (who: Person, q: string, cards: "folded" | "plain" = "plain") => (await list(who, { view: "all", q, cards })).rows.filter((r) => ids.includes(r.id)).map((r) => r.id);
    for (const q of [`${x.t.number}-2`, `#${x.t.number}-2`, `${x.t.number}\u20132`, String(x.laptop.number)]) assert.deepEqual(await find(p.ann, q), [x.laptop.id], q);
    assert.deepEqual(await find(p.out, `${x.t.number}-2`), []);
    assert.deepEqual(await find(p.ann, `${x.t.number}-2`, "folded"), [x.t.id]);
    // A line has no ticket: whoever may read the request gets it; whoever has the line gets their card.
    assert.deepEqual(await find(p.hana, `${x.t.number}-3`), [x.t.id]);
    assert.deepEqual(await find(p.ann, `${x.t.number}-3`), []);
    assert.deepEqual(await shown(p.ann, { view: "all", q: `${x.t.number}-3` }, ids), [own(x.t.id, ["mail"], 3, true, true)]);
    assert.deepEqual((await find(p.hana, String(x.t.number))).includes(x.t.id), true);
    assert.deepEqual(await find(p.hana, `${x.t.number}-44`), []);
  });

  test("leads to its ticket, or to the request and the step", async () => {
    const x = await starter();
    const n = x.t.number;
    assert.deepEqual(await lookup.ticketTarget(`${n}-2`), { kind: "ticket", number: x.laptop.number });
    assert.deepEqual(await lookup.ticketTarget(`#${n}-3`), { kind: "line", number: n, ref: `${n}-3`, step_key: "mail", step_id: x.mail.id });
    assert.deepEqual(await lookup.ticketTarget(`${n}-5`), { kind: "line", number: n, ref: `${n}-5`, step_key: "tour", step_id: null });
    assert.equal(await lookup.ticketTarget(`${n}-9`), null);
    assert.deepEqual(await lookup.ticketTarget(n), { kind: "ticket", number: n });
    assert.equal(await lookup.ticketNumberFor("laptop"), null);
  });

  test("two runs gave it: the newest answers, a search lists both", async () => {
    const x = await starter();
    const old = x.laptop;
    await engine.cancelRun(x.run.id, { reason: "cancelled" });
    const def = x.run.current.definition;
    const r2 = (await pool().query("INSERT INTO hd_workflow_runs (ticket_id, current, state) VALUES ($1, $2, 'running') RETURNING id", [x.t.id, JSON.stringify({ definition: def, index: 0 })])).rows[0].id;
    const again = await tickets.createTicket({ subject: "Do laptop again", requester: { id: null, name: "x", email: "" }, team_id: teams.it, source: "workflow", source_ref: { run_id: r2, step_key: "laptop" }, parent_ticket_id: x.t.id } as never, { silent: true });
    await pool().query("UPDATE hd_tickets SET step_ref = $2 WHERE id = $1", [again.id, `${x.t.number}-2`]);
    assert.deepEqual(await lookup.ticketTarget(`${x.t.number}-2`), { kind: "ticket", number: again.number });
    const rows = (await list(p.ann, { view: "all", q: `${x.t.number}-2`, cards: "plain" })).rows.map((r) => r.id);
    assert.deepEqual(rows.sort(), [old.id, again.id].sort());
  });
});

describe("the desk hears about lines", () => {
  test("a line that starts, changes hands or ends signals its people and the request's team, with ids only", async () => {
    const c = await pool().connect();
    const heard = new Set<string>();
    c.on("notification", (m) => heard.add(m.payload ?? ""));
    await c.query("LISTEN hd_queue_live");
    try {
      const x = await start([line("a", "byhand")]);
      const a = await stepOf((await runOf(x.t.id)).id, "a");
      const wait = async (p: string) => {
        for (let i = 0; i < 40 && !heard.has(p); i++) await new Promise((r) => setTimeout(r, 25)).then(() => c.query("SELECT 1"));
        assert.ok(heard.has(p), `${p} in ${[...heard].join(" | ")}`);
      };
      await wait(`,,${teams.byhand},`);
      heard.clear();
      await pool().query("UPDATE hd_workflow_steps SET assignee_id = $2 WHERE id = $1", [a.id, p.ann.id]);
      await wait(`,,${teams.byhand},${p.ann.id}`);
      await wait(`,,${teams.hr},`);
      heard.clear();
      await pool().query("UPDATE hd_workflow_steps SET state = 'done' WHERE id = $1", [a.id]);
      await wait(`${teams.byhand},${p.ann.id},,`);
    } finally {
      await c.query("UNLISTEN *");
      c.release();
    }
  });
});
