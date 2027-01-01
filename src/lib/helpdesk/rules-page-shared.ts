// Desk settings → Rules (1.44.0): what its API answers. Browser-safe.

import type { AutomationWords } from "./automations";
import type { DisagreeField } from "./rule-disagree";
import type { HdAutomationEvent } from "./types";

export const RULES_HREF = "/desk/settings/rules";

/** "a12" an automation, "r3" an assignment rule: its address is RULES_HREF/<key>. */
export type RuleKey = string;
export const ruleHref = (key: RuleKey) => `${RULES_HREF}/${key}`;

export function parseRuleKey(key: string): { kind: "automation" | "assignment"; id: number } | null {
  const m = /^([ar])([1-9]\d{0,8})$/.exec(key);
  return m ? { kind: m[1] === "a" ? "automation" : "assignment", id: Number(m[2]) } : null;
}

export interface RuleRuns {
  /** Times it ran in the last 7 days. */
  week: number;
  last_at: string | null;
  /** The ticket it last ran on, when this person may open it. */
  last_ticket: number | null;
  /** Its number as it is written, for a workflow step's ticket: "1003-4" (lib/helpdesk/ticket-ref). */
  last_ref?: string;
  couldnt_week: number;
  couldnt: { at: string; ticket: number | null; ref?: string; reason: string } | null;
}

export interface RuleDisagreement {
  field: DisagreeField;
  /** "“Payroll to HR” then moves it to HR, so HR stays." */
  text: string;
  /** The other rule, when this person sees it. */
  other: { key: RuleKey; name: string };
}

export interface RuleRow {
  key: RuleKey;
  kind: "automation" | "assignment";
  id: number;
  name: string;
  event: HdAutomationEvent;
  on: boolean;
  /** False for a rule Claude drafted that nobody published yet. */
  published: boolean;
  /** Changes from Claude wait beside it. */
  has_draft: boolean;
  /** Its desk department; null = all of them (an assignment rule always). */
  desk_department_id: number | null;
  words: AutomationWords;
  can_edit: boolean;
  runs: RuleRuns;
  disagree: RuleDisagreement[];
  /** It moves a new ticket even when somebody picked a team for it (lib/helpdesk/rule-checks, movesPickedTeam). */
  moves_picked_team: boolean;
}

export interface RulesAnswer {
  /** In the order they run: the assignment rules on a new ticket, then the automations. */
  rules: RuleRow[];
  /** What this person may do here. */
  may: {
    /** Make and change assignment rules. */
    assignment: boolean;
    /** Make automations (in the departments they manage). */
    automation: boolean;
    /** Only the rules that can touch the teams they lead are listed. */
    teams_only: boolean;
  };
  /** Request types that start a workflow or add a checklist by themselves, which no rule here does. */
  also: { workflows: number; checklists: number };
}

/** One time a rule ran, or matched and couldn't. */
export interface RuleRun {
  at: string;
  acted: boolean;
  reason: string;
  /** What held and what the rule did, in that day's words; null for a run from before 1.44.0. */
  why: { rule: string; when: string; if: string[]; then: string[] } | null;
  ticket: { number: number; step_ref: string; subject: string };
}

export interface RuleRunsAnswer extends RuleRuns {
  rule: { key: RuleKey; name: string };
  runs: RuleRun[];
  /** Runs on tickets this person can't open (never which). */
  hidden: number;
}

/** GET /api/helpdesk/tickets/[number]/why: a run on this ticket. `key` only for someone who may open the rule. */
export interface TicketWhy {
  at: string;
  kind: "automation" | "assignment";
  /** The rule's name that day (what the ticket's line says), and now. */
  rule: string;
  now: string;
  key: RuleKey | null;
  acted: boolean;
  reason: string;
  when: string;
  if: string[];
  then: string[];
}

/** A dry run over recent tickets, or one ticket by its number. Nothing changes. */
export interface RuleTryAnswer {
  checked: number;
  matched: number;
  /** The newest matches, with what the rule would change on each ("IT Support → HR", "High"). Left out while the rule has nothing to do yet. */
  tickets: { number: number; step_ref: string; subject: string; status: string; created_at: string; requester: string; would?: string[] }[];
  /** With `ticket_number`: whether that ticket meets it, and each condition on its own. */
  one?: { number: number; step_ref: string; subject: string; matches: boolean; conditions: { text: string; holds: boolean }[]; would: string[] };
  disagree: RuleDisagreement[];
}
