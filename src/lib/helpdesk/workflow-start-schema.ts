// Helpdesk 1.20.21: Start a workflow from the desk (lib/helpdesk/workflow-start).
// Kept apart from the server code so lib/db's SCHEMA string can append it
// without importing anything. Additive and idempotent. Append after hd_tickets
// and users.
//
//   hd_workflow_start_ids   a start's idempotency key (client_start_id), one
//                           row per agent, ticket and key: the dialog makes one
//                           key when it opens and sends it with every try, so a
//                           double-click, a retry after a dropped answer or a
//                           second tab replaying the request starts nothing
//                           twice. Written inside the start's own transaction,
//                           under the ticket's row lock (the 1.20.18
//                           hd_message_send_ids pattern, without a separate
//                           claim: the lock already serialises two tries), so
//                           the key exists exactly when the start does.
//                           `request_ticket_id` is the ticket the run lives on
//                           (the same ticket, or the new request) and `mode`
//                           which of the two it was; a repeat answers with
//                           them. Kept a day (sweepStartIds, the
//                           hd_workflow_start_ids sweep). No form answers here.

export const HD_WORKFLOW_START_SCHEMA = `
CREATE TABLE IF NOT EXISTS hd_workflow_start_ids (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
  client_start_id text NOT NULL,
  request_ticket_id integer REFERENCES hd_tickets(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('this', 'new')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ticket_id, client_start_id)
);
CREATE INDEX IF NOT EXISTS hd_workflow_start_ids_created ON hd_workflow_start_ids (created_at);
`;

// Helpdesk 1.41.0: who can start workflows from the desk
// (lib/helpdesk/workflow-starters), and starting one with no ticket first.
// Additive: an older image ignores it. After hd_workflows,
// hd_workflow_runs, groups and users.
//
//   hd_workflow_start_groups   the groups that may start workflows:
//                              workflow_id NULL is the desk's list, else the
//                              workflow's own. A deleted group leaves it.
//   hd_workflows.start_by      desk (the desk's list) | groups (its own) |
//                              admins (desk Admins only)
//   hd_workflow_runs.started_by  the agent who started the run from the desk;
//                              NULL for one a request started. They may read
//                              the request (lib/helpdesk/task-context).
//   hd_workflow_desk_starts    the idempotency key of a start with no ticket,
//                              written first in its transaction: a second try
//                              waits for the first and reads its request.
//                              Kept a day, as hd_workflow_start_ids.
export const HD_WORKFLOW_STARTERS_SCHEMA = `
CREATE TABLE IF NOT EXISTS hd_workflow_start_groups (
  workflow_id integer REFERENCES hd_workflows(id) ON DELETE CASCADE,
  group_id integer NOT NULL REFERENCES groups(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS hd_workflow_start_groups_one ON hd_workflow_start_groups (group_id, coalesce(workflow_id, 0));
ALTER TABLE hd_workflows ADD COLUMN IF NOT EXISTS start_by text NOT NULL DEFAULT 'desk' CHECK (start_by IN ('desk', 'groups', 'admins'));
ALTER TABLE hd_workflow_runs ADD COLUMN IF NOT EXISTS started_by integer REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_hd_runs_started_by ON hd_workflow_runs (started_by, id DESC) WHERE started_by IS NOT NULL;
CREATE TABLE IF NOT EXISTS hd_workflow_desk_starts (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_start_id text NOT NULL,
  ticket_id integer REFERENCES hd_tickets(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, client_start_id)
);
CREATE INDEX IF NOT EXISTS hd_workflow_desk_starts_created ON hd_workflow_desk_starts (created_at);
`;
