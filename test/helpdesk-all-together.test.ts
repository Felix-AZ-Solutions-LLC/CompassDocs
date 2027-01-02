// Checklists, rules, approvals and recurring tickets on one ticket
// (RELEASE-TESTING.md 9.6). Each has tests of its own; here a schedule opens a
// ticket that all of them have a hand in: two checklists that four of them
// want to add, an assignment rule, automations that answer one another, a
// macro, and a workflow with an approval and a step with a checklist. Who goes
// first, that nothing goes round, and that nothing is done twice.
//
// The schedule's Mondays are in March 2026: the sweep is told what time it is.
//   npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-all-together.test.ts

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { people, stamp, type Person } from "./support/help-harness";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import { pool, getSetting } from "../src/lib/db";
import * as automations from "../src/lib/helpdesk/automations";
import * as checklists from "../src/lib/helpdesk/checklists";
import * as recurring from "../src/lib/helpdesk/recurring";
import * as requestTypes from "../src/lib/helpdesk/request-types";
import * as workflows from "../src/lib/helpdesk/workflows";
import * as email from "../src/lib/helpdesk/email";
import * as notify from "../src/lib/helpdesk/notify";
import { createMacro, validateMacroInput, type MacroInput } from "../src/lib/helpdesk/macros";
import { decide } from "../src/lib/helpdesk/engine";
import { completeStep, stepFor } from "../src/lib/helpdesk/run-steps";
import { updateTicket } from "../src/lib/helpdesk/tickets";
import { assignmentReady, createRule, deleteRule, getTeamAssignment, saveTeamAssignment } from "../src/lib/helpdesk/assignment/store";
import { validateRuleInput, type HdAssignRuleInput } from "../src/lib/helpdesk/assignment/shared";
import type { HdAutomationActions, HdAutomationConditions, HdAutomationEvent } from "../src/lib/helpdesk/types";

const STAMP = stamp("together");
const made = people(STAMP);
const P = {} as Record<"hana" | "ann" | "ben", Person>;
let desk = 0;
let typeId = 0;
let workflowId = 0;
let macroId = 0;
let scheduleId = 0;
let assignRule = 0;
const list = { review: 0, evidence: 0, step: 0 };
const ruleIds: Record<string, number> = {};
let mail: WorkspaceMailLock | null = null;
const told: string[] = [];

const q = async <R = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows as R[];
const MONDAY = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2026, 2, day, hour, minute));
const su = (p: Person) => ({ id: p.id, username: p.name, name: p.name, role: "viewer", email: p.email }) as never;
const as = (p: Person) => ({ id: p.id, name: p.name });
const tagged = (...tags: string[]) => ({ more: [{ field: "tags", op: "in" as const, value: tags }] });

async function rule(name: string, event: HdAutomationEvent, conditions: HdAutomationConditions, actions: HdAutomationActions) {
  const v = await automations.validateAutomationInput({ name, event, conditions: { team_ids: [desk], ...conditions }, actions, active: 1, position: 10 * (Object.keys(ruleIds).length + 1) });
  assert.ok(v.ok, JSON.stringify(v));
  ruleIds[name] = (await automations.createAutomation(v.value as automations.AutomationInput, null)).id;
}

before(async () => {
  mail = await lockWorkspaceMail("shared");
  email.setHelpdeskTransportForTests(async () => {});
  await getSetting("__schema_bootstrap__");
  await assignmentReady();
  for (const [k, name, role] of [["hana", "Hana Lead", "team_lead"], ["ann", "Ann Lee", "agent"], ["ben", "Ben Okoro", "agent"]] as const) {
    P[k] = await made.person(k, name);
    await q("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2)", [P[k].id, role]);
  }
  desk = await made.team("Desk", [P.ann.id, P.ben.id, P.hana.id]);
  await saveTeamAssignment({ ...(await getTeamAssignment(desk)), mode: "round_robin", respect_shift: 0, include_roles: ["agent"] }, null);

  const checklist = async (name: string, items: string[], extra = {}) =>
    (await checklists.createTemplate({ name: `${STAMP} ${name}`, items: items.map((title) => ({ title, required: true })), ...extra }, as(P.hana))).id;
  list.step = await checklist("Pull the reports", ["Access report"]);

  const meta = await workflows.validateWorkflowMeta({ title: `${STAMP} review` });
  const def = workflows.parseWorkflowDefinition({
    steps: [
      { key: "approve", kind: "approval", title: "Agree the scope", approver: { kind: "user", user_id: P.hana.id }, on_decline: "close" },
      { key: "pull", kind: "task", title: "Pull the reports", team_id: desk, where: "line", checklist_ids: [list.step] },
      { key: "done", kind: "finish", title: "Reviewed", csat: false },
    ],
  });
  assert.ok(meta.ok && def.ok, JSON.stringify([meta, def]));
  workflowId = (await workflows.createWorkflow(meta.value, def.value)).id;
  const type = await requestTypes.validateRequestTypeInput({ title: `${STAMP} review`, team_id: desk, form: [], workflow_id: workflowId });
  assert.ok(type.ok, JSON.stringify(type));
  typeId = (await requestTypes.createRequestType(type.value)).id;
  const pub = await workflows.publishWorkflow(workflowId);
  assert.ok(pub.ok, JSON.stringify(pub));

  // The review list is asked for by the schedule, the request type, a rule and a macro; the evidence list by two rules.
  list.review = await checklist("Access review", ["Ask each manager"], { request_type_ids: [typeId] });
  list.evidence = await checklist("Evidence", ["File the evidence"]);

  const given = validateRuleInput({ name: "Reviews are high", scope_team_id: desk, conditions: { match: "all", rules: [{ field: "subject", op: "contains", value: [STAMP] }] }, action: { assign: "round_robin_in_team", set_priority: "high", add_tags: ["review"] } });
  assert.ok(given.ok, JSON.stringify(given));
  assignRule = (await createRule(given.value as HdAssignRuleInput, null)).id;
  const macro = await validateMacroInput({ title: `${STAMP} Kick-off`, body: "", actions: { tags_add: ["kicked-off"], checklist_ids: [list.review] }, team_id: null });
  assert.ok(macro.ok, JSON.stringify(macro));
  macroId = (await createMacro({ ...(macro.value as MacroInput), desk_department_id: null }, P.hana.id)).id;

  // On a new ticket: each of the first two sees what the one before it did; the fourth is behind a "stop here".
  await rule("First", "ticket_created", tagged("review"), { tags_add: ["one"], checklist_ids: [list.review, list.evidence], internal_note: "First rule was here." });
  await rule("Second", "ticket_created", tagged("one"), { tags_add: ["two"], macro_id: macroId, checklist_ids: [list.evidence] });
  await rule("Stop", "ticket_created", tagged("two"), { stop: true });
  await rule("Never", "ticket_created", {}, { tags_add: ["never"], internal_note: "This one should not run." });
  // On a change: two that undo each other, and one that would solve it whatever is still to do.
  await rule("Up", "ticket_updated", { priorities: ["high"] }, { priority: "urgent", internal_note: "Up." });
  await rule("Down", "ticket_updated", { priorities: ["urgent"] }, { priority: "high", internal_note: "Down." });
  await rule("Solve", "ticket_updated", tagged("wrap-up"), { status: "solved" });

  const input = await recurring.validateRecurringInput({
    team_id: desk, subject: `${STAMP} Access review {{date}}`, body: "Review who has access.", priority: "normal", request_type_id: typeId, assign_mode: "team_rules",
    due_business_days: 3, checklist_ids: [list.review], pattern: { kind: "weekly", days: [1], time: "09:00" }, holiday_rule: "same_day", timezone: "UTC", enabled: true,
  });
  assert.ok(input.ok, JSON.stringify(input));
  scheduleId = (await recurring.createRecurring(input.value, P.hana.id, MONDAY(2, 8).getTime())).id;
  notify.setAgentDeliverySpyForTests((userId, event) => {
    const who = Object.entries(P).find(([, p]) => p.id === userId)?.[0];
    if (who) told.push(`${who} ${event}`);
  });
});

after(async () => {
  notify.setAgentDeliverySpyForTests(null);
  email.setHelpdeskTransportForTests(null);
  await q("DELETE FROM hd_recurring WHERE id = $1", [scheduleId]);
  await q("DELETE FROM hd_automations WHERE id = ANY($1)", [Object.values(ruleIds)]);
  await deleteRule(assignRule);
  await q("DELETE FROM hd_macros WHERE id = $1", [macroId]);
  await q("UPDATE hd_tickets SET workflow_run_id = NULL, parent_ticket_id = NULL WHERE team_id = $1", [desk]);
  await q("DELETE FROM hd_request_types WHERE id = $1", [typeId]);
  await q("DELETE FROM hd_workflows WHERE id = $1", [workflowId]);
  await q("DELETE FROM hd_checklist_templates WHERE id = ANY($1)", [Object.values(list)]);
  await made.cleanUp();
  await mail?.release(email);
  await pool().end();
});

const row = async (id: number) => (await q<{ status: string; priority: string; tags: string[]; assignee_id: number | null; resolve_due: string }>("SELECT status, priority, tags, assignee_id, resolve_due FROM hd_tickets WHERE id = $1", [id]))[0];
const lines = async (id: number) => (await q<{ body: string }>("SELECT replace(body, '\\', '') AS body FROM hd_messages WHERE ticket_id = $1 ORDER BY id", [id])).map((m) => m.body);
const lists = (id: number) => q<{ template_id: number; source: string; step: boolean }>("SELECT template_id, source, step_id IS NOT NULL AS step FROM hd_ticket_checklists WHERE ticket_id = $1 ORDER BY id", [id]);
const ran = async (id: number) =>
  Object.fromEntries((await q<{ name: string; n: number }>("SELECT a.name, count(*)::int AS n FROM hd_automation_runs r JOIN hd_automations a ON a.id = r.automation_id WHERE r.ticket_id = $1 GROUP BY a.name", [id])).map((r) => [r.name, r.n]));
/** How many lines match, and where the first one is. */
const at = (all: string[], re: RegExp) => ({ n: all.filter((l) => re.test(l)).length, i: all.findIndex((l) => re.test(l)) });

const open = async (when: Date) => (await Promise.all([recurring.recurringSweep(when), recurring.recurringSweep(when), recurring.recurringSweep(when)])).flatMap((r) => r.opened);
let first = 0;

test("the schedule opens one ticket and each has its turn once, in order", async () => {
  assert.deepEqual(await open(MONDAY(2, 8, 59)), [], "not before nine");
  const opened = await open(MONDAY(2, 9, 1));
  assert.equal(opened.length, 1, "three processes, one ticket");
  first = opened[0].ticket_id;
  const t = await row(first);
  assert.deepEqual([...t.tags].sort(), ["kicked-off", "one", "review", "two"], "the rule behind “stop here” never ran");
  assert.equal(t.priority, "high", "the assignment rule's, over the schedule's; no change rule ran for the system's own changes");
  assert.ok([P.ann.id, P.ben.id].includes(t.assignee_id!));
  assert.equal(t.resolve_due.slice(0, 10), "2026-03-05", "the schedule's three working days, whatever priority came after");
  assert.deepEqual(await lists(first), [
    { template_id: list.review, source: "recurring", step: false },
    { template_id: list.evidence, source: "rule", step: false },
  ], "each list once, from whoever came first");
  assert.deepEqual(await ran(first), { First: 1, Second: 1, Stop: 1 });
  assert.equal((await q("SELECT 1 FROM hd_assignment_log WHERE ticket_id = $1", [first])).length, 1);
  assert.equal((await q("SELECT 1 FROM hd_workflow_runs WHERE ticket_id = $1", [first])).length, 1);
  assert.equal((await q("SELECT 1 FROM hd_approvals WHERE ticket_id = $1", [first])).length, 1);

  const all = await lines(first);
  const order = [/added the checklist "\S+ Access review"/, /^Assigned to (Ann Lee|Ben Okoro) /, /added the checklist "\S+ Evidence"/, /^First rule was here\.$/, /^Waiting for approval from Hana Lead/].map((re) => at(all, re));
  assert.deepEqual(order.map((o) => o.n), [1, 1, 1, 1, 1], all.join("\n"));
  assert.deepEqual(order.map((o) => o.i), [...order.map((o) => o.i)].sort((a, b) => a - b), all.join("\n"));
  const owner = t.assignee_id === P.ann.id ? "ann" : "ben";
  assert.equal(told.filter((x) => x === "hana approval_needed").length, 1, told.join(", "));
  assert.equal(told.filter((x) => x === `${owner} assigned_to_me`).length, 1, told.join(", "));

  // A minute later, and with everything asked to run again: nothing more.
  assert.deepEqual(await open(MONDAY(2, 9, 2)), []);
  assert.equal(await checklists.addRequestTypeChecklists(first), 0);
  assert.equal((await lines(first)).length, all.length);
});

test("two rules that undo each other run once each for one change, and the next change is a new turn", async () => {
  const before = (await lines(first)).length;
  await updateTicket(first, { subject: `${STAMP} Access review, March` }, as(P.ann), { actorId: P.ann.id, actorName: P.ann.name });
  assert.deepEqual(await ran(first), { First: 1, Second: 1, Stop: 1, Up: 1, Down: 1 });
  assert.equal((await row(first)).priority, "high");
  const added = (await lines(first)).slice(before);
  assert.ok(at(added, /^Up\.$/).i < at(added, /^Down\.$/).i && at(added, /^(Up|Down)\.$/).n === 2, added.join("\n"));
  await updateTicket(first, { subject: `${STAMP} Access review, spring` }, as(P.ann), { actorId: P.ann.id, actorName: P.ann.name });
  assert.deepEqual([(await ran(first)).Up, (await ran(first)).Down], [2, 2]);
  assert.equal((await lists(first)).length, 2);
  assert.equal((await row(first)).resolve_due.slice(0, 10), "2026-03-05", "due when the schedule says, through every change of priority");
});

test("a rule can't solve it past its checklists or its approval; a list an agent took off stays off", async () => {
  await updateTicket(first, { tags: [...(await row(first)).tags, "wrap-up"] }, as(P.ann), { actorId: P.ann.id, actorName: P.ann.name });
  assert.notEqual((await row(first)).status, "solved");
  assert.equal(at(await lines(first), /couldn't set the status to Solved/i).n, 1);
  assert.equal((await q<{ decision: string }>("SELECT decision FROM hd_approvals WHERE ticket_id = $1", [first]))[0].decision, "pending", "its approval is still asked");

  const evidence = (await checklists.ticketChecklists(first)).find((c) => c.template_id === list.evidence)!;
  await checklists.removeChecklist(first, evidence.id, as(P.ann));
  await automations.runAutomations("ticket_created", first);
  assert.deepEqual((await lists(first)).map((c) => c.template_id), [list.review]);
});

test("approved, its step waits for its own list, and the finish for the request's", async () => {
  const before = (await lists(first)).length;
  const a = (await q<{ id: number }>("SELECT id FROM hd_approvals WHERE ticket_id = $1", [first]))[0].id;
  const twice = await Promise.all([decide(a, su(P.hana), "approved", "", async () => true), decide(a, su(P.hana), "approved", "", async () => true)]);
  assert.deepEqual(twice.map((r) => r.ok).sort(), [false, true], "one decision, however often it is pressed");
  const step = (await q<{ id: number }>("SELECT s.id FROM hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id WHERE r.ticket_id = $1 AND s.step_key = 'pull'", [first]))[0].id;
  assert.equal((await lists(first)).length, before + 1, "the step's own list, once");
  const ref = (await stepFor(su(P.ann), step))!;
  const early = await completeStep(su(P.ann), ref, {});
  assert.ok(!early.ok && early.status === 409 && /Access report/.test(early.error), JSON.stringify(early));
  const own = (await checklists.checklistsOfSteps([step])).get(step)![0].items[0];
  await checklists.setItemDone(first, own.id, true, as(P.ann));
  assert.ok((await completeStep(su(P.ann), ref, {})).ok);

  // The workflow is over; the request's own list isn't, so it stays open until that is ticked.
  const state = async () => (await q<{ state: string }>("SELECT state FROM hd_workflow_runs WHERE ticket_id = $1", [first]))[0].state;
  assert.equal(await state(), "done");
  assert.notEqual((await row(first)).status, "solved");
  assert.equal(at(await lines(first), /^The workflow has finished, but the request stays open/).n, 1);
  const review = (await checklists.ticketChecklists(first)).find((c) => c.template_id === list.review)!;
  await checklists.setItemDone(first, review.items[0].id, true, as(P.ann));
  // Now the same change that couldn't solve it before does, by the rule.
  await updateTicket(first, { subject: `${STAMP} Access review, done` }, as(P.ann), { actorId: P.ann.id, actorName: P.ann.name });
  assert.equal((await row(first)).status, "solved");
  assert.equal(await state(), "done", "solving it starts and stops nothing");
});

test("next Monday's is a ticket of its own, from the start", async () => {
  const opened = await open(MONDAY(9, 9));
  assert.equal(opened.length, 1);
  const second = opened[0].ticket_id;
  assert.notEqual(second, first);
  assert.deepEqual(await ran(second), { First: 1, Second: 1, Stop: 1 });
  assert.deepEqual((await lists(second)).map((c) => c.template_id), [list.review, list.evidence]);
  assert.equal((await q<{ decision: string }>("SELECT decision FROM hd_approvals WHERE ticket_id = $1", [second]))[0].decision, "pending");
  const step = (await q<{ assignee_id: number }>("SELECT s.assignee_id FROM hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id WHERE r.ticket_id = $1 AND s.step_key = 'pull'", [first]))[0];
  const one = (await row(first)).assignee_id;
  assert.ok(step.assignee_id !== one && (await row(second)).assignee_id === one, "turns: the ticket, its step to the other one, and the next ticket back to the first");
  assert.equal((await row(first)).status, "solved");
  // Declined: closed by the workflow, though its lists were never ticked, and the change rules keep out of it.
  const a = (await q<{ id: number }>("SELECT id FROM hd_approvals WHERE ticket_id = $1", [second]))[0].id;
  assert.ok((await decide(a, su(P.hana), "declined", "Skip this week", async () => true)).ok);
  assert.equal((await q<{ state: string }>("SELECT state FROM hd_workflow_runs WHERE ticket_id = $1", [second]))[0].state, "declined");
});
