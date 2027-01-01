// The live queue in three groups (1.27.0): Needs a reply, Calendar events,
// Everything else. GET /api/helpdesk/tickets?groups=1 (the desk's own list
// only; exports, the API and Claude's tools keep the plain order).
//
//   reply   open work where the requester's side has written since the desk
//           last answered (or, before any answer, since the opening
//           message). Longest wait first. A reply held for review, a note
//           and an automatic message are not an answer; a contact an agent
//           logged is.
//   event   open work with an event whose setup isn't complete: tickets
//           woken for their event, and ones that never parked. Soonest
//           first. One with a reply is in `reply`.
//   rest    everything else, in the list's own sort.
//
// Ordered in SQL, so the first page holds the right tickets however long
// the list is, in one pass that also counts each group (1.41.0: together
// with the cards, lib/helpdesk/queue-cards cardPage). Server-only.

import "server-only";
import { hq } from "./db-core";
import { requesterSide } from "./first-reply";
import { MARKDOWN_PLAIN_SOURCE_MAX, markdownToPlain } from "./inbound-parse";
import { withoutSignature } from "./reply-preview";
import type { HdTicketListRow } from "./types";

const side = requesterSide;

/** A public message that reached the other side. */
const sent = (m: string) => `(${m}.kind = 'public' AND ${m}.via <> 'system' AND COALESCE(${m}.review_state, '') NOT IN ('pending', 'returned'))`;

/**
 * An agent reached them outside the ticket (1.30.0, lib/helpdesk/contact-log): what they wrote up to then is
 * answered, whenever it was written down; not once a voicemail went unanswered: then even a ticket nobody has
 * answered yet needs a reply, its opening message being what waits.
 */
const reached = (m: string) => `(${m}.contact IS NOT NULL AND ${m}.contact_lapsed_at IS NULL)`;

/** `since`: when the first unanswered reply came; `last_id`: the newest one, for the preview. */
export const REPLY_JOIN = `CROSS JOIN LATERAL (
    SELECT min(m.created_at) AS since, max(m.id) AS last_id
      FROM hd_messages m
     WHERE m.ticket_id = t.id AND ${sent("m")} AND ${side("m")}
       AND m.id > (SELECT COALESCE(max(d.id) FILTER (WHERE ${sent("d")} AND NOT ${side("d")}), min(d.id) - (bool_or(d.contact_lapsed_at IS NOT NULL))::int)
                     FROM hd_messages d
                    WHERE d.ticket_id = t.id AND d.kind <> 'system' AND d.via <> 'system')
       AND m.created_at > COALESCE((SELECT max(c.contact_at) FROM hd_messages c WHERE c.ticket_id = t.id AND ${reached("c")}), '-infinity')
  ) x`;

export interface GroupRow {
  id: number;
  since: string | null;
  last_id: number | null;
  has_event: boolean;
  total: number;
  replies: number;
  events: number;
}

const PREVIEW = 220;

function previewOf(body: string, files: number, author: string): string {
  const text = withoutSignature(markdownToPlain(body), author).replace(/\s+/g, " ").trim();
  if (text) return text.length > PREVIEW ? `${text.slice(0, PREVIEW - 1)}…` : text;
  if (!files) return "";
  return files === 1 ? "Sent a file" : `Sent ${files} files`;
}

/** Put each row's group on it: the reply's first words and since when it waits, the event's day and place. */
export async function markGroups(rows: HdTicketListRow[], byId: Map<number, GroupRow>): Promise<void> {
  const replied: number[] = [];
  const withEvent: number[] = [];
  for (const r of rows) {
    const g = byId.get(r.id);
    if (g?.last_id != null) replied.push(Number(g.last_id));
    if (g?.has_event) withEvent.push(r.id);
  }
  const bodies = replied.length
    ? await hq<{ id: number; body: string; files: number; author_name: string | null }>(
        `SELECT id, left(body, $2) AS body, author_name,
                CASE WHEN jsonb_typeof(attachments) = 'array' THEN jsonb_array_length(attachments) ELSE 0 END AS files
           FROM hd_messages WHERE id = ANY($1::int[])`,
        [replied, Math.min(4000, MARKDOWN_PLAIN_SOURCE_MAX)]
      )
    : [];
  const events = withEvent.length
    ? await hq<{ ticket_id: number; starts_at: string; ready_at: string; all_day: number; start_date: string | null; place: string; canceled: boolean }>(
        `SELECT ticket_id, starts_at, ready_at, all_day, to_char(start_date, 'YYYY-MM-DD') AS start_date, place, cancelled_at IS NOT NULL AS canceled
           FROM hd_ticket_events WHERE ticket_id = ANY($1::int[])`,
        [withEvent]
      )
    : [];
  const body = new Map(bodies.map((b) => [Number(b.id), b]));
  const event = new Map(events.map((e) => [Number(e.ticket_id), e]));
  for (const r of rows) {
    const g = byId.get(r.id);
    if (!g) continue;
    if (g.since && g.last_id != null) {
      const b = body.get(Number(g.last_id));
      r.group = "reply";
      r.reply = { since: new Date(g.since).toISOString(), preview: b ? previewOf(b.body, b.files, b.author_name ?? "") : "" };
    } else if (g.has_event) r.group = "event";
    const e = event.get(r.id);
    if (e) {
      r.event = { starts_at: e.starts_at, ready_at: e.ready_at, all_day: e.all_day === 1, start_date: e.all_day === 1 ? e.start_date : null, place: e.place, canceled: e.canceled };
    }
  }
}
