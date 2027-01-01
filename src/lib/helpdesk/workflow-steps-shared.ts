// Helpdesk 1.40.0: what a workflow's steps are called, wherever they show.
//
//   who      who does a task: the team's usual way (nothing stored), a named
//            person, the request's owner, or the person who did an earlier
//            step. All but the first fall back to the team's usual way when
//            that person can't take the team's tickets (lib/helpdesk/engine).
//   place    "Step 4 of 16": every approval, task, wait, message and finish
//            counts once, in the order they are written; a group ("At the
//            same time") is not a step of its own, its tasks are.
//
// Pure: safe in client components.

import type { HdTaskAssign, HdTaskStepDefB, HdWorkflowStepB } from "./types";

export const HD_TASK_ASSIGN_KINDS = ["team", "user", "request_owner", "step"] as const;

export const HD_TASK_ASSIGN_LABEL: Record<(typeof HD_TASK_ASSIGN_KINDS)[number], string> = {
  team: "The team's usual way",
  user: "A named person",
  request_owner: "The request's owner",
  step: "Same person as an earlier step",
};

type StepShape = { key?: string; kind?: string; n?: number; steps?: { key?: string; n?: number }[] };

export interface StepPlace {
  n: number;
  of: number;
}

/**
 * Each step's place by its key. Takes a whole definition's steps, or the same with only keys and kinds. 1.41.0: a step
 * added to one run brought its own number (the next free one), so adding it renumbers nothing.
 */
export function stepPlaces(steps: readonly StepShape[] | null | undefined): Map<string, StepPlace> {
  const flat: { key?: string; n?: number }[] = [];
  for (const s of Array.isArray(steps) ? steps : []) {
    if (s.kind === "parallel") flat.push(...(Array.isArray(s.steps) ? s.steps : []));
    else flat.push(s);
  }
  let next = 0;
  return new Map(flat.map((s) => [String(s?.key ?? ""), { n: s?.n ?? ++next, of: flat.length }]));
}

/** "Step 4 of 16 of #1003". */
export function stepPlaceLabel(p: { n: number; of: number; parent: number }): string {
  return `Step ${p.n} of ${p.of} of #${p.parent}`;
}

/** The tasks written before `key` and not in its own group: who "an earlier step" can be. */
export function earlierTasks(steps: readonly HdWorkflowStepB[], key: string): HdTaskStepDefB[] {
  const out: HdTaskStepDefB[] = [];
  for (const s of steps) {
    if (s.key === key) break;
    if (s.kind === "parallel") {
      if (s.steps.some((t) => t.key === key)) break;
      out.push(...s.steps);
    } else if (s.kind === "task") out.push(s);
  }
  return out;
}

/** Who does it, in words; "" for the team's usual way. */
export function assignText(a: HdTaskAssign | undefined, names: { user: (id: number) => string | undefined; step: (key: string) => string | undefined }): string {
  if (!a) return "";
  if (a.kind === "user") return names.user(a.user_id) ?? "a person who is no longer an active account";
  if (a.kind === "request_owner") return "the request's owner";
  return `whoever did “${names.step(a.step_key) ?? a.step_key}”`;
}

interface OpenStep {
  kind: string;
  state: string;
  title: string;
}

/** What is left of a run when its request is solved: the steps not done, and how many of them are tasks a team has now. */
export function openSteps(steps: readonly (OpenStep & { children?: readonly OpenStep[] })[]): { open: number; underWay: number; titles: string[] } {
  const left = steps
    .flatMap((s): readonly OpenStep[] => (s.children?.length ? s.children : [s]))
    .filter((x) => x.kind !== "finish" && (x.state === "pending" || x.state === "active" || x.state === "failed"));
  return { open: left.length, underWay: left.filter((x) => x.state === "active" && x.kind === "task").length, titles: left.map((x) => x.title) };
}
