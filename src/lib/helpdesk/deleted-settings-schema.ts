// Deleted desk settings that can be put back (1.29.14, lib/helpdesk/deleted-settings).
// Kept apart so lib/db's SCHEMA string can append it without importing
// anything. Additive and idempotent; append after hd_tickets,
// hd_workflow_runs, hd_request_types and users.
//
//   hd_deleted_settings              a deleted macro, rule, request type,
//                                    workflow or canned response as its row
//                                    was (`data`) and what pointed at it
//                                    (`links`), for 30 days. The row itself is
//                                    gone from its own table, so nothing can
//                                    run it, offer it or count it.
//   hd_request_types_gone            the name and the questions of a deleted
//                                    request type, kept so requests made with it
//                                    still read well
//   hd_tickets.former_request_type_id, hd_workflow_runs.former_workflow_id
//                                    which one it was, to read by and to join up
//                                    again when it is put back

export const HD_DELETED_SETTINGS_SCHEMA = `
CREATE TABLE IF NOT EXISTS hd_deleted_settings (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL,
  item_id integer NOT NULL,
  title text NOT NULL DEFAULT '',
  data jsonb NOT NULL,
  links jsonb NOT NULL DEFAULT '{}'::jsonb,
  owner_id integer REFERENCES users(id) ON DELETE CASCADE,
  deleted_by integer REFERENCES users(id) ON DELETE SET NULL,
  deleted_by_name text NOT NULL DEFAULT '',
  deleted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, item_id)
);
CREATE INDEX IF NOT EXISTS idx_hd_deleted_settings_at ON hd_deleted_settings(deleted_at);
CREATE TABLE IF NOT EXISTS hd_request_types_gone (
  request_type_id integer PRIMARY KEY,
  title text NOT NULL,
  form jsonb NOT NULL DEFAULT '[]'::jsonb
);
ALTER TABLE hd_tickets ADD COLUMN IF NOT EXISTS former_request_type_id integer;
ALTER TABLE hd_workflow_runs ADD COLUMN IF NOT EXISTS former_workflow_id integer;
CREATE INDEX IF NOT EXISTS idx_hd_tickets_former_type ON hd_tickets(former_request_type_id) WHERE former_request_type_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_hd_runs_former_workflow ON hd_workflow_runs(former_workflow_id) WHERE former_workflow_id IS NOT NULL;
`;

/** A ticket's request type by name, a deleted one's included: `rt` joined on t.request_type_id. */
export const RT_TITLE_SQL = "COALESCE(rt.title, (SELECT g.title FROM hd_request_types_gone g WHERE g.request_type_id = t.former_request_type_id))";
/** And its questions, for the labels of the answers. */
export const RT_FORM_SQL = "COALESCE(rt.form, (SELECT g.form FROM hd_request_types_gone g WHERE g.request_type_id = t.former_request_type_id))";
