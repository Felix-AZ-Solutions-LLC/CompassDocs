// What the helpdesk's reports must say about the sample company, counted from
// what was made and not from the database, and with the sample's own clock
// (kit.ts). lib/helpdesk/reports counts the same things from the tables: the
// two agreeing is RELEASE-TESTING.md 9.8.

import { COMPANY, TEAMS } from "./company";
import type { Company } from "./build";
import { addDays, instant } from "./kit";
import type { Ticket } from "./tickets";

export interface Expected {
  created: number;
  solved: number;
  first_reply_median_minutes: number | null;
  resolution_median_minutes: number | null;
  sla_met_percent: number | null;
  csat_percent: number | null;
  csat_average: number | null;
  csat_responses: number;
  by_team: Record<string, { created: number; solved: number; sla_met_percent: number | null }>;
  by_agent: Record<string, { solved: number; first_reply_median_minutes: number | null }>;
  by_category: Record<string, { created: number; solved: number }>;
}

const middle = (list: number[]): number | null => {
  const s = [...list].sort((a, b) => a - b);
  const half = s.length >> 1;
  return !s.length ? null : Math.round(s.length % 2 ? s[half] : (s[half - 1] + s[half]) / 2);
};
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : null);
const at = (v: unknown) => (v ? Date.parse(v as string) : null);

/** Days "from" to "to", both included, in the company's zone. */
export function expectedReport(c: Company, from: string, to: string, team?: keyof typeof TEAMS): Expected {
  const lo = instant(from, 0, COMPANY.timezone);
  const hi = instant(addDays(to, 1), 0, COMPANY.timezone);
  const within = (ms: number | null) => ms !== null && ms >= lo && ms < hi;
  // Not what is in the recycle bin; and a merged ticket was never solved.
  const all = c.tickets.filter((k) => !k.row.deleted_at && (!team || k.team === team));
  const merged = (k: Ticket) => k.row.merged_into != null;
  const created = all.filter((k) => within(k.created));
  const solved = all.filter((k) => !merged(k) && within(k.solved));
  const rated = all.filter((k) => within(at(k.row.csat_at)));
  const firstReply = (k: Ticket) => c.desk.hours[k.team].between(k.created, k.first!);
  // Office time from start to end, less the share of that stretch it was paused.
  const resolution = (k: Ticket) => c.desk.hours[k.team].between(k.created, k.solved!) * (1 - k.paused / (k.solved! - k.created));
  /** Kept every promise that fell due in these days? Null: none did. */
  const kept = (k: Ticket): boolean | null => {
    const promises: [number | null, number | null][] = [[k.firstDue, k.first], ...(merged(k) ? [] : [[k.resolveDue, k.solved] as [number | null, number | null]])];
    const decided = promises.filter(([due, done]) => within(due) && (done !== null || due! < c.now));
    return decided.length ? decided.every(([due, done]) => done !== null && done <= due!) : null;
  };
  const met = (list: Ticket[]) => {
    const said = list.map(kept).filter((x) => x !== null);
    return percent(said.filter(Boolean).length, said.length);
  };
  const split = <T>(key: (k: Ticket) => string | null, of: (mine: (k: Ticket) => boolean) => T): Record<string, T> => {
    const names = new Set([...created, ...solved, ...all.filter((k) => kept(k) !== null), ...rated].map(key).filter((x): x is string => x !== null));
    return Object.fromEntries([...names].sort().map((name) => [name, of((k) => key(k) === name)]));
  };
  return {
    created: created.length,
    solved: solved.length,
    first_reply_median_minutes: middle(created.filter((k) => k.first).map(firstReply)),
    resolution_median_minutes: middle(solved.map(resolution)),
    sla_met_percent: met(all),
    csat_percent: percent(rated.filter((k) => (k.row.csat_score as number) >= 4).length, rated.length),
    csat_average: rated.length ? Math.round((rated.reduce((n, k) => n + (k.row.csat_score as number), 0) / rated.length) * 100) / 100 : null,
    csat_responses: rated.length,
    by_team: split((k) => TEAMS[k.team].name, (mine) => ({ created: created.filter(mine).length, solved: solved.filter(mine).length, sla_met_percent: met(all.filter(mine)) })),
    by_agent: split((k) => (k.assignee ? c.people[k.assignee - 1001].name : null), (mine) => ({ solved: solved.filter(mine).length, first_reply_median_minutes: middle(created.filter((k) => mine(k) && k.first).map(firstReply)) })),
    by_category: split((k) => k.row.category as string, (mine) => ({ created: created.filter(mine).length, solved: solved.filter(mine).length })),
  };
}
