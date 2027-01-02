// Helpdesk 1.29.8: "On hold until…". On hold used to have no end: a ticket
// put away was a ticket forgotten. It is parked (lib/helpdesk/desk-calendar-
// park, reason 'until') to a day of the agent's choosing instead of to the
// prep window before an event, so the rest is parking's: out of the queue and
// in the Parked view, its targets paused, back to Open that morning with a
// notice to its owner, else its team, and sooner when the customer writes.
// Its event, its team's calendar and the desk's prep window never move the
// day an agent chose. The words and times are lib/helpdesk/hold-until-shared.
// Server-only.

import "server-only";
import { audit } from "../audit";
import { hqOne, withTx } from "./db-core";
import { mdInline } from "./md-inline";
import { afterChange, calendarOf, line, ParkError, PARKABLE, type ParkActor } from "./desk-calendar-park";
import { PARK_HISTORY_CLOSE_SQL } from "./desk-calendar-schema";
import { zoneLabel } from "./desk-calendar-shared";
import { userTimeZone } from "./notify-prefs";
import { holdChoices, holdWhen, readHoldUntil, type HdHoldChoice } from "./hold-until-shared";
import type { HdStatus } from "./types";
import { ticketRef } from "./ticket-ref";

/** What the menu offers this agent for a ticket of this team. */
export async function holdOptions(userId: number, teamId: number | null, hour12 = false, now = Date.now()): Promise<{ choices: HdHoldChoice[]; zone: string }> {
  const [tz, hours] = await Promise.all([userTimeZone(userId), calendarOf(teamId)]);
  return { choices: holdChoices(now, tz, hours, hour12), zone: zoneLabel(tz) };
}

/** A day or an instant from a request, as the instant it stands for; ParkError 400 with the sentence. */
export async function holdTime(raw: unknown, userId: number, teamId: number | null, now = Date.now()): Promise<Date> {
  const [tz, hours] = await Promise.all([userTimeZone(userId), calendarOf(teamId)]);
  const r = readHoldUntil(raw, now, tz, hours);
  if (!r.ok) throw new ParkError(r.error, 400);
  return new Date(r.at);
}

/**
 * On hold until `until`: from any open status, and again to choose another
 * day. The status change, the paused targets and one agents-only line, in one
 * transaction; then the audit row and the ticket.updated webhook.
 * `onlyOnHold`: a message set On hold a moment ago; if something moved the
 * ticket on since, that stands (false).
 */
export async function holdUntil(ticketId: number, actor: ParkActor, until: Date, opts: { origin?: string; now?: Date; onlyOnHold?: boolean } = {}): Promise<boolean> {
  const now = opts.now ?? new Date();
  const tz = actor.id ? await userTimeZone(actor.id) : "UTC";
  const res = await withTx(async (client) => {
    const t = await hqOne<{ number: number; step_ref: string; subject: string; status: HdStatus; merged_into: number | null; deleted_at: string | null; parked_until: string | null }>(
      "SELECT number, step_ref, subject, status, merged_into, deleted_at, parked_until FROM hd_tickets WHERE id = $1 FOR UPDATE",
      [ticketId],
      client
    );
    if (!t || t.deleted_at) throw new ParkError("That ticket no longer exists.", 404);
    if (opts.onlyOnHold && t.status !== "on_hold") return null;
    if (t.merged_into) throw new ParkError("This ticket was merged into another, so it can't be put on hold.");
    if (!PARKABLE.includes(t.status)) throw new ParkError("A solved or closed ticket can't be put on hold. Reopen it first.");
    await client.query(
      `UPDATE hd_tickets SET status = 'on_hold', parked_until = $2, parked_at = $3, park_reason = 'until', park_wake_failures = 0, park_wake_error = '',
              park_wake_retry_at = NULL, sla_paused_at = COALESCE(sla_paused_at, $3), updated_at = $3
        WHERE id = $1`,
      [ticketId, until, now]
    );
    await client.query(PARK_HISTORY_CLOSE_SQL, [ticketId, now]);
    await client.query("INSERT INTO hd_ticket_parkings (ticket_id, parked_at, reason) VALUES ($1, $2, 'until')", [ticketId, now]);
    const when = mdInline(`${holdWhen(until.getTime(), tz, now.getTime())} (${zoneLabel(tz)})`);
    await line(client, ticketId, actor, `${mdInline(actor.name) || "Someone"} ${t.parked_until ? "changed the day this ticket comes back to" : "put the ticket on hold until"} ${when}`, now);
    await (await import("./engine")).noteStepWaits(client, ticketId, { until: when });
    return t;
  });
  if (!res) return false;
  await audit({
    actor: { id: actor.id, name: actor.name, role: actor.role ?? null },
    action: "helpdesk.ticket.parked",
    targetType: "helpdesk_ticket",
    targetId: ticketId,
    targetLabel: `${ticketRef(res)} ${res.subject}`.slice(0, 300),
    details: { number: res.number, parked_until: until.toISOString(), reason: "until", from_status: res.status, ...(actor.via ? { via: actor.via } : {}) },
  });
  await afterChange(ticketId, res.status === "on_hold" ? ["parking"] : ["status", "parking"], actor, opts.origin);
  return true;
}
