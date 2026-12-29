// The front page of Settings (1.29.14, lib/settings-home). Apart from the
// server code so lib/db's SCHEMA string can append it. Additive, idempotent.
//
//   settings_page_visits   how much a person uses a settings page: a score
//                          that halves every 30 days, not a history
//   settings_hidden_notes  what a person asked "Needs attention" not to show
//                          them again (only things a workspace can do without)

export const SETTINGS_HOME_SCHEMA = `
CREATE TABLE IF NOT EXISTS settings_page_visits (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  href text NOT NULL,
  score real NOT NULL DEFAULT 1,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, href)
);
CREATE TABLE IF NOT EXISTS settings_hidden_notes (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item)
);
`;
