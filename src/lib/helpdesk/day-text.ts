// Helpdesk 1.40.0: a day in a workflow's own words ("due Jan 5, 2027"), in the
// workspace's date format: the steps, their lines and the test run wrote it
// three different ways. Zone: an offset from a form date is that date (UTC,
// how it is stored); a business count is a day in the calendar that counted;
// anything else is a moment, read in the workspace's zone.
//
// Server-only.

import "server-only";
import { formatDate, formatDay } from "../format";
import { getAppSettings } from "../settings-store";

export interface DayText {
  /** The workspace's zone. */
  zone: string;
  text: (d: Date, zone?: string) => string;
  /** A date as a form stores it ("2027-01-11"). */
  ymd: (v: string) => string;
}

export async function dayText(): Promise<DayText> {
  const settings = await getAppSettings();
  const zone = settings.workspace_timezone ?? settings.timezone;
  return { zone, text: (d, z = zone) => formatDate(d.toISOString(), { ...settings, timezone: z }), ymd: (v) => formatDay(v, settings) };
}
