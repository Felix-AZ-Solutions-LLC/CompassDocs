// Helpdesk 1.43.0: who hears about checklist items. Runs every minute with
// the other helpdesk sweeps (lib/periodic).
//
//   Given   an item is someone's now: they hear once. Several given together
//           (a checklist whose items name people) are one notice.
//   Due     the working day before, and again when it is late: whoever has
//           it. Nobody has it: the ticket's owner, or the item's own team
//           when that is another one. The owner also hears when an item
//           someone else has is late.
//
// Due and late wait for the office hours of the item's team (else the
// ticket's), as a step's do (./step-chase). A ticket that is solved, closed,
// merged, in the recycle bin or set aside is left alone. Everything about one
// ticket for one person in one run is one notice, and each item is claimed by
// a conditional UPDATE first, so two processes never tell anyone twice.
//
// Server-only.

import "server-only";
import { claimPeriod } from "../db";
import { featureEnabled } from "../ee";
import { shiftBusinessDays, shortDate } from "./business-waits-shared";
import { hoursForTeam } from "./calendars";
import { ITEM_PERSON } from "./checklists";
import { hq } from "./db-core";
import { inBusinessHours } from "./sla";
import { ticketRef } from "./ticket-ref";
import { HD_OPEN_STATUSES, type HdBusinessHours } from "./types";

const BATCH = 1000;
/** How far ahead a due date is looked at: the working day before can be a long weekend away. */
const AHEAD_DAYS = 14;

interface Row {
  id: number;
  title: string;
  ticket_id: number;
  number: number;
  step_ref: string;
  checklist_id: number;
  checklist: string;
  step_id: number | null;
  team_id: number | null;
  ticket_team: number | null;
  owner_id: number | null;
  person_id: number | null;
  due_date: string | null;
  due_at: string | null;
  created_at: string;
  soon: boolean;
}

const OPEN = `i.done_at IS NULL AND i.cant_at IS NULL AND t.deleted_at IS NULL AND t.merged_into IS NULL AND t.parked_until IS NULL AND t.status = ANY($1::text[])
  AND (c.step_id IS NULL OR s.state = 'active') AND ($2::int[] IS NULL OR t.id = ANY($2::int[]))`;
const SELECT = `SELECT i.id, i.title, i.ticket_id, t.number, t.step_ref, c.id AS checklist_id, c.name AS checklist, c.step_id, i.team_id, t.team_id AS ticket_team, t.assignee_id AS owner_id,
         ${ITEM_PERSON} AS person_id, to_char(i.due_date, 'YYYY-MM-DD') AS due_date, i.due_at, c.created_at, i.due_soon_at IS NOT NULL AS soon
    FROM hd_ticket_checklist_items i JOIN hd_ticket_checklists c ON c.id = i.checklist_id JOIN hd_tickets t ON t.id = i.ticket_id LEFT JOIN hd_workflow_steps s ON s.id = c.step_id`;

export interface ItemSweep {
  given: number;
  soon: number;
  late: number;
  owners: number;
}

/** Up to three names, then how many more. */
function titles(rows: Row[]): string {
  return `${rows.slice(0, 3).map((r) => r.title).join(", ")}${rows.length > 3 ? ` and ${rows.length - 3} more` : ""}`;
}
const count = (rows: Row[]) => (rows.length === 1 ? rows[0].title : `${rows.length} items`);

function groups(rows: Row[], key: (r: Row) => string): Row[][] {
  const out = new Map<string, Row[]>();
  for (const r of rows) out.set(key(r), [...(out.get(key(r)) ?? []), r]);
  return [...out.values()];
}

async function claim(ids: number[], column: "told_at" | "due_soon_at" | "late_at", now: Date): Promise<Set<number>> {
  if (!ids.length) return new Set();
  return new Set((await hq<{ id: number }>(`UPDATE hd_ticket_checklist_items SET ${column} = $2 WHERE id = ANY($1::int[]) AND ${column} IS NULL AND done_at IS NULL AND cant_at IS NULL RETURNING id`, [ids, now])).map((r) => r.id));
}

/** Who answers for an item: its person; else the ticket's owner, or the item's own team when that is another one. */
async function peopleOf(r: Row): Promise<number[]> {
  if (r.person_id) return [r.person_id];
  if (r.owner_id && (!r.team_id || r.team_id === r.ticket_team)) return [r.owner_id];
  const team = r.team_id ?? r.ticket_team;
  return team ? (await hq<{ user_id: number }>("SELECT m.user_id FROM hd_team_members m JOIN users u ON u.id = m.user_id AND u.status = 'active' WHERE m.team_id = $1", [team])).map((m) => m.user_id) : [];
}

export async function itemSweep(opts: { now?: Date; claim?: boolean; ticketIds?: number[] } = {}): Promise<ItemSweep> {
  const res: ItemSweep = { given: 0, soon: 0, late: 0, owners: 0 };
  if (!(await featureEnabled("helpdesk"))) return res;
  const now = opts.now ?? new Date();
  if (opts.claim !== false && !(await claimPeriod("hd_checklist_sweep", now.toISOString().slice(0, 16)))) return res;
  const args = [HD_OPEN_STATUSES, opts.ticketIds ?? null];
  const { notifyItems } = await import("./notify");

  // Given.
  const given = await hq<Row>(`${SELECT} WHERE ${OPEN} AND i.assignee_id IS NOT NULL AND i.told_at IS NULL ORDER BY i.id LIMIT ${BATCH}`, args);
  const mine = await claim(given.map((r) => r.id), "told_at", now);
  for (const g of groups(given.filter((r) => mine.has(r.id)), (r) => `${r.ticket_id}:${r.person_id}`)) {
    await notifyItems(g[0].ticket_id, [g[0].person_id!], "task_assigned", { title: `Yours on ${ticketRef(g[0])}: ${count(g)}`, body: g.length === 1 ? `${g[0].checklist}${g[0].due_date ? `. Due ${shortDate(g[0].due_date)}.` : ""}` : titles(g) }, { checklistId: g[0].checklist_id, stepId: g[0].step_id });
    res.given++;
  }

  // Due and late.
  const cal = new Map<number | null, HdBusinessHours>();
  const hoursOf = async (team: number | null) => {
    if (!cal.has(team)) cal.set(team, await hoursForTeam(team));
    return cal.get(team)!;
  };
  const rows: Row[] = [];
  for (let after = 0; ; after = rows[rows.length - 1].id) {
    const page = await hq<Row>(`${SELECT} WHERE ${OPEN} AND i.late_at IS NULL AND i.due_at <= $3::timestamptz + interval '${AHEAD_DAYS} days' AND i.id > $4 ORDER BY i.id LIMIT ${BATCH}`, [...args, now, after]);
    rows.push(...page);
    if (page.length < BATCH) break;
  }
  const soon: Row[] = [];
  const late: Row[] = [];
  const quiet: number[] = [];
  for (const r of rows) {
    const hours = await hoursOf(r.team_id ?? r.ticket_team);
    if (!inBusinessHours(now, hours)) continue;
    if (new Date(r.due_at!).getTime() < now.getTime()) {
      late.push(r);
      continue;
    }
    if (r.soon || !r.due_date) continue;
    const before = shiftBusinessDays(r.due_date, -1, hours, "open").at;
    if (before === null || now.getTime() < before) continue;
    // Added on that day or later: whoever added or was given it saw the date then.
    if (new Date(r.created_at).getTime() >= before) quiet.push(r.id);
    else soon.push(r);
  }
  await claim(quiet, "due_soon_at", now);
  for (const [list, what] of [
    [soon, "due_soon_at"],
    [late, "late_at"],
  ] as const) {
    const won = await claim(list.map((r) => r.id), what, now);
    const told = list.filter((r) => won.has(r.id));
    const isLate = what === "late_at";
    const who = new Map<number, number[]>();
    for (const r of told) who.set(r.id, await peopleOf(r));
    for (const g of groups(told, (r) => `${r.ticket_id}:${who.get(r.id)!.join(",")}:${isLate ? "" : r.due_date}`)) {
      const title = isLate ? `Late on ${ticketRef(g[0])}: ${count(g)}` : `Due ${shortDate(g[0].due_date!)} on ${ticketRef(g[0])}: ${count(g)}`;
      await notifyItems(g[0].ticket_id, who.get(g[0].id)!, isLate ? "sla_breach" : "sla_warning", { title, body: g.length === 1 ? g[0].checklist : titles(g) }, { checklistId: g[0].checklist_id, stepId: g[0].step_id });
      res[isLate ? "late" : "soon"] += g.length;
    }
    if (!isLate) continue;
    for (const g of groups(told.filter((r) => r.owner_id && !who.get(r.id)!.includes(r.owner_id)), (r) => String(r.ticket_id))) {
      await notifyItems(g[0].ticket_id, [g[0].owner_id!], "sla_breach", { title: `Late on ${ticketRef(g[0])}: ${count(g)}`, body: g.length === 1 ? g[0].checklist : titles(g) }, { checklistId: g[0].checklist_id, stepId: g[0].step_id });
      res.owners++;
    }
  }
  return res;
}
