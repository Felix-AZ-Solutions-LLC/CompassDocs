// Desk settings → Rules (1.44.0): who sees which rule, who may change it, a
// rule's history, "Try it" and "Why did this happen?" on a ticket, asked of
// the routes themselves (lib/helpdesk/rules-page).
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-rules-page.test.ts

import { call as ask0, people, stamp, type Person } from "./support/help-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";
import * as automations from "../src/lib/helpdesk/automations";
import { assignTicket } from "../src/lib/helpdesk/assignment/engine";
import { GET as LIST } from "../src/app/api/helpdesk/admin/rules/route";
import { GET as RUNS } from "../src/app/api/helpdesk/admin/rules/[key]/runs/route";
import { GET as WHY } from "../src/app/api/helpdesk/tickets/[number]/why/route";
import { PATCH as PATCH_AUTOMATION } from "../src/app/api/helpdesk/admin/automations/[id]/route";
import { GET as AUTOMATIONS } from "../src/app/api/helpdesk/admin/automations/route";
import { PATCH as PATCH_RULE } from "../src/app/api/helpdesk/admin/assignment/rules/[id]/route";
import { POST as TRY } from "../src/app/api/helpdesk/admin/automations/try/route";
import { POST as TRY_RULE } from "../src/app/api/helpdesk/admin/assignment/rules/try/route";
import type { RuleRow, RuleRunsAnswer, RulesAnswer, RuleTryAnswer, TicketWhy } from "../src/lib/helpdesk/rules-page-shared";

const S = stamp("rulespg");
const P = people(S);
let admin: Person, lead: Person, agent: Person, asker: Person;
let it: number, hr: number;
const rules: number[] = [];
const assignRules: number[] = [];
const made: Record<string, number> = {};

interface Ask { as: Person; path: string; method?: string; body?: unknown; params?: Record<string, string> }
/** A route, asked as this person. */
async function call<T = Record<string, unknown>>(fn: unknown, { as, path, params, method, body }: Ask): Promise<{ status: number; body: T }> {
  return ask0(fn as Parameters<typeof ask0>[0], path, { cookie: as.cookie, method, json: body }, params) as Promise<{ status: number; body: T }>;
}

const one = async (sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows[0];
async function rule(name: string, conditions: object, actions: object, event: "ticket_updated" | "ticket_created" = "ticket_updated"): Promise<string> {
  const r = await automations.createAutomation({ name: `${S} ${name}`, event, conditions: { subject_contains: [`${S}-${name}`.toLowerCase()], ...conditions }, actions, active: 1, position: 9100 + rules.length } as never, null);
  rules.push(r.id);
  made[name] = r.id;
  return `a${r.id}`;
}
async function ticket(word: string, team: number | null): Promise<{ id: number; number: number }> {
  return one("INSERT INTO hd_tickets (subject, requester_id, requester_name, requester_email, team_id, status) VALUES ($1, $2, 'Asker', $3, $4, 'open') RETURNING id, number", [`${S}-${word} please`.toLowerCase(), asker.id, asker.email, team]);
}
const list = async (as: Person) => {
  const r = await call<RulesAnswer & { error?: string }>(LIST, { as, path: "/api/helpdesk/admin/rules" });
  return { status: r.status, may: r.body.may, rules: (r.body.rules ?? []).filter((x: RuleRow) => x.name.startsWith(S)) };
};

before(async () => {
  admin = await P.person("admin", "Ada Admin", ["helpdesk_agent"]);
  lead = await P.person("lead", "Lena Lead", ["helpdesk_agent"]);
  agent = await P.person("agent", "Ines Agent", ["helpdesk_agent"]);
  asker = await P.person("asker", "Asker");
  for (const [p, role] of [[admin, "admin"], [lead, "team_lead"], [agent, "agent"]] as const) await fixtureQuery("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = excluded.role", [p.id, role]);
  it = await P.team("IT", [lead.id, agent.id]);
  hr = await P.team("HR", [admin.id]);
});
after(async () => {
  await pool().query("DELETE FROM hd_automations WHERE id = ANY($1::int[])", [rules]);
  await pool().query("DELETE FROM hd_assignment_rules WHERE id = ANY($1::int[])", [assignRules]);
  await pool().query("DELETE FROM hd_tickets WHERE subject LIKE $1", [`${S}%`.toLowerCase()]);
  await P.cleanUp();
  await pool().end();
});

describe("the list", () => {
  test("holds both kinds in the order they run, in words; a lead reads what can touch their team and changes nothing", async () => {
    const everywhere = await rule("everywhere", {}, { priority: "high" });
    const toIt = await rule("to-it", { team_ids: [hr] }, { team_id: it });
    const hrOnly = await rule("hr-only", { team_ids: [hr] }, { priority: "low" });
    const a = await one("INSERT INTO hd_assignment_rules (name, conditions, action, position, scope_team_id) VALUES ($1, $2, $3, 9100, $4) RETURNING id", [`${S} HR only`, JSON.stringify({ match: "all", rules: [{ field: "subject", op: "contains", value: `${S}-nothing` }] }), JSON.stringify({ assign: "load_balanced_in_team" }), hr]);
    const b = await one("INSERT INTO hd_assignment_rules (name, conditions, action, position) VALUES ($1, $2, $3, 9101) RETURNING id", [`${S} Night`, JSON.stringify({ match: "all", rules: [{ field: "subject", op: "contains", value: `${S}-night`.toLowerCase() }, { field: "priority", op: "in", value: ["normal"] }] }), JSON.stringify({ assign: "user", user_id: agent.id })]);
    assignRules.push(a.id, b.id);
    const mine = await list(admin);
    assert.deepEqual(mine.rules.map((r) => r.key), [`r${a.id}`, `r${b.id}`, everywhere, toIt, hrOnly]);
    assert.ok(mine.rules.every((r) => r.can_edit));
    assert.deepEqual(mine.may, { assignment: true, automation: true, teams_only: false });
    assert.deepEqual(mine.rules[1].words.then, ["assign it to Ines Agent", "stop here"]);
    assert.match(mine.rules[1].words.if.join("; "), /the subject contains .*-night; the priority is Normal/);

    const hers = await list(lead);
    assert.deepEqual(hers.rules.map((r) => r.key), [`r${b.id}`, everywhere, toIt]);
    assert.ok(hers.rules.every((r) => !r.can_edit));
    assert.deepEqual(hers.may, { assignment: false, automation: false, teams_only: true });
    assert.equal((await list(agent)).status, 403);

    // The server refuses the change itself, whatever a page shows.
    for (const [fn, id] of [[PATCH_AUTOMATION, made.everywhere], [PATCH_RULE, b.id]] as const) {
      const r = await call(fn, { as: lead, method: "PATCH", path: `/x/${id}`, params: { id: String(id) }, body: { active: 0, enabled: 0 } });
      assert.equal(r.status, 403);
    }
    assert.equal((await call(AUTOMATIONS, { as: lead, path: "/api/helpdesk/admin/automations" })).status, 403);
    assert.equal((await one("SELECT active FROM hd_automations WHERE id = $1", [made.everywhere])).active, 1);
  });

  test("a rule that moves a ticket out of a team someone picked says so; limited to no team, it leaves that ticket alone", async () => {
    const add = async (more?: object[]) => (await one("INSERT INTO hd_automations (name, event, conditions, actions, active, position) VALUES ($1, 'ticket_created', $2, $3, 0, 9998) RETURNING id", [`${S} picked ${!!more}`, JSON.stringify({ keywords: [`${S}picked`], ...(more ? { more } : {}) }), JSON.stringify({ team_id: hr })])).id as number;
    const more = [{ field: "team", op: "is_empty" }];
    const always = await add();
    const limited = await add(more);
    const rows = (await list(admin)).rules;
    assert.deepEqual([always, limited].map((id) => rows.find((r) => r.key === `a${id}`)!.moves_picked_team), [true, false]);
    assert.ok(rows.find((r) => r.key === `a${limited}`)!.words.if.includes("no team is set"));
    const t = await ticket("picked", it);
    const meets = async (n: number) => (await call<RuleTryAnswer>(TRY, { as: admin, method: "POST", path: "/x", body: { event: "ticket_created", conditions: { more }, actions: { team_id: hr }, desk_department_id: null, ticket_number: n } })).body.one!.matches;
    assert.equal(await meets(t.number), false);
    await pool().query("UPDATE hd_tickets SET team_id = NULL WHERE id = $1", [t.id]);
    assert.equal(await meets(t.number), true);
    const bad = await call<{ error?: string }>(TRY, { as: admin, method: "POST", path: "/x", body: { event: "ticket_created", conditions: { more: [{ field: "team", op: "in", value: ["1"] }] }, actions: { team_id: hr }, desk_department_id: null } });
    assert.equal(bad.status, 400);
    await pool().query("DELETE FROM hd_automations WHERE id = ANY($1::int[])", [[always, limited]]);
  });

  test("says when two disagree, to who sees both", async () => {
    const x = await rule("clash", { priorities: ["normal"] }, { team_id: it });
    await pool().query("INSERT INTO hd_automations (name, event, conditions, actions, position, active, desk_department_id) VALUES ($1, 'ticket_updated', $2, $3, 9999, 1, NULL)", [`${S} clash two`, JSON.stringify({ subject_contains: [`${S}-clash`.toLowerCase()], team_ids: [hr, it] }), JSON.stringify({ team_id: hr })]);
    const two = (await one("SELECT id FROM hd_automations WHERE name = $1", [`${S} clash two`])).id;
    rules.push(two);
    const r = (await list(admin)).rules.find((q) => q.key === x)!;
    assert.equal(r.disagree.length, 1);
    assert.match(r.disagree[0].text, /this rule sets the team to .*IT, then “.* clash two” changes it to .*HR\.$/);
    assert.equal(r.disagree[0].other.key, `a${two}`);
  });
});

describe("history and why", () => {
  test("a rule's runs name only the tickets this person can open, and the ticket says why", async () => {
    const key = await rule("why", { match: "all", priorities: ["normal"] }, { priority: "high", tags_add: ["seen"] });
    const mine = await ticket("why", it);
    const theirs = await ticket("why", hr);
    for (const t of [mine, theirs]) await automations.runAutomations("ticket_updated", t.id);
    const get = (as: Person) => call<RuleRunsAnswer>(RUNS, { as, path: `/api/helpdesk/admin/rules/${key}/runs`, params: { key } });
    const a = (await get(admin)).body;
    assert.equal(a.week, 2);
    assert.deepEqual(a.runs.map((r) => r.ticket.number), [theirs.number, mine.number]);
    const l = (await get(lead)).body;
    assert.deepEqual(l.runs.map((r) => r.ticket.number), [mine.number]);
    assert.equal(l.hidden, 1);
    assert.equal(l.last_ticket, null, "the last one is HR's");
    assert.deepEqual(l.runs[0].why!.then, ["set the priority to High", "add the tag seen"]);
    assert.equal((await get(agent)).status, 403);

    const why = (as: Person, n: number) => call<{ runs: TicketWhy[] }>(WHY, { as, path: `/api/helpdesk/tickets/${n}/why`, params: { number: String(n) } });
    const w = (await why(agent, mine.number)).body.runs;
    assert.equal(w.length, 1);
    assert.equal(w[0].rule, `${S} why`);
    assert.equal(w[0].key, null, "an agent is told, but has no way in");
    assert.deepEqual(w[0].if, ["the priority is Normal", `the subject contains "${`${S}-why`.toLowerCase()}"`]);
    assert.equal((await why(lead, mine.number)).body.runs[0].key, key);
    assert.ok([403, 404].includes((await why(agent, theirs.number)).status));
  });

  test("an assignment rule is there too", async () => {
    const t = await ticket("night", it);
    await assignTicket(t.id, { trigger: "created" });
    const r = await call<{ runs: TicketWhy[] }>(WHY, { as: admin, path: `/api/helpdesk/tickets/${t.number}/why`, params: { number: String(t.number) } });
    assert.deepEqual(r.body.runs.map((x) => [x.kind, x.rule, x.then[0]]), [["assignment", `${S} Night`, "assign it to Ines Agent"]]);
    assert.equal(r.body.runs[0].key, `r${assignRules[1]}`);
  });
});

describe("trying a rule", () => {
  test("says which tickets it meets and what it would change, changes nothing, and answers each condition for one ticket", async () => {
    const t = await ticket("try", it);
    const body = { event: "ticket_created", conditions: { subject_contains: [`${S}-try`.toLowerCase()], more: [{ field: "owner", op: "is_empty" }] }, actions: { team_id: hr, give: "round_robin", priority: "high" }, desk_department_id: null };
    const ask = (b: object, as = admin) => call<RuleTryAnswer & { error?: string }>(TRY, { as, method: "POST", path: "/api/helpdesk/admin/automations/try", body: b });
    const r = await ask(body);
    assert.equal(r.status, 200, r.body.error);
    assert.deepEqual(r.body.tickets.map((x) => x.number), [t.number]);
    assert.match(r.body.tickets[0].would!.join(" | "), /IT → .*HR \| owner: the next person in turn \| Normal → High/);
    // Before the rule does anything, it still says which tickets it meets.
    const bare = await ask({ ...body, actions: undefined });
    assert.deepEqual(bare.body.tickets.map((x) => [x.number, x.would]), [[t.number, undefined]]);
    const o = (await ask({ ...body, conditions: { ...body.conditions, priorities: ["urgent"] }, ticket_number: t.number })).body.one!;
    assert.equal(o.matches, false);
    assert.deepEqual(o.conditions.map((c) => c.holds), [false, true, true]);
    assert.equal((await ask({ ...body, ticket_number: 999999999 })).status, 404);
    assert.equal((await ask(body, lead)).status, 403);
    assert.deepEqual(await one("SELECT team_id, priority, assignee_id FROM hd_tickets WHERE id = $1", [t.id]), { team_id: it, priority: "normal", assignee_id: null });
    assert.equal((await ask({ event: "ticket_quiet", conditions: {} })).status, 400);
  });

  test("a quiet rule reads the tickets that are quiet now", async () => {
    const t = await ticket("hush", it);
    await pool().query("INSERT INTO hd_messages (ticket_id, author_id, author_name, author_email, kind, body, via, created_at) VALUES ($1, $2, 'Asker', '', 'public', 'Hello', 'portal', now() - interval '3 hours')", [t.id, asker.id]);
    const ask = (amount: number) => call<RuleTryAnswer>(TRY, { as: admin, method: "POST", path: "/x", body: { event: "ticket_quiet", conditions: { subject_contains: [`${S}-hush`.toLowerCase()], quiet: { waiting_for: "us", amount, unit: "hours", working: false } }, actions: { priority: "high" }, desk_department_id: null } });
    assert.equal((await ask(2)).body.matched, 1);
    assert.equal((await ask(4)).body.matched, 0);
  });

  test("an assignment rule the same way", async () => {
    const t = await ticket("assigned", it);
    const body = { conditions: { match: "all", rules: [{ field: "subject", op: "contains", value: `${S}-assigned`.toLowerCase() }] }, action: { assign: "on_call", team_id: hr }, scope_team_id: null };
    const r = await call<RuleTryAnswer>(TRY_RULE, { as: admin, method: "POST", path: "/x", body });
    assert.deepEqual(r.body.tickets.map((x) => x.number), [t.number]);
    assert.deepEqual(r.body.tickets[0].would!.slice(1), ["owner: who is on call"]);
    const o = await call<RuleTryAnswer>(TRY_RULE, { as: admin, method: "POST", path: "/x", body: { ...body, scope_team_id: hr, ticket_number: t.number } });
    assert.equal(o.body.one!.matches, false);
    assert.equal(o.body.one!.conditions[0].holds, false);
  });

  test("only_check says the rules it disagrees with, and reads no ticket", async () => {
    const name = `${S} check`;
    const made = await one("INSERT INTO hd_automations (name, event, conditions, actions, active, position) VALUES ($1, 'ticket_created', $2, $3, 1, 9999) RETURNING id", [name, JSON.stringify({ keywords: [`${S}check`] }), JSON.stringify({ priority: "low" })]);
    const body = { event: "ticket_created", conditions: { keywords: [`${S}check`] }, actions: { priority: "high" }, desk_department_id: null, only_check: true };
    const r = await call<Partial<RuleTryAnswer>>(TRY, { as: admin, method: "POST", path: "/x", body });
    assert.equal(r.body.tickets, undefined);
    assert.ok(r.body.disagree!.some((d) => d.other.key === `a${made!.id}` && /to Low, then this rule changes it to High/.test(d.text)), JSON.stringify(r.body));
    // The stored rule the page is changing isn't another one.
    assert.ok(!(await call<Partial<RuleTryAnswer>>(TRY, { as: admin, method: "POST", path: "/x", body: { ...body, id: made!.id } })).body.disagree!.some((d) => d.other.key === `a${made!.id}`));
    await pool().query("DELETE FROM hd_automations WHERE id = $1", [made!.id]);
  });
});
