// Spaces and Trash (1.29.5). Apart from the server code so lib/db's SCHEMA
// string can append it. Additive and idempotent.
//
//   documents.deleted_by   who put it in the Trash: the account while there is
//                          one, and the name as it was. '' for a document
//                          trashed before 1.29.5, or by nobody (never guessed).
//   space_pins             the documents a space's front page starts with
//                          (lib/space-front). A document that has moved to
//                          another space keeps its row and isn't shown, so
//                          moving it back brings the pin back.
//   space_contacts         "Who to ask", when somebody chose: a directory
//                          person, or an account that isn't in the directory
//   spaces.contacts_mode   'auto' (worked out: lib/space-front), 'chosen'
//                          (space_contacts), 'none' (the part is left out)
//   purged_files           stored files of documents deleted for good, until
//                          the file store has really let go of them
//                          (lib/purged-files). Written in the same transaction
//                          as the delete, so no file is forgotten when the
//                          store can't be reached.
//
// The order of pages is documents.position, there since nested pages; 0 is
// "not placed yet" (lib/doc-tree SIBLING_ORDER).

export const SPACES_SCHEMA = `
ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_by integer REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_by_name text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_documents_deleted_by ON documents(deleted_by) WHERE deleted_by IS NOT NULL;
ALTER TABLE spaces ADD COLUMN IF NOT EXISTS contacts_mode text NOT NULL DEFAULT 'auto';
CREATE TABLE IF NOT EXISTS space_pins (
  space_id integer NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  pinned_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (space_id, document_id)
);
CREATE INDEX IF NOT EXISTS idx_space_pins_document ON space_pins(document_id);
CREATE INDEX IF NOT EXISTS idx_space_pins_by ON space_pins(pinned_by) WHERE pinned_by IS NOT NULL;
CREATE TABLE IF NOT EXISTS space_contacts (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  space_id integer NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  person_id integer REFERENCES directory_people(id) ON DELETE CASCADE,
  user_id integer REFERENCES users(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  CHECK ((person_id IS NULL) <> (user_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_space_contacts_space ON space_contacts(space_id, position);
CREATE INDEX IF NOT EXISTS idx_space_contacts_person ON space_contacts(person_id) WHERE person_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_space_contacts_user ON space_contacts(user_id) WHERE user_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS purged_files (
  stored_name text PRIMARY KEY,
  purged_at timestamptz NOT NULL DEFAULT now(),
  tries integer NOT NULL DEFAULT 0,
  tried_at timestamptz,
  last_error text NOT NULL DEFAULT ''
);
`;
