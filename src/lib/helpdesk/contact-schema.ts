// Helpdesk 1.30.0: an agent reached the requester outside the ticket
// (lib/helpdesk/contact-log). Kept apart from the server code so lib/db's
// SCHEMA string can append it without importing anything. Additive and
// idempotent. Append after hd_messages.
//
// It is an internal note with what it records on it:
//   contact            how: call, voicemail, visit, chat or email
//   contact_at         when it happened: what the requester wrote up to then
//                      is answered (lib/helpdesk/queue-groups)
//   contact_until      a voicemail only: when the ticket comes back if nobody
//                      answered it; emptied once something else did
//   contact_lapsed_at  it came back: the voicemail answers nothing any more

export const HD_CONTACT_SCHEMA = `
ALTER TABLE hd_messages ADD COLUMN IF NOT EXISTS contact text;
ALTER TABLE hd_messages ADD COLUMN IF NOT EXISTS contact_at timestamptz;
ALTER TABLE hd_messages ADD COLUMN IF NOT EXISTS contact_until timestamptz;
ALTER TABLE hd_messages ADD COLUMN IF NOT EXISTS contact_lapsed_at timestamptz;
CREATE INDEX IF NOT EXISTS hd_messages_contact_due ON hd_messages (contact_until) WHERE contact_until IS NOT NULL AND contact_lapsed_at IS NULL;
`;
