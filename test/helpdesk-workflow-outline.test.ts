// The outline builder's model (1.42.0): a definition taken apart into lines
// and put back, every move, copy and stage change keeping the order the
// server asks for (lib/helpdesk/workflows parseWorkflowDefinition), what is
// missing said line by line, and a pasted list read into steps.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-workflow-outline.test.ts

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as o from "../src/components/helpdesk/desk/workflows/outline";
import { insertList, kindOf, parseList, parseWhen, parseWho } from "../src/components/helpdesk/desk/workflows/paste-list";
import { EMPTY_HISTORY, history, type History, type HistoryAction } from "../src/components/helpdesk/desk/workflows/use-history";
import { filterWho, whenText, whoChoices, whoText } from "../src/components/helpdesk/desk/workflows/who-text";
import { parseWorkflowDefinition } from "../src/lib/helpdesk/workflows";
import type { HdFormField, HdTaskStepDefB, HdWorkflowDefinition, HdWorkflowStepB } from "../src/lib/helpdesk/types";

const task = (key: string, more: Partial<HdTaskStepDefB> = {}): HdTaskStepDefB => ({ key, kind: "task", title: key, team_id: 7, ...more });
const group = (key: string, steps: HdTaskStepDefB[], more: object = {}): HdWorkflowStepB => ({ key, kind: "parallel", steps, ...more }) as HdWorkflowStepB;
const ok: HdWorkflowStepB = { key: "ok", kind: "approval", title: "ok", approver: { kind: "manager" }, on_decline: "close" };
const end: HdWorkflowStepB = { key: "end", kind: "finish", title: "end" };
const d = (...steps: HdWorkflowStepB[]): HdWorkflowDefinition => ({ trigger: {}, steps: steps as HdWorkflowDefinition["steps"] });
const staged = (): HdWorkflowDefinition => ({
  trigger: {},
  stages: [{ key: "one", title: "One" }, { key: "two", title: "Two" }],
  steps: [{ ...ok, stage: "one" }, { ...group("g", [task("a"), task("b"), task("c")]), stage: "one" }, { ...task("x"), stage: "two" }, { ...end, stage: "two" }] as unknown as HdWorkflowDefinition["steps"],
});
const START: HdFormField = { key: "start", label: "Start date", type: "date" };
const known = (form: HdFormField[] = [START]): o.Known => ({ form, hasForm: true, teams: [{ id: 7 }, { id: 8 }], people: [{ id: 1 }] });

/** "one: ok (a b c) | two: x end": the whole order at a glance. */
function shape(def: HdWorkflowDefinition): string {
  const line = (s: HdWorkflowStepB) => (s.kind === "parallel" ? `(${s.steps.map((t) => t.key).join(" ")})` : s.key);
  const steps = def.steps as (HdWorkflowStepB & { stage?: string })[];
  return def.stages ? def.stages.map((g) => `${g.key}: ${steps.filter((s) => s.stage === g.key).map(line).join(" ")}`.trim()).join(" | ") : steps.map(line).join(" ");
}
/** The result, which the server must accept as it is. */
function good(r: o.Done | HdWorkflowDefinition): HdWorkflowDefinition {
  const def = "trigger" in r ? r : r.ok ? r.def : assert.fail(r.why);
  const p = parseWorkflowDefinition(JSON.parse(JSON.stringify(def)));
  assert.ok(p.ok, p.ok ? "" : p.error);
  return def;
}
const why = (r: o.Done) => (r.ok ? assert.fail("it went through") : r.why);

describe("apart and together", () => {
  test("a stored workflow comes back exactly as it was", () => {
    for (const def of [
      d(ok, task("a", { due: { after_hours: 24 }, route: { source: "answer", field: "x", map: [{ value: "1", team_id: 8 }] } }), group("g", [task("b"), task("c")], { title: "Both", when: { match: "all", rules: [{ source: "answer", field: "x", op: "is_true" }] } }), end),
      d(group("g", [task("a"), task("b")]), group("h", [task("c"), task("e")])),
      staged(),
      d(),
    ])
      assert.deepEqual(o.write(o.read(def)), def);
  });

  test("steps of older workflows stay tickets; a new one is a line in the request", () => {
    const r = o.addLines(d(task("a")), { after: "a" }, [{ title: "New" }]);
    const def = good(r);
    assert.equal((def.steps[0] as HdTaskStepDefB).where, undefined);
    assert.deepEqual(def.steps[1], { key: "t1", kind: "task", title: "New", team_id: 7, where: "line" }, "and takes the team above it");
  });
});

describe("adding", () => {
  test("under, above, at the end of a stage, and never under Finish", () => {
    assert.equal(shape(good(o.addLines(staged(), { after: "x" }, [{ title: "n" }]))), "one: ok (a b c) | two: x t1 end");
    assert.equal(shape(good(o.addLines(staged(), { before: "x" }, [{ title: "n" }]))), "one: ok (a b c) | two: t1 x end");
    assert.equal(shape(good(o.addLines(staged(), { stage: "one" }, [{ title: "n" }]))), "one: ok (a b c) t1 | two: x end");
    assert.equal(shape(good(o.addLines(staged(), { after: "end" }, [{ title: "n" }]))), "one: ok (a b c) | two: x t1 end");
    assert.equal(shape(good(o.addLines(staged(), { stage: "" }, [{ title: "n" }]))), "one: ok (a b c) | two: x t1 end");
  });

  test("under one that starts with others, a step joins them; anything else goes past", () => {
    assert.equal(shape(good(o.addLines(staged(), { after: "c" }, [{ title: "n" }]))), "one: ok (a b c t1) | two: x end");
    assert.equal(shape(good(o.addLines(staged(), { after: "a" }, [{ kind: "wait" }]))), "one: ok (a b c) w1 | two: x end");
    assert.match(why(o.addLines(staged(), { after: "a" }, [{ kind: "finish" }])), /already has its Finish/);
  });

  test("the limits are said, not hit on the server", () => {
    const many = d(...Array.from({ length: 30 }, (_, i) => task(`s${i}`)));
    assert.match(why(o.addLines(many, { after: "s3" }, [{}])), /up to 30 steps/);
    const ten = d(group("g", Array.from({ length: 10 }, (_, i) => task(`s${i}`))));
    assert.match(why(o.addLines(ten, { after: "s3" }, [{}])), /Up to 10 steps/);
  });

  test("a last line left empty is dropped, one with something in it is not", () => {
    const r = good(o.addLines(d(task("a")), { after: "a" }, [{ title: "x" }]));
    const blank = o.changeLines(r, ["t1"], (s) => ({ ...s, title: " " }));
    assert.equal(shape(o.withoutBlanks(blank)), "a");
    assert.equal(o.problems(blank, known()).length, 0, "and is not in the way");
    const saved = new Set(["t1"]);
    assert.equal(shape(o.withoutBlanks(blank, saved)), "a t1", "a saved step isn't thrown away with its name");
    assert.deepEqual(o.problems(blank, { ...known(), saved }).map((p) => [p.key, p.text]), [["t1", "Give this step a name."]]);
    const due = o.changeLines(blank, ["t1"], (s) => o.setDue(s, { after_hours: 24 }));
    assert.equal(shape(o.withoutBlanks(due)), "a t1");
    assert.deepEqual(o.problems(due, known()).map((p) => p.text), ["Give this step a name."]);
  });
});

describe("at the same time", () => {
  test("with the step above, and apart again", () => {
    const def = d(ok, task("a"), task("b"), task("c"), end);
    const two = good(o.joinAbove(def, "b"));
    assert.equal(shape(two), "ok (a b) c end");
    assert.equal(shape(good(o.joinAbove(two, "c"))), "ok (a b c) end");
    assert.equal(shape(good(o.splitAbove(good(o.joinAbove(two, "c")), "b"))), "ok a (b c) end", "what was under it stays with it");
    assert.match(why(o.joinAbove(def, "a")), /somebody does/);
    assert.match(why(o.joinAbove(staged(), "x")), /no step above it in this stage/);
  });

  test("two groups joined are one", () => {
    assert.equal(shape(good(o.joinAbove(d(group("g", [task("a"), task("b")]), group("h", [task("c"), task("e")])), "c"))), "(a b c e)");
  });

  test("several at once gather under the first", () => {
    const def = d(task("a"), ok, task("b"), task("c"), end);
    assert.equal(shape(good(o.sameTime(def, ["a", "c"]))), "(a c) ok b end");
    assert.match(why(o.sameTime(def, ["a", "ok"])), /Leave out approvals/);
    assert.match(why(o.sameTime(staged(), ["a", "x"])), /in one stage/);
  });

  test("a group's Only if is never lost", () => {
    const when = { match: "all" as const, rules: [{ source: "answer" as const, field: "q", op: "is_true" as const }] };
    const own = { match: "any" as const, rules: [{ source: "answer" as const, field: "r", op: "is_true" as const }] };
    const def = d(group("g", [task("a"), task("b", { when: own })], { when }), task("c"));
    const out = good(o.leaveGroup(def, "a"));
    assert.equal(shape(out), "(b) a c");
    assert.deepEqual((out.steps[1] as HdTaskStepDefB).when, when, "the one that left takes it along");
    assert.deepEqual((out.steps[0] as { when?: unknown }).when, when, "the one that stays keeps both");
    const left = good(o.removeLines(d(group("g", [task("a"), task("b")], { when })), ["b"]));
    assert.deepEqual(left.steps, [task("a", { when })]);
  });
});

describe("moving", () => {
  test("between two that start together it starts with them; an approval goes under them", () => {
    assert.equal(shape(good(o.moveLines(staged(), ["x"], { before: "b" }))), "one: ok (a x b c) | two: end");
    assert.equal(shape(good(o.moveLines(staged(), ["ok"], { before: "b" }))), "one: (a b c) ok | two: x end");
    assert.equal(shape(good(o.moveLines(staged(), ["b"], { end: "two" }))), "one: ok (a c) | two: x b end");
    assert.equal(shape(good(o.moveLines(staged(), ["c"], { before: "a" }))), "one: ok (c a b) | two: x end");
  });

  test("several move together, in order, and keep what they start with", () => {
    assert.equal(shape(good(o.moveLines(staged(), ["b", "a"], { end: "two" }))), "one: ok c | two: x (a b) end");
    assert.equal(shape(good(o.moveLines(staged(), ["a", "b", "c", "ok"], { end: "two" }))), "one: | two: x ok (a b c) end");
  });

  test("Finish stays last, whatever moves", () => {
    assert.match(why(o.moveLines(staged(), ["end"], { before: "ok" })), /Finish stays last/);
    assert.equal(shape(good(o.moveLines(staged(), ["end", "x"], { before: "ok" }))), "one: x ok (a b c) | two: end");
    const s = o.addStage(staged(), 2, "Three");
    assert.ok(s.ok);
    assert.equal(shape(good(o.toStage(s.ok ? s.def : staged(), ["a"], "stage1"))), "one: ok (b c) | two: x | stage1: a end");
  });

  test("one place at a time goes through a group and across a stage", () => {
    const at: string[] = [];
    let def = staged();
    for (let i = 0; i < 7; i++) {
      def = good(o.nudge(def, "x", -1));
      at.push(shape(def));
    }
    assert.deepEqual(at, [
      "one: ok (a b c) x | two: end",
      "one: ok (a b c x) | two: end",
      "one: ok (a b x c) | two: end",
      "one: ok (a x b c) | two: end",
      "one: ok (x a b c) | two: end",
      "one: ok x (a b c) | two: end",
      "one: x ok (a b c) | two: end",
    ]);
    assert.equal(o.canNudge(def, "x", -1), false);
    for (let i = 0; i < 7; i++) def = good(o.nudge(def, "x", 1));
    assert.equal(shape(def), shape(staged()), "and the same way back");
    assert.equal(shape(good(o.nudge(staged(), "ok", 1))), "one: (a b c) ok | two: x end", "an approval passes the whole group");
  });

  test("every move of every step leaves a workflow the server takes", () => {
    const keys = ["ok", "a", "b", "c", "x", "end"];
    for (const k of keys)
      for (const t of [...keys.map((before) => ({ before })), { end: "one" }, { end: "two" }]) {
        const r = o.moveLines(staged(), [k], t);
        if (!r.ok) assert.equal(k, "end");
        else assert.deepEqual(o.read(good(r)).lines.map((l) => l.step.key).sort(), [...keys].sort(), "nothing lost");
      }
  });

  test("a step moved above the one it reads from is said on its line", () => {
    const def = d(task("a", { outputs: [{ key: "n", label: "Number", type: "text" }] }), task("b", { assign: { kind: "step", step_key: "a" } }), task("c", { when: { match: "all", rules: [{ source: "output", field: "a.n", op: "not_empty" }] } }));
    assert.deepEqual(o.problems(def, known()), []);
    const moved = good(o.moveLines(def, ["b", "c"], { before: "a" }));
    const p = o.problems(moved, known());
    assert.deepEqual(p.map((x) => [x.key, x.at, x.broken]), [["b", "who", true], ["c", "settings", true]]);
    assert.match(p[0].text, /“a” is no longer before this step/);
    assert.match(o.brokeSaid(def, moved, known()), /2 steps now come before/);
    assert.equal(o.brokeSaid(def, def, known()), "");
  });
});

describe("copies and undo", () => {
  test("copies read each other, not the originals", () => {
    const def = d(task("a", { outputs: [{ key: "n", label: "Number", type: "text" }] }), task("b", { assign: { kind: "step", step_key: "a" }, description: "Use {{outputs.a.n}}", when: { match: "all", rules: [{ source: "output", field: "a.n", op: "not_empty" }] } }), end);
    const r = o.duplicateLines(def, ["a", "b"]);
    const out = good(r);
    assert.equal(shape(out), "a b a1 b1 end");
    const b = out.steps[3] as HdTaskStepDefB;
    assert.deepEqual([b.assign, b.description, b.when?.rules[0].field], [{ kind: "step", step_key: "a1" }, "Use {{outputs.a1.n}}", "a1.n"]);
    assert.equal(shape(good(o.duplicateLines(staged(), ["b"]))), "one: ok (a b c b1) | two: x end".replace("a b c b1", "a b b1 c"));
    assert.match(why(o.duplicateLines(def, ["end"])), /one Finish/);
  });

  test("a stage is copied whole, its groups with it", () => {
    const r = o.duplicateStage(staged(), "one");
    assert.equal(shape(good(r)), "one: ok (a b c) | stage1: ok1 (a1 b1 c1) | two: x end");
  });

  test("what was removed goes back where it was, and later changes stay", () => {
    const before = staged();
    const after = good(o.removeLines(before, ["b", "x"]));
    assert.equal(o.restoreLines(after, before, after, ["b", "x"]), before);
    const later = o.changeLines(after, ["a"], (s) => ({ ...s, title: "changed" }));
    const back = good(o.restoreLines(later, before, after, ["b", "x"]));
    assert.equal(shape(back), "one: ok (a b c) | two: x end");
    assert.equal(o.read(back).lines[1].step.title, "changed");
  });
});

describe("stages", () => {
  test("the first one made puts what there is in a stage too", () => {
    const r = o.addStage(d(task("a"), end), 1, "After");
    assert.equal(shape(good(r)), "stage1: a | stage2: end");
    assert.deepEqual(r.ok && r.def.stages?.map((s) => s.title), ["Stage 1", "After"]);
    const empty = o.addStage(d(), 1, "First");
    assert.deepEqual(empty.ok && empty.def.stages?.map((s) => s.title), ["First"], "nothing there: no Stage 1");
  });

  test("moved, dissolved and removed", () => {
    assert.equal(shape(good(o.moveStage(staged(), "two", 0))), "two: x | one: ok (a b c) end");
    assert.equal(shape(good(o.dissolveStage(staged(), "two"))), "one: ok (a b c) x end");
    assert.equal(shape(good(o.dissolveStage(staged(), "one"))), "two: ok (a b c) x end");
    assert.equal(shape(good(o.dissolveStage(good(o.dissolveStage(staged(), "two")), "one"))), "ok (a b c) x end", "the last one leaves a plain list");
    assert.equal(shape(good(o.removeStage(staged(), "two"))), "one: ok (a b c) end");
  });

  test("a new stage from a line down: what stands above it stays", () => {
    assert.equal(shape(good(o.stageFrom(staged(), "b"))), "one: ok (a) | stage1: (b c) | two: x end".replace("(a)", "a"));
    assert.equal(shape(good(o.stageFrom(d(task("a"), task("b"), end), "b"))), "stage1: a | stage2: b end");
    assert.equal(shape(good(o.stageFrom(d(task("a"), task("b"), end), "a"))), "stage1: a b end");
  });

  test("put an older workflow in stages by its dates, moving nothing", () => {
    const due = (n: number) => ({ due: { field: "start", offset_days: n } });
    const def = d(ok, group("g", [task("a", due(-7)), task("b", due(-3))]), { key: "w", kind: "wait", title: "w", until: { field: "start", offset_days: -1 } }, task("c", due(0)), task("e", due(1)), task("f", due(30)), end);
    const r = o.suggestStages(def, [START])!;
    assert.equal(shape(good(r)), "stage1: ok (a b) w | stage2: c | stage3: e | stage4: f end");
    assert.deepEqual(r.stages?.map((s) => s.title), ["Before the start date", "On the start date", "The days after", "Later"]);
    assert.equal(shape(good(o.suggestStages(d(ok, task("a"), task("b"), { key: "n", kind: "notify", title: "n", to: "requester", message: "x" }, end), [])!)), "stage1: ok | stage2: a b | stage3: n end", "no dates: approval, work, the rest");
    assert.equal(o.suggestStages(staged(), [START]), null);
    assert.equal(o.suggestStages(d(task("a"), end), [START]), null, "too short to need any");
  });
});

describe("who and when", () => {
  test("the same picker for every kind of step", () => {
    const t = task("a", { assign: { kind: "user", user_id: 1 } });
    assert.deepEqual(o.whoOf(t), { kind: "user", user_id: 1, team_id: 7 });
    assert.deepEqual(o.setWho(t, { kind: "team", team_id: 8 }), task("a", { team_id: 8 }));
    assert.deepEqual(o.setWho(t, { kind: "user", user_id: 2, team_id: 8 }), task("a", { team_id: 8, assign: { kind: "user", user_id: 2 } }));
    assert.deepEqual(o.setWho(t, { kind: "step", step_key: "b" }, () => 8), task("a", { team_id: 8, assign: { kind: "step", step_key: "b" } }));
    assert.deepEqual((o.setWho(ok as o.LineStep, { kind: "team", team_id: 8 }) as { approver: unknown }).approver, { kind: "team", team_id: 8 });
    assert.equal(o.setWho(ok as o.LineStep, { kind: "requester" }), ok, "an approval is never asked of the requester");
    assert.equal(o.whoOf(end as o.LineStep), null);
  });

  test("a due date taken off takes its counting with it", () => {
    const t = task("a", { due: { after_hours: 8 }, count: "business", count_team_id: 7 });
    assert.deepEqual(o.setDue(t, undefined), task("a"));
    assert.deepEqual(o.setDue(t, { field: "start", offset_days: 0 }), { ...t, due: { field: "start" } });
  });

  test("another kind of step keeps its name and its person", () => {
    const def = d(group("g", [task("a"), task("b", { assign: { kind: "user", user_id: 1 } }), task("c")]), end);
    const r = good(o.convertLine(def, "b", "approval"));
    assert.equal(shape(r), "(a c) b end");
    assert.deepEqual((r.steps[1] as { approver?: unknown; title: string }).approver, { kind: "user", user_id: 1 });
    assert.match(why(o.convertLine(def, "a", "finish")), /already has its Finish/);
  });

  test("what is missing, in the order of the lines", () => {
    const def = d(task("a", { team_id: 0 }), { key: "n", kind: "notify", title: "n", to: { user_id: 99 }, message: " " }, task("b", { due: { field: "gone" } }));
    assert.deepEqual(o.problems(def, known()).map((p) => `${p.key} ${p.at}`), ["a who", "n who", "n settings", "b due"]);
    assert.deepEqual(o.problems(d(task("b", { due: { field: "gone" } })), { ...known([]), hasForm: false }), [], "no form chosen: nothing to compare with");
  });
});

describe("a pasted list", () => {
  const k = {
    form: [START],
    teams: [{ id: 7, name: "IT Support", member_ids: [5] }, { id: 8, name: "HR", member_ids: [6] }],
    people: [{ id: 5, name: "Ivy Chen", username: "ivy" }, { id: 6, name: "Mona Reyes", username: "mona" }, { id: 9, name: "Sam Ito", username: "sam" }, { id: 10, name: "Sam Ito", username: "sam2" }],
  };
  test("when", () => {
    const f = [START];
    const at = (offset_days: number) => ({ field: "start", offset_days });
    for (const [s, want] of [
      ["7 days before", at(-7)], ["-3", at(-3)], ["−3d", at(-3)], ["a week before the start date", at(-7)], ["+30", at(30)], ["2 weeks after", at(14)],
      ["same day", { field: "start" }], ["On the day", { field: "start" }], ["within 2 days", { after_hours: 48 }], ["24 hours", { after_hours: 24 }],
      ["Jan 4", null], ["3 monitors", null], ["", null], ["400 days before", null],
    ] as const) assert.deepEqual(parseWhen(s, f), want, s);
    assert.equal(parseWhen("7 days before", []), null, "no date to count from");
  });
  test("who", () => {
    assert.deepEqual(parseWho("it support", k), { kind: "team", team_id: 7 });
    assert.deepEqual(parseWho("@Ivy Chen", k), { kind: "user", user_id: 5, team_id: 7 });
    assert.deepEqual(parseWho("Mona Reyes, IT Support", k), { kind: "user", user_id: 6, team_id: 7 });
    assert.deepEqual(parseWho("their manager", k), { kind: "manager" });
    assert.equal(parseWho("Sam Ito", k), null, "two of them: it doesn't guess");
  });
  test("the kind of step a line plainly names", () => {
    assert.deepEqual(["HR approves the start", "Security signs off access", "Wait until Monday", "Tell the requester it is done", "Solve the request", "Order the laptop", "Tell IT about the laptop", "Close the office door"].map(kindOf), ["approval", "approval", "wait", "notify", "finish", "task", "task", "task"]);
  });
  test("from a spreadsheet: names, who, when, and the rest as notes", () => {
    const p = parseList("Task\tWho\tDue\tNotes\r\nHR approves the start\tHR\t\t\r\nOrder the laptop\tIvy Chen\t7 days before\tThe 14 inch one\r\nWait until the day before\t\t\t\r\nSolve the request\t\t\t", k);
    assert.equal(p.steps, 4);
    const r = insertList(d(), { stage: "" }, p, k);
    const def = good(r);
    assert.equal(shape(def), "a1 t1 w1 f1");
    assert.deepEqual(def.steps[1], { key: "t1", kind: "task", title: "Order the laptop", team_id: 7, where: "line", assign: { kind: "user", user_id: 5 }, due: { field: "start", offset_days: -7 }, description: "The 14 inch one" });
    assert.deepEqual((def.steps[2] as { until: unknown }).until, { field: "start", offset_days: -1 });
  });
  test("from a note: headings are stages, + starts together, bullets go", () => {
    const text = "Before they start:\n1. Contract\n- Laptop\n+ Accounts\n+ Badge\n\nThe first day:\n☐ Welcome\n[ ] Tour";
    const made = insertList(d(), { stage: "" }, parseList(text, k), k);
    // No team in the list: each line asks for one.
    assert.ok(made.ok && o.problems(made.def, known()).length === 6);
    const def = good(o.changeLines(made.ok ? made.def : d(), made.ok ? made.keys : [], (s) => o.setWho(s, { kind: "team", team_id: 7 })));
    assert.equal(shape(def), "stage1: t1 (t2 t3 t4) | stage2: t5 t6");
    assert.deepEqual(def.stages?.map((s) => s.title), ["Before they start", "The first day"]);
    assert.deepEqual(parseList("Before\n  - a\n  - b\nAfter\n  - c", k).stages.map((s) => [s.title, s.lines.length]), [["Before", 2], ["After", 1]], "a line over indented ones is a heading");
    assert.deepEqual(parseList("| Step | Who |\n| --- | --- |\n| Laptop | IT Support |", k).stages[0].lines, [{ title: "Laptop", kind: "task", who: { kind: "team", team_id: 7 } }]);
  });
  test("into a workflow that has steps: where it was pasted, and one Finish", () => {
    const def = good(insertList(staged(), { after: "x" }, parseList("One\nTwo\nSolve the request", k), k));
    assert.equal(shape(def), "one: ok (a b c) | two: x t1 t2 end");
    const r = insertList(staged(), { after: "ok" }, parseList("Extra:\nOne", k), k);
    assert.equal(shape(good(r)), "one: ok (a b c) | stage1: t1 | two: x end");
    assert.match(why(insertList(d(), { stage: "" }, parseList(Array.from({ length: 31 }, (_, i) => `Step ${i}`).join("\n"), k), k)), /up to 30 steps/);
  });
});

describe("what a line says", () => {
  const teams = [{ id: 7, name: "IT Support", member_ids: [1] }, { id: 8, name: "Finance", member_ids: [2], manual: true }];
  const people = [{ id: 1, name: "Ivy Chen", username: "ivy" }, { id: 2, name: "Greta Lind", username: "greta" }, { id: 3, name: "Isa Holm", username: "isa" }];
  const n = { teams, people };
  const title = (k: string) => (k === "a" ? "Order the laptop" : undefined);

  test("who", () => {
    const say = (s: unknown) => whoText(s as o.LineStep, n, title);
    assert.equal(say(task("x")), "IT Support");
    assert.equal(say(task("x", { team_id: 0 })), "", "nobody yet: the button asks");
    assert.equal(say(task("x", { assign: { kind: "user", user_id: 1 } })), "Ivy Chen, IT Support");
    assert.equal(say(task("x", { assign: { kind: "step", step_key: "a" } })), "Same as Order the laptop");
    assert.equal(say(task("x", { assign: { kind: "user", user_id: 99 } })), "No longer active, IT Support");
    assert.equal(say(ok), "Their manager");
  });

  test("when, short with one date on the form and named with two", () => {
    const two = [START, { key: "end", label: "Last day", type: "date" as const }];
    const due = (offset_days: number, more = {}) => task("x", { due: { field: "start", offset_days }, ...more }) as o.LineStep;
    assert.deepEqual([due(-7), due(0), due(1), due(-3, { count: "business" })].map((s) => whenText(s, [START])), ["7 days before", "That day", "1 day after", "3 business days before"]);
    assert.deepEqual([due(-7), due(0)].map((s) => whenText(s, two)), ["7 days before start date", "On the start date"]);
    assert.equal(whenText(task("x", { due: { after_hours: 48 } }) as o.LineStep, []), "2 days after it starts");
    assert.equal(whenText({ key: "w", kind: "wait", title: "w", until: { after_hours: 24 } }, []), "1 day");
    assert.equal(whenText({ ...ok, remind_after_hours: 8, count: "business" } as o.LineStep, []), "Reminder: 1 business day");
  });

  test("a step nobody would get", () => {
    assert.equal(o.nobodyGets(task("x", { team_id: 8 }), teams), true);
    assert.equal(o.nobodyGets(task("x", { team_id: 8, assign: { kind: "user", user_id: 2 } }), teams), false, "a person is named");
    assert.equal(o.nobodyGets(task("x"), teams), false, "the team takes turns");
  });

  test("the list: each person with their team, typed names first", () => {
    const def = d(task("a"), task("b"), end);
    const all = whoChoices("task", n, def, "b");
    assert.ok(all.some((c) => c.label === "Same as a"), "an earlier step's person");
    assert.ok(!whoChoices("task", n, def, "a").some((c) => c.label.startsWith("Same as")), "none before the first");
    assert.deepEqual(filterWho(all, "i", 7).slice(0, 3).map((c) => c.label), ["Ivy Chen", "IT Support", "Isa Holm"], "the step's own team's person first");
    assert.equal(filterWho(all, "greta", 7)[0].hint, "Finance");
    assert.equal(filterWho(all, "finance", 7)[0].label, "Finance", "a team by its name before its people");
    assert.equal(filterWho(all, "", 7)[0].label, "Ivy Chen", "nothing typed: the step's own people first");
    assert.deepEqual(whoChoices("approval", n, def, null)[0].who, { kind: "manager" });
    assert.ok(!whoChoices("notify", n, def, null).some((c) => c.who.kind === "manager" || c.who.kind === "request_owner"));
  });
});

describe("undo and redo", () => {
  const run = (...actions: HistoryAction[]) => actions.reduce<History>(history, { ...EMPTY_HISTORY, def: d(task("a")) });
  const to = (title: string, at: number, tag?: string): HistoryAction => ({ type: "change", next: (now) => o.changeLines(now, ["a"], (s) => ({ ...s, title })), at, tag });
  const title = (s: History) => (s.def!.steps[0] as { title: string }).title;

  test("a word typed is one step back; a pause or another place starts the next", () => {
    const s = run(to("O", 0, "a:title"), to("Or", 300, "a:title"), to("Ord", 600, "a:title"), to("Order", 9000, "a:title"));
    assert.equal(title(s), "Order");
    assert.equal(title(history(s, { type: "undo" })), "Ord");
    assert.equal(title(history(history(s, { type: "undo" }), { type: "undo" })), "a");
    assert.equal(run(to("x", 0), to("y", 1)).past.length, 2, "without a tag each change is its own");
  });

  test("redo until something else changes", () => {
    const back = history(run(to("x", 0)), { type: "undo" });
    assert.equal(title(history(back, { type: "redo" })), "x");
    assert.equal(history(back, to("z", 5)).future.length, 0);
    assert.equal(history(back, { type: "undo" }), back, "nothing before the first");
  });
});
