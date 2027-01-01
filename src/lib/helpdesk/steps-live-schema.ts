// Helpdesk 1.41.0: live updates for the steps on a request's card
// (lib/helpdesk/queue-cards). hd_tickets' own triggers (live-schema) tell the
// desk about tickets; a step that is a line has none, and a step done moves
// "3 of 16" on a card its other teams are looking at. So a step that starts,
// ends, moves or changes hands signals the request's team and owner and
// everyone with an open step of that run, on the same channel, with the same
// payload: ids only, "oldTeam,oldOwner,newTeam,newOwner". Postgres folds
// equal payloads in one transaction. Additive and idempotent. Append after
// live-schema and steps-schema.

export const HD_STEPS_LIVE_SCHEMA = `
CREATE OR REPLACE FUNCTION hd_step_live_notify() RETURNS trigger AS $fn$
DECLARE
  x record;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.is_line THEN
    PERFORM pg_notify('hd_queue_live', coalesce(OLD.team_id::text, '') || ',' || coalesce(OLD.assignee_id::text, '') || ',,');
  END IF;
  IF NEW.is_line THEN
    PERFORM pg_notify('hd_queue_live', ',,' || coalesce(NEW.team_id::text, '') || ',' || coalesce(NEW.assignee_id::text, ''));
  END IF;
  FOR x IN
    SELECT q.team_id, q.assignee_id FROM hd_workflow_runs r JOIN hd_tickets q ON q.id = r.ticket_id AND q.deleted_at IS NULL WHERE r.id = NEW.run_id
    UNION
    SELECT CASE WHEN t.id IS NULL THEN s.team_id ELSE t.team_id END, CASE WHEN t.id IS NULL THEN s.assignee_id ELSE t.assignee_id END
      FROM hd_workflow_steps s LEFT JOIN hd_tickets t ON t.id = s.task_ticket_id WHERE s.run_id = NEW.run_id AND s.kind = 'task' AND s.state = 'active'
  LOOP
    PERFORM pg_notify('hd_queue_live', ',,' || coalesce(x.team_id::text, '') || ',' || coalesce(x.assignee_id::text, ''));
  END LOOP;
  RETURN NULL;
END
$fn$ LANGUAGE plpgsql;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('hd_workflow_steps') AND tgname = 'hd_steps_live_insert') THEN
    CREATE TRIGGER hd_steps_live_insert AFTER INSERT ON hd_workflow_steps FOR EACH ROW EXECUTE FUNCTION hd_step_live_notify();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('hd_workflow_steps') AND tgname = 'hd_steps_live_update') THEN
    CREATE TRIGGER hd_steps_live_update AFTER UPDATE ON hd_workflow_steps FOR EACH ROW
      WHEN ((OLD.state, OLD.team_id, OLD.assignee_id, OLD.due_at, OLD.is_line) IS DISTINCT FROM (NEW.state, NEW.team_id, NEW.assignee_id, NEW.due_at, NEW.is_line))
      EXECUTE FUNCTION hd_step_live_notify();
  END IF;
END $$;
`;
