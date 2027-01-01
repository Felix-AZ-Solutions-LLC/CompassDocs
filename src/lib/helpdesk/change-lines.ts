// Helpdesk 1.20.28: field-change lines written before 1.20.28 get their
// marker, once, at the upgrade (lib/db initialize, guarded by a settings
// flag). Since 1.20.28 updateTicket marks each change line it writes with
// hd_messages.event 'change' (lib/helpdesk/conversation-shared), which the
// desk draws as an activity line; older lines had no marker and drew as big
// internal-note cards. This is the one place a line's text is matched: an
// internal, via 'system', unmarked line whose body is exactly the author's
// escaped name, a space and one of updateTicket's own sentences, on one line.
// A note someone wrote, an automation's "add an internal note" text and every
// other feature's line keep their card. The language and event lines (their
// own writers mark theirs since 1.20.28 too) are change lines as well. It
// runs after boot, outside the boot lock, in batches; done once it finishes.

import { mdInline } from "./md-inline";
import { AUTO_CHECKLIST_RE, CHECKLIST_LINE_RE, HD_ASSIGNMENT_AUTHOR, HD_CHANGE_EVENT } from "./conversation-shared";

/** updateTicket's sentences (and the custom-field, event-setup and solve-details lines it carries), after the name. */
const VERBS = [
  /^renamed the ticket from "/,
  /^moved the ticket to /,
  /^took the ticket out of its team(?: via |$)/,
  /^took the ticket(?: via |$)/,
  /^assigned the ticket to /,
  /^unassigned the ticket(?: via |$)/,
  /^set the (?:sub-)?category to /,
  /^cleared the (?:sub-)?category(?: via |$)/,
  /^changed the priority from \S+ to \S+/,
  /^marked the event setup (?:as not )?complete(?: via |$)/,
  // 1.20.28 review: the other writers of change lines (lib/helpdesk/skills/store, lib/helpdesk/desk-calendar).
  /^changed the language from /,
  /^(?:added an event|changed the event): /,
  /^removed the event \(/,
  /^filled in the solve details: /,
  // A custom field: "set Asset tag to LT-0042", "cleared Asset tag".
  /^set .+ to /,
  /^cleared \S/,
];

/** Is this unmarked internal line one updateTicket wrote? Pure. */
export function looksLikeChangeLine(authorName: string | null | undefined, body: string): boolean {
  if (!body || body.length > 2000 || /[\r\n]/.test(body)) return false;
  const who = mdInline(authorName) || "Someone";
  if (!body.startsWith(`${who} `)) return false;
  const rest = body.slice(who.length + 1);
  return VERBS.some((re) => re.test(rest));
}

/**
 * 1.40.0: an unmarked line the checklists or the assignment wrote before they marked theirs (each drew as a note card,
 * an automatic one as "?"). The assignment's lines have its own name and no account; a checklist's are matched
 * sentence by sentence, as above. Pure.
 */
export function looksLikeListLine(m: { author_id: number | null; author_name: string | null | undefined; body: string }): boolean {
  if (!m.body || m.body.length > 2000 || /[\r\n]/.test(m.body)) return false;
  if (m.author_id === null && m.author_name === HD_ASSIGNMENT_AUTHOR) return true;
  if (m.author_id === null && !m.author_name) return AUTO_CHECKLIST_RE.test(m.body);
  const who = mdInline(m.author_name) || "Someone";
  return m.body.startsWith(`${who} `) && CHECKLIST_LINE_RE.test(m.body.slice(who.length + 1));
}

const STEPS = [
  { key: "migration_hd_change_lines", is: (m: OldLine) => looksLikeChangeLine(m.author_name, m.body) },
  { key: "migration_hd_list_lines", is: looksLikeListLine },
];
interface OldLine {
  id: string;
  author_id: number | null;
  author_name: string;
  body: string;
}

/** The upgrade's backfill, after boot and outside its lock (lib/db initialize). Answers how many lines it marked. */
export async function migrateChangeLines(db: { query: import("pg").Pool["query"] } | import("pg").PoolClient): Promise<number> {
  // The flag is written when the work is done, so a scan cut short (a restart, an error) runs again at the next boot;
  // each batch only marks lines still unmarked, so running twice, or in two processes at once, changes nothing more.
  const done = await db.query<{ key: string }>(`SELECT key FROM settings WHERE key IN (${STEPS.map((s) => `'${s.key}'`).join(", ")})`);
  const steps = STEPS.filter((s) => !done.rows.some((r) => r.key === s.key));
  if (!steps.length) return 0;
  let after = 0;
  let marked = 0;
  for (;;) {
    const { rows } = await db.query<OldLine>(
      `SELECT id, author_id, author_name, body FROM hd_messages
        WHERE id > $1 AND kind = 'internal' AND via = 'system' AND event IS NULL AND length(body) <= 2000
        ORDER BY id LIMIT 2000`,
      [after]
    );
    if (!rows.length) break;
    after = Number(rows[rows.length - 1].id);
    const ids = rows.filter((r) => steps.some((s) => s.is(r))).map((r) => Number(r.id));
    if (ids.length) {
      const r = await db.query("UPDATE hd_messages SET event = $2 WHERE id = ANY($1::bigint[]) AND event IS NULL", [ids, HD_CHANGE_EVENT]);
      marked += r.rowCount ?? 0;
    }
  }
  await db.query("INSERT INTO settings (key, value) SELECT k, '1' FROM unnest($1::text[]) AS k ON CONFLICT (key) DO NOTHING", [steps.map((s) => s.key)]);
  if (marked) console.log(`[helpdesk] marked ${marked} earlier automatic line(s) as activity lines`);
  return marked;
}

/** Boot's call: never in the way of start-up. A failure is logged and the work is tried again at the next boot. */
export function migrateChangeLinesInBackground(db: { query: import("pg").Pool["query"] }): void {
  void migrateChangeLines(db).catch((e) => console.error("[helpdesk] marking earlier change lines failed; it is tried again at the next start:", e instanceof Error ? e.message : e));
}
