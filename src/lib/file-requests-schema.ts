// File requests (1.29.1, lib/file-requests): a file the Claude connector is
// owed. Kept apart from the server code so lib/db's SCHEMA string can append
// it without importing anything. Additive and idempotent. Append after
// hd_tickets, hd_attachments and hd_reply_drafts.
//
//   file_requests   one file, for one target, from one person
//     kind          'ask'      the person's open CompassDocs tab asks for it
//                              (no token: their session is the credential)
//                   'command'  the assistant uploads it itself with curl
//                   'link'     the /upload/<token> page (request_upload)
//     token_hash    SHA-256 of the token; the token itself is never stored
//     document_id / ticket_id   exactly one: where the file goes
//     ticket_as     'note' | 'draft' | 'request' (the person's own request)
//     accept        'image' (the picture link, as before 1.29.1) or 'any'
//     body_mode, position, alt   what to put in the document's text
//     used_at       claimed (in one UPDATE, so once); result is set when the
//                   file is in place, and a claim whose file was refused is
//                   given back with the reason in last_error
//     closed_at     the person pressed Dismiss
//
// It replaces image_upload_tickets (1.1), whose tokens were stored as they
// were: its rows move here with the token hashed, so a link handed out just
// before the update still works, and the old table goes.
//
//   attachments.added_via        'claude' when the connector added the file
//   attachments.placed_markdown  the exact text it put in the page, for Undo
//   attachments.placed_request_id  the change request that text waits in, when
//                                an approver decides first
//   hd_attachments.draft_id      a file waiting on a reply draft from Claude

export const FILE_REQUESTS_SCHEMA = `
CREATE TABLE IF NOT EXISTS file_requests (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL,
  token_hash text UNIQUE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id integer REFERENCES documents(id) ON DELETE CASCADE,
  ticket_id integer REFERENCES hd_tickets(id) ON DELETE CASCADE,
  ticket_as text NOT NULL DEFAULT '',
  accept text NOT NULL DEFAULT 'any',
  filename text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  body_mode text NOT NULL DEFAULT 'none',
  position text NOT NULL DEFAULT 'append',
  alt text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  closed_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  result jsonb,
  CHECK ((document_id IS NULL) <> (ticket_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_file_requests_waiting ON file_requests(user_id) WHERE kind = 'ask' AND used_at IS NULL AND closed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_file_requests_expires ON file_requests(expires_at);
DO $$ BEGIN
  IF to_regclass('image_upload_tickets') IS NOT NULL THEN
    INSERT INTO file_requests (kind, token_hash, user_id, document_id, accept, body_mode, position, alt, created_at, expires_at, used_at)
    SELECT 'link', encode(sha256(convert_to(token, 'UTF8')), 'hex'), created_by, document_id, 'image',
           CASE insert_mode WHEN 'none' THEN 'none' ELSE 'show' END,
           CASE insert_mode WHEN 'top' THEN 'top' ELSE 'append' END,
           alt, created_at, expires_at, used_at
      FROM image_upload_tickets
    ON CONFLICT (token_hash) DO NOTHING;
    DROP TABLE image_upload_tickets;
  END IF;
END $$;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS added_via text NOT NULL DEFAULT '';
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS placed_markdown text NOT NULL DEFAULT '';
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS placed_request_id integer;
ALTER TABLE hd_attachments ADD COLUMN IF NOT EXISTS draft_id integer REFERENCES hd_reply_drafts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_hd_attachments_draft ON hd_attachments(draft_id) WHERE draft_id IS NOT NULL;
`;
