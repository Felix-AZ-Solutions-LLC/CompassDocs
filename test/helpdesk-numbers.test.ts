// Helpdesk 1.41.0: one way to write a ticket's number, everywhere (lib/helpdesk/
// ticket-ref). "#1003-4" typed or sent reaches the step's own ticket through
// the desk's routes, its pages, the API, the Claude tools, a merge, the
// recycle bin and an emailed reply; a step that is a line is never mistaken
// for its request by something that changes a ticket.
//
// Same harness as test/helpdesk-queue-cards. Parallel-safe: every team, type,
// workflow and account is this file's own.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-numbers.test.ts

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

const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.helpdesk-numbers.virtual.js");
const EE_STUB = path.join(__dirname, "stubs", "ee.helpdesk-numbers.virtual.js");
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
const apiV1 = require("../src/lib/helpdesk/api-v1") as typeof import("../src/lib/helpdesk/api-v1");
const hdTools = require("../src/lib/mcp/helpdesk-tools") as typeof import("../src/lib/mcp/helpdesk-tools");
const connector = require("../src/lib/helpdesk/claude-connector") as typeof import("../src/lib/helpdesk/claude-connector");
const mergeRoute = require("../src/app/api/helpdesk/tickets/merge/route") as typeof import("../src/app/api/helpdesk/tickets/merge/route");
const bulkRoute = require("../src/app/api/helpdesk/tickets/bulk/route") as typeof import("../src/app/api/helpdesk/tickets/bulk/route");
const bin = require("../src/lib/helpdesk/recycle-bin") as typeof import("../src/lib/helpdesk/recycle-bin");
const csv = require("../src/lib/helpdesk/ticket-export") as typeof import("../src/lib/helpdesk/ticket-export");
const pages = require("../src/lib/helpdesk/ticket-page") as typeof import("../src/lib/helpdesk/ticket-page");
const parse = require("../src/lib/helpdesk/inbound-parse") as typeof import("../src/lib/helpdesk/inbound-parse");
const outbox = require("../src/lib/mail-outbox") as typeof import("../src/lib/mail-outbox");
const db = require("../src/lib/db") as typeof import("../src/lib/db");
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

const STAMP = `hdnums-${Date.now()}-${process.pid}`;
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


const CTX = { ip: null, origin: "https://docs.example.test" } as never;
/** A Claude connector tool, as this person: its JSON, or its refusal. */
async function mcp(who: Person, name: string, args: Record<string, unknown>): Promise<{ ok: boolean; text: string; json: any }> {
  const r = (await hdTools.callHelpdeskTool((await db.getUserById(who.id))! as never, name, args, CTX)) as { content: { text: string }[]; isError?: boolean };
  const text = r.content[0].text;
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* a refusal is a sentence */
  }
  return { ok: !r.isError, text, json };
}
/** Where a page sends them: the redirect's address, or "not found". */
async function goes(who: Person, raw: string, query?: Record<string, string>): Promise<string> {
  currentRequest = req("/", who.session);
  try {
    await pages.openTypedStep(raw, (n) => `/desk/tickets/${n}`, query);
    return "stays";
  } catch (e) {
    const d = String((e as { digest?: string }).digest ?? e);
    return d.startsWith("NEXT_REDIRECT") ? d.split(";")[2] : /404|NOT_FOUND/.test(d) ? "not found" : d;
  } finally {
    currentRequest = null;
  }
}

describe("a step's number, typed or sent", () => {
  test("opens the step's ticket in the desk's routes; a line's is never its request", async () => {
    const x = await starter();
    const n = x.t.number;
    const get = (who: Person, raw: string) => call(ticketRoute.GET, req(`/tickets/${raw}`, who.session), { number: raw });
    const r = await get(p.ann, `${n}-2`);
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.ticket.number, r.body.ticket.step_ref, r.body.parent.step_ref], [x.laptop.number, `${n}-2`, ""]);
    assert.equal((await get(p.ann, String(x.laptop.number))).status, 200, "its old number still does");
    assert.equal((await get(p.hana, `${n}-3`)).status, 404, "a line has no ticket");
    assert.equal((await get(p.out, `${n}-2`)).status, 404, "another team's");
  });

  test("an address with it goes to the ticket, or to the request with its steps open", async () => {
    const x = await starter();
    const n = x.t.number;
    assert.equal(await goes(p.ann, `${n}-2`), `/desk/tickets/${x.laptop.number}`);
    assert.equal(await goes(p.ann, `%23${n}-2`, { view: "mine" }), `/desk/tickets/${x.laptop.number}?view=mine`);
    assert.equal(await goes(p.hana, `${n}-3`, { view: "all" }), `/desk/tickets/${n}?view=all&tab=steps`);
    assert.equal(await goes(p.ann, `${n}-3`), `/desk/requests/${n}`, "who has a step of it reads the request");
    for (const raw of [`${n}-2`, `${n}-3`, String(n)]) assert.equal(await goes(p.out, raw === String(n) ? "x" : raw), raw === `${n}-3` ? `/desk/requests/${n}` : "not found", raw);
    assert.equal(await goes(p.hana, `${n}-44`), "not found");
    assert.equal(await goes(p.hana, "%E0%A4%A"), "not found");
  });

  test("a page's title says it only to who works it", async () => {
    const x = await starter();
    const title = async (who: Person, n: number) => {
      currentRequest = req("/", who.session);
      try {
        return await pages.pageTicketRef(n);
      } finally {
        currentRequest = null;
      }
    };
    assert.equal(await title(p.ann, x.laptop.number), `#${x.t.number}-2`);
    assert.equal(await title(p.hana, x.t.number), `#${x.t.number}`);
    const other = (await kids(x.t.id)).find((k) => k.source_ref.step_key === "badge")!;
    assert.equal(await title(p.ann, other.number), `#${other.number}`, "another team's step stays a plain number");
  });

  test("a merge and a bulk edit take it; a merge says why a step stays", async () => {
    const x = await starter();
    const n = x.t.number;
    const plain = await tickets.createTicket({ subject: `${STAMP} plain`, body: "x", requester: { id: null, name: "x", email: `${STAMP}@example.test` }, team_id: teams.it, source: "desk" } as never, { silent: true });
    ticketIds.push(plain.id);
    const m = await call(mergeRoute.POST, req("/tickets/merge", p.ann.session, { keep: plain.number, merge: [`#${n}-2`], preview: true }), {});
    assert.equal(m.status, 409);
    assert.match(JSON.stringify(m.body), new RegExp(`#${n}-2 is a step of a request, so it can't be merged`));
    const line = await call(mergeRoute.POST, req("/tickets/merge", p.hana.session, { keep: plain.number, merge: [`${n}-3`], preview: true }), {});
    assert.deepEqual([line.status, line.body.error], [400, "Ticket numbers only, like 1051."]);
    const b = await call(bulkRoute.POST, req("/tickets/bulk", p.ann.session, { numbers: [`${n}-2`], patch: { priority: "high" } }), {});
    assert.equal(b.status, 200);
    assert.equal((await row(x.laptop.id)).priority, "high");
  });
});

describe("outside the desk", () => {
  test("the API reads a ticket by it and adds ref beside number", async () => {
    const x = await starter();
    const n = x.t.number;
    const ctx = { req: new Request("http://localhost/"), p: {}, user: u(p.ann), origin: "https://docs.example.test" } as never;
    const r = await apiV1.getTicketRoute(ctx, `${n}-2`);
    const t = (r.body as any).ticket ?? r.body;
    assert.deepEqual([r.status, t.number, t.ref, t.url], [200, x.laptop.number, `${n}-2`, `https://docs.example.test/desk/tickets/${x.laptop.number}`]);
    const none = await apiV1.getTicketRoute(ctx, `${n}-3`);
    assert.deepEqual([none.status, JSON.stringify(none.body).includes(`No ticket #${n}-3.`)], [404, true]);
  });

  test("a webhook carries ref for the ticket and the request it is a step of", async () => {
    const x = await starter();
    const hook = await pool().query("INSERT INTO hd_webhooks (name, url, events, team_ids, secret_sealed) VALUES ($1, 'https://hooks.example.test/n', '{ticket.updated}', $2, 'sealed') RETURNING id", [`${STAMP} hook`, [teams.it]]);
    hookIds.push(hook.rows[0].id);
    await webhooks.emitHelpdeskWebhookEvent("ticket.updated", { ticketId: x.laptop.id, changed: ["priority"], actor: { id: p.ann.id, name: p.ann.name } });
    const d = (await pool().query("SELECT payload FROM hd_webhook_deliveries WHERE hook_id = $1", [hook.rows[0].id])).rows[0].payload;
    const body = typeof d === "string" ? JSON.parse(d) : d;
    const t = body.data?.ticket ?? body.ticket;
    assert.deepEqual([t.number, t.ref, t.parent.number, t.parent.ref], [x.laptop.number, `${x.t.number}-2`, x.t.number, String(x.t.number)]);
    assert.equal((await webhooks.listDeliveries(hook.rows[0].id))[0].ticket_ref, `${x.t.number}-2`);
  });

  test("Claude reads a step by it, a line in its request, and changes nothing meant for a line", async () => {
    const x = await starter();
    const n = x.t.number;
    connector.setClaudeLevelForTests("update");
    try {
      const read = await mcp(p.ann, "hd_read_ticket", { number: `#${n}-2` });
      assert.deepEqual([read.ok, read.json?.number, read.json?.ref], [true, x.laptop.number, `${n}-2`], read.text.slice(0, 200));
      const line = await mcp(p.hana, "hd_read_ticket", { number: `${n}-3` });
      assert.deepEqual([line.ok, line.json?.number], [true, n]);
      const note = await mcp(p.hana, "hd_add_internal_note", { number: `${n}-3`, body: "For the mailbox step" });
      assert.equal(note.ok, false);
      assert.match(note.text, new RegExp(`No ticket #${n}-3 that you can see\\. A step with no ticket of its own is part of its request: read #${n}\\.`));
      assert.ok(!(await lines(x.t.id, "internal")).some((b) => b.includes("For the mailbox step")));
      const done = await mcp(p.ann, "hd_add_internal_note", { number: `${n}-2`, body: "For the laptop step" });
      assert.deepEqual([done.ok, done.json?.ref], [true, `${n}-2`]);
      const q = await mcp(p.ann, "hd_queue", { query: `${n}-2` });
      assert.deepEqual(q.json.tickets.map((t: any) => t.ref), [`${n}-2`]);
    } finally {
      connector.setClaudeLevelForTests(null);
    }
  });

  test("the CSV writes it", async () => {
    const x = await starter();
    const text = await new Response(await csv.ticketExportStream([x.t.id, x.laptop.id], "UTC")).text();
    const first = text.trim().split("\r\n").slice(1).map((l) => l.split(",")[0].replace(/"/g, ""));
    assert.deepEqual(first, [String(x.t.number), `${x.t.number}-2`]);
  });
});

describe("email", () => {
  const mail = (subject: string) => ({ subject, to: [], cc: [], recipients: [], references: [], inReplyTo: "" }) as never;
  test("a step's mail is headed by it, and a reply is matched by what follows it: today's subject and yesterday's", async () => {
    const x = await starter();
    const token = (await email.ensureReplyToken(x.laptop.id))!;
    const t = await row(x.laptop.id);
    assert.equal(email.threadRef(t, token), `[#${x.t.number}-2 ref:${token}]`);
    for (const subject of [`Re: Laptop [#${x.t.number}-2 ref:${token}]`, `Re: Laptop [#${x.laptop.number} ref:${token}]`]) {
      assert.equal(parse.findReplyToken(mail(subject)), token, subject);
      assert.equal(parse.cleanSubject(subject), "Laptop", subject);
    }
  });

  test("the Outbox finds a step's mail by either number", async () => {
    const x = await starter();
    const o = await pool().query("INSERT INTO mail_outbox (kind, subject, recipients, recipient_count, from_addr, status, ticket_id, message_id) VALUES ('hd', $1, 'a@example.test', 1, 'd@example.test', 'sent', $2, $1) RETURNING id", [`${STAMP} mail ${x.laptop.id}`, x.laptop.id]);
    try {
      for (const q of [`#${x.t.number}-2`, String(x.laptop.number)]) {
        const r = await outbox.outboxList({ q });
        assert.deepEqual(r.rows.map((y) => [y.ticket_number, y.ticket_ref]), [[x.laptop.number, `${x.t.number}-2`]], q);
      }
    } finally {
      await pool().query("DELETE FROM mail_outbox WHERE id = $1", [o.rows[0].id]);
    }
  });
});

describe("the recycle bin", () => {
  test("names a step by it and finds it by it; the request's number finds both", async () => {
    const x = await starter();
    const n = x.t.number;
    await pool().query("UPDATE hd_tickets SET deleted_at = now(), deleted_by_name = 'Hana' WHERE id = ANY($1)", [[x.t.id, x.laptop.id]]);
    await pool().query("UPDATE hd_agent_roles SET role = 'admin' WHERE user_id = $1", [p.hana.id]);
    const find = async (q: string) => (await bin.listBin(u(p.hana), { q })).rows.map((r) => r.step_ref || String(r.number)).sort();
    assert.deepEqual(await find(`#${n}-2`), [`${n}-2`]);
    assert.deepEqual(await find(String(n)), [String(n), `${n}-2`]);
    assert.deepEqual(await find(String(x.laptop.number)), [`${n}-2`]);
  });
});
