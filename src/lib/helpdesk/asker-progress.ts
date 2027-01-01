// Helpdesk 1.41.0: how far along a request is, for the person who asked where
// the steps are not theirs to read (their emails, the customer portal): its
// workflow's stages, each with how many of its steps are done. A workflow with
// no stages answers nothing, as before. Server-only.

import "server-only";
import { hqOne } from "./db-core";
import type { HdStageProgress } from "./types";

export async function stagesOf(ticketId: number): Promise<HdStageProgress[] | null> {
  // Most requests have no workflow, and most workflows no stages: one small read says so.
  const has = await hqOne<{ n: number }>(
    `SELECT jsonb_array_length(CASE WHEN jsonb_typeof(r.current #> '{definition,stages}') = 'array' THEN r.current #> '{definition,stages}' ELSE '[]'::jsonb END) AS n
       FROM hd_workflow_runs r WHERE r.ticket_id = $1 ORDER BY r.id DESC LIMIT 1`,
    [ticketId]
  );
  if (!has?.n) return null;
  const { getWorkflowProgress } = await import("./engine");
  return (await getWorkflowProgress(ticketId, "requester"))?.stages ?? null;
}

/** The stage a running request is in. */
export async function stageOf(ticketId: number): Promise<HdStageProgress | null> {
  return (await stagesOf(ticketId))?.find((g) => g.state === "active") ?? null;
}
