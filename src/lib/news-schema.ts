// News (1.29.11). Apart from the server code so lib/db's SCHEMA string can
// append it, after the announcements, newsletters and groups tables. Additive
// and idempotent.
//
//   announcements.audience     who an announcement is for: 'all', or 'groups'
//                              with announcement_groups. Everything posted
//                              before this is 'all', as it was shown.
//   announcements.state        'scheduled' until publish_at, then 'posted'
//                              (posted_at; NULL on older rows, which were
//                              posted at created_at).
//   announcements.version      counts edits: a save names the one it started
//                              from, so two people can't write over each other.
//   announcements.post_key     what the form sends with Post: the same press
//                              twice is one announcement.
//   announcements.mail_state   '' (no email), 'due' (posted by its schedule,
//                              the list of people isn't made yet), 'sending',
//                              'done'. announcement_deliveries is one row per
//                              address, taken before it is mailed, so nobody
//                              is emailed twice (lib/announcements).
//   newsletters.readers        who may open a sent newsletter: 'all' for the
//                              ones sent before this (every signed-in person
//                              could), else what it was sent to.
//   newsletters.schedule_claimed_until  the scheduler's hold on a due one.
//   newsletter_send_jobs.paced  false: handed to the outbox at once (SMTP).

export const NEWS_SCHEMA = `
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'all';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'posted';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS publish_at timestamptz;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS posted_at timestamptz;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS edited_by_name text NOT NULL DEFAULT '';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS post_key text NOT NULL DEFAULT '';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS send_email boolean NOT NULL DEFAULT false;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS send_webhooks boolean NOT NULL DEFAULT false;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS webhooks_due boolean NOT NULL DEFAULT false;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS mail_state text NOT NULL DEFAULT '';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS mail_claimed_until timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS idx_announcements_post_key ON announcements(created_by, post_key) WHERE post_key <> '';
CREATE TABLE IF NOT EXISTS announcement_groups (
  announcement_id integer NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  group_id integer NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY (announcement_id, group_id)
);
CREATE INDEX IF NOT EXISTS idx_announcement_groups_group ON announcement_groups(group_id);
CREATE TABLE IF NOT EXISTS announcement_deliveries (
  announcement_id integer NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  email text NOT NULL,
  state text NOT NULL DEFAULT 'queued',
  error text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, email)
);
ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS readers text NOT NULL DEFAULT 'all';
ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS schedule_claimed_until timestamptz;
ALTER TABLE newsletter_send_jobs ADD COLUMN IF NOT EXISTS paced boolean NOT NULL DEFAULT true;
`;
