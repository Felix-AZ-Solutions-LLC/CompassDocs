// Helpdesk 1.41.0: changes to one request while its workflow runs. None of
// them touches the workflow itself or any other request.
//
//   plan       a step that has not started: another team, a person, a day
//              (hd_workflow_runs.plan; lib/helpdesk/engine startTask reads it)
//   skip       carry on without a step, started or not; take a skip back
//   add        one more step after another, with the next free number
//   send back  a step that is done is done again, or an approval asked again
//
// Every change runs under the run's lock inside advanceRun, so it never
// meets a step starting or finishing at the same moment, and the run moves
// on from there. The cursor only ever goes back: steps further on that are
// done stay done, and those under way stay open (engine drive).
//
// An approval is never skipped: who may decide it is the workflow's rule,
// and a request for access to a space rests on it (./space-access).
//
// Server-only. The callers check the person works the request.

import "server-only";
import type { PoolClient } from "pg";
import { hqOne } from "./db-core";
import { advanceRun, cursorOf, EngineRefusal, LIVE_STATES, sysMsg, taskDef, type Effect, type Row, type Run, type RunState } from "./engine";
import { mdInline } from "./md-inline";
import { STEP_LIMITS } from "./run-steps-shared";
import { assignable } from "./tickets";
import type { HdStepPlan, HdTaskAssign, HdTaskStepDefB, HdWorkflowDefinitionB, HdWorkflowStepB } from "./types";
import { stepPlaces } from "./workflow-steps-shared";

export type ChangeResult = { ok: true; run_state: RunState; key?: string } | { ok: false; status: 400 | 404 | 409; error: string };

interface Who {
  id: number;
  name: string;
  username: string;
}

interface Change {
  client: PoolClient;
  run: Run;
  def: HdWorkflowDefinitionB;
  index: number;
  by: string;
  effects: Effect[];
  row: (key: string) => Promise<Row | undefined>;
  /** Move the cursor back to a step (never forward) and let the run go on. */
  from: (index: number) => Promise<void>;
  say: (line: string) => Promise<void>;
}

const nameOf = (u: Who) => u.name || u.username;
const clean = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const quoted = (note: string) => (note ? ` "${mdInline(note)}"` : "");

/** The top-level position of a step, or of the group it is in. */
function indexOf(def: HdWorkflowDefinitionB, key: string): number {
  return def.steps.findIndex((s) => s.key === key || (s.kind === "parallel" && s.steps.some((t) => t.key === key)));
}

/** The step itself, also inside a group. */
function stepDef(def: HdWorkflowDefinitionB, key: string): HdWorkflowStepB | HdTaskStepDefB | undefined {
  return def.steps.find((s) => s.key === key && s.kind !== "parallel") ?? taskDef(def, key);
}

async function change(user: Who, runId: number, now: Date | undefined, apply: (x: Change) => Promise<string | void>): Promise<ChangeResult> {
  let key: string | void = undefined;
  try {
    const state = await advanceRun(runId, {
      now,
      actor: { id: user.id, name: nameOf(user), role: null },
      mutate: async (client, run, effects) => {
        if (!LIVE_STATES.includes(run.state)) throw new EngineRefusal(409, "The workflow has ended, so its steps can't change any more.");
        const cur = cursorOf(run);
        key = await apply({
          client,
          run,
          def: cur.definition,
          index: cur.index,
          by: nameOf(user),
          effects,
          row: (k) => hqOne<Row>("SELECT * FROM hd_workflow_steps WHERE run_id = $1 AND step_key = $2 FOR UPDATE", [run.id, k], client),
          from: async (index) => {
            const to = Math.min(index, cur.index);
            await client.query("UPDATE hd_workflow_runs SET state = 'running', current = (current - 'blocked') || jsonb_build_object('index', $2::int) WHERE id = $1", [run.id, to]);
            run.state = "running";
            run.current = { ...(run.current ?? {}), index: to, blocked: null };
          },
          say: (line) => sysMsg(client, run.ticket_id, line, "internal"),
        });
      },
    });
    if (state === undefined) return { ok: false, status: 404, error: "Not found." };
    return { ok: true, run_state: state, ...(typeof key === "string" ? { key } : {}) };
  } catch (e) {
    if (e instanceof EngineRefusal) return { ok: false, status: e.status, error: e.message };
    throw e;
  }
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** "2027-01-13", when it is a day that exists. */
export function isDay(v: unknown): v is string {
  return typeof v === "string" && DAY_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
}

/** Someone who can take a team's tickets can take its steps; else the sentence saying why not. */
export async function personRefusal(userId: number, teamId: number | null, client?: PoolClient): Promise<string> {
  const u = await hqOne<{ name: string }>("SELECT coalesce(nullif(name, ''), username) AS name FROM users WHERE id = $1 AND status = 'active'", [userId], client);
  if (!u) return "That person no longer has an active account.";
  return (await assignable(userId, teamId, client)) ? "" : `${u.name} isn't in the step's team, so they can't take it.`;
}

/** Decide ahead: the plan of a step that has not started, replaced by what is given (nothing left: as the workflow says). */
export function planStep(user: Who, runId: number, key: string, patch: { team_id?: number | null; assignee_id?: number | null; due?: string | null }, opts: { now?: Date } = {}): Promise<ChangeResult> {
  return change(user, runId, opts.now, async (x) => {
    const t = taskDef(x.def, key);
    if (!t) throw new EngineRefusal(404, "That step isn't in this request.");
    if (await x.row(key)) throw new EngineRefusal(409, "That step has started. Change it where it is now.");
    const was = x.run.plan?.[key] ?? {};
    const next: HdStepPlan = { ...was };
    if (patch.team_id !== undefined) {
      if (patch.team_id === null) delete next.team_id;
      else {
        if (!(await hqOne("SELECT 1 FROM hd_teams WHERE id = $1", [patch.team_id], x.client))) throw new EngineRefusal(400, "That team no longer exists.");
        next.team_id = patch.team_id;
      }
      // Another team: the person chosen before is no longer a given.
      if (next.team_id !== was.team_id && patch.assignee_id === undefined) delete next.assignee_id;
    }
    if (patch.assignee_id !== undefined) {
      if (patch.assignee_id === null) delete next.assignee_id;
      else {
        const no = await personRefusal(patch.assignee_id, next.team_id ?? (t.route ? null : t.team_id), x.client);
        if (no) throw new EngineRefusal(400, no);
        next.assignee_id = patch.assignee_id;
      }
    }
    if (patch.due !== undefined) {
      if (patch.due === null) delete next.due;
      else if (!isDay(patch.due)) throw new EngineRefusal(400, "Pick a day.");
      else next.due = patch.due;
    }
    const empty = !Object.keys(next).length;
    await x.client.query(empty ? "UPDATE hd_workflow_runs SET plan = plan - $2 WHERE id = $1" : "UPDATE hd_workflow_runs SET plan = jsonb_set(plan, ARRAY[$2], $3::jsonb) WHERE id = $1", empty ? [x.run.id, key] : [x.run.id, key, JSON.stringify(next)]);
    x.run.plan = { ...(x.run.plan ?? {}), [key]: next };
    if (empty) delete x.run.plan[key];
    await x.client.query("UPDATE hd_tickets SET updated_at = now() WHERE id = $1", [x.run.ticket_id]);
  });
}

/** Carry on without a step: one to come, or the one under way (its ticket closes; whoever had it is told). */
export function skipStepNow(user: Who, runId: number, key: string, rawNote?: unknown, opts: { now?: Date } = {}): Promise<ChangeResult> {
  const now = opts.now ?? new Date();
  return change(user, runId, now, async (x) => {
    const s = stepDef(x.def, key);
    if (!s) throw new EngineRefusal(404, "That step isn't in this request.");
    if (s.kind === "approval") throw new EngineRefusal(409, "An approval can't be skipped. Ask the approver to decide, or stop the workflow.");
    if (s.kind === "finish") throw new EngineRefusal(409, "The last step solves the request, so it can't be skipped. Stop the workflow instead.");
    const note = clean(rawNote, 500);
    const title = s.title || key;
    const result = { title, skip_reason: note || `Skipped by ${x.by}`, skipped_by: x.by, skipped_by_id: user.id };
    const row = await x.row(key);
    if (!row) {
      await x.client.query(
        `INSERT INTO hd_workflow_steps (run_id, step_key, kind, state, finished_at, result) VALUES ($1, $2, $3, 'skipped', $4, $5::jsonb)`,
        [x.run.id, key, s.kind, now, JSON.stringify({ ...result, ahead: true })]
      );
    } else if (row.state === "active" || row.state === "failed") {
      await x.client.query("UPDATE hd_workflow_steps SET state = 'skipped', finished_at = $2, result = (result - 'needs_ticket') || $3::jsonb WHERE id = $1", [row.id, now, JSON.stringify(result)]);
      if (row.is_line && !row.task_ticket_id) {
        if (row.state === "active") x.effects.push(async () => (await import("./events")).afterStepCalledOff(row.id, { actorId: user.id, actorName: x.by }));
      } else if (row.task_ticket_id) {
        const closed = await x.client.query(
          `UPDATE hd_tickets SET status = 'closed', closed_at = $2, sla_paused_at = NULL, parked_until = NULL, parked_at = NULL, park_reason = '', updated_at = now()
            WHERE id = $1 AND status NOT IN ('solved', 'closed') AND deleted_at IS NULL`,
          [row.task_ticket_id, now]
        );
        if (closed.rowCount) {
          await sysMsg(x.client, row.task_ticket_id, `Closed: ${mdInline(x.by)} skipped this step, so it isn't needed any more.`, "internal");
          const child = row.task_ticket_id;
          x.effects.push(async () => (await import("./events")).afterTaskCalledOff(child, { actorId: user.id, actorName: x.by }));
        }
      }
      // A step the run was on hold for: on it goes.
      if (row.state === "failed") await x.from(x.index);
    } else throw new EngineRefusal(409, "That step is already finished.");
    await x.say(`${mdInline(x.by)} skipped "${mdInline(title)}".${quoted(note)}`);
  });
}

/** Take back the skip of a step whose turn has not come. */
export function unskipStep(user: Who, runId: number, key: string, opts: { now?: Date } = {}): Promise<ChangeResult> {
  return change(user, runId, opts.now, async (x) => {
    const row = await x.row(key);
    if (!row || row.state !== "skipped") throw new EngineRefusal(409, "That step isn't skipped.");
    if (!row.result?.ahead || indexOf(x.def, key) < x.index) throw new EngineRefusal(409, "The request has passed that step. Send it back to the step instead.");
    await x.client.query("DELETE FROM hd_workflow_steps WHERE id = $1", [row.id]);
    await x.say(`${mdInline(x.by)} brought back "${mdInline(String(row.result?.title ?? key))}".`);
  });
}

/** One more step in this request, after another one (after the whole group when that one is in a group). */
export function addStepAfter(
  user: Who,
  runId: number,
  afterKey: string,
  input: { title?: unknown; team_id?: unknown; assignee_id?: unknown; due?: unknown; description?: unknown; where?: unknown },
  opts: { now?: Date } = {}
): Promise<ChangeResult> {
  return change(user, runId, opts.now, async (x) => {
    const at = indexOf(x.def, afterKey);
    if (at < 0) throw new EngineRefusal(404, "That step isn't in this request.");
    if (x.def.steps[at].kind === "finish") throw new EngineRefusal(409, "The last step solves the request. Add the step before it.");
    const title = clean(input.title, STEP_LIMITS.title);
    if (!title) throw new EngineRefusal(400, "Give the step a name.");
    const teamId = typeof input.team_id === "number" && Number.isInteger(input.team_id) ? input.team_id : 0;
    if (!teamId || !(await hqOne("SELECT 1 FROM hd_teams WHERE id = $1", [teamId], x.client))) throw new EngineRefusal(400, "Pick the team that does it.");
    const places = stepPlaces(x.def.steps);
    if (places.size >= STEP_LIMITS.perRun) throw new EngineRefusal(409, `A request has at most ${STEP_LIMITS.perRun} steps.`);
    let assign: HdTaskAssign | undefined;
    if (typeof input.assignee_id === "number") {
      const no = await personRefusal(input.assignee_id, teamId, x.client);
      if (no) throw new EngineRefusal(400, no);
      assign = { kind: "user", user_id: input.assignee_id };
    }
    if (input.due !== undefined && input.due !== null && !isDay(input.due)) throw new EngineRefusal(400, "Pick a day.");
    const n = Math.max(0, ...[...places.values()].map((p) => p.n)) + 1;
    const key = `added_${n}`;
    const description = typeof input.description === "string" ? input.description.trim().slice(0, STEP_LIMITS.description) : "";
    const step: HdTaskStepDefB = {
      key,
      kind: "task",
      title,
      team_id: teamId,
      where: input.where === "ticket" ? "ticket" : "line",
      n,
      ...(assign ? { assign } : {}),
      ...(description ? { description } : {}),
      ...(x.def.steps[at].stage ? { stage: x.def.steps[at].stage } : {}),
    };
    const steps = [...x.def.steps.slice(0, at + 1), step, ...x.def.steps.slice(at + 1)];
    await x.client.query("UPDATE hd_workflow_runs SET current = jsonb_set(current, '{definition,steps}', $2::jsonb) WHERE id = $1", [x.run.id, JSON.stringify(steps)]);
    x.run.current = { ...x.run.current, definition: { ...x.def, steps } };
    if (input.due) {
      await x.client.query("UPDATE hd_workflow_runs SET plan = jsonb_set(plan, ARRAY[$2], $3::jsonb) WHERE id = $1", [x.run.id, key, JSON.stringify({ due: input.due })]);
      x.run.plan = { ...(x.run.plan ?? {}), [key]: { due: input.due as string } };
    }
    // Its turn is now when the request is already past it; else the cursor stays on the step it was on.
    if (at < x.index) await x.from(at + 1);
    await x.say(`${mdInline(x.by)} added a step: "${mdInline(title)}".`);
    return key;
  });
}

/**
 * A step that is done is done again: a line opens, a ticket opens again (the
 * same one; a new one only when it is gone), an approval is asked again.
 * Steps after it that are done stay done, and those under way stay open.
 */
export function sendBackTo(user: Who, runId: number, key: string, rawNote?: unknown, opts: { now?: Date } = {}): Promise<ChangeResult> {
  const now = opts.now ?? new Date();
  return change(user, runId, now, async (x) => {
    const s = stepDef(x.def, key);
    const at = indexOf(x.def, key);
    if (!s || at < 0) throw new EngineRefusal(404, "That step isn't in this request.");
    if (s.kind !== "task" && s.kind !== "approval") throw new EngineRefusal(409, "A request goes back to a step someone does, or to an approval.");
    const row = await x.row(key);
    if (!row) throw new EngineRefusal(409, "That step hasn't started yet.");
    if (row.state === "active") throw new EngineRefusal(409, "That step is already open.");
    const note = clean(rawNote, 500);
    const title = s.title || key;
    const log = [
      ...((row.result?.attempt_log as unknown[] | undefined) ?? []),
      { ticket_id: row.task_ticket_id, note: row.result?.note ?? "", by: row.result?.solved_by ?? null, at: row.finished_at, team_id: row.result?.team_id ?? null },
    ].slice(-20);
    if (row.state === "skipped") {
      await x.client.query("DELETE FROM hd_workflow_steps WHERE id = $1", [row.id]);
    } else if (s.kind === "approval") {
      // Who decided the first time stays on record; the run finds no row under the key, so it asks again.
      const n = await hqOne<{ n: number }>("SELECT count(*)::int AS n FROM hd_workflow_steps WHERE run_id = $1 AND step_key LIKE $2", [x.run.id, `${key.replace(/[\\%_]/g, "\\$&")}~%`], x.client);
      await x.client.query("UPDATE hd_workflow_steps SET step_key = $2 WHERE id = $1", [row.id, `${key}~${(n?.n ?? 0) + 1}`]);
    } else if (row.is_line && !row.task_ticket_id) {
      await x.client.query("UPDATE hd_workflow_steps SET result = result || $2::jsonb WHERE id = $1", [row.id, JSON.stringify({ try_again: true, attempt_log: log, sent_back: note })]);
    } else {
      const open = row.task_ticket_id
        ? await x.client.query(
            `UPDATE hd_tickets SET status = CASE WHEN assignee_id IS NULL THEN 'new' ELSE 'open' END, solved_at = NULL, closed_at = NULL, updated_at = now()
              WHERE id = $1 AND deleted_at IS NULL`,
            [row.task_ticket_id]
          )
        : null;
      if (open?.rowCount) {
        const child = row.task_ticket_id!;
        await x.client.query(
          `UPDATE hd_workflow_steps SET state = 'active', finished_at = NULL, due_soon_at = NULL, late_at = NULL, owner_late_at = NULL,
                  result = (result - 'outcome' - 'note' - 'outputs' - 'handoff_note' - 'solved_by' - 'solved_by_id' - 'outcome_at') || $2::jsonb
            WHERE id = $1`,
          [row.id, JSON.stringify({ attempt_log: log, attempts: Number(row.result?.attempts ?? 1) + 1 })]
        );
        await sysMsg(x.client, child, `${mdInline(x.by)} sent the request back to this step.${quoted(note)}`, "internal");
        x.effects.push(async () => (await import("./events")).afterTaskReopened(child));
      } else {
        await x.client.query("UPDATE hd_workflow_steps SET task_ticket_id = NULL, result = result || $2::jsonb WHERE id = $1", [row.id, JSON.stringify({ needs_ticket: true, attempt_log: log })]);
      }
    }
    await x.from(at);
    await x.say(`${mdInline(x.by)} sent the request back to "${mdInline(title)}".${quoted(note)}`);
  });
}
