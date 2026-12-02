"use client";

// Date/time settings resolved for the viewer once per shell, and read by
// every component that renders a timestamp: the workspace's format with the
// viewer's own time zone (their choice, else their browser's: lib/zone).
//
// Why a provider: ~25 client components across nine routes render an absolute
// date. They already had the right helpers available (`lib/format`) but no way
// to reach the settings those helpers need, so they fell back to
// `toLocaleString()` — which uses the *browser's* locale and zone and silently
// ignores both the workspace setting and the user's own preference. Threading
// `settings` through nine page components and their intermediate props is a
// much larger and more fragile diff than one context read, so the settings ride
// the same route the page-width preference already takes (`PageWidth.tsx`).
//
// The value is resolved server-side (`settingsForUser(workspace, user)`) and
// passed down, so SSR and the client hydrate from the same object. Because
// `lib/format` always passes an explicit locale AND time zone to Intl, both
// renders produce identical strings — which also removes the hydration-mismatch
// risk the raw `toLocaleString()` calls carried.

import { createContext, useContext, useMemo } from "react";
import { SETTINGS_DEFAULTS, type AppSettings } from "@/lib/settings";
import { formatDate, formatDateTime, formatDay, formatDayShort, formatDue } from "@/lib/format";
import { zoneAbbr } from "@/lib/zone";

const SettingsContext = createContext<AppSettings>(SETTINGS_DEFAULTS);

export function SettingsProvider({
  value,
  children,
}: {
  value: AppSettings;
  children: React.ReactNode;
}) {
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

/** The resolved settings: the workspace's, with this viewer's time zone
 * (lib/zone) and date format applied; `workspace_timezone` keeps the
 * workspace's. Use when you need to hand `settings` to a `lib/format` helper
 * directly, or need `timezone` itself. */
export function useAppSettings(): AppSettings {
  return useContext(SettingsContext);
}

/**
 * Date/time formatters bound to the resolved settings.
 *
 *   const fmt = useFormatDate();
 *   fmt.date(iso)      → "2026-08-02"            (date only)
 *   fmt.dateTime(iso)  → "2026-08-02, 01:08"     (date + time)
 *   fmt.day(ymd)       → "2026-08-02"            (calendar day: a `date` column or a chosen date, never shifted by the zone)
 *   fmt.dayShort(ymd)  → "08-02"                 (calendar bucket, no year)
 *   fmt.due(iso)       → "2026-08-02"            (a deadline: its day in the workspace's zone, the same for everyone)
 *   fmt.dateTimeZone(iso) → "2026-08-02, 01:08 MST" (date + time + the zone's short name, where a time could be read as another zone's)
 *   fmt.zone(iso?)     → "MST"                   (the viewer's zone's short name at that instant)
 *
 * All four accept null/undefined and return "" — call sites keep their own
 * "never" / "—" fallbacks. An instant (when something happened) takes `date`
 * / `dateTime`; a calendar day (an effective date, a next re-confirmation
 * date) takes `day`; a deadline stored as an instant takes `due`
 * (STYLEGUIDE §Forms).
 */
export function useFormatDate() {
  const settings = useContext(SettingsContext);
  return useMemo(
    () => ({
      settings,
      date: (iso: string | null | undefined) => formatDate(iso, settings),
      dateTime: (iso: string | null | undefined) => formatDateTime(iso, settings),
      day: (value: string | null | undefined) => formatDay(value, settings),
      dayShort: (ymd: string | null | undefined) => formatDayShort(ymd, settings),
      due: (iso: string | null | undefined) => formatDue(iso, settings),
      dateTimeZone: (iso: string | null | undefined) => formatDateTime(iso, settings, { zone: true }),
      zone: (iso?: string | null) => zoneAbbr(settings.timezone, iso ?? new Date()),
    }),
    [settings]
  );
}

/** Render a formatted date from a *server* component inside a shell that mounts
 * the provider — the hook is client-only, so server pages drop these in instead
 * of threading `settings` through every intermediate component. */
export function DateText({ iso }: { iso: string | null | undefined }) {
  return <>{formatDate(iso, useContext(SettingsContext))}</>;
}

/** Server-component counterpart of `fmt.dateTime` — see `DateText`. */
export function DateTimeText({ iso }: { iso: string | null | undefined }) {
  return <>{formatDateTime(iso, useContext(SettingsContext))}</>;
}
