// The workflow builder's model: pure helpers over HdWorkflowDefinition
// (add, move, remove, group, ungroup, edit by key) and the one-line
// summaries the step cards show. No React here, so the rules can be read
// (and tested) on their own.

import type {
  HdCountDef,
  HdFormField,
  HdTaskStepDef,
  HdWorkflowDefinition,
  HdWorkflowStep,
} from "@/lib/helpdesk/types";
import { countedHoursLabel, countedOffsetLabel, countMode } from "@/lib/helpdesk/business-waits-shared";

export type AddKind = "approval" | "task" | "parallel" | "wait" | "notify" | "finish";

export const KIND_LABEL: Record<HdWorkflowStep["kind"], string> = {
  approval: "Approval",
  task: "Task",
  parallel: "At the same time",
  wait: "Wait",
  notify: "Notify",
  finish: "Finish",
};

export const ADD_OPTIONS: { kind: AddKind; label: string; hint: string }[] = [
  { kind: "approval", label: "Approval", hint: "A team, the requester's manager or a named person decides" },
  { kind: "task", label: "Task", hint: "A team does something; it gets its own ticket" },
  { kind: "parallel", label: "Tasks at the same time", hint: "Several teams work at once; moves on when all are done" },
  { kind: "wait", label: "Wait", hint: "Until a date in the form, or for a while" },
  { kind: "notify", label: "Notify", hint: "Email and bell to the requester, a person or a team" },
  { kind: "finish", label: "Finish", hint: "Solve the request, and ask how it went" },
];

/** A key no step in the definition uses yet ("s7", "t3"). */
export function freshKey(def: HdWorkflowDefinition, prefix: string): string {
  const used = new Set<string>();
  for (const s of def.steps) {
    used.add(s.key);
    if (s.kind === "parallel") s.steps.forEach((c) => used.add(c.key));
  }
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

/** The team of the last task before `index` (1.40.0): a new task takes it, or asks for one. Never just the first team on the list. */
export function teamBefore(def: HdWorkflowDefinition, index: number): number | null {
  for (let i = Math.min(index, def.steps.length) - 1; i >= 0; i--) {
    const s = def.steps[i];
    const t = s.kind === "task" ? s : s.kind === "parallel" ? s.steps[s.steps.length - 1] : null;
    if (t?.team_id) return t.team_id;
  }
  return null;
}

/** Put a removed step back (1.40.0, the notice's Undo): all as before when nothing changed since, else the step alone, where it was. */
export function putBack(now: HdWorkflowDefinition, before: HdWorkflowDefinition, after: HdWorkflowDefinition, key: string): HdWorkflowDefinition {
  if (now === after) return before;
  const was = findStep(before, key);
  if (!was || findStep(now, key)) return now;
  const group = was.parent ? now.steps.find((s) => s.key === was.parent) : null;
  if (group?.kind === "parallel") {
    const steps = group.steps.slice();
    steps.splice(was.index, 0, was.step as HdTaskStepDef);
    return updateStep(now, group.key, { ...group, steps });
  }
  const at = was.parent ? before.steps.findIndex((s) => s.key === was.parent) + 1 : was.index;
  return insertAt(now, Math.min(at, now.steps.length), was.step);
}

export function newStep(def: HdWorkflowDefinition, kind: AddKind, teamId: number | null): HdWorkflowStep {
  const task = (key: string): HdTaskStepDef => ({ key, kind: "task", title: "New task", team_id: teamId ?? 0 });
  switch (kind) {
    case "approval":
      return { key: freshKey(def, "a"), kind: "approval", title: "Manager approves", approver: { kind: "manager" }, on_decline: "close", remind_after_hours: 8 };
    case "task":
      return task(freshKey(def, "t"));
    case "parallel": {
      const k1 = freshKey(def, "t");
      const tmp: HdWorkflowDefinition = { ...def, steps: [...def.steps, task(k1)] };
      return { key: freshKey(def, "g"), kind: "parallel", steps: [task(k1), task(freshKey(tmp, "t"))] };
    }
    case "wait":
      return { key: freshKey(def, "w"), kind: "wait", title: "Wait a day", until: { after_hours: 24 } };
    case "notify":
      return { key: freshKey(def, "n"), kind: "notify", title: "Tell the requester", to: "requester", message: "Hi {{requester.first_name}}, your request #{{ticket.number}} has moved on." };
    case "finish":
      return { key: freshKey(def, "f"), kind: "finish", title: "Solve the request", csat: true };
  }
}

export function insertAt(def: HdWorkflowDefinition, index: number, step: HdWorkflowStep): HdWorkflowDefinition {
  const steps = def.steps.slice();
  steps.splice(index, 0, step);
  return { ...def, steps };
}

/** Find a step (top level or inside a group). */
export function findStep(def: HdWorkflowDefinition, key: string): { step: HdWorkflowStep; index: number; parent: string | null } | null {
  for (let i = 0; i < def.steps.length; i++) {
    const s = def.steps[i];
    if (s.key === key) return { step: s, index: i, parent: null };
    if (s.kind === "parallel") {
      const j = s.steps.findIndex((c) => c.key === key);
      if (j >= 0) return { step: s.steps[j], index: j, parent: s.key };
    }
  }
  return null;
}

export function updateStep(def: HdWorkflowDefinition, key: string, next: HdWorkflowStep): HdWorkflowDefinition {
  return {
    ...def,
    steps: def.steps.map((s) => {
      if (s.key === key) return next;
      if (s.kind === "parallel" && s.steps.some((c) => c.key === key)) {
        return { ...s, steps: s.steps.map((c) => (c.key === key ? (next as HdTaskStepDef) : c)) };
      }
      return s;
    }),
  };
}

export function removeStep(def: HdWorkflowDefinition, key: string): HdWorkflowDefinition {
  const steps: HdWorkflowStep[] = [];
  for (const s of def.steps) {
    if (s.key === key) continue;
    if (s.kind === "parallel" && s.steps.some((c) => c.key === key)) {
      const rest = s.steps.filter((c) => c.key !== key);
      // A group of one is just a task.
      if (rest.length === 1) steps.push(rest[0]);
      else if (rest.length > 1) steps.push({ ...s, steps: rest });
      continue;
    }
    steps.push(s);
  }
  return { ...def, steps };
}

/** Move a step up (-1) or down (+1) among its siblings. */
export function moveStep(def: HdWorkflowDefinition, key: string, dir: -1 | 1): HdWorkflowDefinition {
  const at = findStep(def, key);
  if (!at) return def;
  const swap = <T,>(arr: T[], i: number) => {
    const j = i + dir;
    if (j < 0 || j >= arr.length) return arr;
    const out = arr.slice();
    [out[i], out[j]] = [out[j], out[i]];
    return out;
  };
  if (at.parent === null) return { ...def, steps: swap(def.steps, at.index) };
  return {
    ...def,
    steps: def.steps.map((s) => (s.key === at.parent && s.kind === "parallel" ? { ...s, steps: swap(s.steps, at.index) } : s)),
  };
}

export function canMove(def: HdWorkflowDefinition, key: string, dir: -1 | 1): boolean {
  const at = findStep(def, key);
  if (!at) return false;
  const len = at.parent === null ? def.steps.length : (findStep(def, at.parent)?.step as { steps: unknown[] }).steps.length;
  return at.index + dir >= 0 && at.index + dir < len;
}

/** Add a new task to a parallel group. */
export function addToGroup(def: HdWorkflowDefinition, groupKey: string, teamId: number | null): { def: HdWorkflowDefinition; key: string } {
  const key = freshKey(def, "t");
  return {
    key,
    def: {
      ...def,
      steps: def.steps.map((s) =>
        s.key === groupKey && s.kind === "parallel" ? { ...s, steps: [...s.steps, { key, kind: "task" as const, title: "New task", team_id: teamId ?? 0 }] } : s
      ),
    },
  };
}

/** Take a task out of its group, placing it after the group. */
export function ungroupTask(def: HdWorkflowDefinition, key: string): HdWorkflowDefinition {
  const at = findStep(def, key);
  if (!at || at.parent === null) return def;
  const gi = def.steps.findIndex((s) => s.key === at.parent);
  // removeStep keeps the group (or, left with one task, that task) at gi.
  const removed = removeStep(def, key);
  const steps = removed.steps.slice();
  steps.splice(gi + 1, 0, at.step);
  return { ...removed, steps };
}

/**
 * The request types that start this workflow now (1.40.0): those that name it, and the one its published trigger names
 * when that type has no workflow of its own (lib/helpdesk/engine workflowForRequestType).
 */
export function startedBy(
  wf: { id: number; published: number | boolean; definition: HdWorkflowDefinition; request_types: { id: number; title: string }[] },
  types: { id: number; title: string; workflow_id?: number | null }[]
): { id: number; title: string }[] {
  const out = wf.request_types.slice();
  const t = wf.published ? types.find((x) => x.id === wf.definition.trigger.request_type_id) : undefined;
  if (t && !t.workflow_id && !out.some((x) => x.id === t.id)) out.push({ id: t.id, title: t.title });
  return out;
}

export function countSteps(def: HdWorkflowDefinition): number {
  return def.steps.reduce((n, s) => n + (s.kind === "parallel" ? s.steps.length : 1), 0);
}

export function dateFields(form: HdFormField[]): HdFormField[] {
  return form.filter((f) => f.type === "date");
}

/** Hours in "1 day" as the step counts: a working day of eight, or the clock's twenty-four. */
export const dayHours = (mode: "calendar" | "business") => (mode === "business" ? 8 : 24);

/** The same number of days under the other way of counting (1.40.0): "3 days" stays 3, not 72 business hours. */
export function recountHours(hours: number, from: "calendar" | "business", to: "calendar" | "business"): number {
  return from !== to && hours % dayHours(from) === 0 ? (hours / dayHours(from)) * dayHours(to) : hours;
}

function fieldLabel(form: HdFormField[], key: string): string {
  return form.find((f) => f.key === key)?.label?.toLowerCase() || key.replace(/_/g, " ");
}

/**
 * The card's sub-line ("Any member of HR · reminder after 1 business day").
 * Delays and offsets say how they count (1.19.1): "1 business day" only
 * when the step counts business time, "8 hours" when it counts the clock.
 * `opts.rtTeamId` (the request type's team) names whose calendar a wait
 * counts when it names none.
 */
export function stepSummary(
  s: HdWorkflowStep,
  names: { team: (id: number) => string; user: (id: number) => string },
  form: HdFormField[],
  opts: { rtTeamId?: number | null } = {}
): string {
  const mode = countMode(s as HdCountDef);
  switch (s.kind) {
    case "approval": {
      const a = s.approver as { kind: string; team_id?: number; user_id?: number };
      const who =
        a.kind === "team" ? `Any member of ${names.team(a.team_id ?? 0)}` : a.kind === "manager" ? "The requester's manager" : a.kind === "user" ? names.user(a.user_id ?? 0) : "The space's owner";
      const remind = s.remind_after_hours ? ` · reminder after ${countedHoursLabel(s.remind_after_hours, mode)}` : "";
      return `${who}${remind}`;
    }
    case "task": {
      if (!s.due) return "No due date";
      if ("after_hours" in s.due) return `Due ${countedHoursLabel(s.due.after_hours, mode)} after it starts`;
      const off = s.due.offset_days ?? 0;
      const f = fieldLabel(form, s.due.field);
      return off === 0 ? `Due on the ${f}` : `Due ${countedOffsetLabel(off, mode)} the ${f}`;
    }
    case "parallel":
      return `${s.steps.length} tasks; moves on when all are done`;
    case "wait": {
      const off = "field" in s.until ? s.until.offset_days ?? 0 : 0;
      const until =
        "field" in s.until
          ? `Until ${off ? `${countedOffsetLabel(off, mode)} ` : ""}the ${fieldLabel(form, s.until.field)}`
          : `For ${countedHoursLabel(s.until.after_hours, mode)}`;
      if (mode !== "business") return `${until}, then move on`;
      const team = s.count_team_id ?? opts.rtTeamId ?? null;
      return `${until} · counts ${team ? `${names.team(team)}'s` : "the default calendar's"} office hours and holidays`;
    }
    case "notify": {
      const to = s.to === "requester" ? "The requester" : "user_id" in s.to ? names.user(s.to.user_id) : names.team(s.to.team_id);
      return `${to} · email and bell`;
    }
    case "finish":
      return s.csat ? "Ask the requester how it went" : "Solve without a survey";
  }
}
