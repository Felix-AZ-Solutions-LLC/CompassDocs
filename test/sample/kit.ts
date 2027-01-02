// What the sample company is made with: a seeded random generator, so the
// same --now gives the same company, and a clock of its own.
//
// The clock repeats nothing from lib/helpdesk/sla on purpose. The sample's
// reply and solve times are placed with it and the reports' expected numbers
// are counted with it, so a mistake in the app's counting shows.

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export class Random {
  private a: number;
  /** Each part of the company has a stream of its own: more of one thing leaves the others as they were. */
  constructor(name: string) {
    this.a = 2166136261;
    for (const c of name) this.a = Math.imul(this.a ^ c.charCodeAt(0), 16777619) >>> 0;
  }
  next(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Both ends included. */
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)];
  }
  some<T>(list: readonly T[], n: number): T[] {
    return this.shuffle(list).slice(0, n);
  }
  shuffle<T>(list: readonly T[]): T[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  hex(chars: number): string {
    let s = "";
    while (s.length < chars) s += Math.floor(this.next() * 16).toString(16);
    return s;
  }
}

// --- Days and zones --------------------------------------------------------------------

const formats = new Map<string, Intl.DateTimeFormat>();
function wall(ms: number, zone: string): { ymd: string; minute: number } {
  let f = formats.get(zone);
  if (!f) formats.set(zone, (f = new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })));
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
}

/** The calendar day an instant falls on there, "2027-01-05". */
export const dayOf = (ms: number, zone: string) => wall(ms, zone).ymd;
export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();

/** The instant a clock there reads `minute` minutes into that day. */
export function instant(ymd: string, minute: number, zone: string): number {
  const want = Date.parse(`${ymd}T00:00:00Z`) + minute * MIN;
  let at = want;
  // The first step may land on the other side of a clock change; the second is right.
  for (let i = 0; i < 2; i++) {
    const w = wall(at, zone);
    at += want - (Date.parse(`${w.ymd}T00:00:00Z`) + w.minute * MIN);
  }
  return at;
}

// --- Office hours ------------------------------------------------------------------------

export interface Holiday {
  /** "2026-12-25", or "12-25" for every year. */
  date: string;
  name: string;
  /** Closed from this minute of the day on; absent: the whole day. */
  from?: number;
}
export interface Office {
  zone: string;
  /** Opening times by weekday, Sunday first, in minutes of the day. */
  week: readonly (readonly (readonly [number, number])[])[];
  holidays: readonly Holiday[];
}

/** An office's open minutes over a stretch of time. */
export class OfficeClock {
  private readonly spans: { from: number; to: number; before: number }[] = [];
  constructor(office: Office, start: number, end: number) {
    let before = 0;
    for (let day = dayOf(start, office.zone); day <= dayOf(end, office.zone); day = addDays(day, 1)) {
      const closed = office.holidays.find((h) => h.date === day || h.date === day.slice(5));
      for (const [a, b] of office.week[weekday(day)]) {
        const until = closed ? Math.min(b, closed.from ?? 0) : b;
        if (until <= a) continue;
        const from = instant(day, a, office.zone);
        const to = instant(day, until, office.zone);
        this.spans.push({ from, to, before });
        before += to - from;
      }
    }
  }
  private openUntil(ms: number): number {
    let lo = 0;
    let hi = this.spans.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.spans[mid].from < ms) lo = mid + 1;
      else hi = mid;
    }
    const s = this.spans[lo - 1];
    return s ? s.before + Math.min(ms, s.to) - s.from : 0;
  }
  /** Open minutes between two instants. */
  between(a: number, b: number): number {
    return b <= a ? 0 : (this.openUntil(b) - this.openUntil(a)) / MIN;
  }
  /** The instant `minutes` open minutes after another. */
  add(from: number, minutes: number): number {
    const want = this.openUntil(from) + minutes * MIN;
    const s = this.spans.find((x) => x.before + x.to - x.from >= want && x.to > from);
    if (!s) throw new Error("Past the end of the office clock.");
    return s.from + (want - s.before);
  }
  isOpen(ms: number): boolean {
    return this.spans.some((s) => s.from <= ms && ms < s.to);
  }
}

// --- Rows ----------------------------------------------------------------------------------

export type Row = Record<string, unknown>;

/** The rows of every table, in the order they go in. */
export class Tables {
  readonly rows = new Map<string, Row[]>();
  add(table: string, ...rows: Row[]): void {
    const had = this.rows.get(table);
    if (had) for (const r of rows) had.push(r);
    else this.rows.set(table, rows);
  }
  of(table: string): Row[] {
    return this.rows.get(table) ?? [];
  }
}

export const iso = (ms: number) => new Date(ms).toISOString();
/** Counts ids up from the first one of the sample. */
export const ids = (from = 1001) => {
  let n = from - 1;
  return () => ++n;
};
