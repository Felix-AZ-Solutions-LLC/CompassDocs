// "This is sorted" (1.29.7): the person who asked closes their own request,
// in Get help and in the customer portal, and may take it back for a quarter
// of an hour.
//
//   who        only the requester (staff) or the request's own portal contact.
//              Not somebody copied on it, not an approver, not an agent (they
//              have Solve). Never a workflow's task ticket, a request joined
//              with another, or a major incident's own ticket: that one ends
//              the incident for everybody and is the desk's to end.
//   what       the status becomes Solved, the ordinary way (lib/helpdesk/
//              tickets updateTicket): the timeline names who did it, the
//              clocks stop, webhooks and the "ticket updated" automations
//              run as after any solve. What the team still owed (required
//              checklist items, "Before you solve" answers, an event's
//              setup) never stops the requester, who can't see it: it is
//              listed on an internal line instead.
//   workflow   a run under way stops and its approvals stop waiting, exactly
//              as when an agent solves the request; task tickets already
//              made stay with their teams.
//   notices    the requester gets no "is solved" mail about what they just
//              did: the page asks how it went there and then. The agent who
//              has it hears it on the desk's bell.
//   Undo       puts back the status, the clocks, the parking and the run as
//              they were (hd_request_sorted, written in the solve's own
//              transaction), as long as nobody has changed the status since.
//              Kept on the server, not in a token: it holds the desk's own
//              dates, and it works after a reload.
//
// Server-only.

import "server-only";
import type { PoolClient } from "pg";
import { hq, hqOne, withTx } from "./db-core";
import { HD_OPEN_STATUSES, HD_STATUS_LABEL } from "./types";
import type { HdStatus } from "./types";
import type { StoppedRun } from "./engine";

/** How long it can be taken back. */
export const SORTED_UNDO_MS = 15 * 60_000;

export interface SortedBy {
  userId: number | null;
  contactId: number | null;
  name: string;
}

export type SortedResult = { ok: true; status: HdStatus } | { ok: false; status: 404 | 409; error: string };

export interface SortableTicket {
  id: number;
  status: HdStatus;
  source: string;
  parent_ticket_id: number | null;
  merged_into?: number | null;
}

/** May its requester say this one is sorted now? (Whether the caller is its requester is the route's to check.) */
export async function canBeSorted(t: SortableTicket): Promise<boolean> {
  if (!HD_OPEN_STATUSES.includes(t.status) || t.source === "workflow" || t.parent_ticket_id || t.merged_into) return false;
  return !(await (await import("./incidents")).incidentByTicketId(t.id));
}

/** The contact's own request (not one theirs was joined with), or undefined. */
export async function contactsOwn(contactId: number, ticketId: number): Promise<SortableTicket | undefined> {
  return hqOne<SortableTicket>("SELECT id, status, source, parent_ticket_id, merged_into FROM hd_tickets WHERE id = $2 AND portal_contact_id = $1 AND requester_id IS NULL AND deleted_at IS NULL", [contactId, ticketId]);
}

// What a solve changes besides the status, as columns of hd_tickets.
const KEPT: Record<string, string> = {
  status: "text",
  team_id: "integer",
  priority: "text",
  solved_at: "timestamptz",
  closed_at: "timestamptz",
  sla_policy_id: "integer",
  first_reply_due: "timestamptz",
  resolve_due: "timestamptz",
  sla_paused_at: "timestamptz",
  sla_paused_ms: "bigint",
  sla_paused_business_ms: "bigint",
  sla_warned_at: "timestamptz",
  first_reply_breached_at: "timestamptz",
  resolve_breached_at: "timestamptz",
  parked_until: "timestamptz",
  parked_at: "timestamptz",
  park_reason: "text",
  park_wake_failures: "integer",
  park_wake_error: "text",
  park_wake_retry_at: "timestamptz",
};
const COLUMNS = Object.keys(KEPT);

/** Inside updateTicket's transaction, the ticket locked and not changed yet. */
export async function keepBeforeTx(client: PoolClient, ticketId: number, by: { userId: number | null; contactId: number | null }, at: Date): Promise<void> {
  await client.query("DELETE FROM hd_request_sorted WHERE ticket_id = $1 OR at < now() - interval '1 day'", [ticketId]);
  await client.query(
    `INSERT INTO hd_request_sorted (ticket_id, user_id, contact_id, at, before)
     SELECT t.id, $2, $3, $4, jsonb_build_object(${COLUMNS.map((c) => `'${c}', t.${c}`).join(", ")}) FROM hd_tickets t WHERE t.id = $1`,
    [ticketId, by.userId, by.contactId, at]
  );
}

/** The person who asked says it is sorted. */
export async function markSorted(t: SortableTicket, by: SortedBy, ctx: { origin?: string } = {}): Promise<SortedResult> {
  if (!(await canBeSorted(t))) return { ok: false, status: 409, error: HD_OPEN_STATUSES.includes(t.status) ? "The team closes this one. Reply to tell them it's sorted." : "This request is already solved." };
  const { HdTicketError, updateTicket } = await import("./tickets");
  try {
    const res = await updateTicket(t.id, { status: "solved" }, { id: by.userId, name: by.name }, { origin: ctx.origin, sortedByRequester: true }, { requester: { userId: by.userId, contactId: by.contactId } });
    if (!res) return { ok: false, status: 404, error: "Not found." };
    return { ok: true, status: res.ticket.status };
  } catch (e) {
    // Merged meanwhile (asked again under its lock).
    if (e instanceof HdTicketError) return { ok: false, status: 409, error: "This request was joined with another one. Look at that one instead." };
    throw e;
  }
}

/** Can this person still take their "This is sorted" back? */
export async function sortedByMe(ticketId: number, by: { userId: number | null; contactId: number | null }): Promise<boolean> {
  return !!(await hqOne(
    `SELECT 1 FROM hd_request_sorted s JOIN hd_tickets t ON t.id = s.ticket_id
      WHERE s.ticket_id = $1 AND ${MINE_SQL} AND t.status = 'solved' AND t.solved_at = s.at AND t.merged_into IS NULL`,
    [ticketId, by.userId, by.contactId, SORTED_UNDO_MS / 1000]
  ));
}

const MINE_SQL = "((s.user_id = $2::int AND $3::int IS NULL) OR (s.contact_id = $3::int AND $2::int IS NULL)) AND s.at > now() - make_interval(secs => $4)";

export const SORTED_UNDO_OVER = "It's too late to undo that, or someone has changed the request since. Reply to open it again.";

/** Take it back: the request is as it was a moment ago. */
export async function undoSorted(ticketId: number, by: SortedBy, ctx: { origin?: string } = {}): Promise<SortedResult> {
  const undone = await withTx(async (client) => {
    // The ticket first, then its row: the order the solve takes them in.
    const t = await hqOne<{ status: HdStatus; team_id: number | null; priority: string }>("SELECT status, team_id, priority FROM hd_tickets WHERE id = $1 AND deleted_at IS NULL FOR UPDATE", [ticketId], client);
    const kept = await hqOne<{ before: { status: HdStatus; team_id: number | null; priority: string }; runs: StoppedRun[]; at: string }>(
      `SELECT s.before, s.runs, s.at FROM hd_request_sorted s JOIN hd_tickets t ON t.id = s.ticket_id
        WHERE s.ticket_id = $1 AND ${MINE_SQL} AND t.status = 'solved' AND t.solved_at = s.at AND t.merged_into IS NULL FOR UPDATE OF s`,
      [ticketId, by.userId, by.contactId, SORTED_UNDO_MS / 1000],
      client
    );
    if (!t || !kept) return null;
    // Moved to another team or priority meanwhile: its clocks are that one's now, so only the rest goes back.
    const same = kept.before.team_id === t.team_id && kept.before.priority === t.priority;
    const back = COLUMNS.filter((c) => c !== "team_id" && c !== "priority" && (same || !/^(sla_policy_id|first_reply_due|resolve_due|sla_warned_at|.*breached_at)$/.test(c)));
    await client.query(
      `UPDATE hd_tickets t SET ${back.map((c) => `${c} = b.${c}`).join(", ")}, updated_at = now()
         FROM (SELECT before FROM hd_request_sorted WHERE ticket_id = $1) s, jsonb_to_record(s.before) AS b(${COLUMNS.map((c) => `${c} ${KEPT[c]}`).join(", ")})
        WHERE t.id = $1`,
      [ticketId]
    );
    await client.query("UPDATE hd_ticket_parkings p SET woke_at = NULL FROM hd_request_sorted s WHERE s.ticket_id = $1 AND p.ticket_id = $1 AND p.woke_at = s.at", [ticketId]);
    // Not the words of a reopened ticket: reports count those, and nothing was solved here (analytics REOPEN_LINE). No name in it, for anonymising.
    await client.query("INSERT INTO hd_messages (ticket_id, author_id, author_name, kind, body, via) VALUES ($1, $2, $3, 'system', $4, 'system')", [
      ticketId,
      by.userId,
      by.name.slice(0, 200),
      `The requester took that back: it isn't sorted yet. The status is ${HD_STATUS_LABEL[kept.before.status]} again`,
    ]);
    await client.query("DELETE FROM hd_request_sorted WHERE ticket_id = $1", [ticketId]);
    return kept;
  });
  if (!undone) return { ok: false, status: 409, error: SORTED_UNDO_OVER };
  const { resumeRun } = await import("./engine");
  for (const r of undone.runs) await resumeRun(r).catch((e) => console.error("[helpdesk] resume a run:", e));
  const hook = { origin: ctx.origin, actorId: by.userId, actorName: by.name };
  await (await import("./events")).afterTicketUpdated(ticketId, { assigneeChangedTo: undefined, solved: false, changed: ["status"] }, hook);
  await (await import("./notify")).notifySorted(ticketId, true, hook);
  const now = (await hq<{ status: HdStatus }>("SELECT status FROM hd_tickets WHERE id = $1", [ticketId]))[0];
  return { ok: true, status: now?.status ?? undone.before.status };
}
