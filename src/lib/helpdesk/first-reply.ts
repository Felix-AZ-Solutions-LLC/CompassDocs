// When a ticket was first answered (hd_tickets.first_replied_at).
//
// From 1.30.0 to 1.39.0 an ordinary reply stored the time its ticket was
// opened: GREATEST(created_at, NULL) is created_at in Postgres, so the
// "otherwise now" beside it was never reached. Reply times in reports read
// as zero, and every late first reply counted as on time. 1.39.1 stores the
// right time again (FIRST_REPLY_SQL) and puts the stored ones right from the
// conversation itself (repairFirstReplies).
//
// Pure SQL and no imports of its own, so lib/db can run the repair at boot.

/**
 * A message by the requester's side: Get help, the portal, their connector,
 * and email from anyone who isn't an agent (or from the requester, agent or
 * not). An imported conversation can hold an agent who never had an account
 * here ("Former agent …"), so there only the requester's own address counts.
 * `m`: the message's alias; the ticket is `t`.
 */
export const requesterSide = (m: string) => `COALESCE(${m}.via IN ('portal', 'customer_portal', 'mcp')
  OR (${m}.via = 'email' AND (${m}.author_id = t.requester_id OR (${m}.author_id IS NULL AND (${m}.import_ref IS NULL OR lower(${m}.author_email) = lower(t.requester_email))) OR (
    ${m}.author_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM hd_team_members gm WHERE gm.user_id = ${m}.author_id)
    AND NOT EXISTS (SELECT 1 FROM hd_agent_roles ga WHERE ga.user_id = ${m}.author_id)))), FALSE)`;

/** The first answer's time. `contactAt`, a parameter: when a logged contact happened (never before the ticket was opened), or null for a reply sent now. */
export const FIRST_REPLY_SQL = (contactAt: string) => `CASE WHEN ${contactAt}::timestamptz IS NULL THEN now() ELSE GREATEST(created_at, ${contactAt}::timestamptz) END`;

/**
 * The tickets stamped as answered the instant they were opened get the time
 * of their first real answer: the first public message after the opening one
 * that isn't the requester's (a reply held for review or returned isn't one;
 * an automation's macro is, as it was when it was sent), or the first logged
 * contact, whichever was written first. A merged ticket's messages are in the
 * ticket it was merged into. A contact from before the ticket was opened
 * keeps the opening time, which is right; so does a ticket with no answer
 * left to read.
 *
 * Runs at every boot rather than once: while a rolling upgrade is under way
 * the old version still stamps the wrong time. It finds nothing after that.
 */
export const REPAIR_FIRST_REPLY_SQL = `
WITH c AS MATERIALIZED (
  SELECT id, number, merged_into, created_at, requester_id, requester_email FROM hd_tickets WHERE first_replied_at = created_at
), said AS (
  SELECT t.id AS tid, m.id, m.created_at, m.contact, m.contact_at FROM c t JOIN hd_messages m ON m.ticket_id = t.id AND m.merged_from IS NULL
   WHERE t.merged_into IS NULL AND (m.contact IS NOT NULL OR (m.kind = 'public' AND m.created_at > t.created_at
     AND COALESCE(m.review_state, '') NOT IN ('pending', 'returned') AND NOT ${requesterSide("m")}))
  UNION ALL
  SELECT t.id, m.id, m.created_at, m.contact, m.contact_at FROM c t JOIN hd_messages m ON m.merged_from = t.number
   WHERE t.merged_into IS NOT NULL AND (m.contact IS NOT NULL OR (m.kind = 'public' AND m.created_at > t.created_at
     AND COALESCE(m.review_state, '') NOT IN ('pending', 'returned') AND NOT ${requesterSide("m")}))
), first AS (
  SELECT DISTINCT ON (tid) tid, CASE WHEN contact IS NULL THEN created_at ELSE contact_at END AS at FROM said ORDER BY tid, created_at, id
)
UPDATE hd_tickets k SET first_replied_at = first.at FROM first WHERE k.id = first.tid AND k.first_replied_at = k.created_at AND first.at > k.created_at`;

/** Put right what 1.30.0 to 1.39.0 stored. A failure only logs: the app must start. */
export async function repairFirstReplies(db: { query: (sql: string) => Promise<{ rowCount: number | null }> }): Promise<number> {
  try {
    const n = (await db.query(REPAIR_FIRST_REPLY_SQL)).rowCount ?? 0;
    if (n) console.log(`[helpdesk] first reply time corrected on ${n} ${n === 1 ? "ticket" : "tickets"} (1.39.1)`);
    return n;
  } catch (e) {
    console.error("[helpdesk] correcting first reply times:", e);
    return 0;
  }
}
