// Helpdesk 1.30.0: "Log contact". An agent who called, visited or wrote from
// somewhere else says so on the ticket, and it stops waiting for a reply.
//
//   the entry   an internal note (kind 'internal', lib/helpdesk/contact-
//               schema) sent like any other (POST …/messages with `contact`):
//               the same checks, the same Undo. The requester never sees it
//               and gets no email.
//   an answer   it counts from `contact_at`, not from when it was written
//               down: what the requester wrote later still waits
//               (lib/helpdesk/queue-groups). On a ticket nobody had answered
//               it is the first reply (lib/helpdesk/messages addMessage).
//   voicemail   an answer until the next working day (`contact_until`). If
//               nothing was said on the ticket by then, the sweep takes it
//               back: open again, waiting since the requester wrote.
//
// Server-only.

import "server-only";
import { logEvent } from "../log";
import { hq, hqOne, withTx, type HdQueryable } from "./db-core";
import { addDays, dayOf } from "./desk-calendar-shared";
import { calendarOf } from "./desk-calendar-park";
import { holdInstant } from "./hold-until-shared";
import { mdInline } from "./md-inline";
import { addSystemMessage } from "./messages";
import { userTimeZone } from "./notify-prefs";
import { getTicketRow, updateTicket } from "./tickets";
import { ticketRef, ticketRefText } from "./ticket-ref";

/** When an unanswered voicemail brings the ticket back: as the team opens on its next working day. */
export async function voicemailUntil(userId: number, teamId: number | null, now = Date.now()): Promise<Date> {
  const [tz, hours] = await Promise.all([userTimeZone(userId), calendarOf(teamId)]);
  return new Date(holdInstant(addDays(dayOf(now, tz), 1), tz, hours, true).at);
}

/** Something else was said on the ticket after this entry, by either side, or logged. */
const SAID_SINCE = `EXISTS (SELECT 1 FROM hd_messages n WHERE n.ticket_id = m.ticket_id AND n.id > m.id
    AND (n.contact IS NOT NULL OR (n.kind = 'public' AND n.via <> 'system' AND COALESCE(n.review_state, '') NOT IN ('pending', 'returned'))))`;

const SYSTEM = { id: null, name: "Helpdesk" };

/** The minute's look (lib/periodic) at the voicemails whose day has come. Returns how many tickets came back. */
export async function contactSweep(now: Date = new Date()): Promise<number> {
  // Answered since, or the ticket is done with: the voicemail stands as it is.
  await hq(
    `UPDATE hd_messages m SET contact_until = NULL FROM hd_tickets t
      WHERE t.id = m.ticket_id AND m.contact_until <= $1 AND m.contact_lapsed_at IS NULL
        AND (t.status IN ('solved', 'closed') OR t.merged_into IS NOT NULL OR ${SAID_SINCE})`,
    [now]
  );
  // On hold, or in the recycle bin: when it is back.
  const due = await hq<{ id: number; ticket_id: number }>(
    `SELECT m.id, m.ticket_id FROM hd_messages m JOIN hd_tickets t ON t.id = m.ticket_id
      WHERE m.contact_until <= $1 AND m.contact_lapsed_at IS NULL AND t.status IN ('new', 'open', 'pending') AND t.deleted_at IS NULL
      ORDER BY m.contact_until, m.id LIMIT 200`,
    [now]
  );
  let back = 0;
  for (const d of due) {
    try {
      if (await comeBack(d.id, d.ticket_id, now)) back++;
    } catch (e) {
      logEvent("error", "helpdesk.contact_lapse_failed", { ticket_id: d.ticket_id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return back;
}

async function comeBack(messageId: number, ticketId: number, now: Date): Promise<boolean> {
  // First its status (its clocks run again with it): stopped here, the next minute does the rest.
  if ((await getTicketRow(ticketId))?.status === "pending") await updateTicket(ticketId, { status: "open" }, SYSTEM);
  const t = await withTx(async (client) => {
    // The ticket's own lock, as a new message takes it: whichever is first is seen by the other.
    const row = await getTicketRow(ticketId, client, true);
    if (!row || !(await lapse(client, messageId, now))) return null;
    await addSystemMessage(ticketId, `No answer to the voicemail for ${mdInline(row.requester_name) || "the requester"}, so the ticket is back in the queue`, { internal: true, author: SYSTEM, client });
    return row;
  });
  if (!t) return false;
  await tell(t);
  return true;
}

/** Claimed here, so two processes can't both bring it back. */
async function lapse(client: HdQueryable, messageId: number, now: Date): Promise<boolean> {
  return !!(await hqOne(
    `UPDATE hd_messages m SET contact_lapsed_at = $2 WHERE m.id = $1 AND m.contact_until <= $2 AND m.contact_lapsed_at IS NULL AND NOT ${SAID_SINCE} RETURNING m.id`,
    [messageId, now],
    client
  ));
}

/** The owner, else the team, hears of it as of a ticket back from on hold. Never throws. */
async function tell(t: { number: number; step_ref: string; subject: string; team_id: number | null; assignee_id: number | null }): Promise<void> {
  try {
    const { reminderRecipients } = await import("./desk-calendar-reminders");
    const { deliverToAgent } = await import("./notify");
    const { hdLinks, helpdeskOrigin } = await import("./email");
    const origin = await helpdeskOrigin().catch(() => "");
    const url = hdLinks.ticket(t.number);
    const title = "No answer to the voicemail";
    const vars = { ticket_number: ticketRefText(t), subject: t.subject, title, message: "Nobody has written back since the voicemail. The ticket is back in the queue.", ticket_url: url, thread_ref: "" };
    for (const id of await reminderRecipients(t, "lead:0", { recipients: "owner_else_team" })) {
      await deliverToAgent(id, "event_reminder", { ticketNumber: t.number, title: `${ticketRef(t)}: ${title}`, body: t.subject, urgent: false, url, teamId: t.team_id, email: { template: "hd_workflow_notify", vars } }, { origin, actorId: null });
    }
  } catch (e) {
    logEvent("error", "helpdesk.contact_notify_failed", { ticket: t.number, error: e instanceof Error ? e.message : String(e) });
  }
}

