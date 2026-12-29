// Finding people (1.29.12). Apart from the server code so lib/db's SCHEMA
// string can append it. Additive and idempotent.
//
//   user_favorite_people   the people somebody starred (lib/favorites): theirs
//                          alone, with a name of their own for one if they
//                          gave it ("Payroll"). Beside user_favorites, whose
//                          rows are a space or a document by constraint. Only a
//                          pointer: a person hidden since is left out when it
//                          is read, and comes back with the person.
//   directory_corrections  "this number is wrong" (lib/directory-corrections):
//                          what a profile said, what it should say, and what
//                          came of it. field is the registry's key or a contact
//                          column; '' is "something else", which has only a
//                          note. Never applied by itself.

export const DIRECTORY_FINDING_SCHEMA = `
CREATE TABLE IF NOT EXISTS user_favorite_people (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  person_id integer NOT NULL REFERENCES directory_people(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, person_id)
);
CREATE INDEX IF NOT EXISTS idx_user_favorite_people_person ON user_favorite_people(person_id);
CREATE TABLE IF NOT EXISTS directory_corrections (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  person_id integer NOT NULL REFERENCES directory_people(id) ON DELETE CASCADE,
  field text NOT NULL DEFAULT '',
  was text NOT NULL DEFAULT '',
  suggested text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'done', 'declined')),
  answer text NOT NULL DEFAULT '',
  answered_by integer REFERENCES users(id) ON DELETE SET NULL,
  answered_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_directory_corrections_person ON directory_corrections(person_id);
CREATE INDEX IF NOT EXISTS idx_directory_corrections_open ON directory_corrections(created_at) WHERE status = 'open';
CREATE UNIQUE INDEX IF NOT EXISTS idx_directory_corrections_once
  ON directory_corrections(person_id, field, created_by) WHERE status = 'open' AND field <> '' AND created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_directory_corrections_by ON directory_corrections(created_by) WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_directory_corrections_answered_by ON directory_corrections(answered_by) WHERE answered_by IS NOT NULL;
`;
