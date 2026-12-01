// Which time zone a person reads times in (lib/zone), and the formatters
// that use it (lib/format). Three choices: a named zone, "Workspace
// default", and "Browser (automatic)", the default for anyone who never
// chose, which reads the zone the browser last reported. A due date, an
// all-day event or a date-only value never moves with the reader's zone.
// Pure, so no database; every instant is spelled in UTC and every zone is
// named, so the machine's own zone never decides an answer.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/zone.test.ts

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeZonePref,
  personZone,
  resolveZone,
  validZone,
  zoneAbbr,
  zonedDay,
  zonedHour,
  zonePrefMode,
  ZONE_PREF_BROWSER,
  ZONE_PREF_WORKSPACE,
} from "../src/lib/zone";
import { formatDate, formatDateTime, formatDay, formatDayShort, formatDue, settingsForUser } from "../src/lib/format";
import { SETTINGS_DEFAULTS, type AppSettings } from "../src/lib/settings";
import { eventWhen } from "../src/lib/helpdesk/desk-calendar-shared";
import { binBannerText, binPurgeAt, binWhenLabel } from "../src/lib/helpdesk/recycle-bin-shared";

const workspace: AppSettings = { ...SETTINGS_DEFAULTS, timezone: "UTC", time_format: "12h" };

describe("the zone choice", () => {
  test("a named zone wins over the browser and the workspace", () => {
    assert.equal(resolveZone({ pref: "Europe/Berlin", browser: "America/Phoenix", workspace: "UTC" }), "Europe/Berlin");
    assert.equal(personZone({ timezone: "Asia/Tokyo", browser_timezone: "America/Phoenix" }, "UTC"), "Asia/Tokyo");
  });

  test("Browser (automatic), the default, reads the zone the browser reported", () => {
    assert.equal(zonePrefMode(""), "browser");
    assert.equal(zonePrefMode("browser"), "browser");
    assert.equal(zonePrefMode(undefined), "browser");
    assert.equal(personZone({ timezone: "", browser_timezone: "America/Phoenix" }, "UTC"), "America/Phoenix");
    // Someone who never chose and whose browser hasn't reported yet: the workspace's.
    assert.equal(personZone({ timezone: "", browser_timezone: "" }, "America/New_York"), "America/New_York");
    assert.equal(personZone({ timezone: "" }, "America/New_York"), "America/New_York");
  });

  test("Workspace default ignores the browser", () => {
    assert.equal(zonePrefMode(ZONE_PREF_WORKSPACE), "workspace");
    assert.equal(personZone({ timezone: "workspace", browser_timezone: "America/Phoenix" }, "Europe/London"), "Europe/London");
  });

  test("anything unknown falls back to the workspace, then UTC", () => {
    assert.equal(personZone({ timezone: "Mars/Olympus_Mons", browser_timezone: "America/Phoenix" }, "Europe/London"), "Europe/London");
    assert.equal(personZone({ timezone: "", browser_timezone: "Not/AZone" }, "Europe/London"), "Europe/London");
    assert.equal(personZone({ timezone: "workspace" }, "Nowhere/Special"), "UTC");
    assert.equal(personZone(null, ""), "UTC");
    assert.equal(personZone(undefined, "Asia/Kolkata"), "Asia/Kolkata");
  });

  test("what the preferences API stores", () => {
    assert.equal(normalizeZonePref(""), ZONE_PREF_BROWSER);
    assert.equal(normalizeZonePref("browser"), ZONE_PREF_BROWSER);
    assert.equal(normalizeZonePref(" workspace "), ZONE_PREF_WORKSPACE);
    assert.equal(normalizeZonePref("America/Phoenix"), "America/Phoenix");
    assert.equal(normalizeZonePref("Not/AZone"), null);
    assert.equal(normalizeZonePref(42), null);
    assert.equal(validZone("America/Phoenix"), true);
    assert.equal(validZone(""), false);
    assert.equal(validZone("x".repeat(80)), false);
  });
});

describe("settingsForUser and the formatters", () => {
  // 18:30 UTC on 1 Dec 2026 is 11:30 in Phoenix (MST all year, no DST).
  const at = "2026-12-01T18:30:00.000Z";

  test("a person who never chose sees their browser's zone, the workspace's zone rides along", () => {
    const s = settingsForUser(workspace, { timezone: "", browser_timezone: "America/Phoenix", date_format: "auto" });
    assert.equal(s.timezone, "America/Phoenix");
    assert.equal(s.workspace_timezone, "UTC");
    assert.equal(formatDateTime(at, s), "Dec 1, 2026, 11:30 AM");
    assert.equal(formatDateTime(at, s, { zone: true }), "Dec 1, 2026, 11:30 AM MST");
    assert.equal(formatDateTime(at, workspace), "Dec 1, 2026, 6:30 PM");
  });

  test("Workspace default and a chosen zone", () => {
    const ws = settingsForUser({ ...workspace, timezone: "America/New_York" }, { timezone: "workspace", browser_timezone: "America/Phoenix" });
    assert.equal(ws.timezone, "America/New_York");
    assert.equal(formatDateTime(at, ws, { zone: true }), "Dec 1, 2026, 1:30 PM EST");
    const chosen = settingsForUser(workspace, { timezone: "Europe/London", browser_timezone: "America/Phoenix" });
    assert.equal(formatDateTime(at, chosen, { zone: true }), "Dec 1, 2026, 6:30 PM GMT");
  });

  test("resolving twice keeps the workspace's own zone", () => {
    const once = settingsForUser({ ...workspace, timezone: "Pacific/Auckland" }, { timezone: "", browser_timezone: "America/Phoenix" });
    const twice = settingsForUser(once, { timezone: "", browser_timezone: "America/Phoenix" });
    assert.equal(twice.workspace_timezone, "Pacific/Auckland");
    assert.equal(twice.timezone, "America/Phoenix");
  });

  test("an instant late in the evening in Phoenix is the next day in UTC", () => {
    const evening = "2026-12-02T05:30:00.000Z"; // 22:30 on 1 Dec in Phoenix
    const phoenix = settingsForUser(workspace, { browser_timezone: "America/Phoenix" });
    assert.equal(formatDate(evening, phoenix), "Dec 1, 2026");
    assert.equal(formatDate(evening, workspace), "Dec 2, 2026");
  });
});

describe("dates that never move with the reader's zone", () => {
  const phoenix = settingsForUser(workspace, { browser_timezone: "America/Phoenix" });
  const auckland = settingsForUser(workspace, { browser_timezone: "Pacific/Auckland" });

  test("a date-only value is the same day in Phoenix, UTC and Auckland", () => {
    for (const s of [phoenix, auckland, workspace]) {
      assert.equal(formatDay("2026-12-01", s), "Dec 1, 2026");
      assert.equal(formatDay("2026-12-01T00:00:00.000Z", s), "Dec 1, 2026");
      assert.equal(formatDayShort("2026-12-01", s), "Dec 1");
    }
  });

  test("a due date is its day in the workspace's zone, whoever reads it", () => {
    // A fixed date ends at the end of that day in the workspace zone (lib/ack-due endOfDayIn):
    // 1 Dec in Phoenix ends at 06:59:59.999 UTC on 2 Dec.
    const az = { ...SETTINGS_DEFAULTS, timezone: "America/Phoenix" };
    const due = "2026-12-02T06:59:59.999Z";
    const aucklandReader = settingsForUser(az, { browser_timezone: "Pacific/Auckland" });
    // Read as an instant in Auckland it would be 2 Dec; as a due date it is 1 Dec for everyone.
    assert.equal(formatDate(due, aucklandReader), "Dec 2, 2026");
    assert.equal(formatDue(due, aucklandReader), "Dec 1, 2026");
    assert.equal(formatDue(due, settingsForUser(az, { timezone: "Europe/London" })), "Dec 1, 2026");
    assert.equal(formatDue(due, settingsForUser(az, { browser_timezone: "America/Phoenix" })), "Dec 1, 2026");
    // Bare workspace settings (an email, a report) read the same day.
    assert.equal(formatDue(due, az), "Dec 1, 2026");
  });

  test("an all-day event is its days in any zone; a timed one is read in the zone given", () => {
    const allDay = { starts_at: "2026-12-01T07:00:00.000Z", ends_at: "2026-12-02T07:00:00.000Z", all_day: true, start_date: "2026-12-01", end_date: "2026-12-01" };
    assert.equal(eventWhen(allDay, "America/Phoenix"), "Tue 1 Dec 2026, all day");
    assert.equal(eventWhen(allDay, "Pacific/Auckland"), "Tue 1 Dec 2026, all day");
    const timed = { starts_at: "2026-12-01T21:00:00.000Z", ends_at: "2026-12-01T22:00:00.000Z", all_day: false, start_date: null, end_date: null };
    assert.equal(eventWhen(timed, "America/Phoenix"), "Tue 1 Dec 2026, 14:00 to 15:00");
  });
});

describe("zone labels and days", () => {
  test("short names: MST, EST/EDT, GMT/BST, CET, UTC", () => {
    assert.equal(zoneAbbr("America/Phoenix", "2026-07-01T12:00:00Z"), "MST");
    assert.equal(zoneAbbr("America/Phoenix", "2026-12-01T12:00:00Z"), "MST");
    assert.equal(zoneAbbr("America/New_York", "2026-07-01T12:00:00Z"), "EDT");
    assert.equal(zoneAbbr("America/New_York", "2026-12-01T12:00:00Z"), "EST");
    assert.equal(zoneAbbr("Europe/London", "2026-12-01T12:00:00Z"), "GMT");
    assert.equal(zoneAbbr("Europe/London", "2026-07-01T12:00:00Z"), "BST");
    assert.equal(zoneAbbr("Europe/Berlin", "2026-12-01T12:00:00Z"), "CET");
    assert.equal(zoneAbbr("UTC"), "UTC");
    assert.equal(zoneAbbr("Not/AZone"), "");
    assert.match(zoneAbbr("Asia/Kolkata", "2026-12-01T12:00:00Z"), /^(IST|GMT\+5:30)$/);
  });

  test("the day and hour on a zone's wall clock", () => {
    const t = "2026-12-02T05:30:00.000Z";
    assert.equal(zonedDay(t, "America/Phoenix"), "2026-12-01");
    assert.equal(zonedDay(t, "UTC"), "2026-12-02");
    assert.equal(zonedDay(t, "bogus"), "2026-12-02");
    assert.equal(zonedHour(t, "America/Phoenix"), 22);
    assert.equal(zonedHour(t, "UTC"), 5);
  });

  test("the recycle bin's labels follow the zone they are given", () => {
    const now = new Date("2026-11-06T22:00:00.000Z"); // 15:00 on 6 Nov in Phoenix
    const at = "2026-11-06T21:02:00.000Z"; // 14:02 in Phoenix
    assert.equal(binWhenLabel(at, now, "America/Phoenix"), "Today, 14:02");
    assert.equal(binWhenLabel(at, now, "UTC"), "Today, 21:02");
    // 03:00 UTC on the 7th is still the 6th (20:00) in Phoenix.
    assert.equal(binWhenLabel("2026-11-06T03:00:00.000Z", new Date("2026-11-07T03:00:00.000Z"), "America/Phoenix"), "Yesterday, 20:00");
    assert.equal(
      binBannerText({ deleted_at: at, deleted_by_name: "Ana Kowalski", purge_at: binPurgeAt(at).toISOString(), legal_hold: false }, now, "America/Phoenix"),
      "Ana Kowalski deleted it today at 14:02. It's deleted for good on 6 Dec unless it's restored."
    );
  });
});
