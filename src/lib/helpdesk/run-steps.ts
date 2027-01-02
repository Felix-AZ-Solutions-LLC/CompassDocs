// Helpdesk 1.41.0: the steps of a request, read for the desk's screens and
// changed by the people who do them. A step is a line in the request or has
// a ticket of its own (lib/helpdesk/steps-schema); everything here takes
// either, by the step's id (hd_workflow_steps.id).
//
//   openStepsFor   the queue: how far each request is, and its open steps the
//                  viewer may see. One batch whatever the number of requests.
//   completeStep   done with its hand-off, or "can't be done" with why
//   reopenStep     done again (lib/helpdesk/run-changes sendBackTo)
//   assignStep     another person, team or day for a step that has started
//
// Who may: someone who works the request (lib/helpdesk/access canWorkTicket)
// sees every step and may finish and give out any of them. Someone who works
// only the step (its team, or its owner) sees that step and may finish it
// and give it out within what their desk role allows, as with a ticket. Of
// the request they read what a step's team has always read
// (lib/helpdesk/task-context), and nothing here adds to that.
//
// Server-only.

import "server-only";
import { actorFrom, audit } from "../audit";
import type { SessionUser } from "../types";
import { canWorkTicket, workReach } from "./access";
import { hoursForTeam } from "./calendars";
import { shiftBusinessDays } from "./business-waits-shared";
import { hq, hqOne, withTx } from "./db-core";
import { recordStepOutcome, sysMsg, type TaskOutcomeResult } from "./engine";
import { patchRefusal } from "./patch-caps";
import { hdCan, HD_FORBIDDEN } from "./roles";
import { isDay, personRefusal, sendBackTo, type ChangeResult } from "./run-changes";
import type { HdOpenStep, HdRequestSteps, HdStepPatch } from "./run-steps-shared";
import { groupSkipped, stageCounts } from "./run-steps-shared";
import { stepRefOf, type RefTicket } from "./ticket-ref";
import type { HdBusinessHours, HdStatus, HdTaskTransfer, HdPriority, HdStageDef, HdWorkflowRunState } from "./types";
import { stepPlaces } from "./workflow-steps-shared";
import { ticketRef } from "./ticket-ref";

// --- Late -------------------------------------------------------------------------------

/**
 * When a step becomes late. A step due on a day is late once that day's work
 * is over in its team's hours (the day is kept as 17:00 UTC, which for some
 * is the morning before anyone could have done it); one due at an hour, at
 * that hour. `dayZone`: result.day_zone, set when the hour is the team's own.
 */
export function lateFrom(dueAt: string, dayZone: string | null, hours: HdBusinessHours): number {
  const due = Date.parse(dueAt);
  if (dayZone || !/T17:00:00(\.000)?Z$/.test(new Date(due).toISOString())) return due;
  const day = shiftBusinessDays(new Date(due).toISOString().slice(0, 10), 0, hours, "close");
  return Math.max(due, day.at ?? due + 7 * 3_600_000);
}

/** lateFrom for many, each team's hours read once. */
export async function lateChecker(): Promise<(s: { due_at: string | null; day_zone: string | null; team_id: number | null }, now?: number) => Promise<boolean>> {
  const byTeam = new Map<number | null, HdBusinessHours>();
  return async (s, now = Date.now()) => {
    if (!s.due_at || Date.parse(s.due_at) > now) return false;
    if (!byTeam.has(s.team_id)) byTeam.set(s.team_id, await hoursForTeam(s.team_id));
    return lateFrom(s.due_at, s.day_zone, byTeam.get(s.team_id)!) < now;
  };
}

// --- The queue --------------------------------------------------------------------------

interface RunRow {
  run_id: number;
  request_id: number;
  request_number: number;
  request_ref: string;
  request_team: number | null;
  request_assignee: number | null;
  state: HdWorkflowRunState;
  stages: HdStageDef[] | null;
  steps: { key: string; kind: string; n?: number; stage?: string; title?: string; steps?: { key: string; n?: number }[] }[];
}

interface StepRow {
  id: number;
  run_id: number;
  step_key: string;
  kind: string;
  state: string;
  is_line: boolean;
  outcome: string | null;
  title: string | null;
  day_zone: string | null;
  ticket_number: number | null;
  team_id: number | null;
  team_name: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  due_at: string | null;
  items_done: number | null;
  items: number | null;
}

/**
 * Each request's progress and open steps, by the request's ticket id. Requests without a run are left out. The caller has
 * checked nothing: a request whose steps the viewer may not see at all comes back with its progress only when they work
 * it or one of its steps, and not otherwise.
 */
export async function openStepsFor(viewer: Pick<SessionUser, "id" | "role">, requestIds: number[], reach?: Awaited<ReturnType<typeof workReach>>): Promise<Map<number, HdRequestSteps>> {
  const out = new Map<number, HdRequestSteps>();
  if (!requestIds.length) return out;
  const runs = await hq<RunRow>(
    // Only what a place, a stage and a title need leaves the database: a definition can be long and a queue page holds many.
    `SELECT DISTINCT ON (r.ticket_id) r.id AS run_id, r.ticket_id AS request_id, t.number AS request_number, t.step_ref AS request_ref,
            t.team_id AS request_team, t.assignee_id AS request_assignee, r.state,
            r.current #> '{definition,stages}' AS stages,
            (SELECT coalesce(jsonb_agg(jsonb_build_object('key', s ->> 'key', 'kind', s ->> 'kind', 'n', s -> 'n', 'stage', s ->> 'stage',
                      'steps', (SELECT jsonb_agg(jsonb_build_object('key', x ->> 'key', 'n', x -> 'n') ORDER BY i) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s -> 'steps') = 'array' THEN s -> 'steps' ELSE '[]'::jsonb END) WITH ORDINALITY AS g(x, i))) ORDER BY o), '[]'::jsonb)
               FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.current #> '{definition,steps}') = 'array' THEN r.current #> '{definition,steps}' ELSE '[]'::jsonb END) WITH ORDINALITY AS d(s, o)) AS steps
       FROM hd_workflow_runs r JOIN hd_tickets t ON t.id = r.ticket_id
      WHERE r.ticket_id = ANY($1::int[]) AND t.deleted_at IS NULL
      ORDER BY r.ticket_id, r.id DESC`,
    [requestIds]
  );
  if (!runs.length) return out;
  const rows = await hq<StepRow>(
    `SELECT s.id, s.run_id, s.step_key, s.kind, s.state, s.is_line AND s.task_ticket_id IS NULL AS is_line, s.result ->> 'outcome' AS outcome, s.result ->> 'title' AS title,
            s.result ->> 'day_zone' AS day_zone, t.number AS ticket_number,
            CASE WHEN t.id IS NULL THEN s.team_id ELSE t.team_id END AS team_id, tm.name AS team_name,
            CASE WHEN t.id IS NULL THEN s.assignee_id ELSE t.assignee_id END AS assignee_id, coalesce(nullif(u.name, ''), u.username) AS assignee_name,
            CASE WHEN t.id IS NULL THEN s.due_at ELSE t.resolve_due END AS due_at, c.done AS items_done, c.n AS items
       FROM hd_workflow_steps s
       LEFT JOIN hd_tickets t ON t.id = s.task_ticket_id
       LEFT JOIN hd_teams tm ON tm.id = CASE WHEN t.id IS NULL THEN s.team_id ELSE t.team_id END
       LEFT JOIN users u ON u.id = CASE WHEN t.id IS NULL THEN s.assignee_id ELSE t.assignee_id END
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS n, count(i.done_at)::int AS done FROM hd_ticket_checklists k JOIN hd_ticket_checklist_items i ON i.checklist_id = k.id
          WHERE s.kind = 'task' AND s.state IN ('active', 'failed') AND (k.step_id = s.id OR (k.ticket_id = s.task_ticket_id AND k.step_id IS NULL))
       ) c ON true
      WHERE s.run_id = ANY($1::int[])`,
    [runs.map((r) => r.run_id)]
  );
  const works = reach ?? (await workReach(viewer));
  const late = await lateChecker();
  for (const r of runs) {
    const places = stepPlaces(r.steps);
    const mine = rows.filter((x) => x.run_id === r.run_id && places.has(x.step_key));
    const all = works({ team_id: r.request_team, assignee_id: r.request_assignee });
    const finished = new Set(mine.filter((x) => x.state === "done" || x.state === "skipped" || x.outcome === "done").map((x) => x.step_key));
    const open = mine.filter((x) => x.kind === "task" && ((x.state === "active" && !x.outcome) || (x.state === "failed" && r.state === "blocked")));
    const seen = open.filter((x) => all || works(x));
    // Someone with no step open here and no right to the request: nothing, not even how far it is.
    if (!all && !mine.some((x) => x.kind === "task" && works(x))) continue;
    const steps: HdOpenStep[] = [];
    for (const x of seen) {
      const n = places.get(x.step_key)!.n;
      steps.push({
        id: x.id,
        key: x.step_key,
        n,
        ref: stepRefOf({ number: r.request_number, step_ref: r.request_ref }, n),
        title: x.title ?? x.step_key,
        where: x.is_line ? "line" : "ticket",
        ticket_number: x.ticket_number,
        team_id: x.team_id,
        team_name: x.team_name,
        assignee_id: x.assignee_id,
        assignee_name: x.assignee_name,
        due_at: x.due_at,
        late: await late(x),
        state: x.state === "failed" ? "failed" : "active",
        checklist: x.items ? { done: x.items_done ?? 0, of: x.items } : null,
        can_finish: x.state === "active",
      });
    }
    steps.sort((a, b) => a.n - b.n);
    out.set(r.request_id, {
      request_id: r.request_id,
      request_number: r.request_number,
      run_id: r.run_id,
      state: r.state,
      done: [...places.keys()].filter((k) => finished.has(k) || groupSkipped(r.steps, k, finished)).length,
      of: places.size,
      stage: stageNow(r.stages, r.steps, finished),
      open: open.length,
      steps,
    });
  }
  return out;
}

/** A request's open steps in words, for Claude (the connector's hd_read_ticket, the desk's own Claude). */
export async function openStepsForTools(viewer: Pick<SessionUser, "id" | "role">, requestId: number) {
  const steps = (await openStepsFor(viewer, [requestId])).get(requestId)?.steps ?? [];
  return steps.map((s) => ({
    step: s.ref,
    title: s.title,
    where: s.where,
    ticket_number: s.ticket_number,
    team: s.team_name,
    assignee: s.assignee_name,
    due_at: s.due_at,
    late: s.late,
    ...(s.state === "failed" ? { cant_be_done: true } : {}),
    ...(s.checklist ? { checklist: s.checklist } : {}),
  }));
}

function stageNow(stages: readonly HdStageDef[] | null, steps: RunRow["steps"], finished: Set<string>) {
  return stageCounts(stages, steps, finished).find((g) => g.of > 0 && g.done < g.of) ?? null;
}

// --- One step, and who may change it --------------------------------------------------------

export interface StepRef {
  id: number;
  run_id: number;
  key: string;
  title: string;
  state: string;
  is_line: boolean;
  ticket_id: number | null;
  ticket_number: number | null;
  team_id: number | null;
  assignee_id: number | null;
  due_at: string | null;
  request: { id: number; number: number; step_ref: string; requester_id: number | null; team_id: number | null; assignee_id: number | null; status: HdStatus; priority: HdPriority };
  /** They work the request; else only the step. */
  works_request: boolean;
}

/** A task step this person may work; undefined otherwise (the routes answer 404 either way). */
export async function stepFor(user: SessionUser, rawId: string | number): Promise<StepRef | undefined> {
  if (!/^\d{1,9}$/.test(String(rawId))) return undefined;
  const s = await hqOne<Omit<StepRef, "request" | "works_request"> & { request: StepRef["request"] }>(
    `SELECT s.id, s.run_id, s.step_key AS key, coalesce(s.result ->> 'title', s.step_key) AS title, s.state, s.is_line AND s.task_ticket_id IS NULL AS is_line,
            t.id AS ticket_id, t.number AS ticket_number,
            CASE WHEN t.id IS NULL THEN s.team_id ELSE t.team_id END AS team_id, CASE WHEN t.id IS NULL THEN s.assignee_id ELSE t.assignee_id END AS assignee_id,
            CASE WHEN t.id IS NULL THEN s.due_at ELSE t.resolve_due END AS due_at,
            jsonb_build_object('id', q.id, 'number', q.number, 'requester_id', q.requester_id, 'team_id', q.team_id, 'assignee_id', q.assignee_id, 'status', q.status, 'priority', q.priority) AS request
       FROM hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id JOIN hd_tickets q ON q.id = r.ticket_id AND q.deleted_at IS NULL
       LEFT JOIN hd_tickets t ON t.id = s.task_ticket_id AND t.deleted_at IS NULL
      WHERE s.id = $1 AND s.kind = 'task' AND position('~' IN s.step_key) = 0`,
    [Number(rawId)]
  );
  if (!s) return undefined;
  const works_request = await canWorkTicket(user, s.request);
  if (!works_request && !(await canWorkTicket(user, { id: s.ticket_id ?? 0, requester_id: null, team_id: s.team_id, assignee_id: s.assignee_id }))) return undefined;
  return { ...s, works_request };
}

/** Done, with what the step hands over, or "can't be done" with why. */
export async function completeStep(user: SessionUser, step: StepRef, input: Record<string, unknown>, opts: { now?: Date } = {}): Promise<TaskOutcomeResult> {
  return recordStepOutcome(user, step.id, { outcome: "done", ...input }, opts);
}

/** Done again. Only someone who works the request sends it back; a step's own team may take back the tick it made while nothing else has started. */
export async function reopenStep(user: SessionUser, step: StepRef, note?: unknown, opts: { now?: Date } = {}): Promise<ChangeResult> {
  if (!step.works_request) {
    const later = await hqOne("SELECT 1 FROM hd_workflow_steps s JOIN hd_workflow_steps x ON x.run_id = s.run_id AND x.id > s.id AND x.started_at >= s.finished_at WHERE s.id = $1 LIMIT 1", [step.id]);
    if (later) return { ok: false, status: 409, error: "The request has moved on. Ask the team that looks after it to send it back to this step." };
  }
  return sendBackTo(user, step.run_id, step.key, note, opts);
}

/** May they decide who does the steps of a request: as they may give out its tickets; anyone who may take one may take a step. */
export async function mayGiveOut(user: SessionUser, requestTeamId: number | null, assigneeId: number | null | undefined): Promise<boolean> {
  if (await hdCan(user, "tickets.assign_team", { teamId: requestTeamId })) return true;
  return assigneeId === user.id && (await hdCan(user, "tickets.assign_self"));
}

export type AssignStepResult = { ok: true; changed: string[] } | { ok: false; status: 400 | 403 | 404 | 409; error: string };

/** Another person, team or day for a step that has started. */
export async function assignStep(user: SessionUser, step: StepRef, patch: HdStepPatch, opts: { now?: Date; origin?: string } = {}): Promise<AssignStepResult> {
  if (step.state !== "active") return { ok: false, status: 409, error: "That step is already finished." };
  if (patch.due !== undefined && patch.due !== null && !isDay(patch.due)) return { ok: false, status: 400, error: "Pick a day." };
  const teamId = patch.team_id ?? step.team_id;
  const moved = patch.team_id !== undefined && patch.team_id !== step.team_id;
  const who = patch.assignee_id !== undefined ? patch.assignee_id : moved ? null : step.assignee_id;
  const change = { ...(moved ? { team_id: patch.team_id } : {}), ...(who !== step.assignee_id ? { assignee_id: who } : {}) };
  // Their own role's limits on the step, or the right to give out work on the request it belongs to.
  const asTicket = { team_id: step.team_id, assignee_id: step.assignee_id, status: step.request.status, priority: step.request.priority };
  let no = await patchRefusal(user, asTicket, change);
  if (no && step.works_request) no = (await mayGiveOut(user, step.request.team_id, null)) ? null : HD_FORBIDDEN;
  if (no) return { ok: false, status: 403, error: no };
  if (moved && !(await hqOne("SELECT 1 FROM hd_teams WHERE id = $1", [patch.team_id]))) return { ok: false, status: 400, error: "That team no longer exists." };
  if (who && who !== step.assignee_id) {
    const refused = await personRefusal(who, teamId);
    if (refused) return { ok: false, status: 400, error: refused };
  }
  const changed = [...(moved ? ["team_id"] : []), ...(who !== step.assignee_id ? ["assignee_id"] : []), ...(patch.due !== undefined ? ["due_at"] : [])];
  if (!changed.length) return { ok: true, changed };
  const now = opts.now ?? new Date();
  const hours = patch.due ? await hoursForTeam(teamId) : null;
  const close = patch.due ? shiftBusinessDays(patch.due, 0, hours!, "close").at : null;
  const due = patch.due ? { at: close !== null ? new Date(close) : new Date(`${patch.due}T17:00:00Z`), zone: close !== null ? hours!.timezone : null } : { at: null, zone: null };
  const name = user.name || user.username;

  if (!step.is_line) {
    if (!step.ticket_id) return { ok: false, status: 409, error: "The step's ticket is gone." };
    if (change.team_id !== undefined || change.assignee_id !== undefined) {
      const { updateTicket } = await import("./tickets");
      const r = await updateTicket(step.ticket_id, change, { id: user.id, name, role: user.role }, { actorId: user.id, actorName: name, origin: opts.origin });
      if (!r) return { ok: false, status: 404, error: "Not found." };
      if (r.changed.includes("assignee_id")) {
        await (await import("./assignment/engine")).recordManualAssignment(step.ticket_id, { fromUserId: r.before.assignee_id, toUserId: r.ticket.assignee_id, teamId: r.ticket.team_id, actorId: user.id });
      }
    }
    if (patch.due !== undefined) {
      await hq(`UPDATE hd_tickets SET resolve_due = $2, source_ref = source_ref || '{"own_due": true}', sla_warned_at = NULL, resolve_breached_at = NULL, updated_at = now() WHERE id = $1`, [step.ticket_id, due.at]);
      await hq("UPDATE hd_workflow_steps SET due_soon_at = NULL, late_at = NULL, owner_late_at = NULL, result = (result - 'day_zone') || $2::jsonb WHERE id = $1", [step.id, JSON.stringify(due.zone ? { day_zone: due.zone } : {})]);
    }
    return { ok: true, changed };
  }

  const ok = await withTx(async (client) => {
    await client.query("SELECT 1 FROM hd_workflow_runs WHERE id = $1 FOR UPDATE", [step.run_id]);
    const row = await hqOne<{ team_id: number | null; assignee_id: number | null; result: Record<string, unknown>; ticket_id: number }>(
      `SELECT s.team_id, s.assignee_id, s.result, r.ticket_id FROM hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id
        WHERE s.id = $1 AND s.state = 'active' AND NOT (s.result ? 'outcome') FOR UPDATE OF s`,
      [step.id],
      client
    );
    if (!row) return false;
    const result: Record<string, unknown> = {};
    if (moved) {
      const names = await hq<{ id: number; name: string }>("SELECT id, name FROM hd_teams WHERE id = ANY($1::int[])", [[row.team_id, teamId].filter(Boolean)], client);
      const team = (id: number | null) => names.find((t) => t.id === id)?.name ?? null;
      const transfer: HdTaskTransfer = { from_team_id: row.team_id, from_team_name: team(row.team_id), to_team_id: teamId, to_team_name: team(teamId), at: now.toISOString(), actor_id: user.id, actor_name: name };
      Object.assign(result, { team_id: teamId, team_name: team(teamId), transfers: [...((row.result?.transfers as HdTaskTransfer[] | undefined) ?? []), transfer].slice(-50) });
      await sysMsg(client, row.ticket_id, `Step moved from ${team(row.team_id) ?? "no team"} to ${team(teamId) ?? "no team"}: ${step.title}.`);
    }
    if (who) result.gave_to = who;
    if (due.zone) result.day_zone = due.zone;
    await client.query(
      `UPDATE hd_workflow_steps SET team_id = $2, assignee_id = $3, queued_since = NULL,
              due_at = CASE WHEN $4 THEN $5::timestamptz ELSE due_at END,
              due_soon_at = CASE WHEN $4 THEN NULL ELSE due_soon_at END, late_at = CASE WHEN $4 THEN NULL ELSE late_at END, owner_late_at = CASE WHEN $4 THEN NULL ELSE owner_late_at END,
              result = (result - $6::text[]) || $7::jsonb
        WHERE id = $1`,
      [step.id, teamId, who, patch.due !== undefined, due.at, ["who_why", ...(who ? [] : ["gave_to"]), ...(patch.due !== undefined ? ["day_zone"] : [])], JSON.stringify(result)]
    );
    if (who !== row.assignee_id) {
      await (await import("./assignment/store")).insertLog({ ticket_id: row.ticket_id, step_id: step.id, method: "manual", from_user_id: row.assignee_id, to_user_id: who, team_id: teamId, actor_id: user.id, at: now }, client);
    }
    await client.query("UPDATE hd_tickets SET updated_at = now() WHERE id = $1", [row.ticket_id]);
    return true;
  });
  if (!ok) return { ok: false, status: 409, error: "That step is already finished." };
  // Another team and nobody named: that team's own way of sharing out, as when it started.
  if (moved && !who) await (await import("./assignment/step-lines")).assignStepLine(step.id, { trigger: "start", now });
  await (await import("./events")).afterStepChanged(step.id, { changed, tell: changed.includes("assignee_id") ? Boolean(who) || moved : moved }, { actorId: user.id, actorName: name, origin: opts.origin });
  return { ok: true, changed };
}

/** The audit row of a change to a step or to one request's steps. */
export async function auditStep(user: SessionUser, action: string, request: RefTicket, details: Record<string, unknown>, ip: string | null | undefined): Promise<void> {
  await audit({
    actor: actorFrom(user),
    action: `helpdesk.step.${action}`,
    targetType: "helpdesk_ticket",
    targetId: request.number,
    targetLabel: ticketRef(request),
    details,
    ip: ip ?? undefined,
  });
}
