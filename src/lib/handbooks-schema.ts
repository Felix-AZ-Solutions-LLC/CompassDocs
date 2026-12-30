// Handbooks (1.29.9). Apart from the server code so lib/db's SCHEMA string
// can append it, after the "Handbooks 1.18.0" block. Additive and idempotent.
//
//   handbook_notices    readers told that a handbook was published or changed
//                       (lib/handbook-notice). One row per handbook, kind and
//                       the moment it is about (published_at, or updated_at of
//                       the change), written before anything is sent: whoever
//                       writes it sends, so nobody is told twice.
//   handbook_reminders  when a person was last reminded to confirm the whole
//                       handbook (lib/handbook-people); the limits read it.
//   handbook_places     where a person stopped reading (lib/handbook-place):
//                       one place per person and handbook, read back to that
//                       person only. Never listed, exported or audited.

export const HANDBOOKS_SCHEMA = `
CREATE TABLE IF NOT EXISTS handbook_notices (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  handbook_id integer NOT NULL REFERENCES handbooks(id) ON DELETE CASCADE,
  kind text NOT NULL,
  about_at timestamptz NOT NULL,
  people integer NOT NULL DEFAULT 0,
  sent_by integer REFERENCES users(id) ON DELETE SET NULL,
  sent_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_handbook_notices_once ON handbook_notices(handbook_id, kind, about_at);
CREATE INDEX IF NOT EXISTS idx_handbook_notices_by ON handbook_notices(sent_by) WHERE sent_by IS NOT NULL;
CREATE TABLE IF NOT EXISTS handbook_reminders (
  handbook_id integer NOT NULL REFERENCES handbooks(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reminded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (handbook_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_handbook_reminders_user ON handbook_reminders(user_id);
CREATE TABLE IF NOT EXISTS handbook_places (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  handbook_id integer NOT NULL REFERENCES handbooks(id) ON DELETE CASCADE,
  document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  heading text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, handbook_id)
);
CREATE INDEX IF NOT EXISTS idx_handbook_places_handbook ON handbook_places(handbook_id);
CREATE INDEX IF NOT EXISTS idx_handbook_places_document ON handbook_places(document_id);
`;
