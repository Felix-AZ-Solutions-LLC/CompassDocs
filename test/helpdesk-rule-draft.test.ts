// A rule turned into chips and back (1.44.0, components/helpdesk/desk/rules/
// rule-draft): opening a stored rule and saving it untouched changes nothing
// in it, whatever it holds.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-rule-draft.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../src/components/helpdesk/desk/rules/rule-draft";
import type { HdAutomationActions, HdAutomationConditions, HdAutomationEvent } from "../src/lib/helpdesk/types";
import type { HdAssignAction, HdAssignConditions } from "../src/lib/helpdesk/assignment/shared";

const names: R.RuleNames = {
  ...R.NO_NAMES,
  teams: [{ id: 1, name: "IT Support" }, { id: 2, name: "HR" }],
  types: [{ id: 9, name: "New starter" }],
  people: [{ id: 5, name: "Mona Reyes" }],
  integrations: [{ id: 3, name: "Uptime" }],
  languages: [{ value: "fr", label: "French" }],
  form_fields: [{ key: "office", label: "Which office?" }],
  macros: [{ id: 4, title: "Password reset" }],
  skills: [{ id: 6, name: "Networking" }],
};
const auto = R.fieldChoices("automation", names);
const assign = R.fieldChoices("assignment", names);
const sorted = (o: object) => JSON.parse(JSON.stringify(o, Object.keys(o).sort().concat(...Object.values(o).map((v) => (v && typeof v === "object" ? Object.keys(v) : [])))));

function backAgain(event: HdAutomationEvent, conditions: HdAutomationConditions, actions: HdAutomationActions) {
  const d = R.draftOfAutomation({ name: "x", event, conditions, actions }, "all");
  assert.deepEqual(R.automationConditions(d, auto), conditions);
  assert.deepEqual(R.automationActions(d), actions);
  assert.equal(R.firstProblem(d, auto), null);
  return d;
}

test("an automation comes back as it was", () => {
  backAgain("ticket_created", {}, { priority: "high" });
  backAgain(
    "ticket_updated",
    {
      match: "any",
      team_ids: [1, 2],
      request_type_ids: [9],
      categories: ["Hardware"],
      subcategories: [{ category: "Access", subcategory: "VPN" }],
      priorities: ["high", "urgent"],
      sources: ["email"],
      keywords: ["vpn", "wi-fi"],
      subject_contains: ["[Web form]", "one, two"],
      subject_not_contains: ["Out of office"],
      body_contains: ["Asset tag:"],
      body_not_contains: ["This is a test"],
      subject_pattern: { pattern: "^Re: \\d+", match_case: true },
      body_pattern: { pattern: "a|b" },
      more: [
        { field: "status", op: "in", value: ["open"] },
        { field: "owner", op: "is_empty" },
        { field: "team", op: "not_empty" },
        { field: "owner", op: "not_in", value: ["5"] },
        { field: "tags", op: "in", value: ["vip", "board"] },
        { field: "language", op: "equals", value: "fr" },
        { field: "requester_vip", op: "is_true" },
        { field: "requester_department", op: "contains", value: ["Finance"] },
        { field: "answer:office", op: "equals", value: "Leeds, north" },
        { field: "hours", op: "equals", value: "closed" },
      ],
    },
    { team_id: 2, give: "round_robin", priority: "high", status: "pending", category: "Access", subcategory: "VPN", tags_add: ["payroll"], macro_id: 4, checklist_ids: [7, 8], notify: { user_id: 5 }, internal_note: "Look\nhere", copy_values: [{ from: "body", label: "Asset tag:", tag: true }], stop: true }
  );
  backAgain("ticket_quiet", { quiet: { waiting_for: "requester", amount: 3, unit: "days", working: false } }, { assignee_id: 5 });
  // One word with a comma in it is one word.
  backAgain("ticket_created", { keywords: ["Smith, Jo"] }, { stop: true });
  backAgain("ticket_created", {}, { requester_from_message: { find: "label", labels: ["From:"], senders: ["forms@example.com"] } });
});

test("an assignment rule comes back as it was", () => {
  const conditions: HdAssignConditions = { match: "any", rules: [{ field: "team", op: "in", value: ["1"] }, { field: "text", op: "contains", value: ["server down", "a, b"] }, { field: "category", op: "equals", value: "Network" }, { field: "integration", op: "not_in", value: ["3"] }, { field: "automated", op: "is_false" }] };
  const actions: HdAssignAction[] = [
    { assign: "team_mode" },
    { assign: "user", user_id: 5, team_id: 2, set_priority: "from_severity", add_tags: ["alert"] },
    { assign: "skills", skills: { language: "ticket", skill_ids: [6], fallback: "queue" }, min_role: "team_lead" },
    { assign: "leave_unassigned" },
  ];
  for (const action of actions) {
    for (const stop of [0, 1] as const) {
      const d = R.draftOfAssignment({ name: "x", conditions, action, scope_team_id: 1, stop });
      assert.deepEqual(sorted(R.assignmentPayload(d, assign)), sorted({ conditions, action, scope_team_id: 1, stop }));
      assert.equal(R.firstProblem(d, assign), null);
    }
  }
});

test("the chips read as one sentence", () => {
  const d = backAgain("ticket_created", { match: "any", keywords: ["payroll", "payslip"], more: [{ field: "requester_department", op: "in", value: ["Finance"] }, { field: "owner", op: "is_empty" }] }, { team_id: 2, give: "round_robin", tags_add: ["payroll"] });
  assert.deepEqual(d.conds.map((c) => R.condText(c, auto)), ["Subject or message says “payroll” or “payslip”", "Requester's department is Finance", "Nobody owns it"]);
  assert.deepEqual(d.acts.map((t) => R.actText(t, d, names)), ["Move to HR", "Give to HR, in turn", "Add tag “payroll”"]);
  assert.equal(R.suggestedName(d, auto, names), "Move to HR: “payroll” or “payslip”");
  // 1.43.0's checklists: one by its name, several counted, none yet asked for.
  const lists = { ...R.emptyDraft(), acts: ["checklists" as const] };
  const known = { ...names, checklists: [{ id: 7, name: "Laptop return" }] };
  assert.equal(R.actText("checklists", { ...lists, checklists: [7] }, known), "Add checklist “Laptop return”");
  assert.equal(R.actText("checklists", { ...lists, checklists: [7, 8] }, known), "Add 2 checklists");
  assert.equal(R.actText("checklists", lists, known), "Add a checklist…");
  assert.deepEqual(R.firstProblem(lists, auto), { at: "checklists", text: "Choose a checklist." });
});

test("what is missing is said on its chip, and the same list twice is refused", () => {
  const d = { ...R.emptyDraft(), conds: [R.cond("priority", "in")], acts: ["team" as const] };
  assert.equal(R.condText(d.conds[0], auto), "Priority…");
  assert.deepEqual(R.firstProblem(d, auto), { at: `c${d.conds[0].id}`, text: "Choose at least one." });
  d.conds[0].values = ["high"];
  assert.deepEqual(R.firstProblem(d, auto), { at: "team", text: "Choose a team." });
  const two = { ...d, team: 2, conds: [R.cond("subject", "contains", { text: "a" }), R.cond("subject", "contains", { text: "b" })] };
  assert.match(R.firstProblem(two, auto)!.text, /here twice/);
  assert.match(R.firstProblem({ ...R.emptyDraft() }, auto)!.text, /at least one thing/);
});

test("every recipe is a rule with at most its own choices left", () => {
  for (const r of R.RECIPES) {
    const d = { ...R.emptyDraft(r.kind), ...r.make() };
    for (const t of d.acts) assert.ok(R.ACTS[r.kind].includes(t), `${r.key}: ${t}`);
    const p = R.firstProblem(d, r.kind === "automation" ? auto : assign);
    assert.equal(p === null, ["quiet", "late", "language"].includes(r.key), `${r.key}: ${p?.text}`);
  }
});

test("a new rule can change kind: what the other kind can't do is left out", () => {
  const d = R.draftOfAutomation({ name: "x", event: "ticket_created", conditions: { keywords: ["a"], priorities: ["high"] }, actions: { team_id: 2, status: "pending" } }, "1");
  const r = R.asKind(d, "assignment", assign);
  assert.deepEqual(r.conds.map((c) => c.field), ["priority"]);
  assert.deepEqual(r.acts, ["team", "give"]);
});

test("one press limits it to tickets with no team, where that narrows it", () => {
  const d: R.RuleDraft = { ...R.emptyDraft(), match: "any", conds: [R.cond("words", "in", { text: "vpn" })], acts: ["team"], team: 1 };
  assert.equal(R.canLimitToNoTeam(d), true);
  const only = R.onlyWithNoTeam(d);
  assert.deepEqual(R.automationConditions(only, auto), { keywords: ["vpn"], more: [{ field: "team", op: "is_empty" }] });
  assert.equal(R.condText(only.conds[1], auto), "No team is set");
  assert.equal(R.canLimitToNoTeam({ ...only, match: "any" }), false);
});
