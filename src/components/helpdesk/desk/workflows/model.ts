// The workflow builder's words: what each kind of step is called, the
// one-line summary a card of the picture shows, what starts a workflow, and
// how days are counted. Changing a workflow is ./outline's. No React here,
// so the rules can be read (and tested) on their own.

import type {
  HdCountDef,
  HdFormField,
  HdWorkflowDefinition,
  HdWorkflowStep,
} from "@/lib/helpdesk/types";
import { countedHoursLabel, countedOffsetLabel, countMode } from "@/lib/helpdesk/business-waits-shared";

export const KIND_LABEL: Record<HdWorkflowStep["kind"], string> = {
  approval: "Approval",
  task: "Task",
  parallel: "At the same time",
  wait: "Wait",
  notify: "Notify",
  finish: "Finish",
};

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
