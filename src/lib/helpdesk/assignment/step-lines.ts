// Helpdesk 1.41.0: who does a step that is a line in the request. The same
// people, turns, limits and hours as the team's tickets (./engine: one turn
// order per team, one capacity decision per person at a time); only what is
// written differs: the owner goes on the step, the log entry carries the
// step, and the request's conversation gets no line about it.
//
// The team's mode alone decides, as for a step with a ticket of its own
// (events afterTaskStarted): no assignment rule moves a step its author gave
// to a team. Nobody free: the step waits (queued_since) and the sweep tries
// again every minute.
//
// Server-only.

import "server-only";
import { logEvent } from "../../log";
import { hq, hqOne, withTx } from "../db-core";
import { AGENT_LOCK_CLASS, capacitySkip, teamCandidates, teamOpen, whyNobody } from "./engine";
import { pickLeastLoaded, pickRoundRobin, type HdAssignMethod } from "./shared";
import { assignmentReady, getTeamAssignment, insertLog, loadOf } from "./store";

export interface StepAssignResult {
  outcome: "assigned" | "queued" | "left" | "skipped";
  user_id?: number;
  reason: string;
}

interface LineRow {
  id: number;
  team_id: number | null;
  assignee_id: number | null;
  ticket_id: number;
}

const OPEN_LINE = `SELECT s.id, s.team_id, s.assignee_id, r.ticket_id
   FROM hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id JOIN hd_tickets t ON t.id = r.ticket_id
  WHERE s.id = $1 AND s.is_line AND s.task_ticket_id IS NULL AND s.state = 'active' AND NOT (s.result ? 'outcome')
    AND r.state IN ('running', 'waiting', 'blocked') AND t.deleted_at IS NULL`;

/**
 * Find an owner for an open line. `start` and `retry` only when nobody has
 * it; `away` moves it on from whoever does. Never throws.
 */
export async function assignStepLine(stepId: number, opts: { trigger: "start" | "retry" | "away"; now?: Date }): Promise<StepAssignResult> {
  try {
    return await assignInner(stepId, opts.trigger, opts.now ?? new Date());
  } catch (e) {
    logEvent("error", "helpdesk.assignment.step_failed", { stepId, trigger: opts.trigger, error: e instanceof Error ? e.message : String(e) });
    return { outcome: "skipped", reason: "Assignment failed; the step stays where it is." };
  }
}

async function assignInner(stepId: number, trigger: "start" | "retry" | "away", now: Date): Promise<StepAssignResult> {
  await assignmentReady();
  const s = await hqOne<LineRow>(OPEN_LINE, [stepId]);
  if (!s) return { outcome: "skipped", reason: "The step isn't open." };
  const away = trigger === "away";
  if (!away && s.assignee_id) return { outcome: "skipped", reason: "Someone already has it." };
  if (!s.team_id) return { outcome: "left", reason: "The step has no team." };
  const teamId = s.team_id;
  const settings = await getTeamAssignment(teamId);
  if (settings.mode === "manual") return { outcome: "left", reason: "The team assigns by hand." };
  const open = await teamOpen(teamId, now);
  const cands = await teamCandidates(teamId, settings, { exclude: away ? s.assignee_id : null, open });
  const pool = cands.filter((c) => !c.skip);

  const tx = await withTx(async (client) => {
    const row = await hqOne<LineRow>(`${OPEN_LINE} FOR UPDATE OF s`, [stepId], client);
    if (!row || row.team_id !== teamId || row.assignee_id !== s.assignee_id) return { kind: "changed" as const };
    await client.query("INSERT INTO hd_assignment_cursor (team_id) VALUES ($1) ON CONFLICT (team_id) DO NOTHING", [teamId]);
    const cur = await hqOne<{ last_user_id: number | null; streak: number }>("SELECT last_user_id, streak FROM hd_assignment_cursor WHERE team_id = $1 FOR UPDATE", [teamId], client);
    const ids = pool.map((c) => c.user_id).sort((a, b) => a - b);
    for (const id of ids) await client.query("SELECT pg_advisory_xact_lock($1, $2)", [AGENT_LOCK_CLASS, id]);
    const load = await loadOf(ids, client);
    const capSkips = new Map<number, string>();
    const able = pool.filter((c) => {
      const why = capacitySkip(settings, load.get(c.user_id)?.open_count ?? 0);
      if (why) capSkips.set(c.user_id, why);
      return !why;
    });
    let to: number | null = null;
    let method: HdAssignMethod = "round_robin";
    if (settings.mode === "load_balanced") {
      method = "load_balanced";
      to = pickLeastLoaded(able.map((c) => ({ user_id: c.user_id, weight: c.weight, ...(load.get(c.user_id) ?? { open_count: 0, last_assigned_at: null }) })));
    } else {
      const pick = pickRoundRobin(able.map((c) => ({ user_id: c.user_id, weight: c.weight })), { last_user_id: cur?.last_user_id ?? null, streak: cur?.streak ?? 0 });
      if (pick) {
        to = pick.user_id;
        await client.query("UPDATE hd_assignment_cursor SET last_user_id = $2, streak = $3, updated_at = $4 WHERE team_id = $1", [teamId, pick.user_id, pick.streak, now]);
      }
    }
    if (to === null) {
      const outside = !open && settings.respect_shift === 1 && cands.length > 0 && cands.every((c) => c.skip === "is off shift" || c.skip === "has no desk role");
      const reason = whyNobody(cands, capSkips, outside);
      // Moving it on from someone away with nobody to take it: it stays theirs, as a ticket does.
      if (!away) await client.query("UPDATE hd_workflow_steps SET queued_since = coalesce(queued_since, $2) WHERE id = $1", [stepId, now]);
      return { kind: "queued" as const, reason };
    }
    await client.query("UPDATE hd_workflow_steps SET assignee_id = $2, queued_since = NULL, result = result || jsonb_build_object('gave_to', $2::int) WHERE id = $1", [stepId, to]);
    await insertLog(
      { ticket_id: row.ticket_id, step_id: stepId, method: away ? "reassign_away" : method, from_user_id: away ? s.assignee_id : null, to_user_id: to, team_id: teamId, reason: away ? "away" : "", at: now },
      client
    );
    // The open screens of this request and the queue hear of it (lib/helpdesk/live-schema watches updated_at).
    await client.query("UPDATE hd_tickets SET updated_at = $2 WHERE id = $1", [row.ticket_id, now]);
    return { kind: "assigned" as const, to, name: cands.find((c) => c.user_id === to)?.name ?? "someone" };
  });
  if (tx.kind === "changed") return { outcome: "skipped", reason: "The step changed meanwhile." };
  if (tx.kind === "queued") return { outcome: away ? "skipped" : "queued", reason: tx.reason };
  return { outcome: "assigned", user_id: tx.to, reason: tx.name };
}

/** The sweep's part: lines nobody could take when they started. Answers who got one, for the notices. */
export async function retryQueuedLines(now: Date, teamIds: number[] | null): Promise<number[]> {
  const rows = await hq<{ id: number }>(
    `SELECT s.id FROM hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id JOIN hd_tickets t ON t.id = r.ticket_id
      WHERE s.is_line AND s.state = 'active' AND s.queued_since IS NOT NULL AND s.assignee_id IS NULL AND t.deleted_at IS NULL
        AND r.state IN ('running', 'waiting', 'blocked') AND ($1::int[] IS NULL OR s.team_id = ANY($1::int[]))
      ORDER BY s.queued_since, s.id LIMIT 100`,
    [teamIds]
  );
  const out: number[] = [];
  for (const r of rows) if ((await assignStepLine(r.id, { trigger: "retry", now })).outcome === "assigned") out.push(r.id);
  return out;
}
