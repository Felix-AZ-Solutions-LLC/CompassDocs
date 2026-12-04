// Which time zone a person reads times in. Pure, so the client, the server
// and the tests share one answer.
//
// Three layers, each standing in for the one before it when it is missing
// or not a zone this runtime knows:
//
//   1. the person's choice (Account → Preferences, users.timezone):
//      ""          Browser (automatic), the default for anyone who never chose
//      "workspace" Workspace default
//      an IANA zone ("America/Phoenix")
//   2. the zone their browser last reported (users.browser_timezone, kept
//      current by components/BrowserZoneSync), for "Browser (automatic)"
//   3. the workspace's (Settings → Workspace, `timezone`), then UTC.
//
// What is a workspace rule (business hours, SLA clocks, scheduled sends,
// the deadline a fixed due date ends at) keeps reading the workspace's or
// the team calendar's zone; this module is only for showing a person when
// something happened, and for the emails written to them.

/** Stored value of "Browser (automatic)": the column's default, so anyone who never chose follows their browser. */
export const ZONE_PREF_BROWSER = "";
/** Stored value of "Workspace default". */
export const ZONE_PREF_WORKSPACE = "workspace";

export type ZonePrefMode = "browser" | "workspace" | "zone";

/** True when `tz` is an IANA zone this runtime can format in. */
export function validZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Which of the three choices a stored preference is. "browser" is accepted as a spelling of "". */
export function zonePrefMode(stored: string | null | undefined): ZonePrefMode {
  const v = (stored ?? "").trim();
  if (v === "" || v === "browser") return "browser";
  if (v === ZONE_PREF_WORKSPACE) return "workspace";
  return "zone";
}

/**
 * A preference as the API receives it, as it is stored: "" (browser),
 * "workspace", or a known zone; null for anything else.
 */
export function normalizeZonePref(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().slice(0, 100);
  const mode = zonePrefMode(v);
  if (mode === "browser") return ZONE_PREF_BROWSER;
  if (mode === "workspace") return ZONE_PREF_WORKSPACE;
  return validZone(v) ? v : null;
}

/** The workspace's zone, or UTC when it has none this runtime knows. */
export function workspaceZoneOr(workspace: string | null | undefined): string {
  const w = (workspace ?? "").trim();
  return validZone(w) ? w : "UTC";
}

/**
 * The zone to show a person times in: their chosen zone; for "Browser
 * (automatic)" the zone their browser reported; otherwise (and as the
 * fallback of both) the workspace's, then UTC.
 */
export function resolveZone(opts: { pref?: string | null; browser?: string | null; workspace?: string | null }): string {
  const ws = workspaceZoneOr(opts.workspace);
  const pref = (opts.pref ?? "").trim();
  const mode = zonePrefMode(pref);
  if (mode === "zone") return validZone(pref) ? pref : ws;
  if (mode === "browser") {
    const b = (opts.browser ?? "").trim();
    return validZone(b) ? b : ws;
  }
  return ws;
}

/** The fields of a users row (or SessionUser) the zone is read from. */
export interface ZonePerson {
  timezone?: string | null;
  browser_timezone?: string | null;
}

/** `resolveZone` for a person: the zone they see in the app and that emails to them are written in. */
export function personZone(person: ZonePerson | null | undefined, workspace: string | null | undefined): string {
  return resolveZone({ pref: person?.timezone, browser: person?.browser_timezone, workspace });
}

/**
 * The short name of a zone at an instant, for a label after a time:
 * "MST" (America/Phoenix), "EST"/"EDT", "GMT"/"BST", "CET"/"CEST", "UTC".
 * en-US names the North American zones; en-GB the European ones it leaves
 * as an offset; an offset ("GMT+5:30") where neither has a name. "" for an
 * unknown zone.
 */
export function zoneAbbr(tz: string | null | undefined, at: Date | string | number = new Date()): string {
  if (!validZone(tz)) return "";
  if (tz === "UTC" || tz === "Etc/UTC") return "UTC";
  const d = at instanceof Date ? at : new Date(at);
  const when = Number.isNaN(d.getTime()) ? new Date() : d;
  const name = (locale: string) => {
    try {
      return new Intl.DateTimeFormat(locale, { timeZone: tz, timeZoneName: "short" }).formatToParts(when).find((p) => p.type === "timeZoneName")?.value ?? "";
    } catch {
      return "";
    }
  };
  const us = name("en-US");
  if (us && !/^(GMT|UTC)[+-]/.test(us)) return us;
  const gb = name("en-GB");
  if (gb && !/^(GMT|UTC)[+-]/.test(gb)) return gb;
  return us || gb;
}

/** "America/Phoenix" → "Phoenix"; "UTC" stays. For a choice's label. */
export function zoneCity(tz: string): string {
  if (tz === "UTC" || tz === "Etc/UTC") return "UTC";
  return (tz.split("/").pop() ?? tz).replace(/_/g, " ");
}

/** The zone this browser is set to, or "" (server side, or a runtime that won't say). */
export function browserZone(): string {
  if (typeof window === "undefined") return "";
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return validZone(tz) ? tz : "";
  } catch {
    return "";
  }
}

/** "2026-12-01": the calendar day an instant falls on in `tz` (UTC for an unknown zone). For "today" and "same day" checks. */
export function zonedDay(at: Date | string | number, tz: string | null | undefined): string {
  const d = at instanceof Date ? at : new Date(at);
  return new Intl.DateTimeFormat("en-CA", { timeZone: validZone(tz) ? tz : "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** The hour (0 to 23) on the wall clock in `tz` at an instant (UTC for an unknown zone). */
export function zonedHour(at: Date | string | number, tz: string | null | undefined): number {
  const d = at instanceof Date ? at : new Date(at);
  const h = new Intl.DateTimeFormat("en-GB", { timeZone: validZone(tz) ? tz : "UTC", hour: "2-digit", hourCycle: "h23" }).format(d);
  return Number(h) % 24;
}
