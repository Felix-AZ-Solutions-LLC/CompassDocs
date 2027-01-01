// Helpdesk 1.41.0: tables for the steps of a request. Additive: an older
// image on the same database ignores every column here.
//
//   hd_tickets.step_ref   "1003-4": the request's number and the step's place
//                         in its run (lib/helpdesk/ticket-ref). '' = not a
//                         step's ticket, or a step whose run or request is
//                         gone. Written when the ticket is made; the update
//                         below gives one to every step made before 1.41.0.
//                         Runs twice, so a step of a step finds its parent's.
//   hd_workflow_steps     a step that is a line in the request (is_line) has
//     is_line             no ticket: its team, owner and due date are its own.
//     team_id, assignee_id, due_at   A step with a ticket keeps them on the
//                         ticket, and these stay empty.
//     queued_since        nobody in the team could take the line; the sweep
//                         tries again (lib/helpdesk/assignment/step-lines).
//     due_soon_at, late_at, owner_late_at   when the working-day-before
//                         notice, the late notice and the request's owner's
//                         one were claimed (lib/helpdesk/step-chase). Steps
//                         already late when the columns came were told about
//                         by the version before, so they start as claimed.
//   hd_workflow_runs.plan changes to this run only, by step key:
//                         { team_id?, assignee_id?, due?: "YYYY-MM-DD" } for a
//                         step that has not started (HdStepPlan).
//   hd_ticket_checklists.step_id   a line's own checklist: it sits on the
//                         request but belongs to the step.
//   hd_assignment_log.step_id      who a line was given to (ticket_id: its
//                         request).
//
// A line's row also says result.needs_ticket. That is for an older image
// after a roll back: it reads that as "start this step again" and gives it a
// ticket, rather than taking a step with no ticket for one that is done.

const BACKFILL = `
UPDATE hd_tickets t
   SET step_ref = x.parent_ref || '-' || x.n
  FROM (
    SELECT c.id, coalesce(nullif(p.step_ref, ''), p.number::text) AS parent_ref, k.n
      FROM hd_tickets c
      JOIN hd_tickets p ON p.id = c.parent_ticket_id AND (p.source <> 'workflow' OR p.step_ref <> '')
      JOIN hd_workflow_runs r ON r.id = CASE WHEN (c.source_ref ->> 'run_id') ~ '^[0-9]{1,9}$' THEN (c.source_ref ->> 'run_id')::int END
      CROSS JOIN LATERAL (
        SELECT f.key, row_number() OVER (ORDER BY f.o, f.i) AS n
          FROM (
            SELECT d.o, coalesce(g.i, 0) AS i, coalesce(g.s ->> 'key', d.s ->> 'key') AS key
              FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.current #> '{definition,steps}') = 'array' THEN r.current #> '{definition,steps}' ELSE '[]'::jsonb END) WITH ORDINALITY AS d(s, o)
              LEFT JOIN LATERAL jsonb_array_elements(CASE WHEN d.s ->> 'kind' = 'parallel' AND jsonb_typeof(d.s -> 'steps') = 'array' THEN d.s -> 'steps' ELSE '[]'::jsonb END) WITH ORDINALITY AS g(s, i) ON true
             WHERE d.s ->> 'kind' IS DISTINCT FROM 'parallel' OR g.s IS NOT NULL
          ) f
      ) k
     WHERE c.source = 'workflow' AND c.step_ref = '' AND k.key = c.source_ref ->> 'step_key'
  ) x
 WHERE t.id = x.id;`;

export const HD_STEPS_SCHEMA = `
ALTER TABLE hd_tickets ADD COLUMN IF NOT EXISTS step_ref text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_hd_tickets_step_ref ON hd_tickets (step_ref text_pattern_ops) WHERE step_ref <> '';
CREATE INDEX IF NOT EXISTS idx_hd_tickets_step_unnumbered ON hd_tickets (id) WHERE source = 'workflow' AND step_ref = '';
${BACKFILL}
${BACKFILL}
ALTER TABLE hd_workflow_steps ADD COLUMN IF NOT EXISTS is_line boolean NOT NULL DEFAULT false;
ALTER TABLE hd_workflow_steps ADD COLUMN IF NOT EXISTS team_id integer REFERENCES hd_teams(id) ON DELETE SET NULL;
ALTER TABLE hd_workflow_steps ADD COLUMN IF NOT EXISTS assignee_id integer REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE hd_workflow_steps ADD COLUMN IF NOT EXISTS due_at timestamptz;
ALTER TABLE hd_workflow_steps ADD COLUMN IF NOT EXISTS queued_since timestamptz;
ALTER TABLE hd_workflow_steps ADD COLUMN IF NOT EXISTS due_soon_at timestamptz;
ALTER TABLE hd_workflow_steps ADD COLUMN IF NOT EXISTS owner_late_at timestamptz;
DO $steps$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'hd_workflow_steps' AND column_name = 'late_at') THEN
    ALTER TABLE hd_workflow_steps ADD COLUMN late_at timestamptz;
    UPDATE hd_workflow_steps s SET due_soon_at = now(), late_at = now(), owner_late_at = now()
      FROM hd_tickets t WHERE t.id = s.task_ticket_id AND s.state = 'active' AND t.resolve_due <= now();
  END IF;
END $steps$;
CREATE INDEX IF NOT EXISTS idx_hd_steps_line_team ON hd_workflow_steps (team_id) WHERE is_line;
CREATE INDEX IF NOT EXISTS idx_hd_steps_line_open ON hd_workflow_steps (assignee_id) WHERE is_line AND state = 'active';
CREATE INDEX IF NOT EXISTS idx_hd_steps_active_task ON hd_workflow_steps (id) WHERE kind = 'task' AND state = 'active';
ALTER TABLE hd_workflow_runs ADD COLUMN IF NOT EXISTS plan jsonb NOT NULL DEFAULT '{}';
ALTER TABLE hd_ticket_checklists ADD COLUMN IF NOT EXISTS step_id integer REFERENCES hd_workflow_steps(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_hd_ticket_checklists_step ON hd_ticket_checklists (step_id) WHERE step_id IS NOT NULL;
ALTER TABLE hd_assignment_log ADD COLUMN IF NOT EXISTS step_id integer REFERENCES hd_workflow_steps(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_hd_assignment_log_step ON hd_assignment_log (step_id, id) WHERE step_id IS NOT NULL;
`;
