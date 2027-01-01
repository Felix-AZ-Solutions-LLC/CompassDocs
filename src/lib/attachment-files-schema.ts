// Replaced attachments (1.29.3, lib/attachment-files). Apart from the server
// code so lib/db's SCHEMA string can append it. Additive and idempotent.
//
//   attachment_versions   the file an attachment had before it was replaced
//     version_id    the version of the document that says so (doc_versions).
//                   Its id orders everything: a text saved before it was read
//                   with this file (GET /api/attachments/[id]?at=<version>).
//                   No foreign key: the row outlives a tidied-up version.
//     origin        what the attachment said about where this file came from
//                   (added_via and its text), so Undo restores that too
//   attachments.on_page   whether an attached PDF is shown on the page itself
//                   (1.36.0, lib/attached-pdf): the editor's choice, null where
//                   nobody chose

export const ATTACHMENT_FILES_SCHEMA = `
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS on_page boolean;
CREATE TABLE IF NOT EXISTS attachment_versions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  attachment_id integer NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
  version_id integer NOT NULL,
  filename text NOT NULL,
  stored_name text NOT NULL UNIQUE,
  mime_type text NOT NULL,
  size integer NOT NULL DEFAULT 0,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  origin jsonb NOT NULL DEFAULT '{}'::jsonb,
  replaced_at timestamptz NOT NULL DEFAULT now(),
  replaced_by integer REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_attachment_versions_att ON attachment_versions(attachment_id, version_id);
CREATE INDEX IF NOT EXISTS idx_attachment_versions_created_by ON attachment_versions(created_by) WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_attachment_versions_replaced_by ON attachment_versions(replaced_by) WHERE replaced_by IS NOT NULL;
`;
