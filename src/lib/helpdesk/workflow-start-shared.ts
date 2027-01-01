// Helpdesk 1.20.21: Start a workflow from the desk, the parts the desk's
// dialog and the server share (lib/helpdesk/workflow-start holds the rules
// and the writes). No server imports here.
//
// Two outcomes, decided on the server under the ticket's row lock and shown
// in the dialog before the agent submits:
//   this   the ticket has no request type and no workflow run: it becomes a
//          request of the chosen type (its answers set) and the run lives on
//          it, so its progress shows in the side panel's Workflow card
//   new    it has a request type or a run already: a new request of the
//          chosen type is opened for the same requester, linked to this
//          ticket by an internal note on each, and the run lives there
// A ticket whose type an earlier desk start set but whose run never started
// is `this` again, so the start can be retried on it.
// The dialog sends the outcome it showed (`expect`); if the ticket changed
// meanwhile the server answers 409 (code workflow_mode_changed) and nothing
// is written, so the agent never gets the other outcome unannounced.

import type { HdFormAnswers, HdFormField } from "./types";
import { ticketRef } from "./ticket-ref";

export type HdStartMode = "this" | "new";

/** A request type the dialog (or New ticket) offers, with what starts. */
export interface HdStartableType {
  id: number;
  slug: string;
  title: string;
  description: string;
  icon: string;
  team_id: number | null;
  team_name: string | null;
  form: HdFormField[];
  /** Answers prefilled from the requester's directory entry (fields with default_from). */
  defaults: HdFormAnswers;
  /** The published workflow it starts (null: none; New ticket lists such types too). */
  workflow: { id: number; title: string; version: number; steps: number } | null;
  /** 1.41.0: offered because the agent is listed to start it (or a desk Admin): for any requester, into any team. */
  by_list?: boolean;
}

/** GET /api/helpdesk/tickets/[number]/start-workflow. */
export interface HdStartWorkflowOptions {
  /** May a workflow be started from this ticket at all (open, not a task, not merged)? */
  eligible: boolean;
  /** Why not, as a sentence; null when eligible. */
  reason: string | null;
  mode: HdStartMode;
  ticket: { number: number; step_ref: string; subject: string; request_type_title: string | null; in_workflow: boolean };
  /** `portal`: a customer-portal contact (offered the portal's types only; their request is a portal ticket). */
  requester: { id: number | null; name: string; portal: boolean };
  types: HdStartableType[];
}

/** POST /api/helpdesk/tickets/[number]/start-workflow → 200. */
export interface HdStartWorkflowResult {
  mode: HdStartMode;
  /** The run started (false: the type was set or the request opened, but its workflow had gone meanwhile). */
  started: boolean;
  /** The same key was sent before: this is the first try's outcome, and nothing was done again. */
  duplicate: boolean;
  /** The ticket the run lives on: this ticket, or the new request. */
  request: { number: number; subject: string };
  /** 1.41.0: where the agent reads it (HdDeskStartResult href). */
  href?: string | null;
  run_id: number | null;
  workflow: { title: string; version: number } | null;
}

/** Machine-readable refusals beside `error`. */
export const WORKFLOW_START_CODES = {
  modeChanged: "workflow_mode_changed",
  notEligible: "workflow_not_startable",
  typeUnavailable: "request_type_unavailable",
} as const;

export const START_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

/** The body's client_start_id: the cleaned key, or "bad" when absent or malformed (it is required). */
export function cleanStartId(v: unknown): string | "bad" {
  return typeof v === "string" && START_ID_RE.test(v) ? v : "bad";
}

/** What the dialog says will happen, before the agent submits. */
export function startModeSentence(mode: HdStartMode, t: { number: number; step_ref: string; request_type_title: string | null; in_workflow: boolean }, requester: string): string {
  if (mode === "this") return `The workflow runs on this ticket, ${ticketRef(t)}, which becomes ${requester}'s request. Its progress shows in the side panel.`;
  const why = t.request_type_title ? `${ticketRef(t)} is already a ${t.request_type_title} request` : `${ticketRef(t)} already has a workflow`;
  return `${why}, so a new request is opened for ${requester} and the workflow runs there. Each ticket gets an internal note linking to the other.`;
}

/** The primary button's label, which follows the outcome (STYLEGUIDE §Overlays, choice dialog). */
export function startButtonLabel(mode: HdStartMode): string {
  return mode === "this" ? "Start on this ticket" : "Open a request and start";
}

/** 1.20.22: the words added when the start came from a Claude in the desk suggestion card. */
export const SUGGESTED_BY_CLAUDE = "suggested by Claude";

/**
 * "Workflow started by Sam Lee: New starter (version 3)." The words the timeline note and the audit share.
 * 1.20.22: "… (version 3) · suggested by Claude" when the agent started it from Claude's suggestion card.
 */
export function startedLine(agent: string, workflowTitle: string, version: number, opts: { suggested?: boolean } = {}): string {
  return `Workflow started by ${agent}: ${workflowTitle} (version ${version})${opts.suggested ? ` · ${SUGGESTED_BY_CLAUDE}` : ""}`;
}

// --- 1.41.0: with no ticket first ------------------------------------------------------------

/** Who may start a workflow from the desk (lib/helpdesk/workflow-starters): the desk's list, its own, or desk Admins only. */
export type HdStartBy = "desk" | "groups" | "admins";
export const HD_START_BY: readonly HdStartBy[] = ["desk", "groups", "admins"];
export const HD_START_BY_LABEL: Record<HdStartBy, string> = { desk: "Same as the desk", groups: "These groups", admins: "Desk Admins only" };

/** One thing Start a workflow offers: a workflow, with the request type it runs as when it has one. */
export interface HdDeskStartable {
  /** "12" or "12:5" (workflow, request type): a workflow several request types start is offered once for each. */
  key: string;
  workflow_id: number;
  request_type_id: number | null;
  title: string;
  description: string;
  icon: string;
  /** Its desk department's name, for the groups of the list. */
  department: string;
  steps: number;
  version: number;
  form: HdFormField[];
  /** From the requester's directory entry. */
  defaults: HdFormAnswers;
  /** The team the request lands with; null: none yet. */
  team_name: string | null;
}

/** GET /api/helpdesk/workflow-starts. */
export interface HdDeskStartOptions {
  workflows: HdDeskStartable[];
  requester: { id: number; name: string };
  /** The last requests this person started a workflow on from the desk, newest first. */
  recent: { number: number; subject: string; workflow: string; state: string; href: string }[];
  /** Has an admin listed the groups that can start workflows? */
  list_set: boolean;
  /** May this person choose them? */
  can_choose: boolean;
}

/** POST /api/helpdesk/workflow-starts → 201, or 200 for a repeat. */
export interface HdDeskStartResult {
  started: boolean;
  duplicate: boolean;
  request: { number: number; subject: string };
  workflow: { title: string; version: number } | null;
  /** Where this person reads it: the ticket when they may work it, else the request, read-only; null when neither (its workflow didn't start and it is another team's). */
  href: string | null;
}

/** GET /api/helpdesk/admin/workflow-starters. */
export interface HdWorkflowStarters {
  /** The desk has a list; `group_ids` may still be empty when its groups were deleted. */
  set: boolean;
  group_ids: number[];
  can_edit: boolean;
  /** Every group: its active people, and how many of them have no desk role. */
  groups: { id: number; name: string; members: number; no_desk: number }[];
  workflows: { id: number; slug: string; title: string; published: boolean; can_edit: boolean; start_by: HdStartBy; group_ids: number[] }[];
}
