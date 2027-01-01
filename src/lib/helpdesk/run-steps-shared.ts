// Helpdesk 1.41.0: the steps of a request, as the desk's screens read them.
// A step is a line in the request, or has a ticket of its own; both look the
// same here. Pure: safe in client components. The reads and the changes are
// lib/helpdesk/run-steps (server).

import type { HdTicketChecklist } from "./checklists-shared";
import type { HdRunStepState, HdStageDef, HdTaskOutputDef, HdWorkflowRunState } from "./types";

export type HdStepWhere = "line" | "ticket";

/** One open step: started, and not done. */
export interface HdOpenStep {
  /** hd_workflow_steps.id: what /api/helpdesk/steps/[id]/… takes. */
  id: number;
  key: string;
  /** Its place in the request, and its number ("1003-4"). */
  n: number;
  ref: string;
  title: string;
  where: HdStepWhere;
  /** The step's own ticket; null for a line. */
  ticket_number: number | null;
  team_id: number | null;
  team_name: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  due_at: string | null;
  /** Past its due day (or hour, when it is due at one). */
  late: boolean;
  /** 'failed': its team said it can't be done, and the request waits for a decision. */
  state: Extract<HdRunStepState, "active" | "failed">;
  /** Its checklist items, all lists together; null when it has none. */
  checklist: { done: number; of: number } | null;
  /** The viewer may finish it. Everything listed is theirs to see. */
  can_finish: boolean;
}

/** How far a request is, with the open steps this viewer may see. */
export interface HdRequestSteps {
  request_id: number;
  request_number: number;
  run_id: number;
  state: HdWorkflowRunState;
  /** Every step counts once: done or skipped, of all. */
  done: number;
  of: number;
  /** The first stage with something left; null without stages, or when all is done. */
  stage: { key: string; title: string; done: number; of: number } | null;
  /** Every step open now, the viewer's or not. */
  open: number;
  steps: HdOpenStep[];
}

/** One step of the Steps tab: every one of the run, in order. */
export interface HdStepLine {
  /** null: not started (name it by its key). */
  id: number | null;
  key: string;
  n: number;
  ref: string;
  kind: "approval" | "task" | "wait" | "notify" | "finish";
  title: string;
  stage: string | null;
  /** Steps with the same group start together. */
  group: string | null;
  group_title: string;
  state: HdRunStepState;
  where: HdStepWhere | null;
  ticket_number: number | null;
  /** May the viewer open that ticket? */
  can_open: boolean;
  team_id: number | null;
  team_name: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  /** In words when it isn't a person yet: "The request's owner", "Whoever did …". */
  who: string;
  due_at: string | null;
  /** The due day as people read it, "Jan 13". */
  due: string;
  late: boolean;
  /** Started after the day it was due. */
  late_start: boolean;
  /** The day it was done ("Jan 11"), and by whom. */
  done: string;
  done_by: string;
  /** The step's instructions (Markdown). */
  description: string;
  /** What its team wrote when it finished, and what it handed over. */
  note: string;
  handoff: { key: string; label: string; value: string }[];
  outputs: HdTaskOutputDef[];
  on_cant_do: "stop" | "continue";
  /** Why it was skipped, or why the named person doesn't have it. */
  reason: string;
  /** Who approves it, or what it waits for. */
  detail: string;
  checklists: HdTicketChecklist[];
  /** Nobody in the team could take it yet. */
  queued: boolean;
  /** Changed for this request only. */
  planned: boolean;
  added: boolean;
  /** Skipped before its turn came: the skip can still be taken back. */
  ahead: boolean;
  /** Its turn has come or passed: the request can be sent back to it, when it is done. */
  can_send_back: boolean;
  can_skip: boolean;
  can_finish: boolean;
  can_assign: boolean;
}

/** GET /api/helpdesk/tickets/[number]/steps: the Steps tab. */
export interface HdStepsView {
  run_id: number;
  state: HdWorkflowRunState;
  workflow_title: string;
  request: { number: number; subject: string };
  /** The step whose ticket this was opened from ("You are here"). */
  here: string | null;
  done: number;
  of: number;
  next: string | null;
  stages: { key: string; title: string; done: number; of: number }[];
  steps: HdStepLine[];
  blocked: { key: string; title: string; note: string } | null;
  /** The viewer works the request, and its workflow is still going: skip, add, send back, and decide ahead. */
  can_change: boolean;
  /** The viewer works the request (and may open it). */
  works_request: boolean;
}

/** What a change to a started step may hold. */
export interface HdStepPatch {
  team_id?: number;
  /** null: nobody, back to the team. */
  assignee_id?: number | null;
  /** "YYYY-MM-DD"; null: no due date. */
  due?: string | null;
}

export const STEP_LIMITS = { title: 200, note: 2_000, description: 4_000, perRun: 60 } as const;

// --- Stages ---------------------------------------------------------------------------------

type StepKeys = readonly { key: string; kind: string; stage?: string | null; steps?: readonly { key: string }[] }[];

/** A step of a group that was skipped as a whole. */
export const groupSkipped = (steps: StepKeys, key: string, finished: ReadonlySet<string>) => steps.some((s) => s.kind === "parallel" && finished.has(s.key) && s.steps?.some((t) => t.key === key));

/** The keys of a list of steps, a group as its members. */
export const memberKeys = (steps: StepKeys) => steps.flatMap((s) => (s.kind === "parallel" ? (s.steps ?? []).map((t) => t.key) : [s.key]));

/** How many of each stage's steps are finished, in the stages' order. */
export function stageCounts(stages: readonly HdStageDef[] | null | undefined, steps: StepKeys, finished: ReadonlySet<string>): { key: string; title: string; done: number; of: number }[] {
  return (stages ?? []).map((g) => {
    const keys = memberKeys(steps.filter((s) => s.stage === g.key));
    return { key: g.key, title: g.title, done: keys.filter((k) => finished.has(k) || groupSkipped(steps, k, finished)).length, of: keys.length };
  });
}

/** Whether the person who asked sees each step. Not said: yes, as it was before stages; with stages, no. */
export const showsSteps = (def: { show_steps?: boolean; stages?: readonly unknown[] }) => def.show_steps ?? !def.stages?.length;

/** The workflow's lines a person who doesn't see the steps still reads: how it was decided and how it ended, never a step's name on its own. */
export const ASKER_LINE = /^(The request was closed|Access granted:|Solved by the workflow|The .+ workflow (has finished|goes on))|^[^:\n]+ declined: /;
