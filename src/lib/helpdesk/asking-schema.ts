// "Asking for help" (1.29.7). Kept apart from the server code so lib/db's
// SCHEMA string can append it without importing anything. Additive and
// idempotent. Append after hd_tickets, hd_portal_links and hd_attachments.
//
//   hd_request_sorted  a request its own requester marked as sorted, for as
//                      long as they may take it back (lib/helpdesk/sorted):
//                      who (one of user_id, contact_id), the ticket's status
//                      and clocks before it (`before`) and the workflow run
//                      it stopped (`runs`). Never sent to a browser: it holds
//                      the desk's own dates. Removed by the Undo, and by the
//                      next one marked after a day.
//   hd_portal_links    also the 6-digit code beside a sign-in link, as an
//                      HMAC keyed by the asking browser's cookie
//                      (`code_hash`), that cookie's hash (`browser_hash`:
//                      only that browser may type the code), and the wrong
//                      tries (lib/helpdesk/portal-code). '' where there is
//                      none.
//   hd_attachments.portal_contact_id
//                      the customer who uploaded a file that is not on a
//                      message yet: only they may send it.

export const HD_ASKING_SCHEMA = `
CREATE TABLE IF NOT EXISTS hd_request_sorted (
  ticket_id integer PRIMARY KEY REFERENCES hd_tickets(id) ON DELETE CASCADE,
  user_id integer REFERENCES users(id) ON DELETE CASCADE,
  contact_id integer REFERENCES hd_portal_contacts(id) ON DELETE CASCADE,
  at timestamptz NOT NULL,
  before jsonb NOT NULL,
  runs jsonb NOT NULL DEFAULT '[]'::jsonb
);
ALTER TABLE hd_portal_links ADD COLUMN IF NOT EXISTS code_hash text NOT NULL DEFAULT '';
ALTER TABLE hd_portal_links ADD COLUMN IF NOT EXISTS browser_hash text NOT NULL DEFAULT '';
ALTER TABLE hd_portal_links ADD COLUMN IF NOT EXISTS code_tries integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_hd_portal_links_browser ON hd_portal_links (browser_hash) WHERE browser_hash <> '';
ALTER TABLE hd_attachments ADD COLUMN IF NOT EXISTS portal_contact_id integer REFERENCES hd_portal_contacts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_hd_attachments_portal_contact ON hd_attachments (portal_contact_id, created_at) WHERE portal_contact_id IS NOT NULL;
`;
