// Helpdesk 1.19.4 (C3): the customer portal help centre's schema. Kept
// apart from lib/helpdesk/help-centre (server code) so lib/db's SCHEMA
// string can append it without importing anything. Additive and
// idempotent; nothing here points at a person (the one foreign key, 1.20.37,
// is an article's view count to its document).
//
// The help centre's settings are a workspace key (helpdesk_portal_hc), not
// a table. These two tables only feed the "Last 30 days" numbers on Desk
// settings → Customer portal → Help centre, and hold no personal data:
//
//   hd_hc_searches  one row per search someone settled on (typing extends
//                   the same row for a few seconds, so a typed word is one
//                   search, not one per key). q is the query lower-cased,
//                   with email addresses and long digit runs replaced
//                   (help-centre-shared redactQuery), at most 100
//                   characters. No contact, no account, no network address.
//                   journey is the browser tab's random id (below), or ''.
//   hd_hc_journeys  one row per browser tab that searched or opened a
//                   suggestion: a random id the page makes and keeps in
//                   sessionStorage (never a cookie, never tied to a
//                   contact or an address), whether it searched, how many
//                   articles it opened, and whether it then raised a
//                   request. "Answered without a request" counts the
//                   journeys that opened an article and raised nothing
//                   within 30 minutes.
//
//   hd_hc_article_views (1.20.37)
//                   how often each public article was opened, one row per
//                   article per day: a number and nothing else (no contact,
//                   account, address, journey or time of day). It feeds the
//                   home's Popular articles. The article page counts a view
//                   only for a browser that is not a known bot or a
//                   prefetch, at most once per network address and article
//                   in 30 minutes (in memory, never stored).
//
// All three are pruned to 90 days as they are written (help-centre pruneOld),
// so none needs a sweep, retention rule or export entry.
//
//   hd_portal_links.hc_journey
//                   the journey id of the tab that asked for a sign-in
//                   link ('' for none), handed to the browser that spends
//                   the link so a request raised there ends that journey
//                   ("answered without a request" must not count it). It
//                   lives as long as the link row (a day, portal sweep).

export const HD_HELP_CENTRE_SCHEMA = `
CREATE TABLE IF NOT EXISTS hd_hc_searches (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  journey text NOT NULL DEFAULT '',
  q text NOT NULL,
  results integer NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'home',
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hd_hc_searches_at ON hd_hc_searches (at);
CREATE INDEX IF NOT EXISTS idx_hd_hc_searches_journey ON hd_hc_searches (journey, at) WHERE journey <> '';
CREATE TABLE IF NOT EXISTS hd_hc_journeys (
  id text PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now(),
  searched boolean NOT NULL DEFAULT false,
  opened integer NOT NULL DEFAULT 0,
  submitted boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_hd_hc_journeys_started ON hd_hc_journeys (started_at);
ALTER TABLE hd_portal_links ADD COLUMN IF NOT EXISTS hc_journey text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS hd_hc_article_views (
  document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT current_date,
  views integer NOT NULL DEFAULT 0,
  PRIMARY KEY (document_id, day)
);
CREATE INDEX IF NOT EXISTS idx_hd_hc_article_views_day ON hd_hc_article_views (day);
${HD_FRONT_DOOR_SCHEMA_SQL()}`;

// 1.23.0, the Help Center's front door (design sheet, Direction C). All
// additive: new tables only, nothing an existing install's rows depend on.
//
//   hd_hc_article_feedback  "Was this helpful?" from visitors: two numbers
//                   per article per day and nothing else (no contact,
//                   account, address or journey), like the views. One
//                   network address counts an article once in 30 minutes
//                   (in memory, never stored). Pruned to 90 days with the
//                   other stats.
//   hd_portal_notices  announcements and maintenance notices on the Help
//                   Center (Desk settings → Customer portal → Notices):
//                   shown from starts_at (null: at once) until ends_at or
//                   ended_at. topics are category keys whose pages show it
//                   too. Separate from core's internal announcements (the
//                   dashboard and email).
//   hd_portal_notice_tickets  a notice linked to requests ("Part of …" on
//                   Your requests); goes with the notice or the ticket.
//   hd_portal_ai_usage  the Help Center assistant's own ledger, for its
//                   monthly cap: one row per answer or triage, its cost
//                   (reserved before the request, settled after) and, for an
//                   answer, the visitor's Yes or No. No question, no answer
//                   text, no contact, no address: vote_hash is the SHA-256
//                   of a random token only the answering browser holds. The
//                   plan's ledger (ai_usage, feature "portal") is written by
//                   chatComplete as before, on the platform's key only.
//                   Kept 13 months, like the plan's.
function HD_FRONT_DOOR_SCHEMA_SQL(): string {
  return `
CREATE TABLE IF NOT EXISTS hd_hc_article_feedback (
  document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT current_date,
  yes integer NOT NULL DEFAULT 0,
  no integer NOT NULL DEFAULT 0,
  PRIMARY KEY (document_id, day)
);
CREATE INDEX IF NOT EXISTS idx_hd_hc_article_feedback_day ON hd_hc_article_feedback (day);
CREATE TABLE IF NOT EXISTS hd_portal_notices (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL DEFAULT 'info',
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  link text NOT NULL DEFAULT '',
  starts_at timestamptz,
  ends_at timestamptz,
  ended_at timestamptz,
  topics text[] NOT NULL DEFAULT '{}',
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hd_portal_notices_live ON hd_portal_notices (ends_at) WHERE ended_at IS NULL;
CREATE TABLE IF NOT EXISTS hd_portal_notice_tickets (
  notice_id integer NOT NULL REFERENCES hd_portal_notices(id) ON DELETE CASCADE,
  ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
  PRIMARY KEY (notice_id, ticket_id)
);
CREATE INDEX IF NOT EXISTS idx_hd_portal_notice_tickets_ticket ON hd_portal_notice_tickets (ticket_id);
CREATE TABLE IF NOT EXISTS hd_portal_ai_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL DEFAULT 'answer',
  cost_usd numeric(14,6) NOT NULL DEFAULT 0,
  reserved boolean NOT NULL DEFAULT true,
  helpful boolean,
  vote_hash text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_hd_portal_ai_usage_at ON hd_portal_ai_usage (at);
`;
}
