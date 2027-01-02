// Helpdesk notifications (1.19.0): the bell and the hd_* emails for every
// helpdesk event, one function per event. Agents A (tickets, messages, the
// SLA sweep) and B (workflows, approvals) call these after their writes
// commit; each loads what it needs by id, never throws, and never holds a
// database client while it mails (fire-and-forget: `void notifyX(...)`).
//
// Two audiences, two paths:
//   requester-facing (received, an agent's reply, approval decided, solved +
//     CSAT) go straight to the bell (kind "hd_request") and to email, the
//     per-event email choice honoured the way training's notices honour it
//     (Account → Notifications; a missing preference is "on"). A requester
//     without an account (an outside sender, when that setting is on) is
//     mailed at the address the ticket was opened from.
//   agent-facing (assigned, new in my teams, the requester replied, an
//     internal note, a workflow task, SLA nearing / breached, reopened, and
//     approval needed for any approver) go through deliverToAgent(), the
//     adapter onto agent F's per-agent preferences (lib/helpdesk/notify-prefs
//     deliverAgentNotification: quiet hours, pause, channels, Web Push).
//     Until that module lands the adapter does bell + email itself.
//
// Links: requesters land on /help/requests/[n], agents on /desk/tickets/[n],
// approvers on /help/approvals. Nobody is notified of their own action.
// Server-only.

import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { notify, notifyPrefAllows } from "../notifications";
import type { HdEmailTemplate } from "./notify-prefs";
import { getNotifyPrefsFor } from "../db";
import { logEvent } from "../log";
import { hq, hqOne } from "./db-core";
import { RT_FORM_SQL, RT_TITLE_SQL } from "./deleted-settings-schema";
import { getHelpdeskSettings } from "./settings";
import { zoneAbbr } from "../zone";
import { hdLinks, helpdeskOrigin, sendHelpdeskTemplate, userEmails, type HelpdeskThread } from "./email";
import { markdownToPlain, MARKDOWN_PLAIN_SOURCE_MAX } from "./inbound-parse";
import { MESSAGE_SOURCE, renderEmail } from "../email-templates";
import { csatBlock } from "./csat";
import { HD_PRIORITY_LABEL } from "./types";
import type { HdPriority, HdSource, HdStatus } from "./types";
import type { Role } from "../types";
import { stepRefOf, ticketRefText } from "./ticket-ref";
import { stepPlaces } from "./workflow-steps-shared";
import { ticketRef } from "./ticket-ref";

// --- Kinds -----------------------------------------------------------------------

/**
 * The bell kinds the helpdesk writes, which are also its rows in
 * Account → Notifications (NotificationEvent["kind"] in lib/notifications
 * carries the same four).
 */
export const HD_NOTIFY_KINDS = ["hd_request", "hd_ticket", "hd_approval", "hd_sla"] as const;
export type HdNotifyKind = (typeof HD_NOTIFY_KINDS)[number];

/** Agent F's event names (lib/helpdesk/notify-prefs). */
export type HdAgentEvent =
  | "assigned_to_me"
  | "new_in_my_teams"
  | "requester_replied"
  | "mention_or_note"
  | "sla_warning"
  | "sla_breach"
  | "approval_needed"
  | "task_assigned"
  | "reopened"
  | "followed_update"
  // 1.20.6 (lib/helpdesk/desk-calendar-reminders).
  | "event_reminder"
  // Bounce handling (lib/helpdesk/bounce-record).
  | "reply_bounced";

export interface HdAgentPayload {
  ticketNumber: number;
  title: string;
  body: string;
  urgent: boolean;
  /** In-app path. */
  url: string;
  /** The ticket's team (F's per-team switch for "new in my teams"). */
  teamId?: number | null;
  /** The email this event sends, when it sends one: F's email channel passes it to sendHelpdeskEmail. */
  email?: { template: HdEmailTemplate; vars: Record<string, string> };
}

export interface NotifyContext {
  /** Absolute origin for links (the request's); omitted in sweeps. */
  origin?: string;
  /** Who did it: never notified of their own action. */
  actorId?: number | null;
  actorName?: string;
  /**
   * 1.19.2 (agent W5): the addresses an inbound email (a reply-all) already
   * reached directly. The requester and CCs among them get the bell but no
   * mailed copy of it.
   */
  directRecipients?: string[];
  /** 1.20.32: the agent's public reply being mailed: its emails carry it, so a failed one shows on that message. */
  messageId?: number;
}


/** Test hook: record agent deliveries (they are still delivered). */
let agentSpy: ((userId: number, event: HdAgentEvent, payload: HdAgentPayload) => void) | null = null;
export function setAgentDeliverySpyForTests(spy: typeof agentSpy): void {
  agentSpy = spy;
}

/**
 * The one place agent-facing notices leave this module: agent F's
 * deliverAgentNotification (lib/helpdesk/notify-prefs) applies the agent's
 * matrix, quiet hours and pause, and fans out to the bell, email (back
 * through email.sendHelpdeskEmail) and Web Push. Nobody hears of their own
 * action.
 */
export async function deliverToAgent(userId: number, event: HdAgentEvent, payload: HdAgentPayload, ctx: NotifyContext = {}): Promise<void> {
  if (userId === ctx.actorId) return;
  const round = rounds.getStore();
  if (round?.open && NOTICE_RANK[event] !== undefined) {
    round.waiting.push({ userId, event, payload, ctx });
    return;
  }
  await sendToAgent(userId, event, payload, ctx);
}

// 1.40.0: one notice per person per event. A new request can be news to one
// person three ways (it was assigned to them, a rule told them, it is new in
// their team), and each used to ring. Inside oneNoticeEach the notices about a
// ticket wait until the event has run its course; then each person gets the
// one that says most, and another only on a channel that one didn't use (their
// own settings may send a reply by email and an assignment to the bell).
// Approvals and workflow tasks ask for something, so they never wait.
const NOTICE_RANK: Partial<Record<HdAgentEvent, number>> = {
  assigned_to_me: 1,
  requester_replied: 2,
  reopened: 2,
  sla_breach: 3,
  sla_warning: 4,
  mention_or_note: 5,
  followed_update: 6,
  new_in_my_teams: 7,
};

interface WaitingNotice {
  userId: number;
  event: HdAgentEvent;
  payload: HdAgentPayload;
  ctx: NotifyContext;
}
const rounds = new AsyncLocalStorage<{ open: boolean; waiting: WaitingNotice[] }>();

/** Run what one event sets off, then tell each person once. Inside another round it is part of that one. */
export async function oneNoticeEach<T>(fn: () => Promise<T>): Promise<T> {
  if (rounds.getStore()?.open) return fn();
  const round = { open: true, waiting: [] as WaitingNotice[] };
  try {
    return await rounds.run(round, fn);
  } finally {
    round.open = false;
    const people = new Map<string, WaitingNotice[]>();
    for (const w of round.waiting) {
      const key = `${w.userId}:${w.payload.ticketNumber}`;
      people.set(key, [...(people.get(key) ?? []), w]);
    }
    for (const list of people.values()) {
      // Stable: of two alike, the first. An automation's line ranks under a person's note by coming later.
      list.sort((a, b) => NOTICE_RANK[a.event]! - NOTICE_RANK[b.event]!);
      const used = new Set<"bell" | "email" | "push">();
      for (const w of list) {
        if (used.size === 3) break;
        try {
          const r = await sendToAgent(w.userId, w.event, w.payload, w.ctx, [...used]);
          if (r.bell) used.add("bell");
          if (r.email) used.add("email");
          if (r.push) used.add("push");
        } catch (e) {
          logEvent("error", "helpdesk.notify_failed", { event: w.event, error: e instanceof Error ? e.message : String(e) });
        }
      }
    }
  }
}

async function sendToAgent(userId: number, event: HdAgentEvent, payload: HdAgentPayload, ctx: NotifyContext, skip: ("bell" | "email" | "push")[] = []) {
  const { deliverAgentNotification } = await import("./notify-prefs");
  const sent = await deliverAgentNotification(userId, event, {
    skip,
    ticketNumber: payload.ticketNumber,
    title: payload.title,
    body: payload.body,
    urgent: payload.urgent,
    url: payload.url,
    teamId: payload.teamId ?? null,
    actorName: ctx.actorName,
    origin: ctx.origin,
    email: payload.email,
  });
  // A second notice that had no channel left to use told them nothing new.
  if (!skip.length || sent.bell || sent.email || sent.push) agentSpy?.(userId, event, payload);
  return sent;
}

// --- Shared plumbing -------------------------------------------------------------

async function bell(
  userIds: number[],
  kind: HdNotifyKind,
  title: string,
  body: string,
  link: string,
  ctx: NotifyContext,
  event?: RequesterNotifyEvent
): Promise<void> {
  const ids = userIds.filter((id) => id !== ctx.actorId);
  if (!ids.length) return;
  await notify(ids, {
    kind,
    // The catalog id agent I's per-event bell locks key on.
    event: event ?? kind,
    title: title.slice(0, 300),
    body: body ? body.slice(0, 500) : undefined,
    link,
    actorName: ctx.actorName,
    origin: ctx.origin,
  }).catch((e) => logEvent("error", "helpdesk.notify_failed", { kind, error: String(e) }));
}

/** Email each user who has not switched this kind's email off. */
async function emailUsers(
  userIds: number[],
  kind: HdNotifyKind,
  template: string,
  vars: Record<string, string>,
  ticketNumber: number | null,
  ctx: NotifyContext,
  cc: string[] = []
): Promise<boolean> {
  const ids = [...new Set(userIds.filter((id) => id !== ctx.actorId))];
  if (!ids.length) return false;
  let mailed = false;
  const [emails, prefs] = await Promise.all([userEmails(ids), getNotifyPrefsFor(ids).catch(() => new Map())]);
  const found = ticketNumber ? await threadFor(ticketNumber) : null;
  const thread = found && ctx.messageId && template === "hd_reply" ? { ...found, messageId: ctx.messageId } : found;
  for (const id of ids) {
    const u = emails.get(id);
    if (!u?.email) continue;
    if (!notifyPrefAllows(prefs.get(id), kind, "email")) continue;
    if (await sendHelpdeskTemplate(u.email, template, vars, thread, ctx.origin, { cc })) mailed = true;
  }
  return mailed;
}

async function threadFor(number: number): Promise<HelpdeskThread | null> {
  const t = await hqOne<{ id: number; number: number; team_id: number | null }>("SELECT id, number, team_id FROM hd_tickets WHERE number = $1", [number]);
  return t ? { ticketId: t.id, number: t.number, teamId: t.team_id } : null;
}

interface TicketCtx {
  id: number;
  number: number;
  step_ref: string;
  subject: string;
  requester_id: number | null;
  requester_name: string;
  requester_email: string;
  team_id: number | null;
  team_name: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  status: HdStatus;
  priority: HdPriority;
  source: HdSource;
  parent_ticket_id: number | null;
  parent_number: number | null;
  parent_ref: string | null;
  request_type_title: string | null;
  eta_label: string | null;
  csat_score: number | null;
  reply_token: string | null;
  first_reply_due: string | null;
  resolve_due: string | null;
  /** 1 = opened by a monitoring/API integration (lib/helpdesk/intake): no human requester to notify. */
  automated: number;
}

async function loadTicket(ticketId: number): Promise<TicketCtx | undefined> {
  return hqOne<TicketCtx>(
    `SELECT t.id, t.number, t.step_ref, t.subject, t.requester_id, t.requester_name, t.requester_email,
            t.team_id, tm.name AS team_name, t.assignee_id, COALESCE(NULLIF(u.name, ''), u.username) AS assignee_name,
            t.status, t.priority, t.source, t.parent_ticket_id, p.number AS parent_number, p.step_ref AS parent_ref,
            ${RT_TITLE_SQL} AS request_type_title, rt.eta_label, t.csat_score, t.reply_token,
            t.first_reply_due, t.resolve_due, COALESCE((to_jsonb(t) ->> 'automated')::int, 0) AS automated
       FROM hd_tickets t
       LEFT JOIN hd_teams tm ON tm.id = t.team_id
       LEFT JOIN users u ON u.id = t.assignee_id
       LEFT JOIN hd_tickets p ON p.id = t.parent_ticket_id
       LEFT JOIN hd_request_types rt ON rt.id = t.request_type_id
      WHERE t.id = $1 AND t.deleted_at IS NULL`, // 1.19.4 (C7): nothing is sent about a ticket in the recycle bin
    [ticketId]
  );
}

/** Team members (optionally leads only), active accounts. */
export async function teamMemberIds(teamId: number | null, opts: { leadsOnly?: boolean } = {}): Promise<number[]> {
  if (!teamId) return [];
  const rows = await hq<{ user_id: number }>(
    `SELECT m.user_id FROM hd_team_members m JOIN users u ON u.id = m.user_id
      WHERE m.team_id = $1 AND u.status = 'active' ${opts.leadsOnly ? "AND m.role = 'lead'" : ""}
      ORDER BY m.user_id`,
    [teamId]
  );
  return rows.map((r) => r.user_id);
}

const excerpt = (s: string, n = 280) => {
  const t = markdownToPlain(s.slice(0, MARKDOWN_PLAIN_SOURCE_MAX)).replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

// --- Requester events and the notification policy (agent I) -------------------

/**
 * The requester-facing events, for the notification catalog (agent I's
 * lib/notify-policy): each requester notice is one of these.
 */
export const REQUESTER_NOTIFY_EVENTS = [
  "hd_request_received",
  "hd_desk_replied",
  "hd_waiting_on_you",
  "hd_solved",
  "hd_approval_needed",
  "hd_approval_decided",
  "hd_workflow_message",
  "hd_merged",
  "hd_incident_update",
  // 1.20.34 (lib/helpdesk/desk-calendar-park): a reminder before the event a request is for (off unless the desk turns it on).
  "hd_event_coming_up",
] as const;
export type RequesterNotifyEvent = (typeof REQUESTER_NOTIFY_EVENTS)[number];

function requesterEvent(template: string, status: HdStatus): RequesterNotifyEvent {
  switch (template) {
    case "hd_request_received":
      return "hd_request_received";
    case "hd_reply":
      return status === "pending" ? "hd_waiting_on_you" : "hd_desk_replied";
    case "hd_solved_csat":
      return "hd_solved";
    case "hd_approval_decided":
      return "hd_approval_decided";
    case "hd_approval_needed":
      return "hd_approval_needed";
    case "hd_merged":
      return "hd_merged";
    case "hd_incident_update":
      return "hd_incident_update";
    case "hd_event_requester_reminder":
      return "hd_event_coming_up";
    default:
      return "hd_workflow_message";
  }
}

/** 1.41.0: "Where it is: Getting ready, 3 of 7 done." for a request whose workflow has stages; "" otherwise. */
async function progressLine(ticketId: number): Promise<string> {
  const g = await (await import("./asker-progress")).stageOf(ticketId).catch(() => null);
  return g ? `Where it is: ${g.title}, ${g.done} of ${g.of} done.` : "";
}

/** Requester delivery: the bell and email through the notification policy (agent I's lib/notify-policy: per-event locks, digests), or the ticket's address for a requester without an account. */
async function toRequester(
  t: TicketCtx,
  title: string,
  body: string,
  template: string,
  vars: Record<string, string>,
  ctx: NotifyContext,
  opts: { skipRequester?: boolean; excludeEmail?: string; excludeUserIds?: number[]; excludeEmails?: string[] } = {}
): Promise<void> {
  // An automated ticket (an alert or an API integration) has no person
  // behind it: no receipt, reply, "waiting on you", CSAT or workflow notice.
  if (t.automated) return;
  if (template === "hd_reply" || template === "hd_workflow_notify") vars = { ...vars, progress_line: await progressLine(t.id) };
  const link = hdLinks.request(t.number);
  const messageId = ctx.messageId && template === "hd_reply" ? ctx.messageId : null;
  const thread = { ticketId: t.id, number: t.number, teamId: t.team_id, messageId };
  const event = requesterEvent(template, t.status);
  // 1.19.1 (agent V3, lib/helpdesk/ccs): a public reply also reaches the
  // people copied on the request, on Cc of the requester's mail.
  // 1.19.2 (agent W1): a major incident's update reaches them the same way.
  // 1.19.2 (agent W5): people the reply-all itself went to get no mailed copy of it (the bell stays).
  const onMail = new Set((ctx.directRecipients ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean));
  const ccs = template === "hd_reply" || template === "hd_incident_update" ? await import("./ccs").then((m) => m.planCcNotice(t.id, event, ctx.actorId ?? null, opts.excludeEmail, { excludeUserIds: opts.excludeUserIds, alreadyMailed: onMail })) : null;
  // 1.19.2 (agent W1): addresses an incident update already reached on another linked ticket.
  if (ccs && opts.excludeEmails?.length) {
    const told = new Set(opts.excludeEmails.map((a) => a.toLowerCase()));
    ccs.cc = ccs.cc.filter((a) => !told.has(a.toLowerCase()));
  }
  let mailed = false;
  if (opts.skipRequester) {
    // The requester wrote it: only the CCs hear.
  } else if (t.requester_id) {
    const userId = t.requester_id;
    if (userId !== ctx.actorId) {
      const { shouldNotify, routeEmail } = await import("../notify-policy");
      if ((await shouldNotify(userId, event, "bell")).send) await bell([userId], "hd_request", title, body, link, ctx, event);
      // routeEmail sends now, queues for the person's digest, or skips.
      if (!onMail.size || !(await requesterOnMail(t, onMail))) {
        await routeEmail(userId, event, { title, body, link }, async () => {
          mailed = await emailUsers([userId], "hd_request", template, { ...vars, ticket_url: link }, t.number, ctx, ccs?.cc);
        });
      }
    }
  } else if (t.requester_email && onMail.has(t.requester_email.toLowerCase())) {
    // 1.19.2 (agent W5): the outside requester or portal contact was on the email itself.
  } else if (t.requester_email && (await (await import("./portal-hooks")).portalRequesterNotice(t.id, template, vars, ctx.origin, messageId))) {
    // 1.19.1 (agent V6, lib/helpdesk/portal-hooks): a customer-portal
    // contact's notice went by email from the portal, with a sign-in link.
  } else if (t.requester_email) {
    // An outside sender (no account): the address the ticket came from. No
    // Get help link works for them, so the link is the reply address's job.
    mailed = await sendHelpdeskTemplate(t.requester_email, template, { ...vars, ticket_url: link }, thread, ctx.origin, { cc: ccs?.cc });
  }
  if (ccs) {
    const { finishCcNotice } = await import("./ccs");
    await finishCcNotice(ccs, { event, title, body, link, template, vars: { ...vars, ticket_url: link }, thread, mailedWithRequester: mailed, ctx });
  }
}

/** 1.19.2 (agent W5): is the account requester's address (or the ticket's) among an email's own recipients? */
async function requesterOnMail(t: TicketCtx, onMail: Set<string>): Promise<boolean> {
  if (t.requester_email && onMail.has(t.requester_email.toLowerCase())) return true;
  if (!t.requester_id) return false;
  const u = await hqOne<{ email: string }>("SELECT email FROM users WHERE id = $1", [t.requester_id]);
  return !!u?.email && onMail.has(u.email.toLowerCase());
}

function baseVars(t: TicketCtx): Record<string, string> {
  return {
    ticket_number: ticketRefText(t),
    subject: t.subject,
    requester_name: t.requester_name || "Someone",
    team_name: t.team_name || "The helpdesk",
    priority_label: HD_PRIORITY_LABEL[t.priority] ?? t.priority,
  };
}

function guarded<A extends unknown[]>(name: string, fn: (...args: A) => Promise<void>): (...args: A) => Promise<void> {
  return async (...args: A) => {
    try {
      await fn(...args);
    } catch (e) {
      logEvent("error", "helpdesk.notify_failed", { event: name, error: e instanceof Error ? e.message : String(e) });
    }
  };
}

// --- Events ----------------------------------------------------------------------

/**
 * A new request or ticket: the requester's acknowledgement (not for a
 * workflow's task tickets, whose "requester" never asked for them) and a
 * "new in my teams" notice to the team's agents when nobody is assigned.
 */
export const notifyRequestReceived = guarded("request_received", async (ticketId: number, ctx: NotifyContext = {}) => {
  const t = await loadTicket(ticketId);
  if (!t) return;
  ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
  // 1.20.33: an acknowledgement held for the rate limit on requesters a rule took from the message (lib/helpdesk/automations).
  const ackHeld = !!(await hqOne("SELECT 1 FROM hd_tickets WHERE id = $1 AND requester_ack_held_at IS NOT NULL", [ticketId]));
  if (t.source !== "workflow" && !t.parent_ticket_id && !ackHeld) {
    await toRequester(
      t,
      `Request ${ticketRef(t)} received`,
      t.subject,
      "hd_request_received",
      {
        ...baseVars(t),
        request_type: t.request_type_title ?? "",
        eta_line: t.eta_label ? `Expected: ${t.eta_label}.` : "",
      },
      // The requester is told even when they raised it themselves.
      { ...ctx, actorId: null }
    );
  }
  if (!t.assignee_id && t.source !== "workflow") {
    for (const id of await teamMemberIds(t.team_id)) {
      if (id === ctx.actorId || id === t.requester_id) continue;
      await deliverToAgent(
        id,
        "new_in_my_teams",
        {
          ticketNumber: t.number,
          title: `New in ${t.team_name ?? "your team"}: ${ticketRef(t)} ${t.subject}`,
          body: t.requester_name ? `From ${t.requester_name}` : "",
          urgent: t.priority === "urgent",
          url: hdLinks.ticket(t.number),
          teamId: t.team_id,
        },
        ctx
      );
    }
  }
});

/**
 * 1.20.34 (lib/helpdesk/desk-calendar-park requesterReminderSweep): "Reminder: <event> on <date>" to the requester
 * (and nobody copied), through their notification settings, Get help's link or the portal's. `vars` say when and
 * where, already in words.
 */
export const notifyEventRequesterReminder = guarded(
  "event_requester_reminder",
  async (ticketId: number, vars: { event_date: string; event_time: string; event_place: string }, ctx: NotifyContext = {}) => {
    const t = await loadTicket(ticketId);
    if (!t) return;
    ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin), actorId: null };
    await toRequester(
      t,
      `Reminder: ${t.subject} on ${vars.event_date}`,
      `${vars.event_time}${vars.event_place ? ` · ${vars.event_place}` : ""}`,
      "hd_event_requester_reminder",
      { ...baseVars(t), event_date: vars.event_date, event_time: vars.event_time, event_place: vars.event_place || "No place given" },
      ctx
    );
  }
);

/** How much of a reply its email carries. */
const REPLY_MAIL_MAX = 8000;
const replyVars = (body: string) => ({ message: markdownToPlain(body.slice(0, MARKDOWN_PLAIN_SOURCE_MAX)).slice(0, REPLY_MAIL_MAX) });

/**
 * 1.29.8: the email a reply would send, rendered by the same code from the same
 * template (the composer's Preview). Nothing is stored or sent. `to` is null
 * when no email would go to the requester.
 */
export async function previewReplyEmail(ticketId: number, author: string, body: string): Promise<{ to: string | null; subject: string; html: string } | null> {
  const t = await loadTicket(ticketId);
  if (!t) return null;
  const to = (t.requester_id ? (await userEmails([t.requester_id])).get(t.requester_id)?.email : t.requester_email) || null;
  const origin = await helpdeskOrigin();
  const plain = replyVars(body);
  const vars: Record<string, string> = {
    ...baseVars(t),
    author_name: author,
    ...plain,
    ...(body.length <= MARKDOWN_PLAIN_SOURCE_MAX && plain.message.length < REPLY_MAIL_MAX ? { [MESSAGE_SOURCE]: body } : {}),
    ticket_url: `${origin}${hdLinks.request(t.number)}`,
    thread_ref: "",
  };
  const r = await renderEmail("hd_reply", vars, origin, { scope: t.team_id ? `hd_team:${t.team_id}` : null, recipientEmail: to });
  return { to, subject: r.subject.replace(/\s+/g, " ").trim(), html: r.html };
}

/**
 * A message on a ticket. Public from an agent: the requester. Public from
 * the requester: the assignee, else the team (as "reopened" when
 * `ctx.reopened`). Internal: the assignee when someone else wrote it.
 * System messages notify nobody.
 */
export const notifyReply = guarded(
  "reply",
  async (ticketId: number, messageId: number, ctx: NotifyContext & { reopened?: boolean; approvedReview?: boolean } = {}) => {
    const t = await loadTicket(ticketId);
    // review_state (agent J's desk roles) is read through to_jsonb so this
    // works on a database that predates the column.
    const m = await hqOne<{ author_id: number | null; author_name: string; author_email: string; kind: string; body: string; via: string; review_state: string | null }>(
      `SELECT author_id, author_name, author_email, kind, body, via, to_jsonb(m) ->> 'review_state' AS review_state
         FROM hd_messages m WHERE id = $1 AND ticket_id = $2`,
      [messageId, ticketId]
    );
    if (!t || !m || m.kind === "system") return;
    // A reply waiting for a lead's review (or sent back) reaches nobody yet;
    // notifyPublicReply sends it once it is approved.
    if (!ctx.approvedReview && (m.review_state === "pending" || m.review_state === "returned")) return;
    ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin), actorId: ctx.actorId ?? m.author_id, actorName: ctx.actorName ?? m.author_name };
    const author = m.author_name || "Someone";
    const fromRequester =
      (t.requester_id != null && m.author_id === t.requester_id) ||
      (t.requester_id == null && !!t.requester_email && m.author_email.toLowerCase() === t.requester_email.toLowerCase());
    const vars = { ...baseVars(t), author_name: author, ...replyVars(m.body) };

    if (m.kind === "internal") {
      if (!t.assignee_id || t.assignee_id === m.author_id) return;
      await deliverToAgent(
        t.assignee_id,
        "mention_or_note",
        {
          ticketNumber: t.number,
          title: `${author} added a note on ${ticketRef(t)}`,
          body: excerpt(m.body),
          urgent: false,
          url: hdLinks.ticket(t.number),
          // Its own template: marked internal, no "reply to this email"
          // (lib/helpdesk/email sends it with no Reply-To token, and
          // inbound files an agent's answer to it as an internal note).
          email: { template: "hd_internal_note", vars: { ...vars, ticket_url: hdLinks.ticket(t.number) } },
        },
        ctx
      );
      return;
    }
    // 1.19.1 (agent V3): someone copied on the request writes as the requester does.
    const fromCc = !fromRequester && m.via !== "desk" && (await import("./ccs").then((c) => c.isCcAuthor(t.id, m.author_id, m.author_email)));
    if (fromRequester || fromCc) {
      const targets = t.assignee_id ? [t.assignee_id] : await teamMemberIds(t.team_id);
      for (const id of targets) {
        if (id === m.author_id) continue;
        await deliverToAgent(
          id,
          ctx.reopened ? "reopened" : "requester_replied",
          {
            ticketNumber: t.number,
            title: ctx.reopened ? `${author} reopened ${ticketRef(t)}` : `${author} replied on ${ticketRef(t)}`,
            body: excerpt(m.body),
            urgent: t.priority === "urgent",
            url: hdLinks.ticket(t.number),
            email: { template: "hd_reply", vars: { ...vars, ticket_url: hdLinks.ticket(t.number) } },
          },
          ctx
        );
      }
      // The requester and the people copied hear each other's replies (agent V3).
      await toRequester(t, `${author} replied on ${ticketRef(t)}`, excerpt(m.body), "hd_reply", vars, ctx, {
        skipRequester: fromRequester,
        excludeEmail: m.author_email,
        // An agent who is also a CC already had the desk notice above.
        excludeUserIds: targets,
      });
      return;
    }
    // 1.29.8: an agent wrote it, so its bold, lists and links come through in the email too.
    if (m.body.length <= MARKDOWN_PLAIN_SOURCE_MAX && vars.message.length < REPLY_MAIL_MAX) Object.assign(vars, { [MESSAGE_SOURCE]: m.body });
    // 1.20.32: the reply's emails carry its id, so one that fails shows on it in the ticket (lib/mail-outbox).
    await toRequester(t, `${author} replied on ${ticketRef(t)}`, excerpt(m.body), "hd_reply", vars, { ...ctx, messageId });
    // 1.19.4 (lib/helpdesk/chat): a request raised in Teams or Slack hears the reply there too (never waited on).
    void import("./chat/core").then((c) => c.sendDeskReply(ticketId, messageId)).catch(() => {});
  }
);

/**
 * A reply a lead approved (agent J's review): the notice the reply would
 * have sent when it was written, now. `ctx.actorId` should be the reply's
 * author (the default), so they are not told of their own reply.
 */
export async function notifyPublicReply(ticketId: number, messageId: number, ctx: NotifyContext = {}): Promise<void> {
  await notifyReply(ticketId, messageId, { ...ctx, approvedReview: true });
}

/** A ticket was assigned to someone (not when they took it themselves). */
export const notifyAssigned = guarded("assigned", async (ticketId: number, assigneeId: number, ctx: NotifyContext = {}) => {
  if (!assigneeId || assigneeId === ctx.actorId) return;
  const t = await loadTicket(ticketId);
  if (!t) return;
  ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
  const by = ctx.actorName || "Automation";
  await deliverToAgent(
    assigneeId,
    "assigned_to_me",
    {
      ticketNumber: t.number,
      title: `${by} assigned you ${ticketRef(t)}`,
      body: t.subject,
      urgent: t.priority === "urgent",
      url: hdLinks.ticket(t.number),
      email: { template: "hd_assigned", vars: { ...baseVars(t), assigner_name: by, ticket_url: hdLinks.ticket(t.number) } },
    },
    ctx
  );
});

interface ApprovalCtx {
  id: number;
  ticket_id: number;
  approver_kind: string;
  approver_team_id: number | null;
  approver_user_id: number | null;
  decided_by: number | null;
  decided_by_name: string;
  decision: string;
  note: string;
  step_key: string;
  run_current: Record<string, unknown> | null;
}

async function loadApproval(approvalId: number): Promise<ApprovalCtx | undefined> {
  return hqOne<ApprovalCtx>(
    `SELECT a.id, a.ticket_id, a.approver_kind, a.approver_team_id, a.approver_user_id, a.decided_by,
            a.decided_by_name, a.decision, a.note, s.step_key, r.current AS run_current
       FROM hd_approvals a
       JOIN hd_workflow_steps s ON s.id = a.step_id
       JOIN hd_workflow_runs r ON r.id = a.run_id
      WHERE a.id = $1`,
    [approvalId]
  );
}

/** The step's title from the run's pinned definition (top level or inside a parallel group). */
function stepTitle(current: Record<string, unknown> | null, key: string): string {
  const def = (current?.definition ?? null) as { steps?: { key: string; title?: string; steps?: { key: string; title?: string }[] }[] } | null;
  for (const s of def?.steps ?? []) {
    if (s.key === key) return s.title ?? "";
    for (const c of s.steps ?? []) if (c.key === key) return c.title ?? "";
  }
  return "";
}

/**
 * An approval waits: everyone who may decide it (approvals.approverUserIds).
 * Also the reminder sweep's notice (`reminder: true`).
 */
export const notifyApprovalNeeded = guarded(
  "approval_needed",
  async (approvalId: number, ctx: NotifyContext & { reminder?: boolean } = {}) => {
    const a = await loadApproval(approvalId);
    if (!a || a.decision !== "pending") return;
    const t = await loadTicket(a.ticket_id);
    if (!t) return;
    ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
    // Who decides is B's rule (lib/helpdesk/approvals): the named user, the
    // team's members, a manager fallback's team leads, space access managers.
    const { approverUserIds } = await import("./approvals");
    const approvers = await approverUserIds(approvalId);
    const answers = await answerLines(t.id);
    const title = stepTitle(a.run_current, a.step_key) || "Approval";
    for (const id of approvers) {
      await deliverToAgent(
        id,
        "approval_needed",
        {
          ticketNumber: t.number,
          title: `${ctx.reminder ? "Reminder: " : ""}${t.requester_name || "Someone"} needs your approval: ${ticketRef(t)}`,
          body: t.subject,
          urgent: false,
          url: hdLinks.approvals(),
          email: {
            template: "hd_approval_needed",
            vars: {
              ...baseVars(t),
              request_type: t.request_type_title ?? "Request",
              step_title: title,
              answers,
              approvals_url: hdLinks.approvals(),
              reminder_prefix: ctx.reminder ? "Reminder: " : "",
            },
          },
        },
        ctx
      );
    }
    // 1.19.4 (lib/helpdesk/chat): approvers who use Teams or Slack get a card there (never waited on).
    void import("./chat/core").then((c) => c.sendApprovalCards(approvalId, approvers, !!ctx.reminder)).catch(() => {});
  }
);

/** The request's form answers as "- Label: value" lines (approvers see the answers they approve). */
async function answerLines(ticketId: number): Promise<string> {
  const row = await hqOne<{ form: { key: string; label: string; type: string; options?: { value: string; label: string }[] }[] | null; answers: Record<string, unknown> }>(
    `SELECT ${RT_FORM_SQL} AS form, t.form_answers AS answers FROM hd_tickets t LEFT JOIN hd_request_types rt ON rt.id = t.request_type_id WHERE t.id = $1`,
    [ticketId]
  );
  if (!row?.form?.length) return "";
  const day = await (await import("./day-text")).dayText();
  const lines: string[] = [];
  for (const f of row.form) {
    const v = row.answers?.[f.key];
    if (v === undefined || v === null || v === "") continue;
    let shown = typeof v === "boolean" ? (v ? "Yes" : "No") : String(v);
    const opt = f.options?.find((o) => o.value === shown);
    if (opt) shown = opt.label;
    if (f.type === "user" && /^\d+$/.test(shown)) {
      const u = await hqOne<{ name: string }>("SELECT COALESCE(NULLIF(name, ''), username) AS name FROM users WHERE id = $1", [Number(shown)]);
      shown = u?.name ?? shown;
    }
    if (f.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(shown)) shown = day.ymd(shown);
    lines.push(`- ${f.label}: ${shown.replace(/\s+/g, " ").slice(0, 300)}`);
    if (lines.length >= 15) break;
  }
  return lines.join("\n");
}

/** An approver decided: the requester hears it, with the note. `nextLine` says what happens now. */
export const notifyApprovalDecided = guarded(
  "approval_decided",
  async (approvalId: number, ctx: NotifyContext & { nextLine?: string } = {}) => {
    const a = await loadApproval(approvalId);
    if (!a || a.decision === "pending") return;
    const t = await loadTicket(a.ticket_id);
    if (!t) return;
    ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin), actorId: ctx.actorId ?? a.decided_by };
    const approved = a.decision === "approved";
    const who = a.decided_by_name || "Your approver";
    const nextLine = ctx.nextLine ?? (approved ? "We'll carry on with your request." : "Your request won't go ahead as it is. Reply if you'd like to talk it through.");
    await toRequester(
      t,
      `${who} ${approved ? "approved" : "declined"} ${ticketRef(t)}`,
      a.note || t.subject,
      "hd_approval_decided",
      {
        ...baseVars(t),
        decision_label: approved ? "Approved" : "Declined",
        decision_verb: approved ? "approved" : "declined",
        approver_name: who,
        note: a.note,
        next_line: nextLine,
      },
      // The requester is told even when they approved it themselves (an approver of their own team's request).
      { ...ctx, actorId: null }
    );
  }
);

/** A workflow created a task ticket: its assignee, else its team. */
export const notifyTaskAssigned = guarded("task_assigned", async (taskTicketId: number, ctx: NotifyContext & { dueLabel?: string } = {}) => {
  const t = await loadTicket(taskTicketId);
  if (!t) return;
  ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
  const targets = t.assignee_id ? [t.assignee_id] : await teamMemberIds(t.team_id);
  const due = ctx.dueLabel ?? (t.resolve_due ? (await (await import("./day-text")).dayText()).text(new Date(t.resolve_due)) : "");
  for (const id of targets) {
    await deliverToAgent(
      id,
      "task_assigned",
      {
        ticketNumber: t.number,
        title: `New step for ${t.team_name ?? "your team"}: ${ticketRef(t)}`,
        body: t.subject,
        urgent: false,
        url: hdLinks.ticket(t.number),
        email: {
          template: "hd_task_assigned",
          vars: {
            ...baseVars(t),
            parent_number: t.parent_number ? ticketRefText({ number: t.parent_number, step_ref: t.parent_ref }) : ticketRefText(t),
            due_line: due ? `Due by ${due}.` : "",
            ticket_url: hdLinks.ticket(t.number),
          },
        },
      },
      ctx
    );
  }
});

/** 1.40.0: a step's ticket was closed because its request was solved, or its workflow stopped, first: whoever had it hears, so they stop. */
export const notifyTaskCalledOff = guarded("task_called_off", async (taskTicketId: number, ctx: NotifyContext = {}) => {
  const t = await loadTicket(taskTicketId);
  if (!t?.assignee_id) return;
  await deliverToAgent(
    t.assignee_id,
    "task_assigned",
    { ticketNumber: t.number, title: `Not needed any more: ${ticketRef(t)}`, body: `Request ${t.parent_number ? ticketRef({ number: t.parent_number, step_ref: t.parent_ref }) : "#?"} no longer needs this step: ${t.subject}`, urgent: false, url: hdLinks.ticket(t.number) },
    { ...ctx, origin: await helpdeskOrigin(ctx.origin) }
  );
});

/** 1.41.0: what a notice about a step that is a line says: its request, its number, and who has it. */
interface StepCtx {
  id: number;
  title: string;
  team_id: number | null;
  team_name: string | null;
  assignee_id: number | null;
  due_at: string | null;
  day_zone: string | null;
  ref: string;
  request: TicketCtx;
  /** Its own ticket, when it has one (the notices about due dates are the same for both). */
  ticket_number: number | null;
}

async function loadStep(stepId: number): Promise<StepCtx | undefined> {
  const s = await hqOne<Omit<StepCtx, "request" | "ref"> & { ticket_id: number; step_key: string; steps: Parameters<typeof stepPlaces>[0] }>(
    `SELECT s.id, s.step_key, coalesce(s.result ->> 'title', s.step_key) AS title, t.number AS ticket_number, tm.id AS team_id, tm.name AS team_name,
            CASE WHEN t.id IS NULL THEN s.assignee_id ELSE t.assignee_id END AS assignee_id, CASE WHEN t.id IS NULL THEN s.due_at ELSE t.resolve_due END AS due_at,
            s.result ->> 'day_zone' AS day_zone, r.ticket_id, r.current #> '{definition,steps}' AS steps
       FROM hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id
       LEFT JOIN hd_tickets t ON t.id = s.task_ticket_id
       LEFT JOIN hd_teams tm ON tm.id = CASE WHEN t.id IS NULL THEN s.team_id ELSE t.team_id END
      WHERE s.id = $1`,
    [stepId]
  );
  const request = s && (await loadTicket(s.ticket_id));
  if (!s || !request) return undefined;
  const place = stepPlaces(s.steps).get(s.step_key);
  return { ...s, ref: place ? stepRefOf(request, place.n) : ticketRefText(request), request };
}

/** Where a person opens a step: the request's Steps tab when they work the request, else the request as its teams read it. */
async function stepLink(userId: number, request: TicketCtx): Promise<string> {
  const u = await hqOne<{ id: number; role: Role }>("SELECT id, role FROM users WHERE id = $1", [userId]);
  const works = u ? await (await import("./access")).canWorkTicket(u, request) : false;
  return works ? `${hdLinks.ticket(request.number)}?tab=steps` : `/desk/requests/${request.number}`;
}

async function toStepPeople(s: StepCtx, event: HdAgentEvent, n: { title: string; body: string; email?: HdAgentPayload["email"] }, ctx: NotifyContext, people?: number[]): Promise<void> {
  for (const id of people ?? (s.assignee_id ? [s.assignee_id] : await teamMemberIds(s.team_id))) {
    const url = s.ticket_number && !people ? hdLinks.ticket(s.ticket_number) : await stepLink(id, s.request);
    await deliverToAgent(
      id,
      event,
      { ticketNumber: s.ticket_number && !people ? s.ticket_number : s.request.number, urgent: false, url, ...n, ...(n.email ? { email: { ...n.email, vars: { ...n.email.vars, ticket_url: url } } } : {}) },
      ctx
    );
  }
}

/** 1.41.0: a line in a request is someone's now: its owner hears, else its whole team (the same notice as a step with a ticket). */
export const notifyStepAssigned = guarded("step_assigned", async (stepId: number, ctx: NotifyContext & { dueLabel?: string } = {}) => {
  const s = await loadStep(stepId);
  if (!s) return;
  ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
  const due = ctx.dueLabel ?? (s.due_at ? (await (await import("./day-text")).dayText()).text(new Date(s.due_at), s.day_zone ?? "UTC") : "");
  await toStepPeople(
    s,
    "task_assigned",
    {
      title: `New step for ${s.assignee_id ? "you" : (s.team_name ?? "your team")}: #${s.ref}`,
      body: `${s.title}: ${s.request.subject}`,
      email: {
        template: "hd_task_assigned",
        vars: {
          ...baseVars(s.request),
          ticket_number: s.ref,
          subject: `${s.title}: ${s.request.subject}`,
          team_name: s.team_name || "The helpdesk",
          parent_number: ticketRefText(s.request),
          due_line: due ? `Due by ${due}.` : "",
        },
      },
    },
    ctx
  );
});

/** What a notice about a step says by email: the workflow's own message mail. */
function stepMail(s: StepCtx, title: string, message: string): HdAgentPayload["email"] {
  return { template: "hd_workflow_notify", vars: { ...baseVars(s.request), ticket_number: s.ref, title, message } };
}

/**
 * 1.41.0 (lib/helpdesk/step-chase, once each): a step is due the next working day, or is late. Whoever has it hears; a
 * late one nobody has goes to its team, and a late step with its own ticket to the team's leads too, as a missed
 * target always has.
 */
export const notifyStepDue = guarded("step_due", async (stepId: number, when: "soon" | "late") => {
  const s = await loadStep(stepId);
  if (!s?.due_at) return;
  const ctx = { origin: await helpdeskOrigin() };
  const day = (await (await import("./day-text")).dayText()).text(new Date(s.due_at), s.day_zone ?? "UTC");
  const title = when === "late" ? `Late: #${s.ref}, due ${day}` : `Due ${day}: #${s.ref}`;
  const body = `${s.title}: ${s.request.subject}`;
  const n = { title, body, email: stepMail(s, title, `${body}\n\n${when === "late" ? `It was due ${day}.` : `It is due ${day}.`}`) };
  await toStepPeople(s, when === "late" ? "sla_breach" : "sla_warning", n, ctx);
  if (when === "late" && s.ticket_number && s.assignee_id) {
    const leads = (await teamMemberIds(s.team_id, { leadsOnly: true })).filter((id) => id !== s.assignee_id);
    for (const id of leads) await deliverToAgent(id, "sla_breach", { ticketNumber: s.ticket_number, title, body, urgent: false, url: hdLinks.ticket(s.ticket_number), email: { ...n.email!, vars: { ...n.email!.vars, ticket_url: hdLinks.ticket(s.ticket_number) } } }, ctx);
  }
});

/** 1.41.0: the request's owner hears that one of its steps is late, or changed hands because someone is away or gone. */
export const notifyRequestOwner = guarded("step_owner", async (stepId: number, what: { late: true } | { cover: string }) => {
  const s = await loadStep(stepId);
  const owner = s?.request.assignee_id;
  if (!s || !owner || owner === s.assignee_id) return;
  const late = "late" in what;
  const has = s.assignee_id ? (await hqOne<{ name: string }>("SELECT coalesce(nullif(name, ''), username) AS name FROM users WHERE id = $1", [s.assignee_id]))?.name : s.team_name;
  const title = late ? `A step of #${s.request.number} is late` : `A step of #${s.request.number} changed hands`;
  const body = late ? `${s.title}${has ? `, with ${has}` : ""}` : what.cover;
  await toStepPeople(s, late ? "sla_breach" : "mention_or_note", { title, body, email: stepMail(s, title, body) }, { origin: await helpdeskOrigin() }, [owner]);
});

/** 1.41.0: a line under way isn't needed any more: whoever had it stops. */
export const notifyStepCalledOff = guarded("step_called_off", async (stepId: number, ctx: NotifyContext = {}) => {
  const s = await loadStep(stepId);
  if (!s?.assignee_id) return;
  await toStepPeople(s, "task_assigned", { title: `Not needed any more: #${s.ref}`, body: `Request ${ticketRef(s.request)} no longer needs this step: ${s.title}` }, { ...ctx, origin: await helpdeskOrigin(ctx.origin) });
});

// --- Checklist items (1.43.0, lib/helpdesk/checklist-chase and checklist-items) -----------------

/** Where a person opens an item: on its ticket when they work it, its step when it is on a step's list, else My steps. */
async function itemLink(userId: number, t: TicketCtx, where: { checklistId: number; stepId: number | null }): Promise<string> {
  if (where.stepId) return stepLink(userId, t);
  const u = await hqOne<{ id: number; role: Role }>("SELECT id, role FROM users WHERE id = $1", [userId]);
  const works = u ? await (await import("./access")).canWorkTicket(u, t) : false;
  return works ? `${hdLinks.ticket(t.number)}#checklist-${where.checklistId}` : "/desk/steps";
}

/** One notice to each of `people` about some items of one ticket. */
export const notifyItems = guarded(
  "checklist_items",
  async (ticketId: number, people: number[], event: HdAgentEvent, n: { title: string; body: string; message?: string }, where: { checklistId: number; stepId: number | null }, ctx: NotifyContext = {}) => {
    const t = await loadTicket(ticketId);
    if (!t) return;
    ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
    for (const id of new Set(people)) {
      const url = await itemLink(id, t, where);
      await deliverToAgent(
        id,
        event,
        { ticketNumber: t.number, title: n.title, body: n.body, urgent: false, url, email: { template: "hd_workflow_notify", vars: { ...baseVars(t), title: n.title, message: n.message ?? n.body, ticket_url: url } } },
        ctx
      );
    }
  }
);

/** An item can't be done: whoever owns the ticket hears it and why, unless they said so themselves. */
export const notifyItemCantBeDone = guarded("item_cant", async (itemId: number, ctx: NotifyContext = {}) => {
  const i = await hqOne<{ title: string; why: string; by: string; ticket_id: number; number: number; step_ref: string; owner: number | null; checklist_id: number; step_id: number | null }>(
    `SELECT i.title, i.cant_why AS why, i.cant_by_name AS by, t.id AS ticket_id, t.number, t.step_ref, t.assignee_id AS owner, c.id AS checklist_id, c.step_id
       FROM hd_ticket_checklist_items i JOIN hd_ticket_checklists c ON c.id = i.checklist_id JOIN hd_tickets t ON t.id = i.ticket_id WHERE i.id = $1 AND i.cant_at IS NOT NULL`,
    [itemId]
  );
  if (!i?.owner) return;
  await notifyItems(i.ticket_id, [i.owner], "mention_or_note", { title: `Can't be done on ${ticketRef(i)}: ${i.title}`, body: `${i.by || "Someone"}: ${i.why}` }, { checklistId: i.checklist_id, stepId: i.step_id }, ctx);
});

/**
 * 1.29.7 (lib/helpdesk/sorted): a requester said their own request is
 * sorted, or took that back. Its agent hears it on the desk's bell, as they
 * hear a reply; a request nobody has is only gone from the queue.
 */
export const notifySorted = guarded("sorted", async (ticketId: number, back: boolean, ctx: NotifyContext = {}) => {
  const t = await loadTicket(ticketId);
  if (!t?.assignee_id) return;
  const who = ctx.actorName || t.requester_name || "The requester";
  await deliverToAgent(
    t.assignee_id,
    back ? "reopened" : "requester_replied",
    { ticketNumber: t.number, title: back ? `Not sorted after all: ${ticketRef(t)}` : `${who} says ${ticketRef(t)} is sorted`, body: t.subject, urgent: false, url: hdLinks.ticket(t.number) },
    { ...ctx, origin: await helpdeskOrigin(ctx.origin) }
  );
});

/**
 * A request was solved: the requester hears it, with the one-question
 * survey when CSAT is on and the request is not rated yet. Not for task
 * tickets (the request's own finish step tells the requester).
 */
export const notifySolvedCsat = guarded("solved", async (ticketId: number, ctx: NotifyContext & { csat?: boolean } = {}) => {
  const t = await loadTicket(ticketId);
  if (!t || t.parent_ticket_id || t.source === "workflow") return;
  ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
  const settings = await getHelpdeskSettings();
  const ask =
    settings.csat_enabled &&
    ctx.csat !== false &&
    t.csat_score == null &&
    // 1.19.2 (agent W5, lib/helpdesk/portal-csat): a customer-portal contact is asked too, with portal links.
    (t.requester_id != null || (await import("./portal-csat").then((m) => m.portalSurveyApplies(t.id))));
  const block = ask ? await csatBlock(t.id, ctx.origin) : "";
  const by = ctx.actorName || t.assignee_name || "The helpdesk";
  await toRequester(
    t,
    `${ticketRef(t)} is solved`,
    ask ? "How did we do? Rate it from 1 to 5." : t.subject,
    "hd_solved_csat",
    { ...baseVars(t), agent_name: by, csat_block: block },
    { ...ctx, actorId: null }
  );
});

/**
 * A workflow's Notify step (agent B): `to` is "requester" or user ids. The
 * requester gets the bell (hd_request) and hd_workflow_notify by email with
 * the Get help link; anyone else goes through deliverToAgent with the desk
 * link. `markdown` is the step's message with its placeholders filled; the
 * email quotes it as text.
 */
export const notifyWorkflowMessage = guarded(
  "workflow_message",
  async (ticketId: number, to: "requester" | number[], title: string, markdown: string, ctx: NotifyContext = {}) => {
    const t = await loadTicket(ticketId);
    if (!t) return;
    ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
    const vars = { ...baseVars(t), title: title.slice(0, 200), message: markdownToPlain(markdown.slice(0, MARKDOWN_PLAIN_SOURCE_MAX)).slice(0, 8000) };
    if (to === "requester") {
      await toRequester(t, title || `Update on ${ticketRef(t)}`, excerpt(markdown), "hd_workflow_notify", vars, { ...ctx, actorId: null });
      return;
    }
    for (const id of [...new Set(to)].slice(0, 200)) {
      if (id === t.requester_id) {
        await toRequester(t, title || `Update on ${ticketRef(t)}`, excerpt(markdown), "hd_workflow_notify", vars, { ...ctx, actorId: null });
        continue;
      }
      await deliverToAgent(
        id,
        "mention_or_note",
        {
          ticketNumber: t.number,
          title: title || `Update on ${ticketRef(t)}`,
          body: excerpt(markdown),
          urgent: false,
          url: hdLinks.ticket(t.number),
          email: { template: "hd_workflow_notify", vars: { ...vars, ticket_url: hdLinks.ticket(t.number) } },
        },
        ctx
      );
    }
  }
);

export type SlaTarget = "first_reply" | "resolve";

const TARGET_LABEL: Record<SlaTarget, string> = { first_reply: "first reply", resolve: "resolution" };

/** "first reply", or "first reply and resolution" when both fell due together (1.40.0). */
export const slaTargetWords = (targets: readonly SlaTarget[]): string => targets.map((t) => TARGET_LABEL[t]).join(" and ");

async function slaNotice(ticketId: number, target: SlaTarget | SlaTarget[], breach: boolean, ctx: NotifyContext): Promise<void> {
  const which = Array.isArray(target) ? target : [target];
  const label = slaTargetWords(which);
  const t = await loadTicket(ticketId);
  if (!t) return;
  ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
  const leads = await teamMemberIds(t.team_id, { leadsOnly: true });
  // Nearing: the assignee, else the leads, else the team. Breached: the assignee and the leads (the team when it has neither).
  let targets: number[];
  if (breach) targets = [...new Set([...(t.assignee_id ? [t.assignee_id] : []), ...leads])];
  else targets = t.assignee_id ? [t.assignee_id] : leads;
  if (!targets.length) targets = await teamMemberIds(t.team_id);
  const dues = [...new Set(which.map((w) => (w === "first_reply" ? t.first_reply_due : t.resolve_due)).filter((d): d is string => !!d))];
  // The target's time in each agent's own zone (lib/zone), named ("Tue 1 Dec, 14:00 MST"):
  // the SLA clock runs on the team's calendar, but the email is read where the agent is.
  const { userTimeZone } = await import("./notify-prefs");
  const dueTimeFor = async (userId: number): Promise<string> => {
    if (!dues.length) return "now";
    const tz = await userTimeZone(userId);
    return dues.map((d) => dueIn(tz, d)).join(" and ");
  };
  const dueIn = (tz: string, dueIso: string): string => {
    const when = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(dueIso));
    const abbr = zoneAbbr(tz, dueIso);
    return abbr ? `${when} ${abbr}` : when;
  };
  for (const id of targets) {
    const dueTime = await dueTimeFor(id);
    await deliverToAgent(
      id,
      breach ? "sla_breach" : "sla_warning",
      {
        ticketNumber: t.number,
        title: breach ? `${ticketRef(t)} missed its ${label} ${which.length > 1 ? "targets" : "target"}` : `${ticketRef(t)}: ${label} due soon`,
        body: t.subject,
        urgent: breach || t.priority === "urgent",
        url: hdLinks.ticket(t.number),
        email: {
          template: breach ? "hd_sla_breach" : "hd_sla_warning",
          vars: { ...baseVars(t), target_label: label, due_time: dueTime, ticket_url: hdLinks.ticket(t.number) },
        },
      },
      ctx
    );
  }
}

/** The SLA sweep found a target close (A's sweep claims the warning once per ticket and target). */
export const notifySlaWarning = guarded("sla_warning", (ticketId: number, target: SlaTarget | SlaTarget[] = "first_reply", ctx: NotifyContext = {}) =>
  slaNotice(ticketId, target, false, ctx)
);

/** The SLA sweep found a target missed. */
export const notifySlaBreach = guarded("sla_breach", (ticketId: number, target: SlaTarget | SlaTarget[] = "first_reply", ctx: NotifyContext = {}) =>
  slaNotice(ticketId, target, true, ctx)
);

/**
 * The sweep's one-line hook: notify, then run the matching automations
 * (sla_nearing / sla_breached). Call after the sweep has claimed the event.
 *   await (await import("./helpdesk/notify")).onSlaEvent(ticketId, "warning", "first_reply");
 * 1.40.0: two targets missed together are one event, and the rules are told which.
 */
export async function onSlaEvent(ticketId: number, kind: "warning" | "breach", target: SlaTarget | SlaTarget[] = "first_reply"): Promise<void> {
  await oneNoticeEach(() => slaEvent(ticketId, kind, target));
}

async function slaEvent(ticketId: number, kind: "warning" | "breach", target: SlaTarget | SlaTarget[]): Promise<void> {
  // 1.41.0: a workflow step's due date has its own notices (lib/helpdesk/step-chase); its other targets, and the rules below, are as for any ticket.
  const all = Array.isArray(target) ? target : [target];
  const step = all.includes("resolve") && (await hqOne("SELECT 1 FROM hd_tickets t JOIN hd_workflow_steps s ON s.task_ticket_id = t.id WHERE t.id = $1 AND t.source = 'workflow'", [ticketId]).catch(() => undefined));
  const told = step ? all.filter((x) => x !== "resolve") : all;
  if (!told.length) {
    // Said by the step's own sweep.
  } else if (kind === "warning") await notifySlaWarning(ticketId, told);
  else await notifySlaBreach(ticketId, told);
  try {
    const { runAutomations } = await import("./automations");
    await runAutomations(kind === "warning" ? "sla_nearing" : "sla_breached", ticketId, { slaTargets: Array.isArray(target) ? target : [target] });
  } catch (e) {
    logEvent("error", "helpdesk.automation_failed", { event: kind, error: e instanceof Error ? e.message : String(e) });
  }
}

/** What an automation's notify action came to: whether anyone was told, and the words for the ticket when it wasn't as the rule says. */
export interface RuleNotifyResult {
  told: number;
  /** "told IT instead of the owner, because nobody owns the ticket" */
  instead?: string;
  /** "couldn't notify anyone: nobody owns the ticket and it has no team" */
  nobody?: string;
}

/**
 * An automation's notify action: the owner, the team, or one person. 1.40.0: with no owner the team is told (its leads
 * are in it), and what it came to is answered, so a rule that told nobody isn't counted as done. `about` is what the
 * rule ran for ("Missed its first reply target").
 */
export async function notifyFromAutomation(ticketId: number, to: "assignee" | "team" | { user_id: number }, ruleName: string, about = ""): Promise<RuleNotifyResult> {
  try {
    const t = await loadTicket(ticketId);
    if (!t) return { told: 0 };
    const active = async (id: number) => !!(await hqOne("SELECT 1 FROM users WHERE id = $1 AND status = 'active'", [id]));
    const out: RuleNotifyResult = { told: 0 };
    let targets: number[] = [];
    if (typeof to === "object") {
      if (await active(to.user_id)) targets = [to.user_id];
      else out.nobody = "couldn't notify the person it names: their account is not active";
    } else {
      const owner = to === "assignee" && t.assignee_id && (await active(t.assignee_id)) ? t.assignee_id : null;
      targets = owner ? [owner] : await teamMemberIds(t.team_id);
      const noOwner = t.assignee_id ? "the owner's account is not active" : "nobody owns the ticket";
      const why = to === "team" ? "" : `${noOwner} and `;
      if (!targets.length) out.nobody = `couldn't notify anyone: ${why}${t.team_id ? `nobody is in ${t.team_name ?? "its team"}` : "it has no team"}`.replace(": it has", ": the ticket has");
      else if (to === "assignee" && !owner) out.instead = `told ${t.team_name ?? "the team"} instead of the owner, because ${noOwner}`;
    }
    const ctx = { origin: await helpdeskOrigin(), actorName: ruleName };
    for (const id of targets) {
      await deliverToAgent(
        id,
        "mention_or_note",
        {
          ticketNumber: t.number,
          title: `${ruleName}: ${ticketRef(t)} ${t.subject}`,
          body: [about && `${about}.`, t.requester_name && `From ${t.requester_name}`].filter(Boolean).join(" "),
          urgent: t.priority === "urgent",
          url: hdLinks.ticket(t.number),
        },
        ctx
      );
    }
    out.told = targets.length;
    return out;
  } catch (e) {
    logEvent("error", "helpdesk.notify_failed", { event: "automation", error: e instanceof Error ? e.message : String(e) });
    return { told: 0, nobody: "couldn't notify anyone: something went wrong" };
  }
}

/**
 * 1.19.1 (agent V2, lib/helpdesk/merge): a request was merged into another
 * ticket and the agent chose to tell the requester. Bell and hd_merged by
 * email through the policy (event hd_merged), threaded on the merged
 * ticket so a reply lands on the kept one (inbound follows merged_into).
 * The link is the merged request's own page, which the requester can
 * always open.
 */
export const notifyMerged = guarded("merged", async (ticketId: number, keepNumber: number, ctx: NotifyContext = {}) => {
  const t = await loadTicket(ticketId);
  if (!t || t.parent_ticket_id || t.source === "workflow") return;
  ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
  await toRequester(
    t,
    `${ticketRef(t)} was joined with #${keepNumber}`,
    `Your request has been joined with #${keepNumber} so one person can help with both.`,
    "hd_merged",
    { ...baseVars(t), target_number: String(keepNumber) },
    ctx
  );
});

// --- Bounces (lib/helpdesk/bounce-record) --------------------------------------

/**
 * An email of this ticket came back: the requester didn't get it. The
 * ticket's assignee hears, and the agent who wrote the reply when that is
 * someone else. The desk event reply_bounced: the bell and push, no email
 * of its own. The caller sends this once per email and recipient.
 */
export const notifyReplyBounced = guarded(
  "reply_bounced",
  async (ticketId: number, b: { messageId: number | null; recipients: string[]; reason: string }, ctx: NotifyContext = {}) => {
    const t = await loadTicket(ticketId);
    if (!t) return;
    const m = b.messageId ? await hqOne<{ author_id: number | null }>("SELECT author_id FROM hd_messages WHERE id = $1 AND ticket_id = $2", [b.messageId, ticketId]) : undefined;
    const wanted = [t.assignee_id, m?.author_id ?? null].filter((id): id is number => typeof id === "number" && id !== t.requester_id);
    if (!wanted.length) return;
    const agents = await hq<{ id: number }>("SELECT id FROM users WHERE id = ANY($1::int[]) AND status = 'active' ORDER BY id", [[...new Set(wanted)]]);
    const who = b.recipients.join(", ");
    const origin = await helpdeskOrigin(ctx.origin);
    for (const a of agents) {
      await deliverToAgent(
        a.id,
        "reply_bounced",
        {
          ticketNumber: t.number,
          title: `Email bounced on ${ticketRef(t)}: ${t.subject}`,
          body: `${who ? `${who} didn't get it. ` : "The recipient didn't get it. "}${b.reason}`,
          urgent: t.priority === "urgent",
          url: `${hdLinks.ticket(t.number)}${b.messageId ? `#message-${b.messageId}` : ""}`,
          teamId: t.team_id,
        },
        // The mail system did it: nobody is left out as "the one who did it".
        { origin, actorId: null }
      );
    }
  }
);

// --- Major incidents (1.19.2, agent W1, lib/helpdesk/incidents) ---------------

/**
 * An incident's update (or the "we know about this" notice when a ticket is
 * linked) to one linked ticket's requester and CCs: hd_incident_update
 * through the notification policy (bell and email, never a digest), the
 * portal's own mail for a customer-portal contact, the ticket's address
 * for an outside sender, nothing for an automated ticket. The caller tells
 * each person once per update across the incident's tickets:
 * `skipRequester` when this ticket's requester already heard on another,
 * `excludeUserIds` for CCs who did. Replies to the email land on the ticket.
 */
export const notifyIncidentUpdate = guarded(
  "incident_update",
  async (
    ticketId: number,
    n: { incidentTitle: string; message: string; teamName: string | null },
    ctx: NotifyContext & { skipRequester?: boolean; excludeUserIds?: number[]; excludeEmails?: string[] } = {}
  ) => {
    const t = await loadTicket(ticketId);
    if (!t || t.source === "workflow") return;
    ctx = { ...ctx, origin: await helpdeskOrigin(ctx.origin) };
    const team = n.teamName || t.team_name || "The helpdesk";
    await toRequester(
      t,
      `Update: ${n.incidentTitle}`,
      excerpt(n.message),
      "hd_incident_update",
      {
        ...baseVars(t),
        team_name: team,
        incident_title: n.incidentTitle,
        message: n.message,
        request_line: ` (your request ${ticketRef(t)} is part of it)`,
        link_label: "Open your request",
        reply_line: " or reply to this email.",
      },
      { actorId: ctx.actorId, actorName: ctx.actorName, origin: ctx.origin },
      { skipRequester: ctx.skipRequester, excludeUserIds: ctx.excludeUserIds, excludeEmails: ctx.excludeEmails }
    );
  }
);
