// Bounce handling, the database half: match a parsed bounce
// (lib/helpdesk/bounce) to the email it is about and record it on that
// email's outbox row (mail_outbox.bounce_*). The row stays `sent`; the desk
// shows "Bounced" on the reply and in Outbox → Sent.
//
// The match is the security check. A bounce is an email like any other and
// easy to forge, so one is recorded only when:
//
//   1. one of the Message-IDs it names is the Message-ID of an email in the
//      outbox (compared without angle brackets, in lower case),
//   2. that email went out (sent, or handed over with the answer still
//      open: accepted, uncertain) in the last BOUNCE_MATCH_DAYS days, and
//   3. the bounce names at least one of that email's recipients. When it
//      names none, the email must have exactly one recipient, which is
//      then the one.
//
// Anything else is not recorded, and the inbound pipeline drops the message
// as the automatic mail it is, exactly as before.
//
// Recording is idempotent and ordered, under the row's lock:
//
//   - the same bounce twice changes nothing;
//   - a failure replaces a delay; a delay never replaces a failure;
//   - a second failure for another recipient of the same email adds that
//     recipient (the first reason stays);
//   - a bounce from before the row's last Retry is history, and a new one
//     starts over.
//
// A Resend is its own row with its own Message-ID, so a bounce lands on the
// copy it names.
//
// After a change: one audit entry (helpdesk.email_bounced), and, for a
// failure of a ticket's reply to the requester, one bell notice to the
// ticket's assignee and the reply's author (lib/helpdesk/notify
// notifyReplyBounced). Each recipient of each email is told about once: only
// the recipients a change added are reported. An email with no ticket (a
// notification, a digest) is only marked. Server-only.

import "server-only";
import { audit } from "../audit";
import { logEvent } from "../log";
import { hqOne, withTx } from "./db-core";
import { BOUNCE_DETAIL_MAX, type BounceKind, type ParsedBounce } from "./bounce";
import { ticketRef } from "./ticket-ref";

/** A bounce is matched to email sent in the last this many days (the outbox keeps a row that long). */
export const BOUNCE_MATCH_DAYS = 30;

export interface RecordedBounce {
  kind: BounceKind;
  /** The ticket the email belongs to (its number), null for workspace email. */
  ticket: number | null;
  /** Something was written. False: the same bounce again, or a delay after a failure. */
  changed: boolean;
}

interface OutboxMatch {
  id: string;
  rcpt: string[];
  ticket_id: number | null;
  ref_type: string | null;
  ref_id: string | null;
  kind: string;
  subject: string;
  bounce_kind: string;
  bounce_rcpt: string[];
  /** The stored bounce is about the row's last send. */
  live: boolean;
}

interface Change {
  outboxId: number;
  ticketId: number | null;
  /** The desk message the email carries (an agent's reply), when it has one. */
  messageId: number | null;
  mailKind: string;
  subject: string;
  /** The recipients this bounce added. */
  added: string[];
}

const STATUS_RE = /^[245]\.\d{1,3}\.\d{1,3}$/;

/**
 * Record a bounce on the outbox row it names. Answers what it matched, or
 * null when it matches nothing (an unknown Message-ID, an email that never
 * went out or is too old, a recipient the email was not sent to).
 */
export async function recordBounce(bounce: ParsedBounce, opts: { origin?: string; ip?: string | null; provider?: string } = {}): Promise<RecordedBounce | null> {
  const ids = [...new Set(bounce.messageIds.map((id) => id.trim().replace(/^<|>$/g, "").trim().toLowerCase()).filter(Boolean))].slice(0, 20);
  if (!ids.length) return null;
  const named = [...new Set(bounce.recipients.map((a) => a.trim().toLowerCase()).filter(Boolean))];
  const status = STATUS_RE.test(bounce.status) ? bounce.status : "";

  const done = await withTx(async (client) => {
    const rows = (
      await client.query<OutboxMatch>(
        `SELECT id, rcpt, ticket_id, ref_type, ref_id, kind, subject, bounce_kind, bounce_rcpt,
                (bounce_kind <> '' AND bounced_at >= queued_at) AS live
           FROM mail_outbox
          WHERE message_id <> '' AND lower(btrim(message_id, '<> ')) = ANY($1::text[])
            AND status IN ('sent', 'accepted', 'uncertain')
            AND COALESCE(sent_at, posted_at, created_at) > now() - make_interval(days => $2)
          ORDER BY id DESC LIMIT 10
            FOR UPDATE`,
        [ids, BOUNCE_MATCH_DAYS]
      )
    ).rows;
    let matched: OutboxMatch | null = null;
    const changes: Change[] = [];
    for (const row of rows) {
      const rcpt = row.rcpt.map((a) => a.toLowerCase());
      // The recipient check: one the bounce names, or the only one there is.
      const hit = named.length ? rcpt.filter((a) => named.includes(a)) : rcpt.length === 1 ? rcpt : [];
      if (!hit.length) continue;
      matched ??= row;
      const was = row.live ? row.bounce_kind : "";
      const had = row.live ? row.bounce_rcpt.map((a) => a.toLowerCase()) : [];
      const added = hit.filter((a) => !had.includes(a));
      // A delay after a failure says nothing new.
      if (bounce.kind === "delayed" && was === "failed") continue;
      if (was === bounce.kind) {
        // The same kind again: only a recipient it did not name before is new.
        if (!added.length) continue;
        await client.query("UPDATE mail_outbox SET bounce_rcpt = $2 WHERE id = $1", [row.id, [...had, ...added]]);
      } else {
        // The first bounce for this send, or a failure after a delay.
        await client.query(
          `UPDATE mail_outbox SET bounced_at = clock_timestamp(), bounce_kind = $2, bounce_status = $3, bounce_reason = $4, bounce_detail = $5, bounce_rcpt = $6
            WHERE id = $1`,
          [row.id, bounce.kind, status, bounce.reason.slice(0, 200), bounce.detail.slice(0, BOUNCE_DETAIL_MAX), hit]
        );
      }
      changes.push({
        outboxId: Number(row.id),
        ticketId: row.ticket_id,
        messageId: row.ref_type === "hd_message" && row.ref_id ? Number(row.ref_id) : null,
        mailKind: row.kind,
        subject: row.subject,
        added: was === bounce.kind ? added : hit,
      });
    }
    return matched ? { matched, changes } : null;
  });
  if (!done) return null;

  const numberOf = async (ticketId: number | null) =>
    ticketId ? hqOne<{ id: number; number: number; step_ref: string; subject: string }>("SELECT id, number, step_ref, subject FROM hd_tickets WHERE id = $1", [ticketId]).catch(() => undefined) : undefined;

  for (const c of done.changes) {
    const ticket = await numberOf(c.ticketId);
    logEvent("info", "helpdesk.email_bounced", { outbox: c.outboxId, ticket: ticket?.number ?? null, kind: bounce.kind, status, recipients: c.added.length, provider: opts.provider ?? "" });
    await audit({
      actor: { name: "inbound email" },
      action: "helpdesk.email_bounced",
      targetType: ticket ? "helpdesk_ticket" : "settings",
      targetId: ticket ? ticket.id : "mail",
      targetLabel: ticket ? `${ticketRef(ticket)} ${ticket.subject.slice(0, 120)}` : "Email outbox",
      details: {
        ticket: ticket?.number ?? null,
        message: c.messageId,
        email: c.outboxId,
        recipient: c.added.join(", "),
        kind: bounce.kind,
        status,
        reason: bounce.reason,
        mail_kind: c.mailKind,
        subject: c.subject.slice(0, 200),
      },
      ip: opts.ip ?? null,
    });
    // The agent hears once per email and recipient, and only of a failure of mail that was for the requester.
    if (bounce.kind === "failed" && ticket && c.mailKind === "helpdesk_reply") {
      const { notifyReplyBounced } = await import("./notify");
      await notifyReplyBounced(ticket.id, { messageId: c.messageId, recipients: c.added, reason: bounce.reason }, { origin: opts.origin });
    }
  }
  const ticket = await numberOf(done.matched.ticket_id);
  return { kind: bounce.kind, ticket: ticket?.number ?? null, changed: done.changes.length > 0 };
}
