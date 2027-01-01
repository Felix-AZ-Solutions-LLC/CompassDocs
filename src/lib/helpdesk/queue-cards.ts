// The desk's queue as cards (1.41.0). Before this every ticket a list held
// was a card, so a request with 16 steps was up to 17 look-alikes. Now a
// request is one card, with the open steps that put it in the list inside.
//
// What a list holds is unchanged: a step with a ticket matches a view, a
// filter or a search exactly as it did, by its own team, owner, due date and
// status (ticketListWhere). A step that is a line in the request has no
// ticket, so it is laid out as the ticket it would have had (LINE_ROWS) and
// read by the same WHERE. Then:
//
//   folded   (the default) every open step goes into its request's card. So
//            a card is in Unassigned when the request or one of its open
//            steps has nobody, in My open when the request or a step is
//            mine, in Overdue when either is past its time, in a team's list
//            when either is that team's. It counts once.
//   own      "Show steps as their own cards" (a person's own setting): each
//            open step is a card, as before 1.41.0, lines included.
//   plain    tickets only, nothing folded: exports, the API and Claude.
//
// A step that is finished is not work, so it never folds: a solved step's
// ticket is found by a search and in Solved this week under its own number.
// Lines are only ever listed while they are open.
//
// Someone who works a step but not its request sees the request's card with
// what a step's team has always read of it (lib/helpdesk/task-context): its
// number, subject, who asked, status, how far it is, and their own steps.
// What they filter and sort by is the step's, never the request's, so no
// order or search says more.
//
// The groups (lib/helpdesk/queue-groups) are the request's own: a card that
// is only here for a step is in Everything else, so "Needs a reply" still
// means a reply this list's ticket waits for.
//
// One pass in SQL whatever the page; the steps themselves come in one batch
// for the page (lib/helpdesk/run-steps openStepsFor). Server-only.

import "server-only";
import { hq } from "./db-core";
import { REPLY_JOIN, type GroupRow } from "./queue-groups";
import type { HdQueueGroups, HdTicketSort } from "./types";

export type QueueCards = "folded" | "own" | "plain";

/** How this person's lists show steps: their desk preference (notify-prefs queue_steps). */
export async function queueCardsFor(userId: number): Promise<QueueCards> {
  const { getNotifyPrefs } = await import("./notify-prefs");
  return (await getNotifyPrefs(userId)).queue_steps;
}

const LIVE_RUN = "r.state IN ('running', 'waiting', 'blocked')";
const OPEN = "('new', 'open', 'pending', 'on_hold')";

/**
 * Every open line step, with the columns of hd_tickets the WHERE, the sorts and the list read, as the step's ticket
 * would have had them (lib/helpdesk/engine startTask). Its id is the step's, negative, so it is never a ticket's.
 */
export const LINE_ROWS = `(
  SELECT -s.id AS id, NULL::int AS number, (coalesce(s.result ->> 'title', s.step_key) || ': ' || q.subject) AS subject,
         NULL::int AS requester_id, q.requester_name, ''::text AS requester_email, s.team_id, s.assignee_id,
         CASE WHEN s.assignee_id IS NULL THEN 'new' ELSE 'open' END AS status, q.priority, q.category, q.subcategory, '{}'::text[] AS tags,
         NULL::int AS request_type_id, 'workflow'::text AS source, q.id AS parent_ticket_id, NULL::int AS workflow_run_id,
         NULL::timestamptz AS first_reply_due, s.due_at AS resolve_due, NULL::timestamptz AS first_replied_at, NULL::timestamptz AS solved_at,
         NULL::timestamptz AS sla_paused_at, NULL::timestamptz AS first_reply_breached_at, NULL::timestamptz AS resolve_breached_at,
         NULL::timestamptz AS deleted_at, NULL::timestamptz AS parked_until, NULL::int AS merged_into, NULL::int AS mailbox_id,
         NULL::int AS integration_id, 0 AS automated, NULL::int AS csat_score, NULL::timestamptz AS csat_at,
         s.started_at AS created_at, greatest(s.started_at, q.updated_at) AS updated_at, s.id AS step_id
    FROM hd_workflow_steps s
    JOIN hd_workflow_runs r ON r.id = s.run_id AND ${LIVE_RUN}
    JOIN hd_tickets q ON q.id = r.ticket_id AND q.deleted_at IS NULL AND q.status IN ${OPEN}
   WHERE s.is_line AND s.task_ticket_id IS NULL AND s.state = 'active' AND NOT (s.result ? 'outcome')
)`;

/** The open step a ticket is, when its request is there to hold it: then `st.request_id` is the card. */
// A plain join, not a look-up per ticket: with thousands of steps open the database reads them once.
const STEP_OF = `LEFT JOIN (
    SELECT s.id AS step_id, r.ticket_id AS request_id, s.task_ticket_id
      FROM hd_workflow_steps s
      JOIN hd_workflow_runs r ON r.id = s.run_id AND ${LIVE_RUN}
      JOIN hd_tickets q ON q.id = r.ticket_id AND q.deleted_at IS NULL AND q.status IN ${OPEN}
     WHERE s.task_ticket_id IS NOT NULL AND s.state = 'active' AND NOT (s.result ? 'outcome')
  ) st ON st.task_ticket_id = t.id AND t.source = 'workflow' AND t.status IN ${OPEN}`;

/**
 * The rows a list is made of, each with the card it goes on: `card` (the ticket's id, a line's negative one when it is a
 * card of its own), `step` (the open step it is, or null) and `cols`, read from `t`.
 */
export function cardRows(cards: QueueCards, whereSql: string, cols: string): string {
  if (cards === "plain") return `SELECT t.id AS card, NULL::int AS step, ${cols} FROM hd_tickets t WHERE ${whereSql}`;
  const own = cards === "own";
  return `SELECT ${own ? "t.id" : "coalesce(st.request_id, t.id)"} AS card, ${own ? "NULL::int" : "st.step_id"} AS step, ${cols}
            FROM hd_tickets t ${own ? "" : STEP_OF} WHERE ${whereSql}
          UNION ALL
          SELECT ${own ? "t.id" : "t.parent_ticket_id"}, ${own ? "NULL::int" : "t.step_id"}, ${cols} FROM ${LINE_ROWS} t WHERE ${whereSql}`;
}

const SORT_COLS = `t.updated_at AS u, t.created_at AS c, array_position(ARRAY['urgent','high','normal','low'], t.priority) AS p,
  CASE WHEN t.first_replied_at IS NULL AND t.first_reply_due IS NOT NULL THEN t.first_reply_due ELSE t.resolve_due END AS due, t.parked_until AS wake`;

/**
 * A card's place: what put it in the list, and nothing else, so an order never says more than the rows do. "Due first"
 * is the soonest of the request's due and its steps'; "Newest first" is the request's own day, or the newest step's
 * for someone who has only steps.
 */
const CARD_SORT: Record<HdTicketSort | "wake", string> = {
  updated: "c.u DESC, c.card DESC",
  created: "coalesce(c.own_c, c.c) DESC, c.card DESC",
  number: "c.card DESC",
  priority: "c.p, c.u DESC, c.card DESC",
  due: "c.due ASC NULLS LAST, c.card",
  wake: "c.wake ASC NULLS LAST, c.card",
};

export interface CardRow extends GroupRow {
  /** The ticket itself is in the list, not only a step of it. */
  own: boolean;
  /** The open steps that are (hd_workflow_steps.id). */
  steps: number[];
}

export interface CardPage {
  /** In order; a negative one is a line step that is a card of its own. */
  ids: number[];
  byId: Map<number, CardRow>;
  total: number;
  groups: HdQueueGroups;
}

/** One page of cards, and what each group holds. `work`: open and not parked. `grouped` false: one list in the sort's order. */
export async function cardPage(
  cards: QueueCards,
  whereSql: string,
  params: unknown[],
  sort: HdTicketSort | "wake",
  work: string,
  limit: number,
  offset: number,
  grouped: boolean
): Promise<CardPage> {
  const n = params.length;
  const rows = await hq<Omit<CardRow, "id"> & { card: number }>(
    `WITH hit AS MATERIALIZED (${cardRows(cards, whereSql, SORT_COLS)}),
     card AS MATERIALIZED (
       SELECT card, bool_or(step IS NULL AND card > 0) AS own, coalesce(array_agg(step) FILTER (WHERE step IS NOT NULL), '{}') AS steps,
              max(u) AS u, max(c) AS c, max(c) FILTER (WHERE step IS NULL) AS own_c, min(p) AS p, min(due) AS due, min(wake) AS wake
         FROM hit GROUP BY card)
     ${
       grouped
         ? `, rp AS (SELECT t.id, x.since, x.last_id FROM card c JOIN hd_tickets t ON t.id = c.card ${REPLY_JOIN} WHERE c.own AND ${work} AND x.since IS NOT NULL)
     SELECT c.card, c.own, c.steps, rp.since, rp.last_id, e.ticket_id IS NOT NULL AS has_event,
            (count(*) OVER ())::int AS total, (count(rp.since) OVER ())::int AS replies,
            (count(*) FILTER (WHERE rp.since IS NULL AND e.ticket_id IS NOT NULL) OVER ())::int AS events
       FROM card c LEFT JOIN hd_tickets t ON t.id = c.card
       LEFT JOIN rp ON rp.id = c.card
       LEFT JOIN hd_ticket_events e ON e.ticket_id = c.card AND c.own AND e.setup_done_at IS NULL AND ${work}
      ORDER BY CASE WHEN rp.since IS NOT NULL THEN 0 WHEN e.ticket_id IS NOT NULL THEN 1 ELSE 2 END,
               rp.since, CASE WHEN rp.since IS NULL THEN e.starts_at END, ${CARD_SORT[sort]}`
         : `SELECT c.card, c.own, c.steps, NULL AS since, NULL AS last_id, false AS has_event, (count(*) OVER ())::int AS total, 0 AS replies, 0 AS events
       FROM card c ORDER BY ${CARD_SORT[sort]}`
     }
      LIMIT $${n + 1} OFFSET $${n + 2}`,
    [...params, limit, offset]
  );
  const total = rows[0]?.total ?? 0;
  const reply = rows[0]?.replies ?? 0;
  const event = rows[0]?.events ?? 0;
  return {
    ids: rows.map((r) => Number(r.card)),
    byId: new Map(rows.map((r) => [Number(r.card), { ...r, id: Number(r.card), steps: r.steps.map(Number) }])),
    total,
    groups: { reply, event, rest: total - reply - event },
  };
}

/** How many cards a list holds. */
export async function countCards(cards: QueueCards, whereSql: string, params: unknown[]): Promise<number> {
  const r = await hq<{ n: number }>(`SELECT count(DISTINCT card)::int AS n FROM (${cardRows(cards, whereSql, "1 AS x")}) h`, params);
  return r[0]?.n ?? 0;
}
