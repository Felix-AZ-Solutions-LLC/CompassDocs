// Helpdesk 1.41.0: where line steps are in their requests ("Step 4 of 16",
// "1003-4"), read in one batch by their ids. Server-only.

import "server-only";
import { hq } from "./db-core";
import { stepRefOf } from "./ticket-ref";
import { stepPlaces } from "./workflow-steps-shared";

export interface LinePlace {
  n: number;
  of: number;
  /** The request's number. */
  parent: number;
  ref: string;
  /** The request's own, for who may work it. */
  team_id: number | null;
  assignee_id: number | null;
}

export async function linePlaces(stepIds: number[]): Promise<Map<number, LinePlace>> {
  const out = new Map<number, LinePlace>();
  if (!stepIds.length) return out;
  const rows = await hq<{ run_id: number; number: number; step_ref: string; team_id: number | null; assignee_id: number | null; keys: { id: number; key: string }[]; steps: Parameters<typeof stepPlaces>[0] }>(
    `SELECT r.id AS run_id, q.number, q.step_ref, q.team_id, q.assignee_id, r.current #> '{definition,steps}' AS steps, x.keys
       FROM (SELECT run_id, jsonb_agg(jsonb_build_object('id', id, 'key', step_key)) AS keys FROM hd_workflow_steps WHERE id = ANY($1::int[]) GROUP BY run_id) x
       JOIN hd_workflow_runs r ON r.id = x.run_id JOIN hd_tickets q ON q.id = r.ticket_id`,
    [stepIds]
  );
  for (const r of rows) {
    const places = stepPlaces(r.steps);
    for (const k of r.keys) {
      const p = places.get(k.key);
      if (p) out.set(k.id, { ...p, parent: r.number, ref: stepRefOf(r, p.n), team_id: r.team_id, assignee_id: r.assignee_id });
    }
  }
  return out;
}
