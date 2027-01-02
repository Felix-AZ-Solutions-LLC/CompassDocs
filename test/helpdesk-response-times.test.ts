// When a reply and a solution are due (RELEASE-TESTING.md 9.7): tickets made
// at a given instant, kept in the database, and their due times as worked out
// by hand on a calendar. Office hours and holidays, half days, two zones, the
// clock change each way, New Year, a leap day, a ticket one minute before
// closing; the same with a pause and a move between the zones, and late
// exactly when the time is up. Then thousands of arrivals over three years
// against a second way of counting. No instant here is today's.
//   npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-response-times.test.ts

import { test, before, after, describe, mock } from "node:test";
import assert from "node:assert/strict";
import { people, stamp, type Person } from "./support/help-harness";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import { pool, getSetting } from "../src/lib/db";
import * as calendars from "../src/lib/helpdesk/calendars";
import { claimSlaEvents } from "../src/lib/helpdesk/db-sla";
import { withTx } from "../src/lib/helpdesk/db-core";
import { addBusinessMinutes, businessMinutesBetween } from "../src/lib/helpdesk/sla";
import { insertTicketTx, updateTicket } from "../src/lib/helpdesk/tickets";
import * as email from "../src/lib/helpdesk/email";
import type { HdBusinessHours, HdStatus, HdTicketPatch } from "../src/lib/helpdesk/types";

const STAMP = stamp("due");
const made = people(STAMP);
let ann: Person;
const team = { london: 0, newYork: 0 };
const calendarIds: number[] = [];
const setIds: number[] = [];
let mail: WorkspaceMailLock | null = null;
const q = async <R = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows as R[];

/** Every team here: a reply in 4 office hours, solved in 16, the office open 9 to 5. */
const REPLY = 240;
const SOLVE = 960;
const WEEKDAYS = [[], ...Array.from({ length: 5 }, () => [{ start: "09:00", end: "17:00" }]), []];
const day = (date: string, name: string, yearly = true, closed_from: string | null = null) => ({ date, name, recurring_yearly: yearly, closed_from, closed_to: null });

before(async () => {
  mail = await lockWorkspaceMail("shared");
  email.setHelpdeskTransportForTests(async () => {});
  await getSetting("__schema_bootstrap__");
  ann = await made.person("ann", "Ann Lee");
  await q("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, 'agent')", [ann.id]);
  const uk = await calendars.createHolidaySet({
    name: `${STAMP} UK`,
    holidays: [day("2020-12-24", "Christmas Eve", true, "13:00"), day("2020-12-25", "Christmas Day"), day("2020-12-26", "Boxing Day"), day("2020-01-01", "New Year's Day"), day("2026-04-06", "Easter Monday", false)],
  });
  const us = await calendars.createHolidaySet({ name: `${STAMP} US`, holidays: [day("2020-01-01", "New Year's Day"), day("2026-11-26", "Thanksgiving", false)] });
  setIds.push(uk.id, us.id);
  for (const [key, timezone, set] of [["london", "Europe/London", uk.id], ["newYork", "America/New_York", us.id]] as const) {
    const c = await calendars.createCalendar({ name: `${STAMP} ${key}`, timezone, schedule: WEEKDAYS, holiday_set_ids: [set] });
    calendarIds.push(c.id);
    team[key] = await made.team(key, [ann.id]);
    await q("UPDATE hd_teams SET calendar_id = $2 WHERE id = $1", [team[key], c.id]);
    calendars.invalidateCalendarCache();
    await calendars.saveTeamSlaTargets(team[key], [{ priority: "normal", first_reply_minutes: REPLY, resolve_minutes: SOLVE, business_hours: 1 }], null);
  }
});

after(async () => {
  mock.timers.reset();
  email.setHelpdeskTransportForTests(null);
  await made.cleanUp();
  await q("DELETE FROM hd_calendars WHERE id = ANY($1)", [calendarIds]);
  await q("DELETE FROM hd_holiday_sets WHERE id = ANY($1)", [setIds]);
  calendars.invalidateCalendarCache();
  await mail?.release(email);
  await pool().end();
});

const arrives = async (teamId: number, when: string) =>
  (await withTx((client) => insertTicketTx(client, { subject: `${STAMP} ${when}`, body: "Help.", requester: { id: null, name: "Rae", email: `rae@${STAMP}.corp.test` }, team_id: teamId, priority: "normal", created_at: new Date(when) }))).id;
const dues = async (id: number) => {
  const r = (await q<{ first_reply_due: string; resolve_due: string }>("SELECT first_reply_due, resolve_due FROM hd_tickets WHERE id = $1", [id]))[0];
  return [r.first_reply_due, r.resolve_due].map((d) => new Date(d).toISOString().slice(0, 16) + "Z");
};
/** An agent's change, made at that instant. */
async function change(id: number, when: string, patch: HdTicketPatch) {
  mock.timers.enable({ apis: ["Date"], now: Date.parse(when) });
  try {
    await updateTicket(id, patch, { id: ann.id, name: ann.name }, { silent: true, fromAutomation: true });
  } finally {
    mock.timers.reset();
  }
}

/** What happens, where, when it arrives, when a reply is due, when it should be solved. Times are UTC; the comment says them on the office wall. */
const CASES: [string, keyof typeof team, string, string, string][] = [
  ["an ordinary Wednesday", "london", "2026-06-10T09:00Z", "2026-06-10T13:00Z", "2026-06-12T09:00Z"], // 10:00; 14:00; Friday 10:00
  ["one minute before closing", "london", "2026-06-10T15:59Z", "2026-06-11T11:59Z", "2026-06-12T15:59Z"], // 16:59; Thu 12:59; Fri 16:59
  ["on the stroke of closing", "london", "2026-06-10T16:00Z", "2026-06-11T12:00Z", "2026-06-12T16:00Z"], // 17:00; Thu 13:00; Fri 17:00
  ["one minute before opening", "london", "2026-06-10T07:59Z", "2026-06-10T12:00Z", "2026-06-11T16:00Z"], // 08:59; 13:00; Thu 17:00
  ["Saturday", "london", "2026-06-13T11:00Z", "2026-06-15T12:00Z", "2026-06-16T16:00Z"], // Mon 13:00; Tue 17:00
  ["the Friday before the clocks go forward", "london", "2026-03-27T16:00Z", "2026-03-30T11:00Z", "2026-03-31T15:00Z"], // 16:00 GMT; Mon 12:00 BST; Tue 16:00 BST
  ["the Friday before the clocks go back", "london", "2026-10-23T15:00Z", "2026-10-26T12:00Z", "2026-10-27T16:00Z"], // 16:00 BST; Mon 12:00 GMT; Tue 16:00 GMT
  ["Christmas Eve, a half day", "london", "2025-12-24T12:00Z", "2025-12-29T12:00Z", "2025-12-30T16:00Z"], // an hour, then Mon and Tue
  ["Christmas Eve, after it closed", "london", "2025-12-24T14:00Z", "2025-12-29T13:00Z", "2025-12-30T17:00Z"],
  ["a minute before closing on New Year's Eve", "london", "2025-12-31T16:59Z", "2026-01-02T12:59Z", "2026-01-05T16:59Z"], // Fri 12:59; Mon 16:59
  ["New Year's Day", "london", "2026-01-01T10:00Z", "2026-01-02T13:00Z", "2026-01-05T17:00Z"],
  ["the day before a leap day", "london", "2024-02-28T16:00Z", "2024-02-29T12:00Z", "2024-03-01T16:00Z"], // Thu the 29th is a working day
  ["the same day in a year without one", "london", "2025-02-28T16:00Z", "2025-03-03T12:00Z", "2025-03-04T16:00Z"],
  ["the Friday before Easter Monday", "london", "2026-04-03T15:30Z", "2026-04-07T11:30Z", "2026-04-08T15:30Z"], // Tue 12:30; Wed 16:30
  ["the Friday before the clocks go forward", "newYork", "2026-03-06T21:00Z", "2026-03-09T16:00Z", "2026-03-10T20:00Z"], // 16:00 EST; Mon 12:00 EDT; Tue 16:00 EDT
  ["the Friday before the clocks go back", "newYork", "2026-10-30T20:00Z", "2026-11-02T17:00Z", "2026-11-03T21:00Z"], // 16:00 EDT; Mon 12:00 EST; Tue 16:00 EST
  ["when only London's clocks have changed", "newYork", "2026-10-23T15:00Z", "2026-10-23T19:00Z", "2026-10-27T15:00Z"], // 11:00; 15:00; Tue 11:00
  ["a minute before closing on New Year's Eve", "newYork", "2025-12-31T21:59Z", "2026-01-02T17:59Z", "2026-01-05T21:59Z"],
  ["New Year in London, still New Year's Eve here", "newYork", "2026-01-01T02:00Z", "2026-01-02T18:00Z", "2026-01-05T22:00Z"], // 21:00 on the 31st
  ["the day before Thanksgiving", "newYork", "2026-11-25T21:00Z", "2026-11-27T17:00Z", "2026-11-30T21:00Z"], // Fri 12:00; Mon 16:00
];

describe("due times worked out by hand", () => {
  for (const [what, where, when, reply, solve] of CASES) {
    test(`${where}: ${what}`, async () => {
      const id = await arrives(team[where], when);
      assert.deepEqual(await dues(id), [reply, solve]);
      assert.equal(await calendars.businessMinutesForTicket({ team_id: team[where] }, new Date(when), new Date(reply)), REPLY);
      assert.equal(await calendars.businessMinutesForTicket({ team_id: team[where] }, new Date(when), new Date(solve)), SOLVE);

      // Late once the time is up, each once, and not a moment before.
      const late = async (now: number) => (await claimSlaEvents(new Date(now), [id])).events.filter((e) => e.kind === "breach").map((e) => e.target);
      assert.deepEqual(await late(Date.parse(reply)), []);
      assert.deepEqual(await late(Date.parse(reply) + 1000), ["first_reply"]);
      assert.deepEqual(await late(Date.parse(solve)), []);
      assert.deepEqual(await late(Date.parse(solve) + 1000), ["resolve"]);
      assert.deepEqual(await late(Date.parse(solve) + 86_400_000), []);
    });
  }
});

describe("the clock stopped, and a move between the offices", () => {
  const paused: [string, string, string, string, string, string][] = [
    // arrives, waits for them from, until; reply due, solved by
    ["over a weekend the clocks change in", "2026-03-27T15:00Z", "2026-03-27T16:00Z", "2026-03-30T09:00Z", "2026-03-30T12:00Z", "2026-03-31T16:00Z"],
    ["over New Year", "2025-12-31T15:00Z", "2025-12-31T16:00Z", "2026-01-02T10:00Z", "2026-01-02T13:00Z", "2026-01-05T17:00Z"],
    ["over a leap day", "2024-02-28T10:00Z", "2024-02-28T11:00Z", "2024-03-01T11:00Z", "2024-03-01T14:00Z", "2024-03-05T10:00Z"],
    ["until after hours", "2026-06-10T09:00Z", "2026-06-10T11:00Z", "2026-06-10T19:00Z", "2026-06-11T10:00Z", "2026-06-12T14:00Z"],
  ];
  for (const [what, when, from, until, reply, solve] of paused) {
    test(`waiting for the requester ${what}: the time used stays used, the rest starts again`, async () => {
      for (const status of ["pending", "on_hold"] as HdStatus[]) {
        const id = await arrives(team.london, when);
        await change(id, from, { status });
        const week = new Date(Date.parse(until) + 7 * 86_400_000);
        assert.deepEqual((await claimSlaEvents(week, [id])).events, [], "never late while it waits");
        await change(id, until, { status: "open" });
        assert.deepEqual(await dues(id), [reply, solve], status);
      }
    });
  }

  test("moved to the other office: what London used counts, and New York's hours and clocks do the rest", async () => {
    // Arrives at 10:00 in London and moves at noon (07:00 in New York): two of the four hours are used.
    const june = await arrives(team.london, "2026-06-10T09:00Z");
    await change(june, "2026-06-10T11:00Z", { team_id: team.newYork });
    assert.deepEqual(await dues(june), ["2026-06-10T15:00Z", "2026-06-11T19:00Z"]); // 11:00; Thu 15:00
    // The Friday between the two clock changes of March: New York has had its own, London changes on Sunday.
    const march = await arrives(team.london, "2026-03-27T16:00Z");
    await change(march, "2026-03-27T17:00Z", { team_id: team.newYork });
    assert.deepEqual(await dues(march), ["2026-03-27T20:00Z", "2026-03-31T16:00Z"]); // three hours from 13:00 EDT; then 4 + 8 + 3
    // And over New Year, which both offices keep.
    const eve = await arrives(team.newYork, "2025-12-31T21:00Z");
    await change(eve, "2025-12-31T22:00Z", { team_id: team.london });
    assert.deepEqual(await dues(eve), ["2026-01-02T12:00Z", "2026-01-05T16:00Z"]);
  });

  test("a holiday added while a ticket is running moves its due; taken out, it moves back", async () => {
    const id = await arrives(team.london, "2026-06-10T15:59Z");
    const was = await dues(id);
    mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-06-10T16:30Z") });
    try {
      const added = await calendars.addHolidays(setIds[0], [day("2026-06-11", "Away day", false)]);
      assert.deepEqual(await dues(id), ["2026-06-12T11:59Z", "2026-06-15T15:59Z"]);
      await calendars.deleteHoliday(setIds[0], added!.added[0].id);
      assert.deepEqual(await dues(id), was);
    } finally {
      mock.timers.reset();
    }
  });
});

test("arrivals over three years, against a count of the quarter hours the office is open", async () => {
  const wall = (tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", weekday: "short", month: "2-digit", day: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const QUARTER = 15 * 60_000;
  const START = Date.parse("2024-01-01T00:00Z");
  const quarters = (Date.parse("2027-02-01T00:00Z") - START) / QUARTER;
  const night: HdBusinessHours = {
    ...(await calendars.hoursForTeam(team.newYork)),
    // Saturday night to four on Sunday: the shift the clock changes in.
    schedule: [[], [], [], [], [], [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "17:00" }], [{ start: "20:00", end: "04:00" }]],
  };
  const offices: [string, HdBusinessHours][] = [["London", await calendars.hoursForTeam(team.london)], ["New York", await calendars.hoursForTeam(team.newYork)], ["New York by night", night]];
  for (const [name, hours] of offices) {
    // The simplest way to know whether an office is open: look at its wall clock, every quarter of an hour.
    const f = wall(hours.timezone);
    const openNow = (t: number): boolean => {
      const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
      const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
      const hm = `${p.hour}:${p.minute}`;
      const closed = hours.holidayRanges!.some((h) => (h.yearly ? h.date.slice(5) === `${p.month}-${p.day}` : h.date === `${p.year}-${p.month}-${p.day}`) && hm >= (h.from ?? "00:00"));
      if (closed) return false;
      return hours.schedule![dow].some((i) => (i.end > i.start ? hm >= i.start && hm < i.end : hm >= i.start)) || hours.schedule![(dow + 6) % 7].some((i) => i.end <= i.start && hm < i.end);
    };
    const upTo = new Int32Array(quarters + 1); // open quarters before quarter i
    for (let i = 0; i < quarters; i++) upTo[i + 1] = upTo[i] + (openNow(START + i * QUARTER) ? 1 : 0);
    const last = quarters - 40 * 96; // leave room for the longest wait
    let n = 0;
    for (let i = 0; i < last; i += 11) {
      const from = START + i * QUARTER;
      for (const minutes of [REPLY, SOLVE]) {
        const due = addBusinessMinutes(from, minutes, hours).getTime();
        const j = (due - START) / QUARTER;
        const at = `${name}: ${new Date(from).toISOString()} + ${minutes} min gives ${new Date(due).toISOString()}`;
        // That many quarters open up to the due, and the one just before it is open: no later than it has to be.
        assert.ok(Number.isInteger(j) && upTo[j] - upTo[i] === minutes / 15 && upTo[j] - upTo[j - 1] === 1, at);
        assert.equal(businessMinutesBetween(from, due, hours), minutes, at);
        n++;
      }
    }
    assert.ok(n > 15_000, `${name}: ${n} checked`);
  }
});
