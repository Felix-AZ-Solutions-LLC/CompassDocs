// What a rule or a move leaves behind (1.40.0, lib/helpdesk/automations,
// tickets updateTicket, notify oneNoticeEach, db-sla slaSweep): a rule whose
// person isn't in the team it moves to, a team that shares tickets out, an
// owner who can't follow the ticket, a solve a checklist holds, "notify the
// owner" with no owner, two targets missed at once, one notice a person, and
// the record of what ran.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-rule-outcomes.test.ts

import { call, people, stamp, type Person } from "./support/help-harness";
import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";
import * as automations from "../src/lib/helpdesk/automations";
import * as tickets from "../src/lib/helpdesk/tickets";
import * as events from "../src/lib/helpdesk/events";
import * as notify from "../src/lib/helpdesk/notify";
import * as sla from "../src/lib/helpdesk/db-sla";
import { isChangeLine } from "../src/lib/helpdesk/conversation-shared";

const S = stamp("outcome");
const P = people(S);
let admin: Person, ines: Person, jon: Person, paula: Person, omar: Person, asker: Person;
let it: number, payroll: number, shared: number, empty: number;
const rules: number[] = [];
let told: { userId: number; event: string; title: string; body: string }[] = [];

const q = async (sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows;
const one = async (sql: string, args: unknown[] = []) => (await q(sql, args))[0];

/** A rule on tickets that say this test's word, so nobody else's ticket meets it. */
async function rule(name: string, event: string, word: string, actions: object): Promise<number> {
  const r = await one("INSERT INTO hd_automations (name, event, conditions, actions, position, active, desk_department_id) VALUES ($1, $2, $3, $4, $5, 1, NULL) RETURNING id", [
    `${S} ${name}`,
    event,
    JSON.stringify({ keywords: [`${S}-${word}`] }),
    JSON.stringify(actions),
    9000 + rules.length,
  ]);
  rules.push(r.id);
  return r.id;
}
async function ticket(word: string, o: { team?: number | null; owner?: number | null; status?: string } = {}): Promise<number> {
  return (
    await one("INSERT INTO hd_tickets (subject, requester_id, requester_name, requester_email, team_id, assignee_id, status) VALUES ($1, $2, 'Asker', $3, $4, $5, $6) RETURNING id", [
      `${S}-${word} please`,
      asker.id,
      asker.email,
      o.team === undefined ? it : o.team,
      o.owner ?? null,
      o.status ?? "open",
    ])
  ).id;
}
const now = (id: number) => one("SELECT team_id, assignee_id, status FROM hd_tickets WHERE id = $1", [id]);
const lines = async (id: number) => (await q("SELECT kind, body, author_name, event FROM hd_messages WHERE ticket_id = $1 ORDER BY id", [id])) as { kind: "internal"; body: string; author_name: string; event: string | null }[];
const plain = (l: { body: string }) => l.body.replace(/\\/g, "");
const runs = async (id: number) => (await automations.automationRuns([id])).get(id)!;
const actor = () => ({ id: admin.id, name: "Ada Admin", role: "viewer" as const });

before(async () => {
  admin = await P.person("admin", "Ada Admin", ["helpdesk_agent"]);
  ines = await P.person("ines", "Ines Agent", ["helpdesk_agent"]);
  jon = await P.person("jon", "Jon Agent", ["helpdesk_agent"]);
  paula = await P.person("paula", "Paula Pay", ["helpdesk_agent"]);
  omar = await P.person("omar", "Omar Everywhere", ["helpdesk_agent"]);
  asker = await P.person("asker", "Asker");
  for (const [p, role] of [[admin, "admin"], [omar, "manager"], [ines, "agent"], [jon, "agent"], [paula, "agent"]] as const) await fixtureQuery("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = excluded.role", [p.id, role]);
  it = await P.team("IT", [ines.id, jon.id]);
  payroll = await P.team("Payroll", [paula.id]);
  shared = await P.team("Shared", [paula.id]);
  empty = await P.team("Empty", []);
  const { getTeamAssignment, saveTeamAssignment } = await import("../src/lib/helpdesk/assignment/store");
  const { validateTeamAssignment } = await import("../src/lib/helpdesk/assignment/shared");
  const v = validateTeamAssignment({ mode: "round_robin", respect_shift: false, eligible: "available_or_away" }, await getTeamAssignment(shared));
  assert.ok(v.ok, v.ok ? "" : v.error);
  await saveTeamAssignment(v.value, null);
  notify.setAgentDeliverySpyForTests((userId, event, p) => void told.push({ userId, event, title: p.title, body: p.body }));
});
beforeEach(() => {
  told = [];
});
after(async () => {
  notify.setAgentDeliverySpyForTests(null);
  await pool().query("DELETE FROM hd_automations WHERE id = ANY($1::int[])", [rules]);
  await pool().query("DELETE FROM hd_tickets WHERE subject LIKE $1", [`${S}%`]);
  await pool().query("DELETE FROM hd_checklist_templates WHERE name LIKE $1", [`${S}%`]);
  await P.cleanUp();
  await pool().end();
});

describe("a rule that moves a ticket", () => {
  test("keeps the move when its person isn't in the team, and the ticket says who was left out", async () => {
    const r = await rule("Payroll to Jon", "ticket_updated", "wrong", { team_id: payroll, assignee_id: jon.id, priority: "high" });
    const t = await ticket("wrong");
    assert.deepEqual((await automations.runAutomations("ticket_updated", t)).ran, [r]);
    const row = await now(t);
    assert.equal(row.team_id, payroll, "the move stands");
    assert.equal(row.assignee_id, null);
    const said = (await lines(t)).filter((l) => /couldn't assign/.test(l.body));
    assert.equal(said.length, 1);
    assert.match(plain(said[0]), new RegExp(`couldn't assign it to Jon Agent: they aren't in ${S}.*Payroll$`));
    assert.ok(isChangeLine(said[0]), "a quiet line");
    const ran = await runs(r);
    assert.equal(ran.week, 1);
    assert.match(ran.couldnt!.reason, /couldn't assign it to Jon Agent/);
  });

  test("to a team that shares tickets out finds it an owner there", async () => {
    await rule("Share it out", "ticket_updated", "share", { team_id: shared });
    const t = await ticket("share");
    await automations.runAutomations("ticket_updated", t);
    assert.deepEqual(await now(t), { team_id: shared, assignee_id: paula.id, status: "open" });
    assert.deepEqual(told.filter((n) => n.userId === paula.id).map((n) => n.event), ["assigned_to_me"]);
  });

  test("and names the person keeps that person, not the team's turn", async () => {
    await rule("Named", "ticket_updated", "named", { team_id: shared, assignee_id: omar.id });
    const t = await ticket("named");
    await automations.runAutomations("ticket_updated", t);
    assert.equal((await now(t)).assignee_id, omar.id, "who works every team's tickets");
  });

  test("takes it from an owner who can't work there, as a move by hand does", async () => {
    await rule("Away from Ines", "ticket_updated", "follow", { team_id: payroll });
    const t = await ticket("follow", { owner: ines.id });
    await automations.runAutomations("ticket_updated", t);
    assert.deepEqual(await now(t), { team_id: payroll, assignee_id: null, status: "open" });
    assert.ok((await lines(t)).some((l) => /unassigned the ticket, because Ines Agent isn't in .*Payroll$/.test(plain(l))));
  });
});

describe("a move by hand", () => {
  test("clears an owner who can't work the new team, says so, and the team's way applies", async () => {
    const t = await ticket("hand", { owner: ines.id });
    const r = await tickets.updateTicket(t, { team_id: shared }, actor());
    assert.equal((await now(t)).assignee_id, paula.id, "the team's turn");
    assert.deepEqual(r!.changed, ["team_id"], "the caller set no owner");
    const body = (await lines(t)).map(plain);
    assert.ok(body.some((b) => b.startsWith("Ada Admin unassigned the ticket, because Ines Agent isn't in")), body.join("\n"));
    const log = await q("SELECT from_user_id, to_user_id FROM hd_assignment_log WHERE ticket_id = $1 ORDER BY id", [t]);
    assert.deepEqual(log, [{ from_user_id: ines.id, to_user_id: null }, { from_user_id: null, to_user_id: paula.id }]);
  });

  test("leaves an owner who works every team, one named in the same change, and a solved ticket's", async () => {
    const a = await ticket("keep", { owner: omar.id });
    await tickets.updateTicket(a, { team_id: payroll }, actor());
    assert.equal((await now(a)).assignee_id, omar.id);
    const b = await ticket("keep", { owner: ines.id });
    await tickets.updateTicket(b, { team_id: payroll, assignee_id: paula.id }, actor());
    assert.equal((await now(b)).assignee_id, paula.id);
    const c = await ticket("keep", { owner: ines.id, status: "solved" });
    await tickets.updateTicket(c, { team_id: payroll }, actor());
    assert.equal((await now(c)).assignee_id, ines.id);
  });
});

test("a rule that can't solve because of a required item says so on the ticket", async () => {
  const { addChecklistToTicket } = await import("../src/lib/helpdesk/checklists");
  const tpl = (await one("INSERT INTO hd_checklist_templates (name, items, desk_department_id) VALUES ($1, $2, NULL) RETURNING id", [`${S} Leaver`, JSON.stringify([{ key: "i1", title: "Collect the badge", required: true }])])).id;
  const r = await rule("Solve it", "ticket_updated", "solve", { status: "solved" });
  const t = await ticket("solve");
  await addChecklistToTicket(t, tpl, { id: ines.id, name: "Ines Agent" });
  assert.deepEqual((await automations.runAutomations("ticket_updated", t)).ran, []);
  assert.equal((await now(t)).status, "open");
  const said = (await lines(t)).map(plain).filter((b) => /couldn't set the status to Solved/.test(b));
  assert.deepEqual(said.length, 1);
  assert.match(said[0], /finish the required checklist items first: "Collect the badge"$/);
  // Every further update tries again and says nothing new: one line, one row.
  await automations.runAutomations("ticket_updated", t);
  assert.equal((await lines(t)).filter((l) => /couldn't set the status/.test(l.body)).length, 1);
  const ran = await runs(r);
  assert.equal(ran.week, 0);
  assert.equal(ran.couldnt_week, 1);
  assert.equal(Number((await one("SELECT count(*) AS n FROM hd_automation_runs WHERE automation_id = $1", [r])).n), 1);
});

describe("notify the owner", () => {
  test("with no owner tells the team and writes it down", async () => {
    const r = await rule("Wake the owner", "ticket_updated", "nobody", { notify: "assignee" });
    const t = await ticket("nobody");
    assert.deepEqual((await automations.runAutomations("ticket_updated", t)).ran, [r]);
    assert.deepEqual(told.map((n) => n.userId).sort(), [ines.id, jon.id].sort());
    assert.ok((await lines(t)).some((l) => /told .*IT instead of the owner, because nobody owns the ticket$/.test(plain(l))));
    assert.equal((await runs(r)).couldnt, null, "it did its job another way");
  });

  test("with nobody to tell isn't counted as done", async () => {
    const r = await rule("Wake nobody", "ticket_updated", "void", { notify: "assignee" });
    const t = await ticket("void", { team: empty });
    assert.deepEqual((await automations.runAutomations("ticket_updated", t)).ran, []);
    assert.equal(told.length, 0);
    assert.ok((await lines(t)).some((l) => /couldn't notify anyone: nobody owns the ticket and nobody is in .*Empty$/.test(plain(l))));
    const u = await ticket("void", { team: null });
    await automations.runAutomations("ticket_updated", u);
    assert.ok((await lines(u)).some((l) => /nobody owns the ticket and it has no team$/.test(plain(l))));
    const ran = await runs(r);
    assert.deepEqual([ran.week, ran.couldnt_week], [0, 2]);
    assert.equal((await one("SELECT last_run_at FROM hd_automations WHERE id = $1", [r])).last_run_at, null);
  });
});

test("one notice a person for one event, the one that says most", async () => {
  await rule("Tell the team", "ticket_created", "once", { notify: "team" });
  await rule("Tell them again", "ticket_created", "once", { notify: "team" });
  await rule("Give it to Ines", "ticket_created", "once", { assignee_id: ines.id });
  const t = await ticket("once");
  await events.afterTicketCreated({ id: t, request_type_id: null, source: "portal", parent_ticket_id: null }, {});
  const mine = told.filter((n) => [ines.id, jon.id].includes(n.userId)).map((n) => `${n.userId === ines.id ? "ines" : "jon"}:${n.event}`);
  assert.deepEqual(mine.sort(), ["ines:assigned_to_me", "jon:mention_or_note"]);
  const bells = await q("SELECT user_id FROM notifications WHERE user_id = ANY($1::int[]) AND created_at > now() - interval '1 minute' AND title LIKE $2", [[ines.id, jon.id], `%${(await one("SELECT number FROM hd_tickets WHERE id = $1", [t])).number}%`]);
  assert.equal(bells.length, 2, "one ring each");
});

test("two targets missed together are one run, which says which", async () => {
  const r = await rule("Late", "sla_breached", "late", { notify: "assignee", internal_note: "Ring them." });
  const both = await ticket("late", { owner: ines.id });
  const reply = await ticket("late", { owner: ines.id });
  await q("UPDATE hd_tickets SET first_reply_due = now() - interval '1 hour', resolve_due = now() - interval '1 hour' WHERE id = $1", [both]);
  await q("UPDATE hd_tickets SET first_reply_due = now() - interval '1 hour', resolve_due = now() + interval '9 days', sla_warned_at = now() WHERE id = $1", [reply]);
  const swept = await sla.slaSweep(new Date(), { ticketIds: [both, reply] });
  assert.equal(swept.events.length, 3, "each target is still claimed");
  const notes = async (id: number) => (await lines(id)).filter((l) => /Ring them/.test(l.body)).map((l) => l.body);
  assert.deepEqual(await notes(both), ["Ring them.\n\nMissed its first reply and resolution targets."]);
  assert.deepEqual(await notes(reply), ["Ring them.\n\nMissed its first reply target."]);
  assert.equal((await runs(r)).week, 2);
  assert.equal(told.filter((n) => n.userId === ines.id).length, 2, "one for each ticket");
});

describe("the rule list", () => {
  test("carries the run facts, the plain words, and who is in which team", async () => {
    const r = await rule("Listed", "ticket_updated", "listed", { team_id: payroll, assignee_id: jon.id });
    const t = await ticket("listed");
    await automations.runAutomations("ticket_updated", t);
    const { GET } = await import("../src/app/api/helpdesk/admin/automations/route");
    const res = await call(GET, "/api/helpdesk/admin/automations", { method: "GET", cookie: admin.cookie });
    assert.equal(res.status, 200);
    const mine = res.body.automations.find((a: { id: number }) => a.id === r);
    assert.equal(mine.runs.week, 1);
    assert.equal(mine.runs.last_ticket, (await one("SELECT number FROM hd_tickets WHERE id = $1", [t])).number);
    assert.deepEqual(mine.in_words.then.slice(1), ["assign it to Jon Agent"]);
    const person = (id: number) => res.body.people.find((p: { id: number }) => p.id === id);
    assert.deepEqual([person(jon.id).team_ids, person(jon.id).all_teams], [[it], false]);
    assert.equal(person(omar.id).all_teams, true);
  });

  test("forgets runs after 30 days", async () => {
    const r = await rule("Old", "ticket_updated", "old", { priority: "high" });
    const t = await ticket("old");
    await q("INSERT INTO hd_automation_runs (automation_id, ticket_id, ran_at) VALUES ($1, $2, now() - interval '31 days'), ($1, $2, now() - interval '8 days')", [r, t]);
    assert.ok((await automations.purgeAutomationRuns({ force: true })) >= 1);
    assert.equal(Number((await one("SELECT count(*) AS n FROM hd_automation_runs WHERE automation_id = $1", [r])).n), 1);
    assert.equal((await runs(r)).week, 0, "eight days ago is not this week");
  });
});
