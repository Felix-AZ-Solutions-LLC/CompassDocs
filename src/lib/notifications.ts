// The notification inbox behind the sidebar bell. `notify()` fans one event
// out to a set of users: a row each in the notifications table, plus a POST
// to each recipient's personal incoming webhook (Slack/Teams) when they've
// configured one. Fire-and-forget from write paths — call with `void`;
// failures are logged and never block the triggering action. It reports
// what it reached ({inbox, webhook} counts and the ids behind them) for the
// one caller that keeps a per-person record, the read-confirmation outbox
// drain (lib/compliance). Server-only.

import "server-only";
import { insertNotifications, getUserById, getNotifyPrefsFor } from "./db";
import { safeFetch } from "./safe-fetch";

export interface NotificationEvent {
  kind:
    | "mention"
    | "comment"
    | "doc_update"
    | "handbook_published"
    | "cr_submitted"
    | "cr_resolved"
    | "suggestion_answered"
    | "review_due"
    | "ack_requested"
    | "ack_due"
    | "ack_escalation"
    | "training_assigned"
    | "training_due"
    | "service_status"
    // Suggested corrections to a directory profile, and their answers (1.29.12).
    | "directory_correction"
    | "directory_corrected"
    // Helpdesk (1.19.0, Enterprise): requests, desk tickets, approvals, SLA.
    | "hd_request"
    | "hd_ticket"
    | "hd_approval"
    | "hd_sla";
  title: string;
  body?: string;
  /** In-app path, e.g. `/doc/12#comments`. */
  link?: string;
  actorName?: string;
  /** Absolute origin for webhook links; empty = link text stays relative. */
  origin?: string;
  /**
   * The notification catalog's event id (lib/notify-policy-shared) when it
   * is finer than the bell kind (the helpdesk's "hd_desk_replied" under
   * kind "hd_request"). Omitted: the kind is the event, as for every
   * pre-1.19 kind.
   */
  event?: string;
}

/**
 * The sentence a cr_resolved notice appends when approving a change request
 * decided about a confirmed document's readers (A6): what the decision did,
 * in the glossary's words. Null when no decision was taken (the request did
 * not change the text of a confirmed, published document), so the body is
 * the reviewer's note alone, as before.
 */
export function ackOutcomeSentence(
  outcome: { substantive: boolean; reset: boolean; confirmations_reset: number; decision_id?: number | null } | null | undefined
): string | null {
  if (!outcome || !outcome.substantive || outcome.decision_id == null) return null;
  if (!outcome.reset) return "Confirmations kept.";
  const n = outcome.confirmations_reset;
  if (n === 0) return "Everyone was asked to re-confirm.";
  return `${n} ${n === 1 ? "person" : "people"} asked to re-confirm.`;
}

/** The cr_resolved body: the reviewer's note, the decision sentence, or both. */
export function crResolvedBody(note: string, sentence: string | null): string | undefined {
  const parts = [note.trim(), sentence ?? ""].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** Tell every approver who can see the space that a change request is waiting. */
export async function notifyCrSubmitted(input: {
  spaceId: number;
  title: string;
  actorId: number;
  actorName: string;
  origin?: string;
}): Promise<void> {
  const { listApproverIdsForSpace } = await import("./db");
  await notify(await listApproverIdsForSpace(input.spaceId, input.actorId), {
    kind: "cr_submitted",
    title: `${input.actorName} submitted "${input.title}" for review`,
    link: "/review",
    actorName: input.actorName,
    origin: input.origin,
  });
}

/** True unless the user has explicitly switched this kind+channel off. */
export function notifyPrefAllows(
  prefs: Record<string, Record<string, boolean>> | null | undefined,
  kind: string,
  channel: "inapp" | "webhook" | "email"
): boolean {
  return prefs?.[kind]?.[channel] !== false;
}

/** What one fan-out reached: inbox rows written and webhooks that answered 2xx, as counts and as the ids behind them. */
export interface NotifyResult {
  inbox: number;
  webhook: number;
  inboxIds: number[];
  webhookIds: number[];
  /** Set when the inbox insert failed (no rows written); the outbox drain treats it as a delivery failure to retry. */
  inboxError?: string;
}

export interface NotifyOptions {
  /** The outbox drain's lease heartbeat, run every `heartbeatEvery` webhook posts so a long loop of slow hooks cannot outlive the claim. */
  heartbeat?: () => Promise<void>;
  heartbeatEvery?: number;
}

export async function notify(userIds: number[], ev: NotificationEvent, opts: NotifyOptions = {}): Promise<NotifyResult> {
  const all = [...new Set(userIds)];
  const result: NotifyResult = { inbox: 0, webhook: 0, inboxIds: [], webhookIds: [] };
  if (all.length === 0) return result;

  // Per-event routing (1.19.0): the workspace policy and the person's
  // choices through lib/notify-policy. The bell is never paused; the
  // webhook follows a pause like email. If the decision cannot be loaded,
  // the pre-1.19 rule (a missing pref means "on") answers instead.
  let inboxIds: number[];
  let webhookIds: number[];
  try {
    const { shouldNotifyChannels, eventForKind } = await import("./notify-policy");
    const d = await shouldNotifyChannels(all, ev.event ?? eventForKind(ev.kind), ["bell", "webhook"] as const);
    inboxIds = all.filter((id) => d.get(id)?.bell.send);
    webhookIds = all.filter((id) => d.get(id)?.webhook.send);
  } catch (e) {
    console.error("notify: policy lookup failed:", e);
    let prefs: Awaited<ReturnType<typeof getNotifyPrefsFor>>;
    try {
      prefs = await getNotifyPrefsFor(all);
    } catch {
      prefs = new Map();
    }
    inboxIds = all.filter((id) => notifyPrefAllows(prefs.get(id), ev.kind, "inapp"));
    webhookIds = all.filter((id) => notifyPrefAllows(prefs.get(id), ev.kind, "webhook"));
  }

  if (inboxIds.length > 0) {
    try {
      await insertNotifications(inboxIds, {
        kind: ev.kind,
        title: ev.title,
        body: ev.body,
        link: ev.link,
        actor_name: ev.actorName,
      });
      result.inboxIds = inboxIds;
      result.inbox = inboxIds.length;
    } catch (e) {
      console.error("notify: insert failed:", e);
      result.inboxError = e instanceof Error ? e.message : String(e);
    }
  }

  const every = Math.max(1, opts.heartbeatEvery ?? 10);
  let posted = 0;
  for (const id of webhookIds) {
    try {
      const user = await getUserById(id);
      const hook = user?.notify_webhook_url?.trim();
      if (!user || !hook || user.status !== "active") continue;
      if (opts.heartbeat && posted > 0 && posted % every === 0) await opts.heartbeat();
      posted++;
      const line = ev.body ? `${ev.title}\n${ev.body}` : ev.title;
      const url = ev.link ? `${ev.origin || ""}${ev.link}` : "";
      // `text` is understood by both Slack and Teams incoming webhooks.
      const res = await safeFetch(hook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: url ? `${line}\n${url}` : line }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) console.error(`notify: webhook for user ${id} returned ${res.status}`);
      else {
        result.webhookIds.push(id);
        result.webhook++;
      }
    } catch (e) {
      console.error(`notify: webhook for user ${id} failed:`, e);
    }
  }
  return result;
}
