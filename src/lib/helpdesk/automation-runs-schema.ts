// Did the rule run? (1.40.0, lib/helpdesk/automations recordRun). Kept apart so
// lib/db's SCHEMA string can append it without importing anything. Additive and
// idempotent; append after hd_automations, hd_assignment_rules and hd_tickets.
//
//   hd_automation_runs   a rule did something on a ticket (acted = 1), or it
//                        matched and couldn't (`reason`, in the words the
//                        ticket's own line uses). Forgotten after 30 days
//                        (lib/periodic), and with its rule or its ticket.
//
// 1.44.0 (Desk settings → Rules):
//   why                       on both: { when, if: [the conditions that held],
//                             then: [what the rule does] } in the words of the
//                             day it ran; null for runs from before
//   hd_assignment_rule_runs   the same for the assignment rules, which are
//                             rows of their own table
//   hd_automation_quiet       a rule about quiet tickets and a ticket: the
//                             quiet spell it last looked at (`since`, when
//                             the last person wrote) and whether it ran for
//                             it (done = 1). One row each; a new message
//                             starts a new spell
//   hd_automations.quiet_from when such a rule was last switched on: tickets
//                             quiet before that are left alone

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
ALTER TABLE hd_automation_runs ADD COLUMN IF NOT EXISTS why jsonb;
CREATE TABLE IF NOT EXISTS hd_assignment_rule_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rule_id integer NOT NULL REFERENCES hd_assignment_rules(id) ON DELETE CASCADE,
  ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
  acted integer NOT NULL DEFAULT 1,
  reason text NOT NULL DEFAULT '',
  why jsonb,
  ran_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hd_assignment_rule_runs_rule ON hd_assignment_rule_runs(rule_id, ran_at DESC);
CREATE INDEX IF NOT EXISTS idx_hd_assignment_rule_runs_ticket ON hd_assignment_rule_runs(ticket_id);
CREATE INDEX IF NOT EXISTS idx_hd_assignment_rule_runs_at ON hd_assignment_rule_runs(ran_at);
CREATE TABLE IF NOT EXISTS hd_automation_quiet (
  automation_id integer NOT NULL REFERENCES hd_automations(id) ON DELETE CASCADE,
  ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
  since timestamptz NOT NULL,
  done integer NOT NULL DEFAULT 0,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (automation_id, ticket_id)
);
CREATE INDEX IF NOT EXISTS idx_hd_automation_quiet_ticket ON hd_automation_quiet(ticket_id);
ALTER TABLE hd_automations ADD COLUMN IF NOT EXISTS quiet_from timestamptz;
`;
