// The workflow builder's model (1.40.0): a new task's team, putting a removed
// step back, days that stay days when the counting changes, which request
// types start a workflow, and what is left when a request is solved.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-workflow-builder-model.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { recountHours, startedBy, stepSummary } from "../src/components/helpdesk/desk/workflows/model";
import { addLines, changeLines, problems, read, removeLines, restoreLines } from "../src/components/helpdesk/desk/workflows/outline";
import { assignText, earlierTasks, openSteps } from "../src/lib/helpdesk/workflow-steps-shared";
import type { HdTaskStepDef, HdWorkflowDefinition } from "../src/lib/helpdesk/types";

const task = (key: string, team_id: number): HdTaskStepDef => ({ key, kind: "task", title: key, team_id });
const def = (): HdWorkflowDefinition => ({
  trigger: {},
  steps: [
    { key: "ok", kind: "approval", title: "OK", approver: { kind: "manager" }, on_decline: "close" },
    task("a", 7),
    { key: "g", kind: "parallel", steps: [task("b", 8), task("c", 9)] },
    { key: "end", kind: "finish", title: "Solve" },
  ],
});

test("a new task takes the team of the task before it, or asks", () => {
  const team = (spot: { before: string } | { after: string }) => {
    const r = addLines(def(), spot, [{ title: "New" }]);
    assert.ok(r.ok);
    const made = read(r.def).lines.find((l) => l.step.key === r.keys[0])!.step as HdTaskStepDef;
    return { id: made.team_id, asks: problems(r.def, { form: [], hasForm: true, teams: [{ id: 7 }, { id: 8 }, { id: 9 }], people: [] }).map((p) => p.text) };
  };
  assert.deepEqual(team({ after: "ok" }), { id: 0, asks: ["Choose who does it."] }, "nothing before it: choose");
  assert.equal(team({ after: "a" }).id, 7);
  assert.deepEqual(team({ before: "end" }), { id: 9, asks: [] }, "the last of the group");
});

test("a removed step goes back where it was", () => {
  const before = def();
  const after = removeLines(before, ["a"]);
  assert.equal(restoreLines(after, before, after, ["a"]), before, "nothing changed since: exactly as it was");
  const later = changeLines(after, ["end"], (s) => ({ ...s, title: "All done" }));
  const back = restoreLines(later, before, after, ["a"]);
  assert.deepEqual(back.steps.map((s) => s.key), ["ok", "a", "g", "end"]);
  assert.equal((back.steps[3] as { title: string }).title, "All done", "what was changed since stays");
});

test("days stay days when the counting changes", () => {
  assert.equal(recountHours(72, "calendar", "business"), 24, "3 days, then 3 business days");
  assert.equal(recountHours(24, "business", "calendar"), 72);
  assert.equal(recountHours(5, "calendar", "business"), 5, "hours stay hours");
});

test("an amount of any size says what it is", () => {
  const names = { team: () => "IT", user: () => "Ann" };
  const form = [{ key: "start", label: "Start date", type: "date" as const }];
  assert.equal(stepSummary({ ...task("a", 7), due: { field: "start", offset_days: -30 } }, names, form), "Due 30 days before the start date");
  assert.equal(stepSummary({ key: "w", kind: "wait", title: "W", until: { after_hours: 336 } }, names, form), "For 14 days, then move on");
});

test("what starts a workflow: types that name it, and its published trigger's", () => {
  const wf = { id: 1, published: 1, definition: { trigger: { request_type_id: 5 }, steps: [] }, request_types: [{ id: 4, title: "Leaver" }] };
  const types = [{ id: 5, title: "Starter", workflow_id: null }];
  assert.deepEqual(startedBy(wf, types).map((t) => t.title), ["Leaver", "Starter"]);
  assert.deepEqual(startedBy({ ...wf, published: 0 }, types).map((t) => t.title), ["Leaver"], "not before it is published");
  assert.deepEqual(startedBy(wf, [{ id: 5, title: "Starter", workflow_id: 2 }]).map((t) => t.title), ["Leaver"], "that type starts another one");
});

test("an earlier step is a task before this one, never one beside it", () => {
  const keys = (k: string) => earlierTasks(def().steps as never, k).map((t) => t.key);
  assert.deepEqual(keys("a"), []);
  assert.deepEqual(keys("c"), ["a"]);
  assert.deepEqual(keys("end"), ["a", "b", "c"]);
  const names = { user: (id: number) => (id === 1 ? "Ann Lee" : undefined), step: () => "Laptop" };
  assert.equal(assignText(undefined, names), "");
  assert.equal(assignText({ kind: "user", user_id: 1 }, names), "Ann Lee");
  assert.equal(assignText({ kind: "step", step_key: "a" }, names), "whoever did “Laptop”");
});

test("what is left when a request is solved: not the finish, each task of a group", () => {
  const s = (kind: string, state: string, title = kind) => ({ kind, state, title });
  const r = openSteps([s("approval", "done"), { ...s("task", "active", "group"), children: [s("task", "active", "Laptop"), s("task", "done"), s("task", "failed", "Desk")] }, s("wait", "pending", "Wait"), s("finish", "pending")]);
  assert.deepEqual(r, { open: 3, underWay: 1, titles: ["Laptop", "Desk", "Wait"] });
});
