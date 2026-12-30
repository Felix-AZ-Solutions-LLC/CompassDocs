// Diagnostics 1.31.0 (lib/diag): what the server keeps so a report can say
// what happened before someone asked for it. Kept apart from the server code
// so lib/db's SCHEMA string can append it without importing anything.
// Additive and idempotent.
//
//   diag_events   errors and warnings, one row per distinct one (lib/diag/journal),
//                 already without secrets and people's addresses
//   diag_jobs     when each background job last ran, and how it went
//   diag_starts   each start of the server: a server that keeps restarting shows
//   diag_reports  the last reports, as they were made (lib/diag/report)

export const DIAG_SCHEMA = `
CREATE TABLE IF NOT EXISTS diag_events (
  fingerprint text PRIMARY KEY,
  level text NOT NULL,
  source text NOT NULL DEFAULT 'server',
  tag text NOT NULL DEFAULT '',
  message text NOT NULL,
  stack text NOT NULL DEFAULT '',
  version text NOT NULL DEFAULT '',
  count integer NOT NULL DEFAULT 1,
  first_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS diag_events_last ON diag_events (last_at DESC);
CREATE TABLE IF NOT EXISTS diag_jobs (
  name text PRIMARY KEY,
  last_ok_at timestamptz,
  last_failed_at timestamptz,
  last_ms integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS diag_starts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  version text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS diag_starts_at ON diag_starts (at DESC);
CREATE TABLE IF NOT EXISTS diag_reports (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  report jsonb NOT NULL,
  sent_to text,
  sent_at timestamptz
);
`;
