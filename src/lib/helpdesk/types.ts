// Helpdesk 1.19.0 (Enterprise "helpdesk"): the shared TypeScript contract.
//
// One file every helpdesk module, route and component imports, owned by the
// core (agent A). Row types mirror the tables in the "Helpdesk 1.19.0"
// block of SCHEMA_SQL (lib/db.ts); timestamps travel as ISO strings (the
// pg driver's Date is converted at the edge by lib/helpdesk/db-core), ids
// as numbers. The derived fields (sla_state, due_label, in_workflow) are
// computed by lib/helpdesk/sla and are never stored.
//
// Pure types and constants: no imports with side effects, safe in client
// components.

// --- Enumerations --------------------------------------------------------------

export const HD_STATUSES = ["new", "open", "pending", "on_hold", "solved", "closed"] as const;
export type HdStatus = (typeof HD_STATUSES)[number];

/** What an agent reads. The derived "In workflow" chip is HD_IN_WORKFLOW_LABEL. */
export const HD_STATUS_LABEL: Record<HdStatus, string> = {
  new: "New",
  open: "Open",
  pending: "Waiting on requester",
  on_hold: "On hold",
  solved: "Solved",
  closed: "Closed",
};

/** What the requester reads (pending is "Waiting on you"). */
export const HD_STATUS_LABEL_REQUESTER: Record<HdStatus, string> = {
  ...HD_STATUS_LABEL,
  pending: "Waiting on you",
};

/** The derived chip shown in place of the status while the ticket's workflow run is running or waiting. */
export const HD_IN_WORKFLOW_LABEL = "In workflow";
/** 1.40.0, the desk's alone: its workflow stopped at a step that can't be done and waits for the request's team. */
export const HD_WORKFLOW_STOPPED_LABEL = "Stopped";

/** Statuses that count as "open" (in a queue, SLA clocks may run). */
export const HD_OPEN_STATUSES: readonly HdStatus[] = ["new", "open", "pending", "on_hold"];
/** Statuses that pause the SLA clock. */
export const HD_PAUSED_STATUSES: readonly HdStatus[] = ["pending", "on_hold"];

export const HD_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type HdPriority = (typeof HD_PRIORITIES)[number];
export const HD_PRIORITY_LABEL: Record<HdPriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const HD_SOURCES = ["portal", "email", "desk", "doc", "handbook", "space_access", "link", "workflow", "alert", "api", "recurring", "portal_external", "teams", "slack"] as const;
export type HdSource = (typeof HD_SOURCES)[number];
export const HD_SOURCE_LABEL: Record<HdSource, string> = {
  portal: "Get help",
  email: "Email",
  desk: "Desk",
  doc: "Document page",
  handbook: "Handbook policy",
  space_access: "Space access",
  link: "Quick link",
  workflow: "Workflow",
  alert: "Alert",
  api: "API",
  recurring: "Recurring schedule",
  // The customer portal for people outside the workspace (1.19.1, agent V6, lib/helpdesk/portal).
  portal_external: "Customer portal",
  // Chat apps (1.19.4, lib/helpdesk/chat): raised in Microsoft Teams or Slack.
  teams: "Microsoft Teams",
  slack: "Slack",
};

export type HdMessageKind = "public" | "internal" | "system";
/** "mcp": written through the Claude connector (1.19.1, lib/mcp/helpdesk-tools); the desk shows "via Claude". */
/** "customer_portal": written by an outside customer at /support (1.19.1, lib/helpdesk/portal); "portal" is Get help. */
/** "api": written with a helpdesk API token (1.19.4 C2, lib/helpdesk/api-v1); the desk shows "via API". */
export type HdMessageVia = "portal" | "desk" | "email" | "system" | "mcp" | "customer_portal" | "api";
export type HdTeamRole = "agent" | "lead";
export type HdAvailability = "available" | "away" | "offline";
export const HD_AVAILABILITY_LABEL: Record<HdAvailability, string> = {
  available: "Available",
  away: "Away",
  offline: "Offline",
};

/** Derived SLA state of a ticket (lib/helpdesk/sla.slaState). */
export type HdSlaState = "ok" | "warn" | "breached" | "paused" | "met";

// --- Teams ---------------------------------------------------------------------

export interface HdTeam {
  id: number;
  name: string;
  description: string;
  /** A lucide icon name ("monitor", "heart", "building"); '' = the default. */
  icon: string;
  email_alias: string;
  position: number;
  created_at: string;
  /** 1.20.23: the desk department the team is in (exactly one; lib/helpdesk/desk-departments). */
  desk_department_id?: number;
}

export interface HdTeamMember {
  team_id: number;
  user_id: number;
  role: HdTeamRole;
  /** Joined from users. */
  name: string;
  email: string;
  username: string;
  availability?: HdAvailability;
}

export interface HdTeamWithMembers extends HdTeam {
  members: HdTeamMember[];
  /** 1.20.2 (GET /api/helpdesk/admin/teams, the Teams list): its live tickets that are not solved or closed. */
  open_tickets?: number;
  /** 1.20.2: the first help address mapped to the team (lib/helpdesk/mailboxes); null when none. */
  mailbox_address?: string | null;
  /** 1.40.0: how it shares its tickets out (lib/helpdesk/assignment); "manual" = nobody gets one until they take it. */
  assignment_mode?: string;
}

// --- Request types and forms ---------------------------------------------------

// 1.20.6: "datetime" is a date and time as the person's clock reads it ("2026-11-20T14:00"); a request type that goes on
// the calendar reads its event's start and end from one (lib/helpdesk/desk-calendar).
export type HdFormFieldType = "choice" | "text" | "textarea" | "date" | "datetime" | "number" | "user" | "select" | "checkbox";

export interface HdFormOption {
  value: string;
  label: string;
  hint?: string;
}

export interface HdFormField {
  key: string;
  label: string;
  type: HdFormFieldType;
  required?: boolean;
  options?: HdFormOption[];
  /** e.g. "directory:cost_centre": prefill from the requester's directory entry. */
  default_from?: string;
  help?: string;
}

/** Answers keyed by HdFormField.key. user fields hold a user id; checkbox a boolean. */
export type HdFormAnswers = Record<string, string | number | boolean | null>;

export interface HdRequestType {
  id: number;
  slug: string;
  title: string;
  description: string;
  icon: string;
  team_id: number | null;
  /** 1.20.23: its desk department (null = All departments). Decides which agents are offered it; never limits requesters. */
  desk_department_id?: number | null;
  category: string;
  /** 1.20.6 (lib/helpdesk/categories): the sub-category its tickets start with; '' = none. */
  subcategory?: string;
  form: HdFormField[];
  workflow_id: number | null;
  sla_priority: HdPriority;
  visibility: "all" | "groups";
  active: number;
  position: number;
  eta_label: string;
  created_at: string;
  updated_at: string;
  /** Joined: the restricted type's groups (visibility 'groups'). */
  group_ids?: number[];
  /** Joined: team name for display. */
  team_name?: string | null;
  /** 1.20.6 "Goes on the calendar" (lib/helpdesk/desk-calendar): which questions hold the event's start, end and place. Absent or {}: off. */
  calendar?: Partial<import("./desk-calendar-shared").HdRequestTypeCalendar>;
}

// --- Tickets -------------------------------------------------------------------

export interface HdAttachment {
  id: number;
  name: string;
  size: number;
  type: string;
  /**
   * 1.20.28, the desk's ticket read only (lib/helpdesk/email-html markInlineAttachments): a picture the message's
   * formatted email draws where its HTML names it by cid (a signature logo, a pasted screenshot). The desk leaves it
   * out of the message's file list while the email shows formatted. Never set for requesters.
   */
  inline?: boolean;
}

/** The stored row (hd_tickets). */
export interface HdTicketRow {
  id: number;
  number: number;
  subject: string;
  requester_id: number | null;
  requester_name: string;
  requester_email: string;
  team_id: number | null;
  assignee_id: number | null;
  status: HdStatus;
  priority: HdPriority;
  category: string;
  /** 1.20.6 (lib/helpdesk/categories): a sub-category of `category`, by name; '' = none. */
  subcategory?: string;
  tags: string[];
  request_type_id: number | null;
  /** 1.29.14: the type it had, since deleted (lib/helpdesk/deleted-settings). */
  former_request_type_id?: number | null;
  form_answers: HdFormAnswers;
  source: HdSource;
  /** e.g. {doc_id}, {space_id}, {link_id}, {handbook_id, doc_id}. */
  source_ref: Record<string, unknown>;
  parent_ticket_id: number | null;
  workflow_run_id: number | null;
  /** 1.41.0: a workflow step's own number, "1003-4" (lib/helpdesk/ticket-ref); '' = not a step. */
  step_ref: string;
  sla_policy_id: number | null;
  first_reply_due: string | null;
  resolve_due: string | null;
  first_replied_at: string | null;
  solved_at: string | null;
  closed_at: string | null;
  sla_paused_at: string | null;
  sla_paused_ms: number;
  /** Set once by the SLA sweep when the first-reply target was missed. */
  first_reply_breached_at: string | null;
  /** Set once by the SLA sweep when the resolution target was missed. */
  resolve_breached_at: string | null;
  /** Set once when the "nearing" warning went (cleared when the due moves). */
  sla_warned_at: string | null;
  reply_token: string | null;
  csat_score: number | null;
  csat_comment: string;
  csat_at: string | null;
  created_at: string;
  updated_at: string;
  /** 1 = opened by a machine (alert or API intake, lib/helpdesk/intake): requester_id is NULL. */
  automated?: number;
  /** The intake integration that opened it. */
  integration_id?: number | null;
  /** The customer-portal contact who raised it (source portal_external, requester_id NULL; lib/helpdesk/portal). */
  portal_contact_id?: number | null;
  /** Closed as a duplicate: the ticket it was merged into (1.19.1, lib/helpdesk/merge). */
  merged_into?: number | null;
  /** Imported (1.19.1, lib/helpdesk/import): the source ('zoho' | 'csv') and its ticket id; source_ref.import_label is "Zoho #1234". */
  import_source?: string | null;
  import_ref?: string | null;
  /** In the recycle bin since (1.19.4, lib/helpdesk/recycle-bin); NULL = live. */
  deleted_at?: string | null;
  deleted_by?: number | null;
  deleted_by_name?: string;
  /** The help address the ticket came in on or is answered from (1.20.2, lib/helpdesk/mailboxes); NULL = its team's, else the default. */
  mailbox_id?: number | null;
  /** 1.20.33 (lib/helpdesk/requester-change): an agent set the requester by hand; rules never change it again. */
  requester_set_by_agent_at?: string | null;
  /** 1.20.33: the acknowledgement to a requester a rule took from the message was held for the rate limit. */
  requester_ack_held_at?: string | null;
  /** 1.20.34 (lib/helpdesk/desk-calendar-park): parked (on hold) until then, for its event; NULL = not parked. */
  parked_until?: string | null;
  parked_at?: string | null;
  /** 'agent' | 'invite' | 'request_type' | 'until' (1.29.8, a day an agent chose); '' when not parked. */
  park_reason?: string;
  /** The ticket's own prep window in working days; NULL = the desk's. */
  park_prep_days?: number | null;
}

/** A ticket as the desk reads it: the row plus joins and the derived SLA fields. */
export interface HdTicket extends HdTicketRow {
  team_name: string | null;
  assignee_name: string | null;
  request_type_title: string | null;
  /** The workflow run's state when there is one (running|waiting|done|cancelled|declined). */
  workflow_state: HdWorkflowRunState | null;
  /** True while the run is running or waiting: show HD_IN_WORKFLOW_LABEL. */
  in_workflow: boolean;
  sla_state: HdSlaState | null;
  /** "Reply overdue 25m", "Reply due in 1h 20m", "Resolve due tomorrow", "Paused", "Met", "" (no SLA). */
  due_label: string;
  /** 1.28.0: the state of the clock due_label names (lib/helpdesk/sla dueState); sla_state is the whole ticket's. */
  due_state?: HdSlaState | null;
  /** The ticket's own help address and its From name (1.20.2, lib/helpdesk/mailboxes); null when it has none of its own. */
  mailbox_address?: string | null;
  mailbox_name?: string | null;
}

export interface HdMessage {
  id: number;
  ticket_id: number;
  author_id: number | null;
  author_name: string;
  author_email: string;
  kind: HdMessageKind;
  body: string;
  via: HdMessageVia;
  attachments: HdAttachment[];
  email_message_id: string | null;
  created_at: string;
  /** The team an agent's message is from ("IT · today 09:12"): the ticket's team when they are in it, else their first; null for the requester and system lines. */
  author_team_name?: string | null;
  /** Newbie reply review (lib/helpdesk/review): null = not reviewed; 'pending' waits for a lead (not sent); 'returned' sent back with a note; 'approved' sent. */
  review_state?: HdReviewState | null;
  reviewed_by?: number | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  /**
   * 1.19.4 (C6): a feature's own internal timeline line ('share'), else null; agent-side only (lib/helpdesk/share-schema).
   * 1.20.28: 'change', a field change updateTicket wrote ("Sam changed the priority from Normal to High"), drawn as an
   * activity line (lib/helpdesk/conversation-shared).
   */
  event?: string | null;
  /** 1.20.8: the email it came from had an HTML part, kept for the desk's "View original" (lib/helpdesk/email-html); agent-side only. */
  has_original_html?: boolean;
  /**
   * 1.20.32: an agent's reply whose email, through the workspace's Microsoft 365 outbox (lib/mail-outbox), failed, may
   * not have gone out, was discarded or is still waiting; null when it went out (or never went through the outbox).
   * Agent-side only (lib/helpdesk/messages listMessages mailState).
   */
  mail_delivery?: import("../mail-outbox-shared").MessageMailState | null;
  /**
   * 1.30.0 "Log contact" (lib/helpdesk/contact-log), on an internal note: how the agent reached the requester outside
   * the ticket and when; for a voicemail, when it stops counting as the answer and whether it has. Agent-side only.
   */
  contact?: import("./contact-shared").HdContactWay | null;
  contact_at?: string | null;
  contact_until?: string | null;
  contact_lapsed_at?: string | null;
}

export type HdReviewState = "pending" | "approved" | "returned";

// --- SLA and settings ----------------------------------------------------------

export interface HdSlaPolicy {
  id: number;
  name: string;
  priority: HdPriority;
  first_reply_minutes: number;
  resolve_minutes: number;
  /** 1 = minutes count business hours only; 0 = calendar time. */
  business_hours: number;
}

export interface HdBusinessHours {
  /** IANA zone, e.g. "Europe/London". */
  timezone: string;
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  days: number[];
  /** "09:00" */
  start: string;
  /** "17:30" */
  end: string;
  /** "YYYY-MM-DD" dates in the timezone. */
  holidays: string[];
  // --- Business calendars (agent L, lib/helpdesk/calendars). When `schedule`
  // is present it replaces days/start/end (which then only summarise it), and
  // `holidayRanges` add to `holidays`. Absent: the legacy single daily window.
  /** Open intervals per weekday, index 0 = Sunday … 6 = Saturday; [] = closed. */
  schedule?: HdTimeInterval[][];
  /** Closures: whole or partial days, optionally repeating every year. */
  holidayRanges?: HdHolidayRange[];
  /** The calendar these hours came from (display only). */
  calendar?: { id: number; name: string };
  /** 1.39.3: the workspace writes times as "1:00 PM" (display only: the words in calendars-shared). */
  hour12?: boolean;
}

/** "09:00"–"17:30"; end "24:00" = midnight; end ≤ start = runs past midnight. */
export interface HdTimeInterval {
  start: string;
  end: string;
}

/** One closure in a calendar's local time. from/to null = the whole day. */
export interface HdHolidayRange {
  /** "YYYY-MM-DD" (with `yearly`, only the month and day count). */
  date: string;
  name: string;
  /** Closed from "HH:MM" (null = midnight). */
  from?: string | null;
  /** Closed until "HH:MM" (null = the end of the day). */
  to?: string | null;
  yearly?: boolean;
}

export const HD_SETUP_STEPS = ["teams", "hours", "email", "forms", "csat"] as const;
export type HdSetupStep = (typeof HD_SETUP_STEPS)[number];

/** The `helpdesk_settings` JSON in the settings table (lib/helpdesk/settings). */
export interface HdSettings extends HdBusinessHours {
  /** Accept inbound email from addresses that are not workspace users. */
  outside_senders: boolean;
  /** The address people forward to (display only; set by the admin). */
  inbound_address: string;
  /** The secret path segment of POST /api/helpdesk/inbound/[secret]; '' = inbound off. */
  inbound_secret: string;
  csat_enabled: boolean;
  setup_steps_done: HdSetupStep[];
  email_from_name: string;
  /** The largest file a ticket takes, MB (lib/helpdesk/attachments-shared): uploads and email alike. */
  attachment_max_mb: number;
  /** 1.29.8: how long a reply or a solve waits, so the agent can take it back (lib/helpdesk/undo-send); 0 is off. */
  undo_send_seconds: number;
  /** True once the starter set (or the first team) exists: the desk opens instead of /desk/setup. */
  setup_complete: boolean;
}

// --- Macros and automations (agent C) ------------------------------------------

export interface HdMacroActions {
  status?: HdStatus;
  priority?: HdPriority;
  team_id?: number;
  tags_add?: string[];
  /** 1.43.0: checklists it adds to the ticket (lib/helpdesk/checklist-auto). */
  checklist_ids?: number[];
}

export interface HdMacro {
  id: number;
  title: string;
  body: string;
  actions: HdMacroActions;
  team_id: number | null;
  /** Set: a personal macro, only its owner sees it. */
  owner_id?: number | null;
  /** 1.20.23: its desk department (null = All departments; a personal macro has none). */
  desk_department_id?: number | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

/** 1.44.0: "ticket_quiet", nobody has written for a while (conditions.quiet; lib/helpdesk/quiet-rules finds them each minute). */
export type HdAutomationEvent = "ticket_created" | "ticket_updated" | "requester_message" | "sla_nearing" | "sla_breached" | "ticket_quiet";

/** 1.44.0: when a ticket counts as quiet, for a ticket_quiet rule. */
export interface HdAutomationQuiet {
  /** "us": the requester wrote and nobody has answered. "requester": the desk answered and they haven't. "anyone": neither side has written. */
  waiting_for: "us" | "requester" | "anyone";
  amount: number;
  unit: "hours" | "days";
  /** Count the team's office hours only (a day is one working day). Default true. */
  working?: boolean;
}

/** 1.44.0: one more thing a rule checks: the assignment rules' conditions (lib/helpdesk/assignment/shared), plus "status" and "owner" (lib/helpdesk/rule-checks). */
export interface HdRuleCheck {
  field: string;
  op: import("./assignment/shared").HdAssignOp;
  value?: string | string[];
}

export interface HdAutomationConditions {
  /** 1.44.0: "any": one of them is enough. Default "all". */
  match?: "all" | "any";
  /** 1.44.0: status, owner, tags, the requester's department and VIP mark, office hours, form answers … */
  more?: HdRuleCheck[];
  /** 1.44.0: with the event ticket_quiet (required there, refused elsewhere). Never one of the "any". */
  quiet?: HdAutomationQuiet;
  team_ids?: number[];
  /** Whole categories, by name (from the admin's list, lib/helpdesk/categories). */
  categories?: string[];
  /** 1.20.6: single sub-categories. A ticket matches when its category is in `categories` or its pair is here. */
  subcategories?: { category: string; subcategory: string }[];
  priorities?: HdPriority[];
  request_type_ids?: number[];
  /** Any of these words in the subject or body (case-insensitive). */
  keywords?: string[];
  sources?: HdSource[];
  /**
   * 1.20.33 (lib/helpdesk/automation-body-shared): phrases, any case, exact text (not whole words). A "contains" list
   * matches when any phrase appears; a "doesn't contain" list when none does.
   */
  subject_contains?: string[];
  subject_not_contains?: string[];
  body_contains?: string[];
  body_not_contains?: string[];
  /** 1.20.33: a regular expression (linear-time engine, re2js), any case unless match_case. */
  subject_pattern?: HdAutomationPattern;
  body_pattern?: HdAutomationPattern;
}

/** 1.20.33: a pattern condition (lib/helpdesk/automation-body-shared AUTOMATION_PATTERN_LIMITS). */
export interface HdAutomationPattern {
  pattern: string;
  /** Default false: any case. */
  match_case?: boolean;
}

/**
 * 1.20.33: "Change the requester" to a named person: an account (user_id) or an address (email; an account with that
 * address becomes that account, anyone else is taken in as an outside requester, as inbound email does).
 */
export interface HdAutomationRequesterSet {
  user_id?: number;
  email?: string;
  /** For an outside address: the name to show (default: the address). */
  name?: string;
  /** Keep the previous requester as a CC (default false: they are dropped). */
  keep_cc?: boolean;
}

/**
 * 1.20.33: "Change the requester" from the message: an address found in the body. Only for messages whose actual
 * sender is on `senders` (required): a forwarder, an alert system or a web-form mailbox.
 */
export interface HdAutomationRequesterFromMessage {
  /** "label": the address on the same line after one of `labels`; "first": the first usable address in the body. */
  find: "label" | "first";
  /** find "label": the labels, in the order they are tried (default "From:", "Email:"). */
  labels?: string[];
  /** Required: addresses and "@domain" entries the message must come from. */
  senders: string[];
  /** Optional: only addresses at these domains ("@example.com"). */
  domains?: string[];
  /** Keep the original sender (the previous requester) as a CC. Default false. */
  keep_cc?: boolean;
  /** Allow an address that belongs to a desk agent. Default false. */
  allow_agents?: boolean;
}

/** 1.20.33: "Copy a value into a field": extract from the subject or body, write it to a custom field or add it as a tag. */
export interface HdAutomationCopy {
  from: "subject" | "body";
  /** "Text after a label": the rest of that line, trimmed. */
  label?: string;
  /** Or a pattern with one capture group (same engine and limits as the pattern conditions). */
  pattern?: string;
  match_case?: boolean;
  /** The custom field's key, or tag: true to add the value as a tag. */
  field_key?: string;
  tag?: boolean;
  /** Write a field only while it is empty. Default true. */
  only_if_empty?: boolean;
}

/** 1.44.0: how a rule gives the ticket to someone in its team: the team's own way, the next in turn, the least busy, or who is on call. */
export type HdAutomationGive = "team" | "round_robin" | "load_balanced" | "on_call";

export interface HdAutomationActions {
  team_id?: number;
  assignee_id?: number;
  /** 1.44.0: instead of a named person (lib/helpdesk/assignment/engine, trigger "by_rule"). */
  give?: HdAutomationGive;
  /** 1.44.0: the rules below this one are skipped for this ticket, this time. Alone, the rule is an exception: "leave these be". */
  stop?: boolean;
  priority?: HdPriority;
  status?: HdStatus;
  category?: string;
  /** 1.20.6: a sub-category of `category`, set with it. */
  subcategory?: string;
  tags_add?: string[];
  internal_note?: string;
  macro_id?: number;
  /** 1.43.0: checklists it adds to the ticket (lib/helpdesk/checklist-auto). */
  checklist_ids?: number[];
  /** "assignee" | "team" | {user_id}. */
  notify?: "assignee" | "team" | { user_id: number };
  /** 1.20.33: change the requester to a named person (lib/helpdesk/requester-change). */
  requester_set?: HdAutomationRequesterSet;
  /** 1.20.33: change the requester to an address found in the message (sender-scoped). */
  requester_from_message?: HdAutomationRequesterFromMessage;
  /** 1.20.33: copy values from the subject or body into custom fields or tags (up to AUTOMATION_LIMITS.copies). */
  copy_values?: HdAutomationCopy[];
}

export interface HdAutomation {
  id: number;
  name: string;
  /** 1.20.23: its desk department (null = All departments): it runs on tickets of that department's teams. */
  desk_department_id?: number | null;
  event: HdAutomationEvent;
  conditions: HdAutomationConditions;
  actions: HdAutomationActions;
  active: number;
  position: number;
  created_at: string;
  updated_at: string;
  last_run_at: string | null;
  /**
   * 1.20.16: drafts from Claude (lib/helpdesk/automations). False for a new
   * rule Claude drafted that nobody has published (saved off; never runs).
   * Optional for rows built elsewhere; the routes always send them.
   */
  published?: boolean;
  /** Changes Claude proposed to a published rule, waiting beside it; null when none. */
  draft?: HdAutomationDraft | null;
  draft_by_name?: string;
  draft_at?: string | null;
  /** "mcp" | "claude_desk" | "". */
  draft_via?: string;
}

/** 1.20.16: what an automation draft holds (never on/off: only a person switches a rule on). */
export interface HdAutomationDraft {
  name: string;
  event: HdAutomationEvent;
  conditions: HdAutomationConditions;
  actions: HdAutomationActions;
}

// --- Workflows (agent B) -------------------------------------------------------

/**
 * The approver of an approval step. `space_owner`: the "Request access"
 * workflow's approver, resolved when the step starts from the request's
 * source_ref.space_id: the space's Policy owner (spaces.policy_defaults
 * owner_user_id) when set and active, else anyone who manages space access
 * (space.manage_members, held globally).
 */
export type HdApproverDef =
  | { kind: "team"; team_id: number }
  | { kind: "manager" }
  | { kind: "user"; user_id: number }
  | { kind: "space_owner" };
export type HdDueDef = { field: string; offset_days?: number } | { after_hours: number };

/**
 * How a step's time counts (1.19.1, lib/helpdesk/business-waits-shared): a
 * Wait's until, a task's due, an approval's reminder. Absent = calendar
 * time, as before (definitions written earlier, and runs pinned to them,
 * are unchanged). "business": offsets in days are business days and hours
 * are business hours, in the calendar of count_team_id, else the task's
 * team (a task) or the request type's team (a wait or an approval).
 */
export interface HdCountDef {
  count?: "business";
  count_team_id?: number;
}

export interface HdApprovalStepDef {
  key: string;
  kind: "approval";
  title: string;
  approver: HdApproverDef;
  on_decline: "close" | "continue";
  remind_after_hours?: number;
  /** How the reminder delay counts (1.19.1, HdCountDef). */
  count?: HdCountDef["count"];
  count_team_id?: number;
}

export interface HdTaskStepDef {
  key: string;
  kind: "task";
  title: string;
  team_id: number;
  due?: HdDueDef;
  /** How the due offset counts (1.19.1, HdCountDef). */
  count?: HdCountDef["count"];
  count_team_id?: number;
  description?: string;
}

export interface HdParallelStepDef {
  key: string;
  kind: "parallel";
  title?: string;
  steps: HdTaskStepDef[];
}

export interface HdWaitStepDef {
  key: string;
  kind: "wait";
  title: string;
  /** offset_days (1.19.1): days before (negative) or after the form date. */
  until: { field: string; offset_days?: number } | { after_hours: number };
  /** How the wait counts (1.19.1, HdCountDef). */
  count?: HdCountDef["count"];
  count_team_id?: number;
}

export interface HdNotifyStepDef {
  key: string;
  kind: "notify";
  title: string;
  to: "requester" | { user_id: number } | { team_id: number };
  /** Markdown with {{placeholders}}. */
  message: string;
}

export interface HdFinishStepDef {
  key: string;
  kind: "finish";
  title: string;
  csat?: boolean;
}

/** A step of a workflow definition (the design-time shape). */
export type HdWorkflowStep =
  | HdApprovalStepDef
  | HdTaskStepDef
  | HdParallelStepDef
  | HdWaitStepDef
  | HdNotifyStepDef
  | HdFinishStepDef;
export type HdWorkflowStepKind = HdWorkflowStep["kind"];

/** 1.41.0: a named part of a workflow ("Before they start"); a step names its stage by key. */
export interface HdStageDef {
  key: string;
  title: string;
}

export interface HdWorkflowDefinition {
  trigger: { request_type_id?: number | null };
  /** In order. None: the steps are one list, as before 1.41.0. */
  stages?: HdStageDef[];
  /**
   * 1.41.0: whether the person who asked sees each step, or only how far along it is. Not said: as before, unless the
   * workflow has stages (lib/helpdesk/run-steps-shared showsSteps).
   */
  show_steps?: boolean;
  steps: HdWorkflowStep[];
}

export interface HdWorkflow {
  id: number;
  slug: string;
  title: string;
  description: string;
  /** 1.20.23: its desk department (null = All departments). */
  desk_department_id?: number | null;
  /** The published definition (what new runs pin). */
  definition: HdWorkflowDefinition;
  /** Unpublished edits; null = none. */
  draft: HdWorkflowDefinition | null;
  published: number;
  version: number;
  created_at: string;
  updated_at: string;
}

/** 'blocked': a task could not be done and the coordinating team decides (retry, skip, cancel); still "In workflow". */
export type HdWorkflowRunState = "running" | "waiting" | "blocked" | "done" | "cancelled" | "declined";
/** Run states that show the "In workflow" chip and count in the workflow view. */
export const HD_ACTIVE_RUN_STATES: readonly HdWorkflowRunState[] = ["running", "waiting", "blocked"];

export interface HdWorkflowRun {
  id: number;
  workflow_id: number | null;
  workflow_version: number;
  ticket_id: number;
  state: HdWorkflowRunState;
  /** Runtime cursor; holds the pinned definition snapshot under `definition`. */
  current: Record<string, unknown>;
  started_at: string;
  finished_at: string | null;
  /** 1.41.0: the agent who started it from the desk; null for one a request started. */
  started_by?: number | null;
  /** 1.41.0: changes to this run only, by step key, for steps that have not started. */
  plan?: Record<string, HdStepPlan>;
}

/** 1.41.0: who will do a step of one request and by when, decided before it starts. It wins over the workflow. */
export interface HdStepPlan {
  team_id?: number;
  assignee_id?: number;
  /** "YYYY-MM-DD". */
  due?: string;
}

export type HdRunStepKind = "approval" | "task" | "wait" | "notify" | "finish";
/** 'failed': a task recorded "can't be done". */
export type HdRunStepState = "pending" | "active" | "done" | "declined" | "skipped" | "cancelled" | "failed";

/** A runtime step (hd_workflow_steps). */
export interface HdRunStep {
  id: number;
  run_id: number;
  step_key: string;
  kind: HdRunStepKind;
  state: HdRunStepState;
  task_ticket_id: number | null;
  wait_until: string | null;
  started_at: string | null;
  finished_at: string | null;
  result: Record<string, unknown>;
  /** 1.41.0: a line in the request (lib/helpdesk/steps-schema): its own team, owner and due date, and no ticket. */
  is_line?: boolean;
  team_id?: number | null;
  assignee_id?: number | null;
  due_at?: string | null;
  queued_since?: string | null;
}

/** `cancelled`: the run stopped (the request was solved or closed by hand) before anyone decided. */
export type HdApprovalDecision = "pending" | "approved" | "declined" | "cancelled";

/**
 * Who a stored approval row waits for:
 *   user     approver_user_id
 *   manager  approver_user_id (the requester's manager from the directory),
 *            or, when nobody was found, approver_user_id NULL and
 *            approver_team_id = the request type's team: its leads decide
 *            (any member when the team has no leads)
 *   team     any one member of approver_team_id
 *   space    nobody named: anyone holding space.manage_members globally
 * The rule lives in lib/helpdesk/approvals (isApproverFor); never re-derive it.
 */
export type HdApproverKind = "team" | "manager" | "user" | "space";

export interface HdApproval {
  id: number;
  run_id: number;
  step_id: number;
  ticket_id: number;
  approver_kind: HdApproverKind;
  approver_team_id: number | null;
  approver_user_id: number | null;
  decided_by: number | null;
  decided_by_name: string;
  decision: HdApprovalDecision;
  note: string;
  reminded_at: string | null;
  created_at: string;
  decided_at: string | null;
}

/** An approval as the approver reads it (GET /api/helpdesk/approvals, /approvals/[id]). */
export interface HdApprovalCard {
  id: number;
  decision: HdApprovalDecision;
  /** The step's title ("Your manager approves"). */
  step_title: string;
  /** Why this person is asked: "your direct report", "for HR", "you are named", "you manage space access", "standing in for the manager". */
  reason: string;
  ticket_number: number;
  /** 1.41.0: a workflow step's number ("1003-4"); '' otherwise. */
  ticket_ref: string;
  subject: string;
  request_type_title: string | null;
  requester_id: number | null;
  requester_name: string;
  created_at: string;
  decided_at: string | null;
  decided_by_name: string;
  note: string;
  /** The form's answers, labelled, in form order (what the approver decides on). */
  answers: { key: string; label: string; value: string }[];
  /** The request's opening message (public), if any. */
  body: string;
  /** 1.29.7: the files on its public messages (never an internal note's). */
  attachments: HdAttachment[];
  /** May the caller decide it now (pending, theirs, not their own request, run still going). */
  can_decide: boolean;
}

/**
 * One line of "What happens next" on a request form (GET
 * /api/helpdesk/request-types/[slug]): the request type's workflow as the
 * requester will live it, with the approver already resolved ("Sara Haddad
 * approves" / "Your manager, from the directory").
 */
export interface HdNextStep {
  kind: HdRunStepKind | "reply";
  /** "Sara Haddad approves", "IT orders and sets it up", "Collect it from the IT desk". */
  title: string;
  /** "Your manager, from the directory", "Usually 2 to 3 days", "We'll tell you when it's ready". */
  detail: string;
}

/** GET /api/helpdesk/request-types/[slug]. */
export interface HdRequestTypeForm {
  request_type: HdRequestType;
  next_steps?: HdNextStep[];
  /** Answers prefilled from the requester's directory entry (fields with default_from). */
  defaults?: HdFormAnswers;
}

/** One line of the progress tracker (request detail and the desk's ticket side panel). */
export interface HdProgressStep {
  key: string;
  kind: HdRunStepKind;
  title: string;
  state: HdRunStepState;
  /** "Approved by Sara Haddad", "IT · due Fri 14 Nov", "Until Mon 17 Nov". */
  detail: string;
  started_at: string | null;
  finished_at: string | null;
  /** Parallel group members (tasks), when this line is a group. */
  children?: HdProgressStep[];
  /** Child ticket number of a task (agents only; omitted for requesters). */
  task_ticket_number?: number | null;
  // --- Multi-team details (agents read all of it; requesters no notes of failures).
  team_id?: number | null;
  team_name?: string | null;
  assignee_name?: string | null;
  outcome?: "done" | "cant_do" | null;
  note?: string;
  outputs?: { key: string; label: string; value: string }[];
  handoff_note?: string;
  /** Why it was skipped, or how it was routed. */
  reason?: string;
  /** Who acted on it (approver, the person who finished the task, who skipped it), for "4 Nov · Sara Haddad". */
  actor?: string | null;
  /** When they acted (decided, finished, skipped). */
  acted_at?: string | null;
  transfers?: HdTaskTransfer[];
}

/** One stage of a request (1.41.0): "Getting ready, 3 of 7 done". */
export interface HdStageProgress {
  key: string;
  title: string;
  done: number;
  of: number;
  state: HdRunStepState;
}

/** B's tracker (lib/helpdesk/engine getWorkflowProgress). */
export interface HdWorkflowProgress {
  run_id: number;
  workflow_title: string;
  state: HdWorkflowRunState;
  steps: HdProgressStep[];
  /**
   * 1.41.0: the stages and how much of each is done; absent when the workflow has none. Where the asker doesn't see the
   * steps (steps_hidden), `steps` holds these instead, one line a stage.
   */
  stages?: HdStageProgress[];
  steps_hidden?: boolean;
  /** While blocked: which step and why. */
  blocked?: { step_key: string; title: string; note: string; at: string } | null;
}

// --- Views and lists -----------------------------------------------------------

export type HdNamedView = "mine" | "unassigned" | "open" | "overdue" | "workflow" | "waiting" | "solved_week" | "parked";
export type HdView = HdNamedView | { team_id: number };
export const HD_VIEW_LABEL: Record<HdNamedView, string> = {
  mine: "My open",
  unassigned: "Unassigned",
  open: "All open",
  overdue: "Overdue",
  workflow: "In workflow",
  waiting: "Waiting",
  solved_week: "Solved this week",
  // 1.20.34 (lib/helpdesk/desk-calendar-park): tickets on hold until their event, soonest to wake first.
  parked: "Parked",
};

export type HdTicketSort = "updated" | "created" | "due" | "priority" | "number";

/** One row of the desk's queue table. */
export interface HdTicketListRow {
  id: number;
  number: number;
  subject: string;
  requester_id: number | null;
  requester_name: string;
  team_id: number | null;
  team_name: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  status: HdStatus;
  priority: HdPriority;
  category: string;
  /** 1.20.6: a sub-category of `category`; '' = none. */
  subcategory?: string;
  tags: string[];
  source: HdSource;
  parent_ticket_id: number | null;
  in_workflow: boolean;
  /** 1.40.0: its workflow stopped at a step that can't be done and waits for the coordinating team. */
  workflow_blocked?: boolean;
  /** 1.40.0: a workflow task's place in its request (lib/helpdesk/workflow-steps-shared). */
  step?: { n: number; of: number; parent: number } | null;
  /** 1.41.0: a workflow step's own number, "1003-4" (lib/helpdesk/ticket-ref ticketRef); '' = not a step. */
  step_ref: string;
  /** 1.41.0: on a request's card in the desk's queue (lib/helpdesk/queue-cards), how far it is and the open steps on it. */
  steps?: HdCardSteps;
  /** 1.41.0: this person works steps of it, not the request: the card holds only what a step's team reads (lib/helpdesk/task-context). */
  steps_only?: boolean;
  /** 1.41.0: a line step that is a card of its own ("Show steps as their own cards"): `number` is its request's, and `id` is no ticket's. */
  line_step?: number;
  sla_state: HdSlaState | null;
  due_label: string;
  /** 1.28.0: the state of the clock due_label names (lib/helpdesk/sla dueState); sla_state is the whole ticket's. */
  due_state?: HdSlaState | null;
  /** The due the "Due" column sorts by: first reply until met, then resolution. */
  next_due: string | null;
  created_at: string;
  updated_at: string;
  /** The requester is a VIP (lib/helpdesk/contact-cards vipMap), and why ("Leadership"). */
  requester_vip?: boolean;
  requester_vip_reason?: string;
  /** 1 = opened by an alert or API intake ("Automated · Grafana"). */
  automated?: number;
  /** Automated tickets only: the integration that opened it ({integration_kind, integration_name}); {} otherwise. */
  source_ref?: Record<string, unknown>;
  /** Why a running clock is stopped now ("Paused for Christmas Day, resumes Mon 09:00"), lib/helpdesk/calendars clockNotes. */
  clock_note?: string | null;
  /** 1.19.2: a major incident's own ticket, or one linked to it (lib/helpdesk/incidents incidentChips). */
  incident?: import("./incidents-shared").IncidentChip;
  /** 1.20.2: the help address the ticket came in on (lib/helpdesk/mailboxes); null when it has none of its own. */
  mailbox_id?: number | null;
  mailbox_address?: string | null;
  mailbox_name?: string | null;
  /** 1.20.34 (lib/helpdesk/desk-calendar-park): parked until then (the Parked view shows it), and its event's start. */
  parked_until?: string | null;
  /** Why it is parked (lib/helpdesk/desk-calendar-park HdParkReason); '' when it isn't. */
  park_reason?: string;
  parked_event?: { starts_at: string; all_day: boolean; start_date: string | null } | null;
  /** 1.43.0: how far its checklists are, all together; absent when it has none (lib/helpdesk/checklist-items checklistProgress). */
  checklist?: import("./checklists-shared").HdChecklistProgress;
  /** 1.27.0 (lib/helpdesk/queue-groups, ?groups=1 only): the group the row is in; absent = Everything else. */
  group?: "reply" | "event";
  /** Needs a reply: since when, and the newest reply's first words. */
  reply?: { since: string; preview: string };
  /** An event whose setup isn't complete, on a row of either group. */
  event?: { starts_at: string; ready_at: string; all_day: boolean; start_date: string | null; place: string; canceled: boolean };
}

/** 1.41.0: the steps on a request's card. */
export interface HdCardSteps {
  /** Every step counts once: done or skipped, of all. */
  done: number;
  of: number;
  /** The open steps shown: those that put the card in this list, else every one this person may see. */
  items: import("./run-steps-shared").HdOpenStep[];
  /** Open steps not among them: another team's, or another person's in this list. */
  others: number;
  /** The card is in this list for its steps, not for the request itself: they start unfolded. */
  reason: boolean;
}

/** 1.27.0: how many tickets each group of the queue holds, over all its pages. */
export interface HdQueueGroups {
  reply: number;
  event: number;
  rest: number;
}

export interface HdCounts {
  views: Record<HdNamedView, number>;
  teams: { team_id: number; name: string; icon: string; open: number }[];
  /** Headline tiles. */
  headline: {
    open: number;
    overdue: number;
    /** Median first-reply time over the last 30 days, minutes; null = no data. */
    first_reply_median_minutes: number | null;
    /** Percentage 0–100 of good CSAT answers (4–5) over the last 30 days; null = none. */
    csat_percent: number | null;
    /** 1.20.34: tickets parked until their event (not counted in `open`). */
    parked: number;
  };
  /** Approvals waiting for the caller (B's data; 0 when B's module is absent). */
  approvals_waiting: number;
  /** Newbies' replies waiting for the caller's review (lib/helpdesk/review; 0 without replies.review). */
  reviews_pending: number;
  /** 1.43.0: steps and checklist items of the caller's, late or due today (lib/helpdesk/checklist-items myWorkDue). */
  steps_due?: number;
}

// --- Detail views --------------------------------------------------------------

export interface HdRequesterCard {
  user_id: number | null;
  name: string;
  email: string;
  title: string;
  department: string;
  /** "Reports to" name from the directory; '' = unknown. */
  manager: string;
  office: string;
  presence?: string | null;
  /** Earlier tickets by the same requester. */
  earlier_count: number;
  last_ticket_at: string | null;
  /** The configurable contact card (agent O, lib/helpdesk/contact-cards), as this agent may see it. */
  card?: import("./contact-cards-shared").HdContactCard;
}

/** 1.29.7: a request form Get help's search found: only what its row shows. */
export interface HdFoundForm {
  id: number;
  slug: string;
  title: string;
  icon: string;
  eta_label: string;
}

export interface HdSuggestedArticle {
  doc_id: number;
  title: string;
  space_name: string;
  read_minutes: number;
  url: string;
}

/** GET /api/helpdesk/tickets/[number] (agents). */
export interface HdTicketDetail {
  /** 1.29.8: replies and solves on their way out, and the agent's own that didn't go (lib/helpdesk/undo-send). */
  pending_sends?: import("./undo-send-shared").HdPendingSend[];
  ticket: HdTicket;
  messages: HdMessage[];
  requester: HdRequesterCard;
  /** The request type's form, so answers render with their labels. */
  form: HdFormField[];
  sla: {
    policy: HdSlaPolicy | null;
    first_reply: { due: string | null; met_at: string | null; state: HdSlaState | null; label: string };
    resolve: { due: string | null; met_at: string | null; state: HdSlaState | null; label: string };
    /** 0–100: how much of the resolution window has elapsed (business time). */
    resolve_elapsed_percent: number | null;
  };
  /** B's tracker (lib/helpdesk/engine getWorkflowProgress), with the multi-team details. */
  workflow: HdWorkflowProgress | null;
  /** Child tickets (workflow tasks) of this request. */
  children: HdTicketListRow[];
  /** `deleted` (1.19.4): the request is in the recycle bin: "a deleted ticket", without its number or subject. */
  parent: { number: number; step_ref: string; subject: string; deleted?: boolean } | null;
  /** 1.40.0: a workflow task's place in its request, whether its run still goes on, and who asked. */
  step?: { n: number; of: number; parent: number; live: boolean; requester_name: string; can_work_request: boolean } | null;
  suggested_articles: HdSuggestedArticle[];
  /** What the caller may do. */
  can_work: boolean;
  /** Why a running clock is stopped now (lib/helpdesk/calendars clockNote), or null. */
  clock_note?: string | null;
  /** The SLA tooltip's source line: "IT team target: first reply in 2 business hours" (slaTargetNote). */
  sla_target_note?: string;
  /** Merges in and out (1.19.1, lib/helpdesk/merge mergeInfo). */
  merge?: import("./merge-shared").HdMergeInfo;
  /**
   * 1.20.2 (lib/helpdesk/mailboxes): the address mail about this ticket goes
   * out under (`own`: it is the ticket's own, the one it came in on or an
   * agent chose; otherwise its team's or the default stands in). Null when no
   * address is listed. `mailboxes` are the "Answer from" choices this agent
   * has (the default, addresses with no team, their teams'; it may not hold
   * `mailbox` itself, and may be empty), sent only while more than one is
   * listed; `can_change_mailbox` whether this agent may choose.
   */
  mailbox?: (import("./mailboxes-shared").HdTicketMailbox & { own: boolean }) | null;
  mailboxes?: import("./mailboxes-shared").HdMailboxOption[];
  can_change_mailbox?: boolean;
  /** 1.20.5 (lib/helpdesk/solve-requirements): the "Before you solve" answers kept on the ticket; absent when there are none. */
  solve_details?: import("./solve-requirements-shared").HdSolveDetail[];
  /** 1.20.5: a switched-on requirement set matches this ticket, so the desk asks what a solve needs before it solves. 1.20.6: or its event's setup is not marked complete. */
  before_solve?: boolean;
  /** 1.20.6 (lib/helpdesk/desk-calendar): the ticket's event; absent when it has none. */
  event?: import("./desk-calendar-shared").HdTicketEvent;
  /** 1.20.34 (lib/helpdesk/desk-calendar-park): the ticket's parking and prep window; absent when it has no event and isn't parked. */
  parking?: import("./desk-calendar-park-shared").HdParking;
  /** 1.20.6 (lib/helpdesk/custom-fields): the custom fields assigned to the ticket's team, each with its value; absent when none applies. */
  custom_fields?: import("./custom-fields-shared").HdTicketCustomField[];
}

/** A requester-safe ticket: no internal fields (tags, assignee ids, SLA internals, tokens). */
export interface HdRequestSummary {
  number: number;
  /** 1.41.0: a workflow step's number ("1003-4"); '' otherwise. */
  step_ref: string;
  subject: string;
  status: HdStatus;
  /** HD_STATUS_LABEL_REQUESTER, or HD_IN_WORKFLOW_LABEL. */
  status_label: string;
  in_workflow: boolean;
  team_name: string | null;
  request_type_title: string | null;
  source: HdSource;
  created_at: string;
  updated_at: string;
  /** 1.29.7: the team asked this person something and waits for the answer (never someone only copied on it). */
  waiting_on_me?: boolean;
  solved_at: string | null;
  csat_score: number | null;
  /** "Jordan replied 2m ago" style hint data: who wrote the latest public message. */
  last_public_author: string | null;
  last_public_at: string | null;
  /** The active workflow step: "step 3 of 4: IT is setting it up" (null when not in a workflow). */
  current_step?: { index: number; total: number; title: string; team_name?: string | null; /** 1.41.0: its stage instead, where the asker doesn't see the steps, with how much of it is done. */ stage?: { done: number; of: number } } | null;
  /** 1.20.34 (lib/helpdesk/desk-calendar-park): a parked ticket's event, so the requester reads "Scheduled · Sun 15 Mar, 10:00 · Room 4" instead of "On hold". */
  scheduled?: HdScheduled | null;
}

/** What the requester is told about a parked ticket's event: when and where, nothing else. */
export interface HdScheduled {
  starts_at: string;
  all_day: boolean;
  start_date: string | null;
  place: string;
}

/** Extra hints on a requester's list row (merged into HdRequestSummary; kept as an alias for agent E). */
export type HdRequestSummaryExtras = Pick<HdRequestSummary, "current_step">;

/** GET /api/helpdesk/requests/[number] (requester, approver). */
export interface HdRequestDetail extends HdRequestSummary {
  requester_name: string;
  form: HdFormField[];
  form_answers: HdFormAnswers;
  /** Public and system messages only, never internal notes. */
  messages: HdMessage[];
  /** The form's answers, labelled and readable (a person field as the person's name), in form order. */
  answers: { key: string; label: string; value: string }[];
  /** B's tracker (lib/helpdesk/engine getWorkflowProgress), with the multi-team details. */
  workflow: HdWorkflowProgress | null;
  csat_comment: string;
  /** May the caller post a reply (the requester; not an approver-only viewer). */
  can_reply: boolean;
  /** May the caller rate it (requester, solved, CSAT on, not rated). */
  can_rate: boolean;
  /** 1.29.7: may the caller say "This is sorted" (the requester of an open request; lib/helpdesk/sorted). */
  can_sort?: boolean;
  /** 1.29.7: the caller just said so and may still take it back. */
  sorted_undo?: boolean;
  /** 1.29.7 (lib/helpdesk/request-version): changes when what the caller sees here changes. */
  version?: string;
  /** The caller's own pending approval on this request, if any. */
  my_approval: { id: number; title: string } | null;
  /** 1.20.6 (lib/helpdesk/custom-fields): the Public custom fields that have a value, read-only; absent when there are none. Never an agent-only field. */
  details?: import("./custom-fields-shared").HdPublicDetail[];
}

// --- Reports (agent C) ---------------------------------------------------------

export interface HdReportSummary {
  from: string;
  to: string;
  created: number;
  solved: number;
  first_reply_median_minutes: number | null;
  resolution_median_minutes: number | null;
  /** 0–100, of tickets with an SLA whose targets fell in range. */
  sla_met_percent: number | null;
  csat_percent: number | null;
  /** Mean score 1–5 of the answers in range; null = none. */
  csat_average?: number | null;
  csat_responses: number;
  /** One point per day (or week, for long ranges). */
  series: { date: string; created: number; solved: number }[];
  by_team: { team_id: number | null; name: string; created: number; solved: number; sla_met_percent: number | null }[];
  by_agent: { user_id: number; name: string; solved: number; first_reply_median_minutes: number | null; csat_percent: number | null }[];
  by_category: { category: string; created: number; solved: number }[];
  /** 1.20.6: the tickets that have a sub-category, by category and sub-category. */
  by_subcategory?: { category: string; subcategory: string; created: number; solved: number }[];
}

// --- Web push and notification preferences (agent F) ---------------------------

export interface HdPushSubscription {
  id: number;
  user_id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
  label: string;
  platform: string;
  created_at: string;
  last_used_at: string | null;
  last_error: string;
}

export interface HdNotifyPrefs {
  user_id: number;
  /** Shape owned by lib/helpdesk/notify-prefs. */
  prefs: Record<string, unknown>;
  updated_at: string;
}

// --- API inputs ----------------------------------------------------------------

export interface HdCreateRequestInput {
  request_type_id?: number | null;
  subject: string;
  body: string;
  answers?: HdFormAnswers;
  source?: HdSource;
  source_ref?: Record<string, unknown>;
  attachments?: HdAttachment[];
}

export interface HdTicketPatch {
  status?: HdStatus;
  priority?: HdPriority;
  team_id?: number | null;
  assignee_id?: number | null;
  /** 1.20.6: must be on the admin's list (lib/helpdesk/categories); '' clears it and the sub-category. */
  category?: string;
  /** 1.20.6: a sub-category of the ticket's category (or of `category`, sent with it); '' clears it. */
  subcategory?: string;
  tags?: string[];
  subject?: string;
  /** 1.20.6 (lib/helpdesk/custom-fields): custom field values by field key; null clears one. Checked against the ticket's team inside updateTicket. */
  custom_fields?: Record<string, unknown>;
}

// --- Multi-team workflows (agent B, 1.19.0) ------------------------------------

export const HD_CONDITION_OPS = ["equals", "not_equals", "in", "contains", "is_empty", "not_empty", "is_true", "is_false"] as const;
export type HdConditionOp = (typeof HD_CONDITION_OPS)[number];

/** The requester's directory facts a condition or a route may read. */
export const HD_REQUESTER_FIELDS = ["department", "office", "location", "title", "manager"] as const;
export type HdRequesterField = (typeof HD_REQUESTER_FIELDS)[number];

/**
 * One test. `field` is a form key (answer), a requester field
 * (HD_REQUESTER_FIELDS, or a custom directory field key), or
 * "<step_key>.<output_key>" (output: what an earlier task recorded).
 * `value` is compared as text, case-insensitively; yes/no answers read as
 * "yes"/"no" (and "true"/"false").
 */
export interface HdConditionRule {
  source: "answer" | "requester" | "output";
  field: string;
  op: HdConditionOp;
  value?: string | string[];
}

/** A step runs only when this holds; otherwise it is skipped with a note on the request. */
export interface HdStepCondition {
  match: "all" | "any";
  rules: HdConditionRule[];
}

/** Pick the task's team when it starts: the first map entry whose value equals the field's; else fallback; else the task's team_id. */
export interface HdTaskRoute {
  source: "answer" | "requester";
  field: string;
  map: { value: string; team_id: number }[];
  fallback_team_id?: number | null;
}

export type HdTaskOutputType = "text" | "number" | "date" | "select" | "yes_no";

/** What a task team records when it finishes (a hand-off to later steps). */
export interface HdTaskOutputDef {
  key: string;
  label: string;
  type: HdTaskOutputType;
  required?: boolean;
  options?: { value: string; label: string }[];
}

export interface HdStepExtrasB {
  when?: HdStepCondition;
  /** 1.41.0: the stage it is in (HdWorkflowDefinition.stages). A group's tasks are in the group's. */
  stage?: string;
  /** 1.41.0: its number in one run, on a step added to that run only; the others keep theirs. Never in a workflow itself. */
  n?: number;
}

/** 1.40.0: who does a task (lib/helpdesk/workflow-steps-shared). Absent: the team's usual way of sharing tickets out. */
export type HdTaskAssign = { kind: "user"; user_id: number } | { kind: "request_owner" } | { kind: "step"; step_key: string };

export type HdTaskStepDefB = HdTaskStepDef &
  HdStepExtrasB & {
    assign?: HdTaskAssign;
    /** 1.41.0: a line in the request's own ticket, or a ticket of its own (absent: every step before 1.41.0). */
    where?: "line" | "ticket";
    route?: HdTaskRoute;
    /** "Can't be done": stop the run for the coordinating team (default), or carry on. */
    on_cant_do?: "stop" | "continue";
    outputs?: HdTaskOutputDef[];
    /** 1.19.2: checklist templates added to the task's ticket when it starts (lib/helpdesk/checklists, agent W3). */
    checklist_ids?: number[];
  };

export type HdParallelStepDefB = Omit<HdParallelStepDef, "steps"> & HdStepExtrasB & { steps: HdTaskStepDefB[] };

export type HdWorkflowStepB =
  | ((HdApprovalStepDef | HdWaitStepDef | HdNotifyStepDef | HdFinishStepDef) & HdStepExtrasB)
  | HdTaskStepDefB
  | HdParallelStepDefB;

export interface HdWorkflowDefinitionB extends Omit<HdWorkflowDefinition, "steps"> {
  steps: HdWorkflowStepB[];
}

export interface HdTaskTransfer {
  from_team_id: number | null;
  from_team_name: string | null;
  to_team_id: number | null;
  to_team_name: string | null;
  at: string;
  /** Who moved it (recorded from 1.19.0 on; absent on older entries and engine-made moves). */
  actor_id?: number | null;
  actor_name?: string | null;
  /** Why, when the mover said. */
  note?: string;
}

/** A required hand-off field still empty: the 409/400 `missing` of a task's solve or outcome. */
export interface HdMissingOutput {
  key: string;
  label: string;
}

export type HdOutputValue = string | number | boolean | null;

/** POST /api/helpdesk/tickets/[number]/task-outcome. */
export interface HdTaskOutcomeInput {
  outcome: "done" | "cant_do";
  /** Required for cant_do. */
  note?: string;
  outputs?: Record<string, HdOutputValue>;
  handoff_note?: string;
}

export interface HdHandoff {
  step_key: string;
  title: string;
  team_name: string | null;
  outputs: { key: string; label: string; value: string }[];
  note: string;
  at: string | null;
}

/** The task a workflow context was opened from, as the run's pinned definition has it. */
export interface HdWorkflowContextTask {
  step_key: string;
  title: string;
  /** Hand-off fields asked when it is marked done. */
  outputs: HdTaskOutputDef[];
  /** "Can't be done": the run stops for the coordinating team, or carries on. */
  on_cant_do: "stop" | "continue";
  /** The team that takes the request back (the request type's team, else the request's). */
  coordinating_team: { id: number; name: string } | null;
}

/** GET /api/helpdesk/tickets/[number]/workflow-context: the request as a task team reads it. */
export interface HdWorkflowContext {
  request: { number: number; step_ref: string; subject: string; status: HdStatus; request_type_title: string | null; created_at: string };
  requester: HdRequesterCard;
  form: HdFormField[];
  form_answers: HdFormAnswers;
  /** Public messages only: no internal notes, no replies waiting for review. */
  messages: HdMessage[];
  workflow: HdWorkflowProgress | null;
  handoffs: HdHandoff[];
  siblings: { number: number; step_ref: string; subject: string; team_name: string | null; status: HdStatus; step_key: string; can_open: boolean }[];
  /** The task ticket's own step (null when the context was opened from the request itself). */
  task: HdWorkflowContextTask | null;
  /** Why the caller sees it: their teams with a task on it; and whether they may work the request itself. */
  viewer: { team_names: string[]; can_work_request: boolean; /** 1.41.0: they started its workflow from the desk. */ started_it?: boolean };
}

/** Aliases kept from lib/helpdesk/types-b (merged here). */
export type HdApproverDefB = HdApproverDef;
export type HdApproverKindB = HdApproverKind;
export type HdApprovalDecisionB = HdApprovalDecision;
export type HdWorkflowRunStateB = HdWorkflowRunState;
export type HdRunStepStateB = HdRunStepState;
export type HdProgressStepB = HdProgressStep;
export type HdWorkflowProgressB = HdWorkflowProgress;
