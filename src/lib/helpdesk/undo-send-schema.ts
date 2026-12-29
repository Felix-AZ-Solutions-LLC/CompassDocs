// Helpdesk 1.29.8: replies and solves on their way out (lib/helpdesk/undo-send).
// Kept apart from the server code so lib/db's SCHEMA string can append it
// without importing anything. Additive and idempotent. Append after
// hd_tickets, hd_messages and users.
//
//   hd_pending_sends  one row per reply, note or solve an agent may still
//                     take back. Until `due_at` nothing else is written: the
//                     message is no row in hd_messages, the ticket is as it
//                     was. `payload` is what the agent sent (cleared once it
//                     is gone or taken back). `state`:
//                       waiting  may be taken back
//                       sending  claimed by one process (claimed_at)
//                       posted   the message is in the conversation; its
//                                email and notices are being made
//                       done | undone | failed (`error` says why)

export const HD_UNDO_SEND_SCHEMA = `
CREATE TABLE IF NOT EXISTS hd_pending_sends (
  id serial PRIMARY KEY,
  ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('public', 'internal', 'solve')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_message_id integer NOT NULL DEFAULT 0,
  ticket_status text NOT NULL DEFAULT '',
  origin text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'sending', 'posted', 'done', 'undone', 'failed')),
  error text NOT NULL DEFAULT '',
  message_id integer REFERENCES hd_messages(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL,
  claimed_at timestamptz,
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS hd_pending_sends_open ON hd_pending_sends (due_at) WHERE state IN ('waiting', 'sending', 'posted');
CREATE INDEX IF NOT EXISTS hd_pending_sends_ticket ON hd_pending_sends (ticket_id);
`;
