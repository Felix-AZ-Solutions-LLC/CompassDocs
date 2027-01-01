// "Is there anything new on this request?" (1.29.7): a short mark that
// changes when what its reader sees changes, so an open page asks one small
// question now and then instead of loading the request again. Made only from
// what that reader is shown: an internal note, a reply held for review or a
// change of owner a customer isn't told about never moves a customer's mark.
// Server-only.

import "server-only";
import { hqOne } from "./db-core";

export async function requestVersion(ticketId: number, reader: "staff" | "customer"): Promise<string> {
  const staff = reader === "staff";
  const r = await hqOne<{ v: string }>(
    `SELECT md5(concat_ws('|', t.status, t.subject, t.merged_into, t.csat_score, t.parked_until,
              (SELECT concat(count(*), '.', max(m.id)) FROM hd_messages m
                WHERE m.ticket_id = t.id AND m.kind ${staff ? "IN ('public', 'system')" : "= 'public'"}
                  AND COALESCE(m.review_state, '') NOT IN ('pending', 'returned')),
              ${
                staff
                  ? `t.assignee_id, t.team_id, (SELECT string_agg(concat(s.id, s.state), ',' ORDER BY s.id) FROM hd_workflow_steps s WHERE s.run_id = t.workflow_run_id)`
                  : `(SELECT w.state IN ('running', 'waiting') FROM hd_workflow_runs w WHERE w.id = t.workflow_run_id),
                     -- 1.41.0: the stages' counts, which the portal shows when the workflow has stages.
                     (SELECT count(*) FROM hd_workflow_steps s JOIN hd_workflow_runs w ON w.id = s.run_id
                       WHERE w.id = t.workflow_run_id AND w.current #> '{definition,stages}' IS NOT NULL AND s.state IN ('done', 'skipped', 'declined'))`
              })) AS v
       FROM hd_tickets t WHERE t.id = $1`,
    [ticketId]
  );
  return r?.v.slice(0, 16) ?? "";
}
