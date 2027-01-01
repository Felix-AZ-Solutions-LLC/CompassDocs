import type { AppSettings, DateFormat } from "./settings";
import { personZone, workspaceZoneOr, zoneAbbr, type ZonePerson } from "./zone";

// Render absolute timestamps in a time zone and date/time format. All
// timestamps in the app are stored as ISO-8601 UTC strings; these helpers
// turn them into locale-aware display strings. The zone is `settings.timezone`:
// the viewer's own once settingsForUser has resolved it (lib/zone), the
// workspace's in the bare workspace settings (what a workspace rule, an
// export or an anonymous page reads).

const LOCALE_FOR: Record<DateFormat, string> = {
  medium: "en-US", // Jul 12, 2026
  long: "en-US", // July 12, 2026
  iso: "en-CA", // 2026-07-12
  us: "en-US", // 07/12/2026
  eu: "en-GB", // 12/07/2026
};

function dateOptions(fmt: DateFormat): Intl.DateTimeFormatOptions {
  switch (fmt) {
    case "long":
      return { year: "numeric", month: "long", day: "numeric" };
    case "iso":
    case "us":
    case "eu":
      return { year: "numeric", month: "2-digit", day: "2-digit" };
    case "medium":
    default:
      return { year: "numeric", month: "short", day: "numeric" };
  }
}

function build(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions, fmt: DateFormat): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(LOCALE_FOR[fmt], opts).format(d);
  } catch {
    // Stored timezone became invalid — fall back to UTC rather than throw.
    return new Intl.DateTimeFormat(LOCALE_FOR[fmt], { ...opts, timeZone: "UTC" }).format(d);
  }
}

/**
 * Workspace settings with a person's time zone and date format applied on
 * top: the zone they chose, the one their browser reported for "Browser
 * (automatic)" (the default), or the workspace's for "Workspace default"
 * (lib/zone personZone); date format "auto" keeps the workspace's. The
 * workspace's own zone rides along as `workspace_timezone` for what is a
 * workspace rule (formatDue). Pass the result to formatDate/formatDateTime
 * on user-facing pages and in emails written to that person.
 */
export function settingsForUser(
  settings: AppSettings,
  user?: (ZonePerson & { date_format?: string }) | null
): AppSettings {
  const workspace = workspaceZoneOr(settings.workspace_timezone ?? settings.timezone);
  if (!user) return { ...settings, workspace_timezone: workspace };
  const df = user.date_format ?? "auto";
  return {
    ...settings,
    timezone: personZone(user, workspace),
    workspace_timezone: workspace,
    date_format: df !== "auto" && df in LOCALE_FOR ? (df as DateFormat) : settings.date_format,
  };
}

/** A clock time kept as "13:00" the way the workspace writes times: "13:00" or "1:00 PM" ("24:00" is midnight). */
export function clockLabel(hhmm: string, hour12: boolean): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m || !hour12) return hhmm;
  const h = Number(m[1]) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** Format a date only, e.g. "Jul 12, 2026" (per the workspace settings). */
export function formatDate(iso: string | null | undefined, settings: AppSettings): string {
  return build(
    iso,
    { ...dateOptions(settings.date_format), timeZone: settings.timezone },
    settings.date_format
  );
}

/** Format a calendar *bucket* key ("YYYY-MM-DD") as a short day label, e.g.
 * "Aug 1" / "08-01" / "01/08" — month + day only, no year.
 *
 * Chart buckets are calendar days, not instants: the grouping already happened
 * in the database, so re-projecting the label into another time zone would
 * mislabel the bar it sits under. This formats the bucket verbatim (pinned to
 * UTC so no shift can occur) while still honoring the workspace date format. */
export function formatDayShort(ymd: string | null | undefined, settings: AppSettings): string {
  if (!ymd) return "";
  const fmt = settings.date_format;
  const opts: Intl.DateTimeFormatOptions =
    fmt === "iso" || fmt === "us" || fmt === "eu"
      ? { month: "2-digit", day: "2-digit", timeZone: "UTC" }
      : { month: "short", day: "numeric", timeZone: "UTC" };
  return build(`${ymd}T00:00:00Z`, opts, fmt);
}

/** Format a calendar *day* with the workspace date format and its year, e.g.
 * "Jan 1, 2026": a "YYYY-MM-DD" (a `date` column such as
 * documents.ack_effective_at) or an ISO instant standing for a day (the
 * midnight UTC a date input is stored as: a next re-confirmation date).
 *
 * A day is not an instant: projected into a time zone west of UTC,
 * "2026-01-01" would read as 31 Dec 2025, one day before the day the manager
 * chose. Pinned to UTC like formatDayShort, so the card, the popover, the
 * portal and the Settings tab's date inputs name the same day. */
export function formatDay(value: string | null | undefined, settings: AppSettings): string {
  if (!value) return "";
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value;
  return build(iso, { ...dateOptions(settings.date_format), timeZone: "UTC" }, settings.date_format);
}

/** Format a time of day only, e.g. "14:05" / "2:05 PM" (per the settings): for a moment earlier the same day. */
export function formatTime(iso: string | null | undefined, settings: AppSettings): string {
  return build(
    iso,
    { hour: "numeric", minute: "2-digit", hour12: settings.time_format === "12h", timeZone: settings.timezone },
    settings.date_format
  );
}

/**
 * Format date + time, e.g. "Jul 12, 2026, 14:05" (per the settings). With
 * `zone`, the zone's short name follows ("Jul 12, 2026, 2:05 PM MST"): for
 * a time read away from the app (an email, a printout, a shared page) or
 * shown in a zone other than the reader's own.
 */
export function formatDateTime(iso: string | null | undefined, settings: AppSettings, opts: { zone?: boolean } = {}): string {
  const out = build(
    iso,
    {
      ...dateOptions(settings.date_format),
      hour: "numeric",
      minute: "2-digit",
      hour12: settings.time_format === "12h",
      timeZone: settings.timezone,
    },
    settings.date_format
  );
  if (!out || !opts.zone) return out;
  const abbr = zoneAbbr(settings.timezone, iso!);
  return abbr ? `${out} ${abbr}` : out;
}

/**
 * Format a deadline (a `timestamptz` due date) as the day it is due, e.g.
 * "Jul 12, 2026". A due date is a day the workspace set: a fixed date ends
 * at the end of that day in the workspace's zone (db dueAtSql), so it is
 * read there, never in the viewer's own zone, and everyone sees the same
 * day whatever zone they are in. Falls back to `timezone` for settings that
 * were not resolved for a person (they are the workspace's already).
 */
export function formatDue(iso: string | null | undefined, settings: AppSettings): string {
  return build(
    iso,
    { ...dateOptions(settings.date_format), timeZone: settings.workspace_timezone ?? settings.timezone },
    settings.date_format
  );
}
