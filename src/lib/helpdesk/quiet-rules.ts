// Rules about quiet tickets (1.44.0, event ticket_quiet): "The requester
// hasn't answered for 3 working days". lib/periodic calls quietSweep each
// minute; it looks at most every QUIET_EVERY_MS.
//
// A quiet spell starts when a person last wrote to the other side:
//   us          the requester's first message nobody has answered
//   requester   the desk's last answer, with nothing from them since
//   anyone      the last message either way
// Messages from a rule, a macro a rule sent, a note and a reply still held
// for review start and end nothing, so a rule that sends a reminder runs once
// for that spell and not once more for its own reminder. A contact an agent
// logged counts as the desk writing.
//
// A rule looks at open tickets that aren't parked, merged or in the recycle
// bin. It runs once per spell (hd_automation_quiet). Tickets that were quiet
// for that long before the rule was switched on are left alone, so switching
// one on never sends a hundred reminders at once. One whose other conditions
// don't hold yet is looked at again when it changes, and once an hour (office
// hours and a requester's department change without the ticket changing).
// Server-only.

import "server-only";
import { logEvent } from "../log";
import { addBusinessMinutes } from "./sla";
import { weeklyOpenMinutes } from "./calendars-shared";
import { hoursForTeam } from "./calendars";
import { hq } from "./db-core";
import { requesterSide } from "./first-reply";
import { runAutomations } from "./automations";
import type { HdAutomationQuiet, HdBusinessHours } from "./types";

/** pg_try_advisory_lock key: one sweep at a time across processes. */
export const QUIET_SWEEP_LOCK = 7_281_971;
export const QUIET_EVERY_MS = 5 * 60_000;
/** Tickets read per rule in one sweep. */
const BATCH = 500;

const MIN = 60_000;

const sent = (m: string) => `(${m}.kind = 'public' AND ${m}.via <> 'system' AND COALESCE(${m}.review_state, '') NOT IN ('pending', 'returned'))`;
const contact = (m: string) => `(${m}.contact IS NOT NULL AND ${m}.contact_lapsed_at IS NULL)`;
/** The desk writing: a reply by a person, or a contact someone logged. */
const desk = (m: string) => `(${contact(m)} OR (${sent(m)} AND NOT ${requesterSide(m)} AND (${m}.author_id IS NOT NULL OR ${m}.import_ref IS NOT NULL)))`;
const at = (m: string) => `CASE WHEN ${contact(m)} THEN ${m}.contact_at ELSE ${m}.created_at END`;

/** When the quiet spell of ticket `t` started, or NULL when it isn't waiting for that side. */
export const QUIET_SINCE_SQL: Record<HdAutomationQuiet["waiting_for"], string> = {
  us: `(SELECT min(m.created_at) FROM hd_messages m WHERE m.ticket_id = t.id AND ${sent("m")} AND ${requesterSide("m")}
         AND m.created_at > COALESCE((SELECT max(${at("d")}) FROM hd_messages d WHERE d.ticket_id = t.id AND ${desk("d")}), '-infinity'))`,
  requester: `(SELECT max(${at("d")}) FROM hd_messages d WHERE d.ticket_id = t.id AND ${desk("d")}
         AND NOT EXISTS (SELECT 1 FROM hd_messages m WHERE m.ticket_id = t.id AND ${sent("m")} AND ${requesterSide("m")} AND m.created_at > ${at("d")}))`,
  anyone: `GREATEST(t.created_at, (SELECT max(${at("m")}) FROM hd_messages m WHERE m.ticket_id = t.id AND (${desk("m")} OR (${sent("m")} AND ${requesterSide("m")}))))`,
};

/** One working day of these hours, in minutes: an average open day (a desk that never closes: 24 hours). */
export function workingDayMinutes(hours: HdBusinessHours): number {
  if (hours.schedule) {
    const open = hours.schedule.filter((d) => d.length > 0).length;
    return open ? Math.round(weeklyOpenMinutes(hours.schedule) / open) : 1440;
  }
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const span = m(hours.end) - m(hours.start);
  return span > 0 ? span : span + 1440;
}

/** The tickets a quiet rule looks at. */
export const QUIET_MAY_SQL = "t.status IN ('new', 'open', 'pending', 'on_hold') AND t.deleted_at IS NULL AND t.merged_into IS NULL AND t.parked_until IS NULL";

/** No spell that started after this can be long enough yet, whatever the hours (a working day may be an hour long). */
export const quietCut = (q: HdAutomationQuiet, now: Date) => new Date(now.getTime() - q.amount * (q.unit === "days" && q.working === false ? 1440 : 60) * MIN);

/** When a spell that started at `since` has lasted that long. */
export function quietDue(q: HdAutomationQuiet, since: Date, hours: HdBusinessHours): Date {
  if (q.working === false) return new Date(since.getTime() + q.amount * (q.unit === "days" ? 1440 : 60) * MIN);
  return addBusinessMinutes(since, q.amount * (q.unit === "days" ? workingDayMinutes(hours) : 60), hours);
}

export interface QuietSweep {
  /** Rule and ticket pairs that were due and looked at. */
  looked: number;
  /** Runs in which a rule's conditions held. */
  ran: number;
}

let last = 0;

/** `ruleIds`, `force`: tests (only those rules; now). */
export async function quietSweep(now = new Date(), opts: { ruleIds?: number[]; force?: boolean } = {}): Promise<QuietSweep> {
  const out: QuietSweep = { looked: 0, ran: 0 };
  if (!opts.force && Date.now() - last < QUIET_EVERY_MS) return out;
  last = Date.now();
  const rules = await hq<{ id: number; quiet: HdAutomationQuiet; quiet_from: Date; desk_department_id: number | null }>(
    `SELECT id, conditions -> 'quiet' AS quiet, COALESCE(quiet_from, created_at) AS quiet_from, desk_department_id
       FROM hd_automations WHERE event = 'ticket_quiet' AND active = 1 AND published = 1 AND conditions -> 'quiet' IS NOT NULL ${opts.ruleIds ? "AND id = ANY($1::int[])" : ""}
      ORDER BY position, id`,
    opts.ruleIds ? [opts.ruleIds] : []
  );
  if (!rules.length) return out;
  const { pool } = await import("../db");
  const client = await pool().connect();
  try {
    if (!(await client.query<{ ok: boolean }>("SELECT pg_try_advisory_lock($1) AS ok", [QUIET_SWEEP_LOCK])).rows[0]?.ok) return out;
    try {
      await sweep(rules, now, out);
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [QUIET_SWEEP_LOCK]);
    }
  } finally {
    client.release();
  }
  return out;
}

async function sweep(rules: { id: number; quiet: HdAutomationQuiet; quiet_from: Date; desk_department_id: number | null }[], now: Date, out: QuietSweep): Promise<void> {
  const { teamDeskDepartmentId } = await import("./desk-departments");
  const hours = new Map<number | null, HdBusinessHours>();
  const depts = new Map<number | null, number>();
  /** ticket → the rules due for it, in order, and the spell each looks at. */
  const due = new Map<number, { rule: number; since: string }[]>();
  const keep = (rule: number, ticket: number, since: string, done: number) =>
    hq(
      `INSERT INTO hd_automation_quiet (automation_id, ticket_id, since, done, checked_at) VALUES ($1, $2, $3::timestamptz, $4, now())
       ON CONFLICT (automation_id, ticket_id) DO UPDATE SET since = EXCLUDED.since, done = EXCLUDED.done, checked_at = now()`,
      [rule, ticket, since, done]
    );
  for (const r of rules) {
    const q = r.quiet;
    // (Working time never runs faster than the clock, so the clock's answer is a fair first cut. The time goes as text:
    // a JavaScript date would lose the microseconds the spell is told apart by.)
    const rows = await hq<{ id: number; team_id: number | null; since: string }>(
      `SELECT x.id, x.team_id, x.since::text AS since
         FROM (SELECT t.id, t.team_id, t.updated_at, ${QUIET_SINCE_SQL[q.waiting_for]} AS since FROM hd_tickets t
                WHERE ${QUIET_MAY_SQL} AND t.created_at <= $2::timestamptz) x
         LEFT JOIN hd_automation_quiet k ON k.automation_id = $1 AND k.ticket_id = x.id AND k.since = x.since
        WHERE x.since <= $2::timestamptz AND (k.ticket_id IS NULL OR (k.done = 0 AND (x.updated_at > k.checked_at OR k.checked_at < now() - interval '1 hour')))
        ORDER BY x.since LIMIT ${BATCH}`,
      [r.id, quietCut(q, now)]
    );
    for (const t of rows) {
      // Another department's ticket: not this rule's, and it may become one (the ticket changes then).
      if (!depts.has(t.team_id)) depts.set(t.team_id, await teamDeskDepartmentId(t.team_id));
      if (r.desk_department_id !== null && depts.get(t.team_id) !== r.desk_department_id) {
        await keep(r.id, t.id, t.since, 0);
        continue;
      }
      if (!hours.has(t.team_id)) hours.set(t.team_id, await hoursForTeam(t.team_id));
      const when = quietDue(q, new Date(t.since), hours.get(t.team_id)!);
      if (when > now) continue;
      if (when <= new Date(r.quiet_from)) {
        await keep(r.id, t.id, t.since, 1);
        continue;
      }
      due.set(t.id, [...(due.get(t.id) ?? []), { rule: r.id, since: t.since }]);
    }
  }
  for (const [ticket, list] of due) {
    try {
      const r = await runAutomations("ticket_quiet", ticket, { onlyRules: list.map((x) => x.rule) });
      const matched = new Set(r.matched ?? []);
      for (const x of list) {
        out.looked++;
        if (matched.has(x.rule)) out.ran++;
        // One below a "stop here" had its turn too: it was told to leave this ticket be.
        await keep(x.rule, ticket, x.since, matched.has(x.rule) || r.stopped === "rule" ? 1 : 0);
      }
    } catch (e) {
      logEvent("error", "helpdesk.automation_failed", { event: "ticket_quiet", ticket_id: ticket, error: e instanceof Error ? e.message : String(e) });
    }
  }
}
