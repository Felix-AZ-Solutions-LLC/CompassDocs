// What a rule can do since 1.44.0 (lib/helpdesk/automations, rule-checks,
// quiet-rules, rule-disagree, assignment/engine "by_rule"): any of these,
// more conditions, quiet tickets, giving it to someone in the team, "stop
// here", why a run happened, and two rules that disagree.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-rules-engine.test.ts

import { people, stamp, type Person } from "./support/help-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";
import * as automations from "../src/lib/helpdesk/automations";
import * as quiet from "../src/lib/helpdesk/quiet-rules";
import { assignTicket } from "../src/lib/helpdesk/assignment/engine";
import { automationView, assignmentRuleView, disagreements } from "../src/lib/helpdesk/rule-disagree";
import type { HdAutomationActions, HdAutomationConditions, HdAutomationEvent } from "../src/lib/helpdesk/types";

const S = stamp("ruleseng");
const P = people(S);
let admin: Person, ines: Person, jon: Person, paula: Person, asker: Person;
let it: number, hr: number, byHand: number;
const rules: number[] = [];
const assignRules: number[] = [];

const q = async (sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows;
const one = async (sql: string, args: unknown[] = []) => (await q(sql, args))[0];

/** A rule on tickets that say this test's word, so nobody else's ticket meets it. */
async function rule(name: string, event: HdAutomationEvent, word: string, conditions: HdAutomationConditions, actions: HdAutomationActions, active = 1): Promise<number> {
  const r = await automations.createAutomation({ name: `${S} ${name}`, event, conditions: { subject_contains: [`${S}-${word}`], ...conditions }, actions, active, position: 9000 + rules.length }, null);
  rules.push(r.id);
  return r.id;
}
async function ticket(word: string, o: { team?: number | null; owner?: number | null; status?: string; tags?: string[]; answers?: object; at?: string } = {}): Promise<number> {
  const t = await one(
    `INSERT INTO hd_tickets (subject, requester_id, requester_name, requester_email, team_id, assignee_id, status, tags, form_answers, created_at)
     VALUES ($1, $2, 'Asker', $3, $4, $5, $6, $7, $8, COALESCE($9::timestamptz, now())) RETURNING id`,
    [`${S}-${word} please`, asker.id, asker.email, o.team === undefined ? it : o.team, o.owner ?? null, o.status ?? "open", o.tags ?? [], JSON.stringify(o.answers ?? {}), o.at ?? null]
  );
  await wrote(t.id, "asker", o.at ?? null);
  return t.id;
}
async function wrote(id: number, who: "asker" | "desk" | "rule", at: string | null = null): Promise<void> {
  const [author, via] = who === "asker" ? [asker.id, "portal"] : who === "desk" ? [ines.id, "desk"] : [null, "system"];
  await q("INSERT INTO hd_messages (ticket_id, author_id, author_name, author_email, kind, body, via, created_at) VALUES ($1, $2, $3, '', 'public', 'Words', $4, COALESCE($5::timestamptz, now()))", [id, author, who, via, at]);
}
const row = (id: number) => one("SELECT team_id, assignee_id, status, priority, tags FROM hd_tickets WHERE id = $1", [id]);
const run = (event: HdAutomationEvent, id: number) => automations.runAutomations(event, id);
const history = (rule: number) => q("SELECT ticket_id, acted, reason, why FROM hd_automation_runs WHERE automation_id = $1 ORDER BY id", [rule]);

before(async () => {
  admin = await P.person("admin", "Ada Admin", ["helpdesk_agent"]);
  ines = await P.person("ines", "Ines Agent", ["helpdesk_agent"]);
  jon = await P.person("jon", "Jon Agent", ["helpdesk_agent"]);
  paula = await P.person("paula", "Paula Pay", ["helpdesk_agent"]);
  asker = await P.person("asker", "Asker");
  for (const [p, role] of [[admin, "admin"], [ines, "agent"], [jon, "agent"], [paula, "agent"]] as const) await fixtureQuery("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = excluded.role", [p.id, role]);
  it = await P.team("IT", [ines.id, jon.id]);
  hr = await P.team("HR", [paula.id]);
  byHand = await P.team("By hand", [ines.id]);
  const { getTeamAssignment, saveTeamAssignment } = await import("../src/lib/helpdesk/assignment/store");
  const { validateTeamAssignment } = await import("../src/lib/helpdesk/assignment/shared");
  for (const id of [it, hr, byHand]) {
    const v = validateTeamAssignment({ mode: "manual", respect_shift: false, eligible: "available_or_away" }, await getTeamAssignment(id));
    assert.ok(v.ok, v.ok ? "" : v.error);
    await saveTeamAssignment(v.value, null);
  }
});
after(async () => {
  await pool().query("DELETE FROM hd_automations WHERE id = ANY($1::int[])", [rules]);
  await pool().query("DELETE FROM hd_assignment_rules WHERE id = ANY($1::int[])", [assignRules]);
  await pool().query("DELETE FROM hd_tickets WHERE subject LIKE $1", [`${S}%`]);
  await P.cleanUp();
  await pool().end();
});

describe("conditions", () => {
  test("any of these: one is enough; the run says which one held", async () => {
    // (The word is the rule's own fence here, so it goes in every condition but one.)
    const r = await rule("Any", "ticket_updated", "any", { match: "any", priorities: ["urgent"], more: [{ field: "tags", op: "in", value: [`${S}-payroll`.toLowerCase().slice(0, 40)] }] }, { priority: "high" });
    const no = await ticket("other");
    await run("ticket_updated", no);
    assert.equal((await row(no)).priority, "normal");
    const yes = await ticket("any");
    await run("ticket_updated", yes);
    assert.equal((await row(yes)).priority, "high");
    const [h] = await history(r);
    assert.deepEqual(h.why.if, [`the subject contains "${S}-any"`]);
    assert.deepEqual(h.why.then, ["set the priority to High"]);
    assert.equal(h.why.when, "A ticket is updated");
  });

  test("status, owner, tags and form answers; and they are read fresh after an earlier rule", async () => {
    await rule("Tag it", "ticket_updated", "more", { more: [{ field: "owner", op: "is_empty" }, { field: "answer:office", op: "equals", value: "Leeds" }] }, { tags_add: ["leeds"] });
    await rule("After", "ticket_updated", "more", { more: [{ field: "tags", op: "in", value: ["leeds"] }, { field: "status", op: "in", value: ["open"] }] }, { priority: "low" });
    const yes = await ticket("more", { answers: { office: "Leeds" } });
    await run("ticket_updated", yes);
    assert.deepEqual(await row(yes), { team_id: it, assignee_id: null, status: "open", priority: "low", tags: ["leeds"] });
    const owned = await ticket("more", { answers: { office: "Leeds" }, owner: ines.id });
    await run("ticket_updated", owned);
    assert.deepEqual((await row(owned)).tags, []);
  });

  test("what can't be checked is refused in words", async () => {
    const bad = async (raw: object) => {
      const r = await automations.validateAutomationInput({ name: "x", event: "ticket_created", actions: { priority: "high" }, ...raw });
      return r.ok ? "" : r.error;
    };
    assert.match(await bad({ conditions: { more: [{ field: "shoe_size", op: "equals", value: "9" }] } }), /Unknown condition field "shoe_size"/);
    assert.match(await bad({ conditions: { more: [{ field: "status", op: "in", value: ["asleep"] }] } }), /Unknown status: asleep/);
    assert.match(await bad({ conditions: { more: [{ field: "owner", op: "in", value: ["999999999"] }] } }), /no longer has an account/);
    assert.match(await bad({ conditions: { match: "some" } }), /match is "all" or "any"/);
    assert.match(await bad({ event: "ticket_quiet" }), /how long a ticket has to be quiet/);
    assert.match(await bad({ conditions: { quiet: { waiting_for: "us", amount: 2, unit: "days" } } }), /"A ticket goes quiet" only/);
    assert.match(await bad({ event: "ticket_quiet", conditions: { quiet: { waiting_for: "us", amount: 0, unit: "days" } } }), /from 1 to 90 days/);
    assert.match(await bad({ actions: { give: "on_call", assignee_id: ines.id } }), /not both/);
    assert.equal(await bad({ actions: { stop: true } }), "", "stop here is an action of its own");
  });
});

describe("stop here", () => {
  test("the rules below leave the ticket be, also when the rule has nothing to do; another ticket meets them", async () => {
    const stop = await rule("Leave these", "ticket_updated", "stop", { more: [{ field: "tags", op: "in", value: ["leave"] }] }, { stop: true });
    await rule("Below", "ticket_updated", "stop", {}, { priority: "urgent" });
    const left = await ticket("stop", { tags: ["leave"] });
    const r = await run("ticket_updated", left);
    await run("ticket_updated", left);
    assert.equal(r.stopped, "rule");
    assert.deepEqual(r.ran, []);
    assert.equal((await row(left)).priority, "normal");
    const h = await history(stop);
    assert.equal(h.length, 1, "one line, however often");
    assert.deepEqual(h[0].why.then, ["stop here"]);
    const other = await ticket("stop");
    await run("ticket_updated", other);
    assert.equal((await row(other)).priority, "urgent");
  });
});

describe("give it to someone in the team", () => {
  test("moves it, then the next person in turn gets it, and the line names the rule", async () => {
    await rule("Payroll", "ticket_created", "give", {}, { team_id: hr, give: "round_robin" });
    const t = await ticket("give");
    await run("ticket_created", t);
    assert.deepEqual(await row(t), { team_id: hr, assignee_id: paula.id, status: "open", priority: "normal", tags: [] });
    const said = await q("SELECT body FROM hd_messages WHERE ticket_id = $1 AND author_name = 'Assignment'", [t]);
    assert.equal(said.length, 1);
    assert.match(said[0].body.replace(/\\/g, ""), new RegExp(`^Assigned to Paula Pay .*rule “${S} Payroll”`));
    // Running again changes nothing: it was given out this way already.
    assert.deepEqual((await run("ticket_created", t)).ran, []);
  });

  test("on an update it fills an empty place and never takes one from its owner", async () => {
    await rule("Fill", "ticket_updated", "fill", {}, { give: "load_balanced" });
    const owned = await ticket("fill", { owner: jon.id });
    await run("ticket_updated", owned);
    assert.equal((await row(owned)).assignee_id, jon.id);
    const free = await ticket("fill");
    await run("ticket_updated", free);
    const got = (await row(free)).assignee_id;
    assert.ok([ines.id, jon.id].includes(got));
    await run("ticket_updated", free);
    assert.equal((await row(free)).assignee_id, got, "it settles");
  });

  test("the way the team shares out, in a team that assigns by hand, says why nobody got it", async () => {
    const r = await rule("By hand", "ticket_updated", "hand", {}, { give: "team" });
    const t = await ticket("hand", { team: byHand });
    await run("ticket_updated", t);
    const [h] = await history(r);
    assert.match(h.reason, /couldn't give it to someone: the team assigns by hand/);
  });
});

describe("quiet tickets", () => {
  const H = 3_600_000;
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const sweep = (...ids: number[]) => quiet.quietSweep(new Date(), { ruleIds: ids, force: true });
  const since = (id: number, hours: number) => q("UPDATE hd_automations SET quiet_from = now() - make_interval(hours => $2) WHERE id = $1", [id, hours]);

  test("the requester hasn't answered: once per quiet spell, not for the rule's own reminder", async () => {
    const r = await rule("Chase", "ticket_quiet", "chase", { quiet: { waiting_for: "requester", amount: 2, unit: "hours", working: false } }, { tags_add: ["chased"], internal_note: "Chase" });
    await since(r, 100);
    const t = await ticket("chase", { at: ago(30 * H) });
    await sweep(r);
    assert.deepEqual((await row(t)).tags, [], "nobody answered them yet, so it isn't waiting for them");
    await wrote(t, "desk", ago(3 * H));
    await sweep(r);
    assert.deepEqual((await row(t)).tags, ["chased"]);
    await wrote(t, "rule");
    await sweep(r);
    assert.equal((await history(r)).length, 1);
    // They answer, we answer, and it goes quiet again: a new spell.
    await wrote(t, "asker", ago(2.9 * H));
    await wrote(t, "desk", ago(2.5 * H));
    await sweep(r);
    assert.equal((await history(r)).length, 2);
  });

  test("waiting for us counts from their first unanswered message; solved, parked and older ones are left alone", async () => {
    const r = await rule("Answer", "ticket_quiet", "answer", { quiet: { waiting_for: "us", amount: 4, unit: "hours", working: false } }, { priority: "high" });
    await since(r, 10);
    const yes = await ticket("answer", { at: ago(6 * H) });
    await wrote(yes, "asker", ago(1 * H));
    const fresh = await ticket("answer", { at: ago(2 * H) });
    const solved = await ticket("answer", { at: ago(6 * H), status: "solved" });
    const old = await ticket("answer", { at: ago(60 * H) });
    await sweep(r);
    assert.equal((await row(yes)).priority, "high");
    for (const id of [fresh, solved, old]) assert.equal((await row(id)).priority, "normal");
  });

  test("a condition that isn't true yet is looked at again when the ticket changes", async () => {
    const r = await rule("Later", "ticket_quiet", "later", { quiet: { waiting_for: "anyone", amount: 1, unit: "hours", working: false }, more: [{ field: "status", op: "in", value: ["on_hold"] }] }, { priority: "low" });
    await since(r, 100);
    const t = await ticket("later", { at: ago(5 * H) });
    await sweep(r);
    assert.equal((await row(t)).priority, "normal");
    await q("UPDATE hd_tickets SET status = 'on_hold', updated_at = now() WHERE id = $1", [t]);
    await sweep(r);
    assert.equal((await row(t)).priority, "low");
  });

  test("switching it on starts with the tickets that go quiet from now on", async () => {
    const r = await rule("Switched", "ticket_quiet", "switched", { quiet: { waiting_for: "us", amount: 1, unit: "hours", working: false } }, { priority: "high" }, 0);
    const t = await ticket("switched", { at: ago(5 * H) });
    await automations.updateAutomation(r, { active: 1 });
    await sweep(r);
    assert.equal((await row(t)).priority, "normal");
    assert.equal((await q("SELECT done FROM hd_automation_quiet WHERE automation_id = $1", [r]))[0].done, 1);
  });

  test("working days are days the team is open", () => {
    const hours = { timezone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00", holidays: [] };
    // Friday 15:00 and two working days: Tuesday 15:00.
    assert.equal(quiet.quietDue({ waiting_for: "us", amount: 2, unit: "days" }, new Date("2026-03-06T15:00:00Z"), hours).toISOString(), "2026-03-10T15:00:00.000Z");
    assert.equal(quiet.quietDue({ waiting_for: "us", amount: 2, unit: "days", working: false }, new Date("2026-03-06T15:00:00Z"), hours).toISOString(), "2026-03-08T15:00:00.000Z");
  });
});

describe("assignment rules", () => {
  test("keep which of them ran and why", async () => {
    const r = await one("INSERT INTO hd_assignment_rules (name, conditions, action, position) VALUES ($1, $2, $3, 9000) RETURNING id", [
      `${S} Payroll first`,
      JSON.stringify({ match: "all", rules: [{ field: "subject", op: "contains", value: `${S}-assign` }] }),
      JSON.stringify({ team_id: hr, assign: "round_robin_in_team", add_tags: ["pay"] }),
    ]);
    assignRules.push(r.id);
    const t = await ticket("assign");
    const out = await assignTicket(t, { trigger: "created" });
    assert.equal(out.outcome, "assigned");
    const [h] = await q("SELECT ticket_id, acted, reason, why FROM hd_assignment_rule_runs WHERE rule_id = $1", [r.id]);
    assert.equal(h.ticket_id, t);
    assert.deepEqual(h.why.if, [`the subject contains ${S}-assign`]);
    assert.match(h.why.then[0], /^move it to .*HR$/);
    assert.ok(h.why.then.includes("give it to the next person in the team, in turn"));
  });
});

describe("two rules that disagree", () => {
  let n = 0;
  const a = (event: HdAutomationEvent, conditions: HdAutomationConditions, actions: HdAutomationActions, dept: number | null = null) => automationView({ id: ++n, name: `Rule ${n}`, event, conditions, actions, desk_department_id: dept });
  const found = (...r: ReturnType<typeof a>[]) => disagreements(r).map((d) => d.field);

  test("the same ticket, two values: said once per thing", () => {
    assert.deepEqual(found(a("ticket_created", { priorities: ["high"] }, { team_id: 1 }), a("ticket_created", { sources: ["email"] }, { team_id: 2 })), ["team"]);
    assert.deepEqual(found(a("ticket_created", {}, { team_id: 1, priority: "low" }), a("ticket_created", {}, { team_id: 2, priority: "high" })), ["team", "priority"]);
  });
  test("quiet about exceptions, stop here, other tickets, other words, other departments and other moments", () => {
    assert.deepEqual(found(a("ticket_created", {}, { team_id: 1 }), a("ticket_created", { keywords: ["payroll"] }, { team_id: 2 })), [], "a general rule, then an exception");
    assert.deepEqual(found(a("ticket_created", { priorities: ["high"] }, { team_id: 1, stop: true }), a("ticket_created", {}, { team_id: 2 })), []);
    assert.deepEqual(found(a("ticket_created", { priorities: ["high"] }, { team_id: 1 }), a("ticket_created", { priorities: ["low"] }, { team_id: 2 })), []);
    assert.deepEqual(found(a("ticket_created", { keywords: ["vpn"] }, { team_id: 1 }), a("ticket_created", { keywords: ["payroll"] }, { team_id: 2 })), []);
    assert.deepEqual(found(a("ticket_created", { priorities: ["high"] }, { team_id: 1 }, 1), a("ticket_created", {}, { team_id: 2 }, 2)), []);
    assert.deepEqual(found(a("ticket_created", { priorities: ["high"] }, { team_id: 1 }), a("ticket_updated", {}, { team_id: 2 })), []);
    assert.deepEqual(found(a("ticket_updated", { priorities: ["high"] }, { team_id: 1, priority: "low" }), a("ticket_updated", { team_ids: [3] }, { priority: "urgent" })), [], "the first one moved it away");
  });
  test("only when no team is set: nothing left to undo once the first one gave it a team", () => {
    const noTeam: HdAutomationConditions = { more: [{ field: "team", op: "is_empty" }] };
    assert.deepEqual(found(a("ticket_created", { priorities: ["high"] }, { team_id: 1 }), a("ticket_created", noTeam, { team_id: 2 })), []);
    assert.deepEqual(found(a("ticket_created", noTeam, { team_id: 1 }), a("ticket_created", { more: [{ field: "team", op: "not_empty" }] }, { team_id: 2 })), ["team"]);
  });
  test("a general rule below a particular one undoes it", () => {
    assert.deepEqual(found(a("ticket_created", { keywords: ["payroll"] }, { team_id: 2 }), a("ticket_created", {}, { team_id: 1 })), ["team"]);
  });
  test("an assignment rule and an automation that gives it to someone else", () => {
    const r = assignmentRuleView({ id: 1, name: "On call", conditions: { match: "all", rules: [{ field: "priority", op: "in", value: ["urgent"] }] }, action: { assign: "on_call" }, scope_team_id: null, stop: 1 });
    assert.deepEqual(found(r, a("ticket_created", {}, { assignee_id: 7 })), ["owner"]);
  });
});
