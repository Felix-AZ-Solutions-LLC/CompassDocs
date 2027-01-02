// A server that starts on the sample company (test/sample) has nothing to
// do: no rule runs on an old ticket, nobody is reminded, nothing opens,
// closes, moves or is thrown away, and no mail is written. Otherwise each
// check that loads it would begin with a storm, and the counts before and
// after an update (RELEASE-TESTING.md 3.7) would never match.
//
// Everything the server does by itself every minute and every hour runs here
// once, as if it had just started and again an hour later, and every table
// must hold what it held. The sweeps read the clock of the process and the
// database's, so both are set to one moment here, a Monday morning in the
// week after the clocks change: what this says can't depend on the day.
//
// Run: npm run test:integration -- test/sample-company-quiet.test.ts

import { edition } from "./support/ee-stub";
import { after, before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";
import { buildCompany, type Company } from "./sample/build";
import { COMPANY, SIZE, TICKETS } from "./sample/company";
import { counts } from "./sample/counts";
import { addDays, dayOf } from "./sample/kit";
import { loadCompany } from "./sample/load";
import { expectedReport } from "./sample/report";

edition.features = ["helpdesk", "policy_ack", "training"];

/* eslint-disable @typescript-eslint/no-require-imports */
const lib = () => require("../src/lib/db") as typeof import("../src/lib/db");
const periodic = () => require("../src/lib/periodic") as typeof import("../src/lib/periodic");
/* eslint-enable @typescript-eslint/no-require-imports */

const NOW = Date.parse("2028-03-27T07:40:00Z");

const url = process.env.DATABASE_URL!;
const uploads = process.env.COMPASSDOCS_UPLOAD_DIR!;
let company: Company;
let db: Client;

/** What the server keeps about its own work, and nothing about the company. */
const ITS_OWN = [
  "settings", "diag_jobs", "diag_events", "diag_starts", "plan_usage_daily", "plan_active_users",
  "hd_automation_quiet", // which quiet tickets a rule has looked at
  "compliance_snapshots", "training_snapshots", // the month's sealed record, due with the first start
  "audit_log", // looked at on its own
];

/** Every table's content, as one hash each. */
async function everything(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const { t } of (await db.query<{ t: string }>("SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' ORDER BY 1")).rows) {
    if (ITS_OWN.includes(t)) continue;
    const { rows } = await db.query<{ n: string; h: string }>(`SELECT count(*) AS n, md5(COALESCE(string_agg(h, '' ORDER BY h), '')) AS h FROM (SELECT md5(x::text) AS h FROM "${t}" x) y`);
    out[t] = `${rows[0].n} rows, ${rows[0].h}`;
  }
  return out;
}

/** Process and database at one moment. (The database's own now() is asked only where nothing else is called that.) */
async function clock(at: number): Promise<void> {
  if (!db) {
    db = new Client({ connectionString: url });
    await db.connect();
    await db.query(`ALTER DATABASE "${new URL(url).pathname.slice(1)}" SET search_path = public, pg_catalog`);
    mock.timers.enable({ apis: ["Date"], now: at });
  }
  mock.timers.setTime(at);
  await db.query(`CREATE OR REPLACE FUNCTION public.now() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT '${new Date(at).toISOString()}'::timestamptz $$`);
}

/** What src/instrumentation.ts runs each minute and each hour, apart from backups and the work for other systems (none is connected). */
const JOBS: Record<string, (now: Date) => Promise<unknown>> = {
  reviews: async () => (await import("../src/lib/reviews")).remindDueReviews(),
  "weekly digest": async () => (await import("../src/lib/digest")).maybeSendWeeklyDigests(),
  "notification digests": async () => (await import("../src/lib/notify-policy")).sendNotificationDigests(),
  training: async () => (await import("../src/lib/training")).trainingHourly(),
  "read confirmations": async () => (await import("../src/lib/compliance")).complianceHourly(),
  reports: async () => assert.deepEqual((await periodic().runPeriodic()).failed, []),
  maintenance: async () => lib().runDbMaintenance(),
  newsletters: async () => (await import("../src/lib/newsletter-scheduler")).sendDueNewsletters(),
  announcements: async () => (await import("../src/lib/announcements")).announcementTick(),
  "newsletter delivery": async () => (await import("../src/lib/newsletter-delivery")).newsletterDeliveryTick(),
  "outgoing mail": async () => (await import("../src/lib/mail-outbox")).outboxTick(),
  "document schedules": async () => (await import("../src/lib/doc-schedule")).runDueDocSchedules(),
  status: async () => (await import("../src/lib/status")).refreshDueStatuses(""),
  helpdesk: (now) => sweep(now),
  "confirmation notices": async () => (await import("../src/lib/compliance")).deliverAckNotices({ origin: "" }),
};

/** The desk's whole minute. Past its license check, which no test can answer here (the import it makes is out of the stub's reach). */
async function sweep(now: Date): Promise<void> {
  for (const s of periodic().HELPDESK_SWEEPS) await s.run(now);
}

before(async () => {
  await clock(NOW);
  company = await loadCompany({ db: url, uploads });
  await lib().getSetting("site_name"); // the start itself finishes the product's own first pages
});
after(async () => {
  await db.end();
  await lib().pool().end();
});

/** What is ahead on purpose. Everything else in the sample has happened. */
const AHEAD = [
  "announcements.publish_at", "doc_shares.expires_at", "documents.ack_next_recert_at", "documents.archive_at", "documents.publish_at", "documents.review_due_at",
  "hd_on_call.ends_at", "hd_on_call.starts_at", "hd_recurring.next_run_at", "hd_ticket_checklist_items.due_at", "hd_ticket_events.ends_at", "hd_ticket_events.ready_at",
  "hd_ticket_events.starts_at", "hd_tickets.first_reply_due", "hd_tickets.parked_until", "hd_tickets.resolve_due", "hd_workflow_steps.due_at", "policy_assignments.due_at", "training_assignments.due_at",
];

describe("a server that starts on the sample company", () => {
  test("whenever it is made: nothing has happened yet that is still to come, and nothing falls due within a day", async () => {
    const roles = new Map((await db.query<{ key: string; id: number }>("SELECT key, id FROM roles")).rows.map((r) => [r.key, r.id]));
    // A night in the holidays, a Sunday, Mondays for what came in over the weekend, both clock changes, a leap day, a year end.
    for (const at of ["2027-01-02T02:13", "2027-08-22T21:59", "2027-06-14T15:13", "2027-11-29T09:00", "2027-03-28T00:59", "2027-10-31T00:30", "2028-02-29T22:30", "2026-12-31T23:10"]) {
      const now = Date.parse(`${at}:00Z`);
      const c = await buildCompany(now, roles);
      const ahead = [...c.tables.rows].flatMap(([table, rows]) => rows.flatMap((r) => Object.entries(r).filter(([k, v]) => typeof v === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) && Date.parse(v) > now && !AHEAD.includes(`${table}.${k}`)).map(([k, v]) => `${table}.${k} ${v}`)));
      assert.deepEqual(ahead, [], at);
      const soon = c.tickets.filter((k) => !k.solved && k.status !== "pending" && k.status !== "on_hold" && [k.first ? null : k.firstDue, k.resolveDue].some((d) => d && d > now - 3_600_000 && d < now + 86_400_000));
      assert.deepEqual(soon.map((k) => k.id), [], at);
      assert.equal(c.tickets.length, SIZE.tickets, at);
    }
  });

  test("changes nothing in its first hour", async () => {
    const was = await everything();
    const counted = await counts({ db: url, uploads });
    const logged = (await db.query("SELECT max(id) AS id FROM audit_log")).rows[0].id;
    for (const at of [NOW, NOW + 3_600_000]) {
      await clock(at);
      for (const run of Object.values(JOBS)) await run(new Date(at));
    }
    const is = await everything();
    assert.deepEqual(Object.keys(was).filter((t) => was[t] !== is[t]).map((t) => `${t}: ${was[t]} → ${is[t]}`), []);
    assert.deepEqual(await counts({ db: url, uploads }), counted);
    assert.deepEqual((await db.query("SELECT action FROM audit_log WHERE id > $1", [logged])).rows.map((r) => r.action), ["ack.snapshot"]);
  });

  test("but it does look: one ticket made late is seen", async () => {
    await db.query("UPDATE hd_tickets SET resolve_due = public.now() - interval '1 minute', resolve_breached_at = NULL WHERE id = $1", [TICKETS.mergeTarget]);
    await sweep(new Date());
    assert.ok((await db.query("SELECT resolve_breached_at AS at FROM hd_tickets WHERE id = $1", [TICKETS.mergeTarget])).rows[0].at);
  });

  test("and its reports add up today as well", async () => {
    await db.query("UPDATE hd_tickets SET resolve_due = $2, resolve_breached_at = $3 WHERE id = $1", [TICKETS.mergeTarget, company.tickets[TICKETS.mergeTarget - 1001].row.resolve_due, company.tickets[TICKETS.mergeTarget - 1001].row.resolve_breached_at]);
    const { reportSummary } = require("../src/lib/helpdesk/reports") as typeof import("../src/lib/helpdesk/reports"); // eslint-disable-line @typescript-eslint/no-require-imports
    const today = dayOf(company.now, COMPANY.timezone);
    const from = addDays(today, -89);
    const want = expectedReport(company, from, today);
    const said = await reportSummary({ from, to: today }, { now: company.now });
    const keys = ["created", "solved", "first_reply_median_minutes", "resolution_median_minutes", "sla_met_percent", "csat_percent", "csat_average", "csat_responses"] as const;
    assert.deepEqual(Object.fromEntries(keys.map((k) => [k, said[k]])), Object.fromEntries(keys.map((k) => [k, want[k]])));
  });
});
