import type { DueHistoryEntry, PolicyDefaultsLayer } from "./ack-due";
import type { ReadingPrefs } from "./reading-prefs";

export type DocType = "sop" | "technical" | "policy" | "knowledge";
export type DocStatus = "draft" | "published";

// --- Auth & roles ------------------------------------------------------------

export type Role = "viewer" | "editor" | "approver" | "admin";

/** Ordered low → high. Used for "at least this role" checks. */
export const ROLE_ORDER: Role[] = ["viewer", "editor", "approver", "admin"];

export const ROLE_LABEL: Record<Role, string> = {
  viewer: "Viewer",
  editor: "Editor",
  approver: "Approver",
  admin: "Admin",
};

export const ROLE_BLURB: Record<Role, string> = {
  viewer: "Read documents and submit suggestions.",
  editor: "Create and edit documents. Changes to live docs go through review.",
  approver: "Everything editors do, plus publish and review the queue.",
  admin: "Full control, including managing users and settings.",
};

export function roleAtLeast(role: Role, min: Role): boolean {
  return ROLE_ORDER.indexOf(role) >= ROLE_ORDER.indexOf(min);
}

export type ApprovalMode = "strict" | "open";

export interface User {
  id: number;
  username: string;
  email: string;
  /** 1 when the owner typed the email on their profile (unconfirmed), 0 when an admin, SCIM or the IdP set it (1.16.0). */
  email_self_set: number;
  name: string;
  role: Role;
  status: "active" | "disabled";
  auth_provider: string;
  external_id: string | null;
  must_change_password: number;
  totp_enabled: number;
  /** Linked people-directory entry (auto-matched or admin-set); null = unlinked. */
  directory_person_id: number | null;
  /** Master switch for subscription emails (1 = on). */
  email_notifications: number;
  /** Personal Slack/Teams incoming-webhook URL; empty = off. */
  notify_webhook_url: string;
  /** App-wide page width preference: normal | wide | full. */
  page_width: string;
  /** How they read documents (lib/reading-prefs); "" and absent mean not chosen. */
  read_width?: string;
  read_size?: string;
  /** Interface scale: compact | default | large | larger. */
  ui_scale: string;
  /** Bare-key shortcuts (/ @ > # ? c and the g-chords) on or off (WCAG 2.1.4). */
  single_key_shortcuts: boolean;
  /** Newsletter capability: none | contributor | approver. */
  newsletter_role: string;
  /** Color theme preference: light | dark | system. */
  theme: string;
  /** Dark style (1.20.35): workspace | slate | graphite | black. Optional: rows read before the column existed. */
  dark_style?: string;
  /** Time zone choice (lib/zone): "" Browser (automatic), "workspace" Workspace default, or an IANA zone. */
  timezone: string;
  /** The zone the person's browser last reported (components/BrowserZoneSync); "" until it has. */
  browser_timezone?: string;
  /** Date rendering: auto | us | iso | eu. */
  date_format: string;
  /** Small data: URL avatar; empty = initials. */
  avatar: string;
  /** Per-event notification routing: kind -> {inapp?, webhook?, email?}. */
  notify_prefs: Record<string, Record<string, boolean>>;
  created_at: string;
  last_login_at: string | null;
}

/** The shape exposed to the client (never includes password material). */
export interface SessionUser {
  id: number;
  username: string;
  name: string;
  email: string;
  role: Role;
  must_change_password: boolean;
  /** App-wide page width preference: normal | wide | full. */
  page_width: "normal" | "wide" | "full";
  /** The width and text size they read documents with (lib/reading-prefs). */
  reading?: ReadingPrefs;
  /** Interface scale, a multiplier on the fluid root size. */
  ui_scale: "compact" | "default" | "large" | "larger";
  /** Bare-key shortcuts on or off; Ctrl/⌘+K always works. */
  single_key_shortcuts: boolean;
  /** Newsletter capability: none | contributor | approver (admins: full). */
  newsletter_role: "none" | "contributor" | "approver";
  /** Color theme preference: light | dark | system. */
  theme: "light" | "dark" | "system";
  /**
   * Which dark ramp this person sees when the page is dark (1.20.35,
   * lib/dark-style); "workspace" follows the workspace default. Optional so
   * a SessionUser built elsewhere (an API token's, a test's) needs no change;
   * read it as `user.dark_style ?? "workspace"`.
   */
  dark_style?: "workspace" | "slate" | "graphite" | "black";
  /**
   * Time zone choice (lib/zone): "" Browser (automatic, the default),
   * "workspace" Workspace default, or an IANA zone. Read the zone itself
   * through settingsForUser / personZone, never this field alone.
   */
  timezone: string;
  /** The zone this person's browser last reported; "" until it has. Optional so a SessionUser built elsewhere needs no change. */
  browser_timezone?: string;
  /** Date rendering; auto = workspace default. */
  date_format: "auto" | "medium" | "long" | "iso" | "us" | "eu";
  /** Small data: URL avatar; empty = initials. */
  avatar: string;
  /**
   * 1.21.4: set when this is a CompassDocs support session (lib/support):
   * the app shell shows the support banner from it. Never set for one of
   * the customer's accounts.
   */
  support?: SupportSessionFacts;
}

/** What the support banner shows (lib/support LiveSupportSession, client-safe). */
export interface SupportSessionFacts {
  session_id: number;
  level: "read_only" | "admin";
  staff_name: string;
  staff_email: string;
  reason: string;
  emergency: boolean;
  /** ISO: the session ends then. */
  expires_at: string;
}

export interface Suggestion {
  id: number;
  document_id: number | null;
  proposed_title: string;
  body: string;
  status: "open" | "accepted" | "dismissed";
  created_by: number;
  author_name: string;
  document_title: string | null;
  created_at: string;
  resolved_by: number | null;
  resolved_at: string | null;
}

export interface ChangeRequest {
  id: number;
  document_id: number;
  kind: "edit" | "publish";
  title: string;
  content: string;
  summary: string;
  tags: string;
  type: DocType;
  target_status: DocStatus;
  note: string;
  status: "pending" | "approved" | "rejected";
  created_by: number;
  author_name: string;
  document_title: string | null;
  /** Visibility of the target doc's space — approvers see when a change goes to the open internet. */
  space_visibility: "public" | "internal" | "private" | null;
  /** When set, approving also moves the doc to this space. */
  space_id: number | null;
  target_space_name: string | null;
  /**
   * The submitter's recommendation for the readers of a confirmed document
   * (A6, 1.11.0): 'keep' (editorial fix), 'reset' (material change), or
   * 'auto' when none was given. The approver decides at approval.
   */
  ack_policy: "keep" | "reset" | "auto";
  ack_reason: string;
  /** The target document's requirement and confirmation marker (from the review list's join; null when the document is gone). */
  ack_required: number | null;
  ack_version_id: number | null;
  created_at: string;
  reviewed_by: number | null;
  reviewed_at: string | null;
  review_note: string;
}

export const DOC_TYPES: { value: DocType; label: string; blurb: string }[] = [
  { value: "sop", label: "SOP", blurb: "Step-by-step standard operating procedures" },
  { value: "technical", label: "Technical", blurb: "Architecture, runbooks, and API docs" },
  { value: "policy", label: "Policy", blurb: "Company rules, compliance, and guidelines" },
  { value: "knowledge", label: "Knowledge", blurb: "How-tos, FAQs, and tribal knowledge" },
];

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  sop: "SOP",
  technical: "Technical",
  policy: "Policy",
  knowledge: "Knowledge",
};

export interface Space {
  id: number;
  slug: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  created_at: string;
  /** public = anyone on the internet; internal = any signed-in user; private = granted groups. */
  visibility: "public" | "internal" | "private";
  /** Template auto-applied when creating a doc from this space (null = blank). */
  default_template_id: number | null;
  /** Layout the space page opens with; visitors can switch and are remembered. */
  default_view: SpaceView;
  /** How the top of its front page looks (1.37.0). Read it through lib/space-front-shared frontStyle: anything unknown is the blue card. */
  front_style: string;
  /**
   * The space layer of the policy deadline cascade (E1, 1.13.0): any subset
   * of the seven numbers and owner_user_id; a key absent means inherit from
   * the workspace. Stored as written (validated on the way in); read it
   * through lib/ack-due sanitizeLayer / resolveDefaults.
   */
  policy_defaults: PolicyDefaultsLayer;
}

/** "front" is the space's front page (1.37.0); the rest lay out its list. */
export type SpaceView = "front" | "cards" | "table" | "tree" | "board" | "timeline" | "tags";
export const SPACE_VIEWS: SpaceView[] = ["front", "cards", "table", "tree", "board", "timeline", "tags"];

export interface Document {
  id: number;
  space_id: number;
  /** Optional category within the space (null = General). */
  category_id: number | null;
  title: string;
  slug: string;
  type: DocType;
  status: DocStatus;
  content: string;
  summary: string;
  tags: string[];
  author: string;
  /** 1 = readers must confirm they've read this doc (enterprise). */
  ack_required: number;
  /**
   * The confirmation marker (1.10.0): a confirmation counts while its
   * acknowledged_at >= this. Moves only when an editor asks everyone to
   * re-confirm, never on a metadata-only save (updated_at is the conflict
   * token, not the currency marker).
   */
  ack_revision_at: string;
  /** The doc_versions id everyone is asked to confirm (null only before the first version). */
  ack_version_id: number | null;
  /** Last time a compliance reminder went out for this doc (enterprise). */
  ack_last_reminded_at?: string | null;
  /** How the document treats a text edit (A5, 1.10.1): 'ask' the editor each time, 'material' only when the change looks material, 'reset' always re-ask everyone. */
  ack_edit_default: AckEditDefault;
  /** The policy's own confirmation statement (C2, 1.12.0); null = the workspace default. */
  ack_statement: string | null;
  /** 1 = readers type their full name to confirm (a local account also re-enters its password) (C2, 1.12.0). */
  ack_signature: number;
  /** Re-confirm every N months (G1, 1.12.0); null = never. */
  ack_recert_months: number | null;
  /** When the next re-confirmation cycle fires (G1); null when no interval is set. */
  ack_next_recert_at: string | null;
  /** The date the policy took effect (G1); set when the requirement is first switched on. */
  ack_effective_at: string | null;
  /** When the policy was retired (G3, 1.12.0); null while it is live. */
  ack_retired_at: string | null;
  /** Who retired it, as a name snapshot (G3); '' while live. */
  ack_retired_by_name: string;
  /** Why it was retired (G3); '' while live. */
  ack_retired_reason: string;
  /** The policy that replaced it (G3); null when none. */
  ack_superseded_by: number | null;
  /** Non-null = this doc is a draft branch of that document. */
  branch_of: number | null;
  /** Nested pages: the parent document (null = top level). */
  parent_id: number | null;
  /** Manual order among siblings under the same parent. */
  position: number;
  /** Content review cadence in days (null = no review schedule). */
  review_interval_days?: number | null;
  /** When the next review is due (null when no schedule). */
  review_due_at?: string | null;
  /** When the reminder for that date went out (null = not yet). */
  review_reminded_at?: string | null;
  /** Last "mark as reviewed" (null = never explicitly reviewed). */
  last_reviewed_at?: string | null;
  last_reviewed_by?: string | null;
  /** One-shot: publish this draft at the given time (null = not scheduled). */
  publish_at?: string | null;
  /** One-shot: unpublish (back to draft) at the given time. */
  archive_at?: string | null;
  /**
   * Handbooks 1.18.0: "Where people find it" as stored ('space' or
   * 'handbook_only'; see lib/handbook-visibility for the effective rule),
   * the policy page's "In short" points and its "Applies to" line.
   * Optional because older row shapes (search cards, change requests) omit them.
   */
  find_mode?: "space" | "handbook_only";
  summary_points?: string[];
  applies_to?: string;
  /** 1.38.0: shown with a cover (components/doc/DocTitle). Optional as above. */
  cover?: boolean;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface DocumentWithSpace extends Document {
  space_name: string;
  space_slug: string;
  space_icon: string;
  space_color: string;
  space_visibility: "public" | "internal" | "private";
}

// --- Read confirmation decisions (1.10.0, A2/C1) ----------------------------

/** What a caller asks updateDocument to do with existing confirmations when the text changes. */
export type AckPolicy = "keep" | "reset" | "auto";

/** A document's answer to "when the text changes" (A5, 1.10.1); the workspace default lives in Program settings. */
export type AckEditDefault = "ask" | "material" | "reset";

/** Where a decision came from (the C1 vocabulary). */
export type AckSource =
  | "edit"
  | "merge"
  | "restore"
  | "approval"
  | "manual"
  | "api"
  | "mcp"
  | "import"
  | "image"
  | "ticket"
  | "bulk"
  | "schedule"
  | "recurrence"
  | "default";

/** 'reset' asked everyone again; 'kept' left confirmations standing; 'retired' is a lifecycle row with frozen counts (G3, later). */
export type AckOutcome = "reset" | "kept" | "retired";

/** One row of the decision ledger (ack_decisions), newest first from listAckDecisions. */
export interface AckDecision {
  id: number;
  /** Null once the policy has been purged; document_title keeps the name. */
  document_id: number | null;
  /** The version the decision was taken for (the new text). Plain id, no FK, like acknowledgements.version_id. */
  version_id: number | null;
  /** 1-based Version-history number of that version; null when it is gone. */
  rev: number | null;
  outcome: AckOutcome;
  decided_at: string;
  source: AckSource;
  /** 'all' = the whole audience; 'users' = a named subset (D4, later). */
  scope: "all" | "users";
  decided_by: number | null;
  decided_by_name: string;
  /** The policy the submitter proposed on an approval ('' when nobody proposed one). */
  submitted_policy: "keep" | "reset" | "";
  submitted_by: number | null;
  submitted_by_name: string;
  reason: string;
  /** What the change-size heuristic suggested ('' when it was not consulted). */
  suggested: "keep" | "reset" | "";
  overrode_suggestion: boolean;
  /** Share of words changed against the confirmed text, one decimal place; null when not measured. */
  change_pct: number | null;
  /** Confirmations made stale by a reset, or left standing by a keep. */
  confirmations_affected: number | null;
  /** People in the audience when the decision was taken. */
  eligible: number | null;
  /** When notices went out for a reset (H1/H4, later; null in 1.10.0). */
  notified_at: string | null;
}

/** What updateDocument did about confirmations, echoed by PUT /api/documents/[id]. */
export interface AckOutcomeInfo {
  /** False when the save changed nothing at all (no UPDATE, no version, no reset). */
  changed: boolean;
  /** The text or title differs from the version everyone was last asked to confirm. */
  substantive: boolean;
  /** The marker moved: everyone is asked again. */
  reset: boolean;
  /** Current confirmations that went stale (0 when kept or when nobody was asked). */
  confirmations_reset: number;
  policy: AckPolicy;
  source: AckSource;
  /** The ledger row this save wrote; null when no decision was taken. */
  decision_id?: number | null;
}

export interface Attachment {
  id: number;
  document_id: number;
  filename: string;
  stored_name: string;
  mime_type: string;
  size: number;
  created_by: number | null;
  created_at: string;
  /** 1.29.1: "claude" when the Claude connector added it (lib/file-intake), else "". */
  added_via?: string;
  /** The exact text the connector put in the page for it, so Undo can take it out again. */
  placed_markdown?: string;
  /** 1.29.1: the change request that text waits in, when an approver decides first. */
  placed_request_id?: number | null;
  /**
   * 1.29.3, listAttachments only: a number that changes when the file is
   * replaced, null for one that never was. On a picture's address as `?v=`,
   * so a page that already shows the old one asks for the new one.
   */
  replaced?: number | null;
  /** 1.36.0: whether a PDF is shown on the page itself (lib/attached-pdf); null where nobody chose. */
  on_page?: boolean | null;
}

export interface DocVersion {
  id: number;
  document_id: number;
  title: string;
  content: string;
  author: string;
  note: string;
  /** If this version was created by restoring an older one, that version's id. */
  restored_from: number | null;
  created_at: string;
  /**
   * Provenance (1.10.1, C6): who published this version and, when it came
   * through a change request, who approved it. The ids are ON DELETE SET
   * NULL; the names are snapshots. Rows from before 1.10.1 have
   * published_by_name backfilled from `author` and approved_by_name from the
   * legacy "approved by" note suffix where one was written; everything else
   * is blank.
   */
  published_by: number | null;
  published_by_name: string;
  approved_by: number | null;
  approved_by_name: string;
  change_request_id: number | null;
}

// --- Read confirmation notices (1.10.1, E3/H4) ------------------------------

/** What an outbox row asks the drain to send (H4). 'digest' is a notice kind only (F4/E2, later). */
export type AckNoticeMode = "request" | "reminder" | "updated" | "due" | "overdue" | "escalation" | "welcome";
export type AckNoticeKind = AckNoticeMode | "digest";

/** A channel a notice actually went out on: 'email' only when the mail was accepted by the server. */
export type AckNoticeChannel = "inapp" | "email" | "webhook";

/** One row of the per-person notice log (ack_notices), newest first from listAckNotices. */
export interface AckNotice {
  id: number;
  /** Null once the account is deleted; user_name and user_email keep the snapshot. */
  user_id: number | null;
  user_name: string;
  user_email: string;
  /** Null once the policy is purged; document_title keeps the name. */
  document_id: number | null;
  document_title: string;
  kind: AckNoticeKind;
  channels: AckNoticeChannel[];
  sent_at: string;
  by_user_id: number | null;
  /** 'system' when no person asked (a sweep, a schedule). */
  by_name: string;
  outbox_id: number | null;
}

/** One queued fan-out (ack_outbox), as the drain claims it. */
export interface AckOutboxRow {
  id: number;
  document_id: number | null;
  mode: AckNoticeMode;
  source: AckSource | "";
  reason: string;
  actor_id: number | null;
  actor_name: string;
  /** Null = everyone pending at delivery time. */
  user_ids: number[] | null;
  not_before: string;
  claimed_at: string | null;
  done_at: string | null;
  attempts: number;
  emailed: number | null;
  noticed: number | null;
  error: string | null;
  /** The sending request's origin kept for the links; '' when no request queued the row (1.10.1). */
  origin: string;
  /** What a sweep handed the drain (E2, 1.13.0): the due dates of a 'due' row, the overdue people and roles of an 'escalation' row; null otherwise. */
  payload: unknown | null;
}

// --- Audiences and assignments (1.13.0, D1) ----------------------------------

/** Who a policy asks: everyone who can see its space, or the people its rules name. */
export type AudienceMode = "space" | "targeted";
export type AudienceRuleKind = "group" | "user" | "role";
export type AudienceRuleEffect = "include" | "exclude";

/** One row of policy_audience_rules: `ref` is a group id, a user id or a ladder role name, as text. */
export interface AudienceRule {
  kind: AudienceRuleKind;
  ref: string;
  effect: AudienceRuleEffect;
  /** The policy set that wrote the rule (D3, 1.14.0); null or absent for a rule written on the Settings tab. */
  set_id?: number | null;
}

/** How a person came to owe a policy (policy_assignments.source). 'set' and 'recert' are reserved for D3 and later cycles. */
export type PolicyAssignmentSource = "space" | "group" | "role" | "user" | "new_member" | "set" | "recert" | "manual";

/** Why an assignment closed (policy_assignments.removed_reason); '' while open. */
export type PolicyRemovedReason = "left_group" | "access_removed" | "audience_narrowed" | "disabled" | "set_unassigned" | "";

/** One policy's audience, deadline and reminder configuration (policy_settings); the E1/E2 numbers are null = inherit. */
export interface PolicySettings {
  document_id: number;
  audience_mode: AudienceMode;
  assign_new_members: number;
  exclude_stewards: number;
  owner_user_id: number | null;
  due_days: number | null;
  /** A fixed deadline as 'YYYY-MM-DD' (read as text on purpose: the date parser in lib/db is reserved for ack_effective_at). */
  due_at: string | null;
  remind_before_days: number | null;
  remind_every_days: number | null;
  escalate_after_days: number | null;
  nudge_every_days: number | null;
  requested_by: number | null;
  requested_at: string | null;
}

/** One person's standing on one policy (policy_assignments): open while removed_at and exempt_at are null. */
export interface PolicyAssignment {
  id: number;
  document_id: number;
  user_id: number;
  source: PolicyAssignmentSource;
  assigned_at: string;
  /** The person's own cycle start: a confirmation counts only from the later of this and the document marker. */
  cycle_started_at: string;
  due_at: string | null;
  /** The deadline's moves, oldest first (one shape for every writer: lib/ack-due's DueHistoryEntry). */
  due_history: DueHistoryEntry[];
  reminded_at: string | null;
  reminder_count: number;
  escalated_at: string | null;
  snoozed_until: string | null;
  snoozed_by: number | null;
  exempt_at: string | null;
  exempt_by: number | null;
  exempt_by_name: string;
  exempt_reason: string;
  exempt_until: string | null;
  removed_at: string | null;
  removed_reason: PolicyRemovedReason;
}

// --- Needs attention (1.14.0, F1) -------------------------------------------

/**
 * Why a row is in the Overview's "Needs attention" queue (lib/db
 * policyNeedsAttention), one reason per row, decided in this priority order.
 * The first four and 'standing_exemption' are per-person rows (one
 * assignment each); 'drifted' and 'kept_n' are policy-level rows, with
 * assignment_id and user_id null, that ask the compliance manager, not the
 * editor, to close the loop ("Ask everyone to re-confirm…").
 */
export type PolicyAttentionReason =
  | "overdue"
  | "escalated"
  | "never_opened"
  | "opened_not_confirmed"
  | "standing_exemption"
  | "drifted"
  | "kept_n";

/** One row of `attention.rows` on GET /api/admin/compliance (F1, 1.14.0). */
export interface PolicyAttentionRow {
  /** The policy_assignments row the per-row actions act on; null on a policy-level row. */
  assignment_id: number | null;
  user_id: number | null;
  /** The person's name; null on a policy-level row. */
  user_name: string | null;
  document_id: number;
  title: string;
  space_id: number;
  reason: PolicyAttentionReason;
  /**
   * 'overdue': the due date (ISO; format it with the workspace's date
   * format); 'standing_exemption': the exemption's reason; 'drifted':
   * "7.8% since v12"; 'kept_n': "Kept against the suggestion 3 times";
   * null otherwise.
   */
  detail: string | null;
  /** The person's deadline (ISO) when the row has one; null on a policy-level row. */
  due_at: string | null;
  /**
   * When the reason began (ISO): the due date plus the grace ('overdue'),
   * the escalation, the ask ('never_opened'), the last view
   * ('opened_not_confirmed'), the exemption, or the confirmation marker
   * (the policy-level rows). Null only when unknown.
   */
  since: string | null;
  /**
   * The handbook through which the person is asked (1.18.3): its title when
   * they cannot open the policy's space and read it through a published
   * handbook, for the "Through a handbook" tag; null when they can open the
   * space, on a policy-level row, and when the viewer may not see that
   * handbook (outside its audience, not managing it).
   */
  via_handbook_title: string | null;
  /** The person is asked through a handbook (1.18.3), whether or not the viewer may see its title; false on a policy-level row. */
  asked_through_handbook: boolean;
}

// --- Policy sets (1.14.0, D3) ------------------------------------------------

/** One member policy of a set, in the set's order (policy_set_docs.position, 0-based). */
export interface PolicySetDoc {
  id: number;
  title: string;
  space_name: string;
  space_icon: string;
  position: number;
  /** 1 while the policy requires confirmation; 0 for a member not yet switched on (or paused), which assigning the set switches on. */
  ack_required: number;
}

/** Where the set's member policies stand, over their open rows of active accounts: how many are asked, confirmed, overdue, and the percentage. */
export interface PolicySetProgress {
  required: number;
  confirmed: number;
  overdue: number;
  pct: number;
}

/** One row of policy_sets with its ordered members and its progress (listPolicySets, GET /api/admin/compliance/sets). */
export interface PolicySetRow {
  id: number;
  name: string;
  description: string;
  /** 1 while the set can be assigned and auto-assigns; 0 once deactivated (reversible). */
  active: number;
  /** 1 when every new account lands on the set's policies on day one. */
  assign_new_members: number;
  created_at: string;
  deactivated_at: string | null;
  docs: PolicySetDoc[];
  progress: PolicySetProgress;
}

/** What POST /api/admin/compliance/sets takes (lib/policy-sets parseSetInput shapes it). */
export interface PolicySetInput {
  name: string;
  description: string;
  /** Ordered, deduped, 1..SET_DOCS_MAX published non-branch document ids. */
  doc_ids: number[];
  assign_new_members: boolean;
}

/** What PATCH /api/admin/compliance/sets/[id] takes: any subset; `doc_ids` replaces the whole list in its order. */
export interface PolicySetPatch {
  name?: string;
  description?: string;
  doc_ids?: number[];
  assign_new_members?: boolean;
  active?: boolean;
}

/** Who a set is assigned to (POST /api/admin/compliance/sets/[id]): named people and groups, or everyone who can see each policy's space. */
export interface PolicySetTarget {
  user_ids: number[];
  group_ids: number[];
  everyone: boolean;
}

/** What assigning a set did (assignPolicySet). */
export interface PolicySetAssignResult {
  /** Member policies the assignment reached (a retired or trashed member is skipped). */
  policies: number;
  /** Distinct active accounts the target names (every active account for `everyone`). */
  people: number;
  /** Rows the reconciles opened or re-opened on the policies that were already asking; the switched-on ones count theirs at delivery. */
  added: number;
  /** Titles of the members that did not yet require confirmation and were switched on with the defaults. */
  switched_on: string[];
  /** Titles of the members already asking everyone who can see their space, left in space mode (a set never narrows). */
  not_narrowed: string[];
}

export interface SearchHit {
  id: number;
  title: string;
  slug: string;
  type: DocType;
  status: DocStatus;
  space_name: string;
  space_slug: string;
  space_icon: string;
  space_color: string;
  tags: string[];
  snippet: string;
  updated_at: string;
  /** How the hit was found: keyword match, semantic similarity, or both. */
  match?: "keyword" | "semantic" | "both";
  /** Ancestor page titles, outermost first (nested pages, when enabled). */
  path?: string[];
  /** 1.29.6: found by a word that means the same: “vacation” also means “time off” (lib/everyday-words). */
  also?: { word: string; found: string };
}
