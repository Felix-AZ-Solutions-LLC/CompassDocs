// 1.29.7 "Asking for help", the staff side (Get help), through its routes:
// one search for forms and guides, what waits for an answer first, and
// "This is sorted" with its Undo.
//
// Parallel-safe: every row is this file's own.
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/asking-for-help.test.ts

import { call, people, settle, stamp, word, type Person } from "./support/help-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { pool, getSetting } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import * as email from "../src/lib/helpdesk/email";
import * as notify from "../src/lib/helpdesk/notify";

/* eslint-disable @typescript-eslint/no-explicit-any */
const STAMP = stamp("askhelp");
const W = word();
const P = people(STAMP);
let agent: Person, asker: Person, copied: Person, stranger: Person;
let approver: Person;
let team = 0;
let mailLock: WorkspaceMailLock | null = null;
const mail: { to: string; subject: string }[] = [];
const told: { to: number; event: string; title: string }[] = [];
const type: Record<string, number> = {};

async function requestType(slug: string, title: string, extra: { group?: number; active?: number; description?: string } = {}): Promise<number> {
  const id = (
    await fixtureQuery("INSERT INTO hd_request_types (slug, title, description, team_id, form, visibility, active, eta_label, position) VALUES ($1, $2, $3, $4, '[]', $5, $6, 'Usually 3 days', 900) RETURNING id", [
      `${STAMP}-${slug}`, title, extra.description ?? "", team, extra.group ? "groups" : "all", extra.active ?? 1,
    ])
  ).rows[0].id as number;
  if (extra.group) await pool().query("INSERT INTO hd_request_type_groups (request_type_id, group_id) VALUES ($1, $2)", [id, extra.group]);
  return id;
}

async function ticket(who: Person, subject: string, status = "open"): Promise<{ id: number; number: number }> {
  const { createTicket } = await import("../src/lib/helpdesk/tickets");
  const t = await createTicket({ subject, body: `${subject}, please.`, requester: { id: who.id, name: who.name, email: who.email }, team_id: team }, { silent: true });
  await pool().query("UPDATE hd_tickets SET status = $2 WHERE id = $1", [t.id, status]);
  return { id: t.id, number: t.number };
}

const row = async (id: number) => (await pool().query("SELECT * FROM hd_tickets WHERE id = $1", [id])).rows[0];
const lines = async (id: number, kind = "system") => (await pool().query("SELECT body FROM hd_messages WHERE ticket_id = $1 AND kind = $2 ORDER BY id", [id, kind])).rows.map((r) => r.body as string);

before(async () => {
  mailLock = await lockWorkspaceMail("shared");
  await getSetting("__schema_bootstrap__");
  email.setHelpdeskTransportForTests(async (m) => {
    mail.push({ to: m.to, subject: m.subject });
  });
  notify.setAgentDeliverySpyForTests((to, event, p) => told.push({ to, event, title: p.title }));
  agent = await P.person("agent", "Priya Shah", ["helpdesk-agent"]);
  asker = await P.person("asker", "Matthew Felix");
  copied = await P.person("copied", "Sam Lee");
  stranger = await P.person("stranger", "Robin Vale");
  approver = await P.person("approver", "Sara Haddad");
  team = await P.team("IT", [agent.id]);
  const g = (await fixtureQuery("INSERT INTO groups (name) VALUES ($1) RETURNING id", [`${STAMP} finance`])).rows[0].id as number;
  await pool().query("INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)", [g, stranger.id]);
  type.laptop = await requestType("laptop", `New laptop ${W}`);
  type.finance = await requestType("finance", `Finance laptop ${W}`, { group: g });
  type.off = await requestType("off", `Old laptop ${W}`, { active: 0 });
});

after(async () => {
  email.setHelpdeskTransportForTests(null);
  notify.setAgentDeliverySpyForTests(null);
  await settle(300);
  await pool().query("DELETE FROM hd_automations WHERE name LIKE $1", [`${STAMP}%`]);
  await P.cleanUp();
  await mailLock?.release(email);
  await pool().end();
});

describe("one search finds the form too", () => {
  test("the forms this person may send, by the words typed and everyday ones; never a restricted or switched-off one", async () => {
    const { GET } = await import("../src/app/api/helpdesk/suggest/route");
    const find = async (q: string, who: Person) => (await call(GET, `/api/helpdesk/suggest?forms=1&q=${encodeURIComponent(q)}`, { cookie: who.cookie })).body;
    const mine = await find(`computer ${W}`, asker);
    assert.deepEqual(mine.request_types, [{ id: type.laptop, slug: `${STAMP}-laptop`, title: `New laptop ${W}`, icon: mine.request_types[0].icon, eta_label: "Usually 3 days" }], "“computer” finds the laptop form, and only what its row shows travels");
    assert.ok(Array.isArray(mine.articles));
    const finance = await find(`laptop ${W}`, stranger);
    assert.deepEqual(finance.request_types.map((t: any) => t.id).sort(), [type.laptop, type.finance].sort(), "a member of the group sees theirs");
    const plain = (await call(GET, `/api/helpdesk/suggest?q=laptop ${W}`, { cookie: asker.cookie })).body;
    assert.equal(plain.request_types, undefined, "the desk's article picker gets articles alone, as before");
    assert.equal((await call(GET, `/api/helpdesk/suggest?forms=1&q=laptop`)).status, 401);
  });
});

describe("what waits for an answer comes first", () => {
  test("the requester's own, then the latest; a person copied on it is not the one asked", async () => {
    const { GET } = await import("../src/app/api/helpdesk/requests/route");
    const asked = await ticket(asker, "Add a scanner", "pending");
    const later = await ticket(asker, "Something newer", "open");
    const theirs = await ticket(copied, "Sam's own", "open");
    await pool().query("INSERT INTO hd_ticket_ccs (ticket_id, user_id) VALUES ($1, $2)", [asked.id, copied.id]);
    await pool().query("UPDATE hd_tickets SET updated_at = now() - interval '3 days' WHERE id = $1", [asked.id]);
    await pool().query("UPDATE hd_tickets SET updated_at = now() - interval '5 days' WHERE id = $1", [theirs.id]);

    const mine = (await call(GET, "/api/helpdesk/requests", { cookie: asker.cookie })).body.requests;
    assert.deepEqual(mine.map((r: any) => [r.number, r.waiting_on_me]), [[asked.number, true], [later.number, false]]);
    const sam = (await call(GET, "/api/helpdesk/requests", { cookie: copied.cookie })).body.requests;
    assert.deepEqual(sam.map((r: any) => [r.number, r.waiting_on_me]), [[asked.number, false], [theirs.number, false]], "by activity: nobody waits for Sam");
  });
});

describe("this is sorted", () => {
  const route = () => import("../src/app/api/helpdesk/requests/[number]/sorted/route");
  const press = async (n: number, who: Person, back = false) => {
    const r = await route();
    return call(back ? r.DELETE : r.POST, `/api/helpdesk/requests/${n}/sorted`, { cookie: who.cookie, method: back ? "DELETE" : "POST" }, { number: String(n) });
  };
  const detail = async (n: number, who: Person) => {
    const { GET } = await import("../src/app/api/helpdesk/requests/[number]/route");
    return call(GET, `/api/helpdesk/requests/${n}`, { cookie: who.cookie }, { number: String(n) });
  };

  test("the requester solves it, the agent sees who did, and Undo puts everything back", async () => {
    const t = await ticket(asker, "Screen flickers", "pending");
    await pool().query("UPDATE hd_tickets SET assignee_id = $2, sla_paused_at = now() - interval '2 hours', sla_paused_ms = 1234, first_reply_due = now() + interval '3 hours', resolve_due = now() + interval '9 hours' WHERE id = $1", [t.id, agent.id]);
    const was = await row(t.id);
    assert.equal((await detail(t.number, asker)).body.request.can_sort, true);

    mail.length = told.length = 0;
    const r = await press(t.number, asker);
    assert.deepEqual([r.status, r.body], [200, { status: "solved" }], JSON.stringify(r.body));
    const now = await row(t.id);
    assert.equal(now.status, "solved");
    assert.ok(now.solved_at);
    assert.ok((await lines(t.id)).includes("Matthew Felix changed the status from Waiting on requester to Solved"), "the timeline names them");
    assert.deepEqual(told, [{ to: agent.id, event: "requester_replied", title: `Matthew Felix says #${t.number} is sorted` }]);
    await settle(200);
    assert.deepEqual(mail.filter((m) => m.to === asker.email), [], "no “is solved” mail to the person who just solved it");
    const d = (await detail(t.number, asker)).body.request;
    assert.deepEqual([d.can_sort, d.sorted_undo, d.status], [false, true, "solved"]);
    const audited = (await pool().query("SELECT action FROM audit_log WHERE actor_id = $1 AND target_label = $2", [asker.id, `#${t.number}`])).rows;
    assert.deepEqual(audited.map((a) => a.action), ["helpdesk.request.sorted"]);

    assert.equal((await press(t.number, asker)).status, 409, "already solved");
    const back = await press(t.number, asker, true);
    assert.deepEqual([back.status, back.body], [200, { status: "pending" }], JSON.stringify(back.body));
    const again = await row(t.id);
    for (const c of ["status", "solved_at", "closed_at", "sla_paused_at", "sla_paused_ms", "sla_paused_business_ms", "first_reply_due", "resolve_due", "team_id", "assignee_id"]) assert.deepEqual(again[c], was[c], c);
    const said = (await lines(t.id)).at(-1)!;
    assert.match(said, /^The requester took that back/);
    assert.ok(!/changed the status from Solved/.test(said), "reports don't count it as a reopened ticket");
    assert.equal(told.at(-1)!.event, "reopened");
    assert.equal((await press(t.number, asker, true)).status, 409, "once");
  });

  test("nobody else: not a person copied on it, an approver, an agent, a stranger, or nobody signed in", async () => {
    const t = await ticket(asker, "Not yours");
    await pool().query("INSERT INTO hd_ticket_ccs (ticket_id, user_id) VALUES ($1, $2)", [t.id, copied.id]);
    for (const who of [copied, agent, stranger]) assert.equal((await press(t.number, who)).status, 404, who.name);
    const { POST } = await route();
    assert.equal((await call(POST, `/api/helpdesk/requests/${t.number}/sorted`, { method: "POST" }, { number: String(t.number) })).status, 401);
    assert.equal((await row(t.id)).status, "open");
    assert.equal((await detail(t.number, copied)).body.request.can_sort, false);
    assert.equal((await press(t.number, asker)).status, 200);
    assert.equal((await press(t.number, copied, true)).status, 404, "nor take it back");
    assert.equal((await detail(t.number, copied)).body.request.sorted_undo, false);
  });

  test("not a workflow's task, not a major incident's own ticket", async () => {
    const task = await ticket(asker, "A task");
    await pool().query("UPDATE hd_tickets SET source = 'workflow' WHERE id = $1", [task.id]);
    assert.equal((await press(task.number, asker)).status, 409);
    const inc = await ticket(asker, "Everything is down");
    await pool().query("INSERT INTO hd_incidents (ticket_id, title) VALUES ($1, $2)", [inc.id, `${STAMP} outage`]);
    assert.equal((await detail(inc.number, asker)).body.request.can_sort, false);
    assert.equal((await press(inc.number, asker)).status, 409);
    assert.equal((await pool().query("SELECT solved_at FROM hd_incidents WHERE ticket_id = $1", [inc.id])).rows[0].solved_at, null, "the incident goes on for everybody");
    await pool().query("DELETE FROM hd_incidents WHERE ticket_id = $1", [inc.id]);
  });

  test("what the team still owed never stops them, and is told to the team alone", async () => {
    const t = await ticket(asker, "Set me up");
    const list = (await pool().query("INSERT INTO hd_ticket_checklists (ticket_id, name) VALUES ($1, 'Set-up') RETURNING id", [t.id])).rows[0].id;
    await pool().query("INSERT INTO hd_ticket_checklist_items (checklist_id, ticket_id, title, required) VALUES ($1, $2, 'Wipe the old laptop', 1)", [list, t.id]);
    const { updateTicket } = await import("../src/lib/helpdesk/tickets");
    await assert.rejects(updateTicket(t.id, { status: "solved" }, { id: agent.id, name: agent.name }), /checklist/i, "an agent is still held to it");
    assert.equal((await press(t.number, asker)).status, 200);
    assert.ok((await lines(t.id, "internal")).some((l) => /solved with this still open.*Wipe the old laptop/.test(l)));
    assert.ok(!JSON.stringify((await detail(t.number, asker)).body).includes("Wipe the old laptop"), "the requester never reads the team's checklist");
  });

  test("a running workflow stops and its approval waits for nobody; Undo brings both back and it goes on", async () => {
    const steps = [{ key: "a1", kind: "approval", title: "Sara", approver: { kind: "user", user_id: approver.id }, on_decline: "close" }];
    const wf = (await fixtureQuery("INSERT INTO hd_workflows (slug, title, definition, published) VALUES ($1, 'Buying', $2, 1) RETURNING id", [`${STAMP}-buy`, JSON.stringify({ trigger: {}, steps })])).rows[0].id;
    const buy = await requestType("buy", "Buy something");
    await pool().query("UPDATE hd_request_types SET workflow_id = $2 WHERE id = $1", [buy, wf]);
    const { createTicket } = await import("../src/lib/helpdesk/tickets");
    const t = await createTicket({ subject: "A better chair", body: "Please.", requester: { id: asker.id, name: asker.name, email: asker.email }, request_type_id: buy }, { silent: true });
    const approvals = async () => (await pool().query("SELECT id, decision FROM hd_approvals WHERE ticket_id = $1", [t.id])).rows;
    const run = async () => (await pool().query("SELECT state, finished_at, current FROM hd_workflow_runs WHERE ticket_id = $1", [t.id])).rows[0];
    const before = await run();
    assert.equal((await approvals())[0]?.decision, "pending");
    const { GET } = await import("../src/app/api/helpdesk/approvals/route");
    const waits = async () => (await call(GET, "/api/helpdesk/approvals", { cookie: approver.cookie })).body.approvals.map((a: any) => a.ticket_number);
    assert.deepEqual(await waits(), [t.number]);

    assert.equal((await press(t.number, approver)).status, 404, "the approver decides; they don't close it");
    assert.equal((await press(t.number, asker)).status, 200);
    assert.equal((await run()).state, "cancelled");
    assert.deepEqual(await waits(), [], "nothing left to approve");

    assert.equal((await press(t.number, asker, true)).status, 200);
    assert.deepEqual(await run(), before, "the run is where it was");
    assert.deepEqual(await waits(), [t.number]);
    const { POST } = await import("../src/app/api/helpdesk/approvals/[id]/route");
    const id = (await approvals())[0].id;
    const ok = await call(POST, `/api/helpdesk/approvals/${id}`, { cookie: approver.cookie, json: { decision: "approved", note: "" } }, { id: String(id) });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal((await run()).state, "done", "and it can be finished");
  });

  test("automations see an ordinary solve; an Undo is refused once somebody else changed the status", async () => {
    await pool().query("INSERT INTO hd_automations (name, event, conditions, actions) VALUES ($1, 'ticket_updated', $2, $3)", [`${STAMP} tag it`, JSON.stringify({ keywords: [W], statuses: ["solved"] }), JSON.stringify({ tags_add: ["seen-solved"] })]);
    const t = await ticket(asker, `Rule ${W}`);
    assert.equal((await press(t.number, asker)).status, 200);
    assert.deepEqual((await row(t.id)).tags, ["seen-solved"]);
    // A reply opens it again in the ordinary way.
    const { POST } = await import("../src/app/api/helpdesk/requests/[number]/messages/route");
    const reply = await call(POST, `/api/helpdesk/requests/${t.number}/messages`, { cookie: asker.cookie, json: { body: "It came back." } }, { number: String(t.number) });
    assert.equal(reply.body.reopened, true, JSON.stringify(reply.body));
    const late = await press(t.number, asker, true);
    assert.equal(late.status, 409);
    assert.match(late.body.error, /too late/);
    // And after a quarter of an hour.
    assert.equal((await press(t.number, asker)).status, 200);
    await pool().query("UPDATE hd_request_sorted SET at = at - interval '16 minutes' WHERE ticket_id = $1", [t.id]);
    await pool().query("UPDATE hd_tickets SET solved_at = solved_at - interval '16 minutes' WHERE id = $1", [t.id]);
    assert.equal((await press(t.number, asker, true)).status, 409);
    assert.equal((await detail(t.number, asker)).body.request.sorted_undo, false);
  });
});
