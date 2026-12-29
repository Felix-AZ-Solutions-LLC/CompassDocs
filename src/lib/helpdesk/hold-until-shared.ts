// Helpdesk 1.29.8: "On hold until…" (lib/helpdesk/hold-until), the pure half:
// the times offered and the words. Safe in client components.

import { shiftBusinessDays } from "./business-waits-shared";
import { hasOpenHours } from "./sla";
import { addDays, dayLabel, dayOf, parseDay, timeLabel, wallInstant, weekdayLong, weekdayOf } from "./desk-calendar-shared";
import type { HdBusinessHours } from "./types";

export const HOLD_LIMITS = {
  /** Sooner than this it isn't worth putting away. */
  minMs: 10 * 60_000,
  maxDays: 366,
} as const;

/** One of the times offered: "Tomorrow", "Wed 30 Dec, 09:00", and the instant it stands for. */
export interface HdHoldChoice {
  label: string;
  when: string;
  at: string;
}

/**
 * When a ticket put away until `day` comes back: as the team opens that day,
 * or, on a day it is shut, at 9 in the morning where the agent is. With
 * `next`, a day the team is shut moves to the day it opens again.
 */
export function holdInstant(day: string, tz: string, hours: HdBusinessHours, next = false): { day: string; at: number } {
  if (hasOpenHours(hours)) {
    const r = shiftBusinessDays(day, 0, hours, "open");
    if (r.at !== null && r.date && (next || r.date === day)) return { day: dayOf(r.at, tz), at: r.at };
  }
  const p = parseDay(day)!;
  return { day, at: wallInstant(p.y, p.m, p.d, 9, 0, tz) };
}

/** Tomorrow, Monday and In a week, each moved past days the team is shut and named for the day it lands on. */
export function holdChoices(now: number, tz: string, hours: HdBusinessHours, hour12 = false): HdHoldChoice[] {
  const today = dayOf(now, tz);
  const tomorrow = addDays(today, 1);
  const monday = addDays(today, (8 - weekdayOf(today)) % 7 || 7);
  const out: (HdHoldChoice & { day: string })[] = [];
  for (const [day, name] of [
    [tomorrow, "Tomorrow"],
    [monday, "Monday"],
    [addDays(today, 7), "In a week"],
  ] as const) {
    const r = holdInstant(day, tz, hours, true);
    if (r.at < now + HOLD_LIMITS.minMs || out.some((x) => x.day === r.day)) continue;
    out.push({ day: r.day, label: r.day === day ? name : weekdayLong(r.day), when: holdWhen(r.at, tz, now, hour12), at: new Date(r.at).toISOString() });
  }
  return out.map(({ day: _day, ...x }) => x);
}

/** "Wed 30 Dec, 09:00" (with the year when it isn't this year's). */
export function holdWhen(at: number | string, tz: string, now: number = Date.now(), hour12 = false): string {
  const day = dayOf(at, tz);
  return `${dayLabel(day, { year: day.slice(0, 4) !== dayOf(now, tz).slice(0, 4) })}, ${timeLabel(at, tz, hour12)}`;
}

/** What a caller sent: a day (the team's opening then) or an instant. */
export function readHoldUntil(raw: unknown, now: number, tz: string, hours: HdBusinessHours): { ok: true; at: number } | { ok: false; error: string } {
  if (typeof raw !== "string" || !raw) return { ok: false, error: "Choose the day this ticket should come back." };
  const at = parseDay(raw) ? holdInstant(raw, tz, hours).at : /^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/.test(raw) ? Date.parse(raw) : NaN;
  if (!Number.isFinite(at)) return { ok: false, error: "That isn't a date." };
  if (at < now + HOLD_LIMITS.minMs) return { ok: false, error: "Choose a later day: that one has already started." };
  if (at > now + HOLD_LIMITS.maxDays * 86_400_000) return { ok: false, error: "A ticket can be on hold for a year at most." };
  return { ok: true, at };
}
