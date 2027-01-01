// Did the rule run? (1.40.0, lib/helpdesk/automations recordRun). Kept apart so
// lib/db's SCHEMA string can append it without importing anything. Additive and
// idempotent; append after hd_automations and hd_tickets.
//
//   hd_automation_runs   a rule did something on a ticket (acted = 1), or it
//                        matched and couldn't (`reason`, in the words the
//                        ticket's own line uses). Forgotten after 30 days
//                        (lib/periodic), and with its rule or its ticket.

export const HD_AUTOMATION_RUNS_SCHEMA = `
CREATE TABLE IF NOT EXISTS hd_automation_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  automation_id integer NOT NULL REFERENCES hd_automations(id) ON DELETE CASCADE,
  ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
  acted integer NOT NULL DEFAULT 1,
  reason text NOT NULL DEFAULT '',
  ran_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hd_automation_runs_rule ON hd_automation_runs(automation_id, ran_at DESC);
CREATE INDEX IF NOT EXISTS idx_hd_automation_runs_ticket ON hd_automation_runs(ticket_id);
CREATE INDEX IF NOT EXISTS idx_hd_automation_runs_at ON hd_automation_runs(ran_at);
`;
