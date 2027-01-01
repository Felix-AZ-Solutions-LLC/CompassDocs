// Helpdesk 1.41.0: steps that are late, and steps of someone who is away or
// gone. Runs every minute with the other helpdesk sweeps (lib/periodic).
//
//   Due     the working day before, whoever has the step hears once. Late:
//           they hear once (its team, when nobody has it), and so does the
//           request's owner. A step due on a day is late when that day's work
//           is over (lib/helpdesk/run-steps lateFrom). Nothing goes out
//           outside the office hours of the step's team: it waits for them.
//   Cover   someone whose account is off, or who has been away or offline for
//           more than a working day, has open lines: each goes to the next
//           person by the team's own way. Being away counts only where the
//           team moves work on when someone is away (reassign_when_away); a
//           team that shares out by hand gets a leaver's steps back unassigned.
//           The request says so in one internal line, and its owner is told.
//           Steps with a ticket of their own are moved by the assignment
//           sweep as any ticket is (./assignment/engine), which calls
//           afterCover here; a leaver's are moved here.
//   Gone    a line whose team was deleted: one line and its owner told, once.
//
// Two app processes: one runs a minute (claimPeriod), and every notice and
// every move is itself claimed by a conditional UPDATE, so an overlap sends
// nothing twice. A request in the recycle bin is left alone until restored.
//
// Server-only.

import "server-only";
import { claimPeriod } from "../db";
import { featureEnabled } from "../ee";
import { logEvent } from "../log";
import type { HdBusinessHours } from "./types";
import { businessPieces, shiftBusinessDays } from "./business-waits-shared";
import { hoursForTeam } from "./calendars";
import { hq, hqOne } from "./db-core";
import { mdInline } from "./md-inline";
import { lateFrom } from "./run-steps";
import { businessMinutesBetween, inBusinessHours, wallClock } from "./sla";

export interface ChaseResult {
  soon: number;
  late: number;
  owners: number;
  covered: number;
}

const BATCH = 500;
/** How far ahead a due date is looked at: the working day before can be a long weekend away. */
const AHEAD_DAYS = 14;
const MAX_MOVES = 3;

const OPEN_STEP = `s.kind = 'task' AND s.state = 'active' AND NOT (s.result ? 'outcome')
  AND r.state IN ('running', 'waiting', 'blocked') AND q.deleted_at IS NULL
  AND (s.is_line OR (t.id IS NOT NULL AND t.deleted_at IS NULL AND t.status NOT IN ('solved', 'closed') AND t.parked_until IS NULL))`;
const FROM = `hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id JOIN hd_tickets q ON q.id = r.ticket_id LEFT JOIN hd_tickets t ON t.id = s.task_ticket_id`;

export async function stepSweep(opts: { now?: Date; claim?: boolean; runIds?: number[] } = {}): Promise<ChaseResult> {
  const res: ChaseResult = { soon: 0, late: 0, owners: 0, covered: 0 };
  if (!(await featureEnabled("helpdesk"))) return res;
  const now = opts.now ?? new Date();
  if (opts.claim !== false && !(await claimPeriod("hd_step_sweep", now.toISOString().slice(0, 16)))) return res;
  const only = opts.runIds ?? null;
  const cal = new Map<number | null, HdBusinessHours>();
  const hoursOf = async (team: number | null) => {
    if (!cal.has(team)) cal.set(team, await hoursForTeam(team));
    return cal.get(team)!;
  };
  for (const [what, run] of [
    ["due", () => chaseDue(now, only, hoursOf, res)],
    ["cover", () => coverAbsent(now, only, hoursOf, res)],
    ["gone", () => teamsGone(only)],
  ] as const) {
    try {
      await run();
    } catch (e) {
      logEvent("error", "helpdesk.step_sweep_failed", { what, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return res;
}

// --- Due and late ------------------------------------------------------------------------

interface DueRow {
  id: number;
  due: string;
  day_zone: string | null;
  team_id: number | null;
  assignee_id: number | null;
  owner_id: number | null;
  started_at: string;
  soon: boolean;
  late: boolean;
  owner_late: boolean;
}

async function claim(id: number, column: "due_soon_at" | "late_at" | "owner_late_at", now: Date): Promise<boolean> {
  return Boolean(await hqOne(`UPDATE hd_workflow_steps SET ${column} = $2 WHERE id = $1 AND ${column} IS NULL AND state = 'active' RETURNING id`, [id, now]));
}

async function chaseDue(now: Date, only: number[] | null, hoursOf: (t: number | null) => Promise<HdBusinessHours>, res: ChaseResult): Promise<void> {
  let after = 0;
  for (;;) {
    const rows = await hq<DueRow>(
      `SELECT * FROM (
         SELECT s.id, CASE WHEN t.id IS NULL THEN s.due_at ELSE t.resolve_due END AS due, s.result ->> 'day_zone' AS day_zone,
                CASE WHEN t.id IS NULL THEN s.team_id ELSE t.team_id END AS team_id, CASE WHEN t.id IS NULL THEN s.assignee_id ELSE t.assignee_id END AS assignee_id,
                q.assignee_id AS owner_id, s.started_at, s.due_soon_at IS NOT NULL AS soon, s.late_at IS NOT NULL AS late, s.owner_late_at IS NOT NULL AS owner_late
           FROM ${FROM}
          WHERE ${OPEN_STEP} AND s.id > $2 AND (s.late_at IS NULL OR (s.owner_late_at IS NULL AND q.assignee_id IS NOT NULL)) AND ($3::int[] IS NULL OR s.run_id = ANY($3::int[]))
       ) x WHERE due <= $1::timestamptz + interval '${AHEAD_DAYS} days' ORDER BY id LIMIT ${BATCH}`,
      [now, after, only]
    );
    for (const s of rows) await chaseOne(s, now, await hoursOf(s.team_id), res);
    if (rows.length < BATCH) return;
    after = rows[rows.length - 1].id;
  }
}

async function chaseOne(s: DueRow, now: Date, hours: HdBusinessHours, res: ChaseResult): Promise<void> {
  if (!inBusinessHours(now, hours)) return;
  const notify = await import("./notify");
  if (lateFrom(s.due, s.day_zone, hours) < now.getTime()) {
    if (!s.late && (await claim(s.id, "late_at", now))) {
      // The day-before notice is no use any more.
      await claim(s.id, "due_soon_at", now);
      await notify.notifyStepDue(s.id, "late");
      res.late++;
    }
    if (!s.owner_late && s.owner_id && (await claim(s.id, "owner_late_at", now)) && s.owner_id !== s.assignee_id) {
      await notify.notifyRequestOwner(s.id, { late: true });
      res.owners++;
    }
    return;
  }
  if (s.soon || !s.assignee_id) return;
  const zone = s.day_zone ?? "UTC";
  const w = wallClock(Date.parse(s.due), zone);
  const day = `${String(w.y).padStart(4, "0")}-${String(w.m).padStart(2, "0")}-${String(w.d).padStart(2, "0")}`;
  const before = shiftBusinessDays(day, -1, hours, "open").at;
  if (before === null || now.getTime() < before) return;
  if (!(await claim(s.id, "due_soon_at", now))) return;
  // It started on that day or later, and the notice then said when it is due.
  if (Date.parse(s.started_at) >= before) return;
  await notify.notifyStepDue(s.id, "soon");
  res.soon++;
}

// --- Someone away, or gone ----------------------------------------------------------------

interface HeldRow {
  id: number;
  title: string;
  request_id: number;
  ticket_id: number | null;
  team_id: number | null;
  assignee_id: number | null;
  name: string | null;
  off: boolean;
  away_since: string | null;
}

/** The minutes of this team's fullest working day in a week: "more than a working day" away is more than that. */
function dayMinutes(now: Date, hours: HdBusinessHours): number {
  let most = 0;
  for (let i = 0; i < 7; i++) {
    const w = wallClock(now.getTime() + i * 86_400_000, hours.timezone);
    most = Math.max(most, businessPieces(w.y, w.m, w.d, hours).reduce((n, p) => n + (p.b - p.a), 0) / 60_000);
  }
  return most || 8 * 60;
}

async function coverAbsent(now: Date, only: number[] | null, hoursOf: (t: number | null) => Promise<HdBusinessHours>, res: ChaseResult): Promise<void> {
  const rows = await hq<HeldRow>(
    `SELECT s.id, coalesce(s.result ->> 'title', s.step_key) AS title, q.id AS request_id, t.id AS ticket_id,
            CASE WHEN t.id IS NULL THEN s.team_id ELSE t.team_id END AS team_id, u.id AS assignee_id, coalesce(nullif(u.name, ''), u.username) AS name,
            u.id IS NULL OR u.status <> 'active' AS off,
            CASE WHEN a.reassign_when_away = 1 AND a.mode <> 'manual' AND (pr.availability = 'offline' OR (pr.availability = 'away' AND a.eligible = 'available')) THEN pr.updated_at END AS away_since
       FROM ${FROM}
       LEFT JOIN users u ON u.id = CASE WHEN t.id IS NULL THEN s.assignee_id ELSE t.assignee_id END
       LEFT JOIN hd_team_assignment a ON a.team_id = CASE WHEN t.id IS NULL THEN s.team_id ELSE t.team_id END
       LEFT JOIN hd_agent_prefs pr ON pr.user_id = u.id
      WHERE ${OPEN_STEP} AND ($2::int[] IS NULL OR s.run_id = ANY($2::int[]))
        AND ((u.id IS NOT NULL AND u.status <> 'active')
             -- A line's person was deleted: the row says it was given to someone, and nobody has it.
             OR (s.is_line AND t.id IS NULL AND s.assignee_id IS NULL AND s.result ? 'gave_to' AND s.queued_since IS NULL)
             OR (s.is_line AND t.id IS NULL AND a.reassign_when_away = 1 AND a.mode <> 'manual' AND pr.updated_at < $1::timestamptz - interval '4 hours'
                 AND (pr.availability = 'offline' OR (pr.availability = 'away' AND a.eligible = 'available'))
                 AND (SELECT count(*) FROM hd_assignment_log l WHERE l.step_id = s.id AND l.method = 'reassign_away') < ${MAX_MOVES}))
      ORDER BY s.id LIMIT ${BATCH}`,
    [now, only]
  );
  for (const s of rows) {
    if (!s.off) {
      const hours = await hoursOf(s.team_id);
      if (businessMinutesBetween(new Date(s.away_since!), now, hours) <= dayMinutes(now, hours)) continue;
    }
    if (await moveOn(s, now)) res.covered++;
  }
}

/** To the next person by the team's way; a leaver's goes back to the team when nobody is free. True when it moved (by this process). */
async function moveOn(s: HeldRow, now: Date): Promise<boolean> {
  const notify = await import("./notify");
  let moved = false;
  let told = false;
  if (s.ticket_id) {
    const r = await (await import("./assignment/engine")).assignTicket(s.ticket_id, { trigger: "agent_away", now });
    // The assignment tells the new person itself.
    moved = told = r.outcome === "assigned";
    if (!moved) {
      const t = await hqOne<{ id: number }>("UPDATE hd_tickets SET assignee_id = NULL, updated_at = now() WHERE id = $1 AND assignee_id = $2 RETURNING id", [s.ticket_id, s.assignee_id]);
      moved = Boolean(t);
    }
  } else {
    const r = s.team_id ? await (await import("./assignment/step-lines")).assignStepLine(s.id, { trigger: s.assignee_id ? "away" : "start", now }) : { outcome: "skipped" as const };
    moved = r.outcome === "assigned";
    if (!moved && s.off) {
      // Nobody to take it: off the leaver, and in the team's queue when the team shares out by itself.
      const back = await hqOne<{ id: number }>(
        `UPDATE hd_workflow_steps SET assignee_id = NULL, result = result - 'gave_to', queued_since = CASE WHEN $3 THEN coalesce(queued_since, $4) ELSE NULL END
          WHERE id = $1 AND assignee_id IS NOT DISTINCT FROM $2::int AND state = 'active' AND (assignee_id IS NOT NULL OR result ? 'gave_to') RETURNING id`,
        [s.id, s.assignee_id, r.outcome === "queued" || (await sharesOut(s.team_id)), now]
      );
      moved = Boolean(back);
    }
  }
  if (!moved) return false;
  if (s.ticket_id) {
    if (!told) await notify.notifyTaskAssigned(s.ticket_id, {});
  } else await notify.notifyStepAssigned(s.id, {});
  await afterCover(s.id, s.name ?? "Someone who left", s.off ? "has no account any more" : "is away");
  return true;
}

async function sharesOut(teamId: number | null): Promise<boolean> {
  return Boolean(teamId && (await hqOne("SELECT 1 FROM hd_team_assignment WHERE team_id = $1 AND mode <> 'manual'", [teamId])));
}

/** One line in the request about a step that changed hands by itself, and its owner told. */
export async function afterCover(stepId: number, from: string, why: string): Promise<void> {
  const s = await hqOne<{ title: string; request_id: number; to_name: string | null; team_name: string | null }>(
    `SELECT coalesce(s.result ->> 'title', s.step_key) AS title, r.ticket_id AS request_id, coalesce(nullif(u.name, ''), u.username) AS to_name, tm.name AS team_name
       FROM hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id LEFT JOIN hd_tickets t ON t.id = s.task_ticket_id
       LEFT JOIN users u ON u.id = CASE WHEN t.id IS NULL THEN s.assignee_id ELSE t.assignee_id END
       LEFT JOIN hd_teams tm ON tm.id = CASE WHEN t.id IS NULL THEN s.team_id ELSE t.team_id END
      WHERE s.id = $1`,
    [stepId]
  );
  if (!s) return;
  const where = s.to_name ? `went to ${s.to_name}` : `is back with ${s.team_name ?? "its team"}`;
  await internalLine(s.request_id, `${mdInline(from)} ${why}, so "${mdInline(s.title)}" ${mdInline(where)}.`);
  await (await import("./notify")).notifyRequestOwner(stepId, { cover: `${from} ${why}, so "${s.title}" ${where}.` });
}

async function internalLine(ticketId: number, body: string): Promise<void> {
  await hq("INSERT INTO hd_messages (ticket_id, author_id, author_name, author_email, kind, body, via) VALUES ($1, NULL, 'Workflow', '', 'internal', $2, 'system')", [ticketId, body]);
  await hq("UPDATE hd_tickets SET updated_at = now() WHERE id = $1", [ticketId]);
}

// --- A team that is gone -------------------------------------------------------------------

async function teamsGone(only: number[] | null): Promise<void> {
  const rows = await hq<{ id: number; request_id: number; title: string; team: string | null }>(
    `UPDATE hd_workflow_steps s SET result = result || '{"team_gone": true}'::jsonb
       FROM hd_workflow_runs r
      WHERE r.id = s.run_id AND s.is_line AND s.task_ticket_id IS NULL AND s.state = 'active' AND s.team_id IS NULL AND r.state IN ('running', 'waiting', 'blocked')
        AND jsonb_typeof(s.result -> 'team_id') = 'number' AND NOT (s.result ? 'team_gone') AND ($1::int[] IS NULL OR s.run_id = ANY($1::int[]))
      RETURNING s.id, r.ticket_id AS request_id, coalesce(s.result ->> 'title', s.step_key) AS title, s.result ->> 'team_name' AS team`,
    [only]
  );
  for (const s of rows) {
    const what = `${s.team ?? "The team"} was deleted, so "${s.title}" has no team. Give it to another one on the Steps tab.`;
    await internalLine(s.request_id, `${mdInline(s.team ?? "The team")} was deleted, so "${mdInline(s.title)}" has no team. Give it to another one on the Steps tab.`);
    await (await import("./notify")).notifyRequestOwner(s.id, { cover: what });
  }
}
