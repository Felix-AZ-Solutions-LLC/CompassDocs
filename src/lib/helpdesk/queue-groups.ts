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
// the list is, in one pass that also counts each group. Server-only.

import "server-only";
import { hq } from "./db-core";
import { MARKDOWN_PLAIN_SOURCE_MAX, markdownToPlain } from "./inbound-parse";
import { withoutSignature } from "./reply-preview";
import type { HdQueueGroups, HdTicketListRow } from "./types";

/**
 * A message by the requester's side: Get help, the portal, their connector,
 * and email from anyone who isn't an agent (or from the requester, agent or
 * not). An imported conversation can hold an agent who never had an account
 * here ("Former agent …"), so there only the requester's own address counts.
 */
const side = (m: string) => `COALESCE(${m}.via IN ('portal', 'customer_portal', 'mcp')
  OR (${m}.via = 'email' AND (${m}.author_id = t.requester_id OR (${m}.author_id IS NULL AND (${m}.import_ref IS NULL OR lower(${m}.author_email) = lower(t.requester_email))) OR (
    ${m}.author_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM hd_team_members gm WHERE gm.user_id = ${m}.author_id)
    AND NOT EXISTS (SELECT 1 FROM hd_agent_roles ga WHERE ga.user_id = ${m}.author_id)))), FALSE)`;

/** A public message that reached the other side. */
const sent = (m: string) => `(${m}.kind = 'public' AND ${m}.via <> 'system' AND COALESCE(${m}.review_state, '') NOT IN ('pending', 'returned'))`;

/**
 * An agent reached them outside the ticket (1.30.0, lib/helpdesk/contact-log): what they wrote up to then is
 * answered, whenever it was written down; not once a voicemail went unanswered: then even a ticket nobody has
 * answered yet needs a reply, its opening message being what waits.
 */
const reached = (m: string) => `(${m}.contact IS NOT NULL AND ${m}.contact_lapsed_at IS NULL)`;

/** `since`: when the first unanswered reply came; `last_id`: the newest one, for the preview. */
const REPLY_JOIN = `CROSS JOIN LATERAL (
    SELECT min(m.created_at) AS since, max(m.id) AS last_id
      FROM hd_messages m
     WHERE m.ticket_id = t.id AND ${sent("m")} AND ${side("m")}
       AND m.id > (SELECT COALESCE(max(d.id) FILTER (WHERE ${sent("d")} AND NOT ${side("d")}), min(d.id) - (bool_or(d.contact_lapsed_at IS NOT NULL))::int)
                     FROM hd_messages d
                    WHERE d.ticket_id = t.id AND d.kind <> 'system' AND d.via <> 'system')
       AND m.created_at > COALESCE((SELECT max(c.contact_at) FROM hd_messages c WHERE c.ticket_id = t.id AND ${reached("c")}), '-infinity')
  ) x`;

interface GroupRow {
  id: number;
  since: string | null;
  last_id: number | null;
  has_event: boolean;
  total: number;
  replies: number;
  events: number;
}

export interface GroupedPage {
  ids: number[];
  byId: Map<number, GroupRow>;
  total: number;
  groups: HdQueueGroups;
}

/** One page of ticket ids in group order, and what each group holds. `work`: open and not parked. */
export async function groupedPage(whereSql: string, params: unknown[], sortSql: string, work: string, limit: number, offset: number): Promise<GroupedPage> {
  const n = params.length;
  // The list's tickets once, then the messages of the open ones only: Postgres
  // sees how little it reads, and "All" on a long history stays quick.
  const rows = await hq<GroupRow>(
    `WITH hit AS MATERIALIZED (SELECT t.id FROM hd_tickets t WHERE ${whereSql}),
     rp AS (SELECT t.id, x.since, x.last_id FROM hit JOIN hd_tickets t ON t.id = hit.id ${REPLY_JOIN} WHERE ${work} AND x.since IS NOT NULL)
     SELECT t.id, rp.since, rp.last_id, e.ticket_id IS NOT NULL AS has_event,
            (count(*) OVER ())::int AS total,
            (count(rp.since) OVER ())::int AS replies,
            (count(*) FILTER (WHERE rp.since IS NULL AND e.ticket_id IS NOT NULL) OVER ())::int AS events
       FROM hit JOIN hd_tickets t ON t.id = hit.id
       LEFT JOIN rp ON rp.id = t.id
       LEFT JOIN hd_ticket_events e ON e.ticket_id = t.id AND e.setup_done_at IS NULL AND ${work}
      ORDER BY CASE WHEN rp.since IS NOT NULL THEN 0 WHEN e.ticket_id IS NOT NULL THEN 1 ELSE 2 END,
               rp.since, CASE WHEN rp.since IS NULL THEN e.starts_at END, ${sortSql}
      LIMIT $${n + 1} OFFSET $${n + 2}`,
    [...params, limit, offset]
  );
  const total = rows[0]?.total ?? 0;
  const reply = rows[0]?.replies ?? 0;
  const event = rows[0]?.events ?? 0;
  return {
    ids: rows.map((r) => Number(r.id)),
    byId: new Map(rows.map((r) => [Number(r.id), r])),
    total,
    groups: { reply, event, rest: total - reply - event },
  };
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
