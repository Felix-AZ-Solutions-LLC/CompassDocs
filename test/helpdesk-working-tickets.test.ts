// Helpdesk 1.29.8, "Working tickets": the reply box's formatting and what of it the email carries, Preview, On hold
// until a day, a reply saved as a canned response, and a ticket for a caller without an account. Undo on Send and Solve
// has its own file (helpdesk-undo-send).
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-working-tickets.test.ts

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import Module from "node:module";
import path from "node:path";
import { pool, getSetting, createSession } from "../src/lib/db";
import { newToken } from "../src/lib/password";
import { fixtureQuery } from "./support/retry";

// --- The request scope outside Next ------------------------------------------

let currentRequest: Request | null = null;

function cookieJar(): Map<string, string> {
  const jar = new Map<string, string>();
  for (const part of (currentRequest?.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim()));
  }
  return jar;
}

const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.helpdesk-working-tickets.virtual.js");
const EE_STUB = path.join(__dirname, "stubs", "ee.helpdesk-working-tickets.virtual.js");
const EE_REAL = path.join(__dirname, "..", "src", "lib", "ee");
{
  const headers = new Module(HEADERS_STUB);
  headers.filename = HEADERS_STUB;
  headers.loaded = true;
  headers.exports = {
    headers: async () => new Headers(currentRequest?.headers ?? {}),
    cookies: async () => {
      const jar = cookieJar();
      return {
        get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        has: (name: string) => jar.has(name),
      };
    },
    draftMode: async () => ({ isEnabled: false }),
  };
  require.cache[HEADERS_STUB] = headers;
  const ee = new Module(EE_STUB);
  ee.filename = EE_STUB;
  ee.loaded = true;
  ee.exports = { ee: () => ({ present: true, features: ["helpdesk"] }), eePresent: () => true, featureEnabled: async (f: string) => f === "helpdesk", featureEnforced: async (f: string) => f === "helpdesk", featureEnabledFrom: (f: string) => f === "helpdesk", featureEnforcedFrom: (f: string) => f === "helpdesk" };
  require.cache[EE_STUB] = ee;
  const loader = Module as unknown as { _resolveFilename: (r: string, p: { filename?: string } | null, ...rest: unknown[]) => string };
  const orig = loader._resolveFilename;
  loader._resolveFilename = function (r: string, p: { filename?: string } | null, ...rest: unknown[]) {
    if (r === "next/headers") return HEADERS_STUB;
    if (r === "@/lib/ee") return EE_STUB;
    if ((r === "./ee" || r === "../ee") && p?.filename && path.resolve(path.dirname(p.filename), r) === EE_REAL) return EE_STUB;
    return orig.call(this, r, p, ...rest);
  };
}

/* eslint-disable @typescript-eslint/no-require-imports */
const tickets = require("../src/lib/helpdesk/tickets") as typeof import("../src/lib/helpdesk/tickets");
const roles = require("../src/lib/helpdesk/roles") as typeof import("../src/lib/helpdesk/roles");
const notify = require("../src/lib/helpdesk/notify") as typeof import("../src/lib/helpdesk/notify");
const email = require("../src/lib/helpdesk/email") as typeof import("../src/lib/helpdesk/email");
const shutdown = require("../src/lib/shutdown") as typeof import("../src/lib/shutdown");
const undoSend = require("../src/lib/helpdesk/undo-send") as typeof import("../src/lib/helpdesk/undo-send");
const settings = require("../src/lib/helpdesk/settings") as typeof import("../src/lib/helpdesk/settings");
const messages = require("../src/lib/helpdesk/messages") as typeof import("../src/lib/helpdesk/messages");
const holdRoute = require("../src/app/api/helpdesk/tickets/[number]/hold/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/hold/route");
const previewRoute = require("../src/app/api/helpdesk/tickets/[number]/reply-preview/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/reply-preview/route");
const ticketsRoute = require("../src/app/api/helpdesk/tickets/route") as typeof import("../src/app/api/helpdesk/tickets/route");
const requesterChange = require("../src/lib/helpdesk/requester-change") as typeof import("../src/lib/helpdesk/requester-change");
const park = require("../src/lib/helpdesk/desk-calendar-park") as typeof import("../src/lib/helpdesk/desk-calendar-park");
const replyFormat = require("../src/lib/helpdesk/reply-format") as typeof import("../src/lib/helpdesk/reply-format");
const ticketRoute = require("../src/app/api/helpdesk/tickets/[number]/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/route");
const prefsRoute = require("../src/app/api/helpdesk/me/notification-prefs/route") as typeof import("../src/app/api/helpdesk/me/notification-prefs/route");
const eventRoute = require("../src/app/api/helpdesk/tickets/[number]/event/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/event/route");
const messagesRoute = require("../src/app/api/helpdesk/tickets/[number]/messages/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/messages/route");
/* eslint-enable @typescript-eslint/no-require-imports */

import type { HdTicket } from "../src/lib/helpdesk/types";

import { insertLink, linkAddress, toggleList, toggleMark } from "../src/components/helpdesk/desk/ticket/format";
import { holdChoices, readHoldUntil } from "../src/lib/helpdesk/hold-until-shared";
import { withNamePlaceholder } from "../src/lib/helpdesk/canned-shared";
import { placeIn } from "../src/components/helpdesk/desk/ticket/after-solve";
import { canMove, movedTimes, spotStart, timesOf, type CalItem } from "../src/components/helpdesk/desk/calendar/calendar-model";
import { defaultPrefs, resolvePrefs } from "../src/lib/helpdesk/notify-prefs-shared";

type AnyHandler = (req: Request, ctx?: any) => Promise<Response>;

async function call(handler: AnyHandler, req: Request, params?: Record<string, string>): Promise<{ status: number; body: any }> {
  currentRequest = req;
  try {
    const res = params ? await handler(req, { params: Promise.resolve(params) }) : await handler(req);
    let body: any = null;
    try {
      body = await res.clone().json();
    } catch {
      /* not JSON */
    }
    return { status: res.status, body };
  } finally {
    currentRequest = null;
  }
}

function req(url: string, session: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { cookie: `compass_session=${session}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

// --- Fixtures ----------------------------------------------------------------------

const STAMP = `hdwt-${Date.now()}-${process.pid}`;
interface Person {
  id: number;
  session: string;
  name: string;
  email: string;
}
const P: Record<string, Person> = {};
const personIds: number[] = [];
const roleIds: number[] = [];
const teamIds: number[] = [];
const ticketIds: number[] = [];
let A = 0;
let before_: Awaited<ReturnType<typeof settings.getHelpdeskSettings>>;
const mails: { to: string; subject: string; html?: string; text?: string }[] = [];

async function person(key: string, name: string): Promise<Person> {
  const addr = `${STAMP}-${key}@example.test`;
  const r = await fixtureQuery(`INSERT INTO users (username, name, email, role, status) VALUES ($1, $2, $3, 'viewer', 'active') RETURNING id`, [`${STAMP}-${key}`, name, addr]);
  const id = r.rows[0].id as number;
  const session = newToken();
  await createSession(session, id, new Date(Date.now() + 3_600_000).toISOString());
  personIds.push(id);
  P[key] = { id, session, name, email: addr };
  return P[key];
}

async function team(name: string, members: [string, "agent" | "lead"][]): Promise<number> {
  const r = await fixtureQuery("INSERT INTO hd_teams (name) VALUES ($1) RETURNING id", [`${STAMP} ${name}`]);
  const id = r.rows[0].id as number;
  teamIds.push(id);
  for (const [k, role] of members) await pool().query("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, $3)", [id, P[k].id, role]);
  return id;
}

async function raise(teamId: number, subject: string): Promise<HdTicket> {
  const t = await tickets.createTicket(
    {
      subject,
      body: "The shared drive opens read-only since this morning.",
      requester: { id: P.req.id, name: P.req.name, email: P.req.email },
      team_id: teamId,
      answers: {} as never,
    } as never,
    { silent: true, actorId: P.req.id, actorName: P.req.name }
  );
  ticketIds.push(t.id);
  return (await tickets.getTicketById(t.id))!;
}

const post = (who: Person, n: number, body: Record<string, unknown>) =>
  call(messagesRoute.POST as AnyHandler, req(`/api/helpdesk/tickets/${n}/messages`, who.session, body), { number: String(n) });
/** The wait is over. */
const later = () => new Date(Date.now() + 60_000);
const mailed = async () => {
  await new Promise((r) => setTimeout(r, 150));
  return mails.filter((m) => m.to.includes(P.req.email)).length;
};
const statusOf = async (id: number) => (await tickets.getTicketById(id))!.status;
const customer = (id: number, body = "Still broken here.") =>
  messages.addMessage(id, { kind: "public", body, author: { id: P.req.id, name: P.req.name, email: P.req.email }, via: "portal", asRequester: true });

let mailLock: WorkspaceMailLock | null = null;

before(async () => {
  // This file's tickets send helpdesk mail through the workspace's mail configuration (test/support/mail-lock).
  mailLock = await lockWorkspaceMail("shared");
  await getSetting("__schema_bootstrap__");
  await pool().query(roles.HD_ROLES_SCHEMA);
  for (const [k, n] of [
    ["req", "Daniel Okafor"],
    ["sam", "Sam Lee"],
    ["ana", "Ana Kowalski"],
    ["other", "Otto Other"],
  ] as const) {
    await person(k, n);
  }
  const role = await fixtureQuery("INSERT INTO roles (key, name) VALUES ($1, $1) RETURNING id", [`${STAMP}-request`]);
  roleIds.push(role.rows[0].id);
  await fixtureQuery("INSERT INTO role_permissions (role_id, permission) VALUES ($1, 'helpdesk.request')", [role.rows[0].id]);
  for (const id of personIds) await fixtureQuery("INSERT INTO role_assignments (role_id, user_id, scope_type) VALUES ($1, $2, 'global')", [role.rows[0].id, id]);
  for (const [k, r] of [["sam", "agent"], ["ana", "agent"], ["other", "agent"]] as const) {
    await pool().query("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role", [P[k].id, r]);
  }
  A = await team("IT", [["sam", "agent"], ["ana", "agent"]]);
  await team("Facilities", [["other", "agent"]]);
  notify.setAgentDeliverySpyForTests(() => {});
  email.setHelpdeskTransportForTests(async (m) => {
    mails.push(m as never);
  });
  before_ = await settings.getHelpdeskSettings();
  await settings.saveHelpdeskSettings({ undo_send_seconds: 8 });
});

after(async () => {
  // The timers of what still waits: this process is done with them.
  await shutdown.appDrain(Date.now() + 5_000);
  await settings.saveHelpdeskSettings({ undo_send_seconds: before_.undo_send_seconds });
  notify.setAgentDeliverySpyForTests(null);
  email.setHelpdeskTransportForTests(null);
  await pool().query("DELETE FROM hd_attachments WHERE uploaded_by = ANY($1)", [personIds]);
  await pool().query("DELETE FROM hd_ticket_presence WHERE ticket_id = ANY($1) OR user_id = ANY($2)", [ticketIds, personIds]);
  await pool().query("DELETE FROM hd_message_send_ids WHERE ticket_id = ANY($1) OR user_id = ANY($2)", [ticketIds, personIds]);
  await pool().query("DELETE FROM hd_tickets WHERE id = ANY($1)", [ticketIds]);
  await pool().query("DELETE FROM hd_teams WHERE id = ANY($1)", [teamIds]);
  await pool().query("DELETE FROM audit_log WHERE actor_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM notifications WHERE user_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM sessions WHERE user_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM hd_agent_roles WHERE user_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM role_assignments WHERE user_id = ANY($1)", [personIds]);
  await pool().query("DELETE FROM roles WHERE id = ANY($1)", [roleIds]);
  await pool().query("DELETE FROM users WHERE id = ANY($1)", [personIds]);
  await mailLock?.release(email);
  await pool().end();
});

const hold = (who: Person, n: number, until: unknown) => call(holdRoute.POST as AnyHandler, req(`/api/helpdesk/tickets/${n}/hold`, who.session, { until }), { number: String(n) });
const lastLine = async (id: number) => (await pool().query("SELECT kind, body FROM hd_messages WHERE ticket_id = $1 ORDER BY id DESC LIMIT 1", [id])).rows[0];

describe("formatting buttons", () => {
  const at = (s: string) => {
    const start = s.indexOf("[");
    const end = s.indexOf("]") - 1;
    return { text: s.replace(/[[\]]/g, ""), start, end };
  };
  const show = (e: { text: string; start: number; end: number }) => `${e.text.slice(0, e.start)}[${e.text.slice(e.start, e.end)}]${e.text.slice(e.end)}`;

  test("bold and italic go on and off, spaces stay outside, and a mark never spans lines", () => {
    assert.equal(show(toggleMark(at("say [hello ]there"), "**")), "say **[hello]** there");
    assert.equal(show(toggleMark(toggleMark(at("say [hello] there"), "**"), "**")), "say [hello] there");
    assert.equal(show(toggleMark(at("[_x y_]"), "_")), "[x y]");
    assert.equal(show(toggleMark(at("a []b"), "_")), "a _[]_b");
    assert.equal(toggleMark(at("[- one\ntwo]"), "**").text, "- **one**\n**two**");
  });

  test("a list, and off again", () => {
    const l = toggleList(at("Do this:\n[one\ntwo]"));
    assert.equal(l.text, "Do this:\n\n- one\n- two");
    assert.equal(toggleList(l).text, "Do this:\n\none\ntwo");
    assert.equal(toggleList(at("[]")).text, "- ");
    assert.equal(toggleList(at("- one\n[two]")).text, "- one\n- two");
  });

  test("link addresses", () => {
    assert.equal(linkAddress("example.com/a"), "https://example.com/a");
    assert.equal(linkAddress("sam@example.com"), "mailto:sam@example.com");
    for (const bad of ["", "javascript:alert(1)", "data:text/html,x", "hello", "a b.com", "https://x.com/)"]) assert.equal(linkAddress(bad), null, bad);
    assert.equal(insertLink({ text: "see  now", start: 4, end: 4 }, "https://x.com", "the [guide]").text, "see [the guide](https://x.com) now");
  });
});

describe("the reply's email", () => {
  const { replyHtml } = replyFormat;
  test("bold, italic, lists and links come through; everything else is text", () => {
    assert.equal(replyHtml("Hi **Dana**,\n\n- _one_\n- two\n\n[guide](https://x.com/a?b=1&c=2)"), 'Hi <strong>Dana</strong>,<br><br>• <em>one</em><br>• two<br><br><a href="https://x.com/a?b=1&amp;c=2">guide</a>');
    assert.equal(replyHtml("2 * 3 * 4 and snake_case_name"), "2 * 3 * 4 and snake_case_name");
    assert.equal(replyHtml("\\*\\*not\\*\\*"), "**not**");
  });
  test("nothing else can become a tag", () => {
    for (const evil of ["<img src=x onerror=alert(1)>", "**<script>x</script>**", '[<b>x</b>](https://x.com/"onclick="y)', "[x](javascript:alert(1))", "\uE0040\uE005 \uE000x", '[a"b](https://x.com/<i>)']) {
      const out = replyHtml(evil);
      assert.doesNotMatch(out.replace(/<\/?(strong|em)>|<br>|<a href="https:\/\/[^"<>]*">|<\/a>/g, ""), /[<>]/, evil);
      assert.doesNotMatch(out, /href="(?!https?:|mailto:)/);
    }
  });
  test("a long run of marks stays quick", () => {
    const t0 = Date.now();
    for (const s of ["*", "_", "**a", "[", "[a](", "- ", "* a"]) replyHtml(s.repeat(Math.floor(16_000 / s.length)));
    assert.ok(Date.now() - t0 < 3_000);
  });

  test("Preview is the mail the reply sends, and sends nothing", async () => {
    const t = await raise(A, "Preview");
    const m0 = await mailed();
    const body = "Try **this** first.";
    const go = (who: Person) => call(previewRoute.POST as AnyHandler, req(`/api/helpdesk/tickets/${t.number}/reply-preview`, who.session, { body }), { number: String(t.number) });
    const p = await go(P.sam);
    assert.equal(p.status, 200, JSON.stringify(p.body));
    assert.equal(p.body.to, P.req.email);
    assert.match(p.body.html, /Try <strong>this<\/strong> first\./);
    assert.equal(await mailed(), m0);
    assert.equal((await go(P.other)).status, 404);
    assert.equal((await go(P.req)).status, 403);
    assert.equal((await post(P.sam, t.number, { kind: "public", body })).status, 201);
    assert.equal(await mailed(), m0 + 1);
    const sent = mails[mails.length - 1];
    assert.match(sent.html!, /Try <strong>this<\/strong> first\./);
    assert.match(sent.text!, /Try this first\./);
    // What a customer writes stays text in the mails it is quoted in.
    assert.doesNotMatch(sent.html!, /message_source/);
  });

  test("a reply saved for next time greets the next customer", () => {
    assert.equal(withNamePlaceholder("Hi Daniel,\nDaniel can wait.", "Daniel Okafor"), "Hi {{requester.first_name}},\nDaniel can wait.");
    assert.equal(withNamePlaceholder("Hi Danielle,", "Daniel Okafor"), "Hi Danielle,");
  });
});

describe("On hold until", () => {
  const hours = { timezone: "America/New_York", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00", holidays: ["2027-01-01"] };
  test("the days offered open with the team, in the agent's zone, and skip what is shut", () => {
    // Wednesday 30 December 2026, 15:00 in New York.
    const wed = Date.parse("2026-12-30T20:00:00Z");
    assert.deepEqual(holdChoices(wed, "America/New_York", hours), [
      { label: "Tomorrow", when: "Thu 31 Dec, 09:00", at: "2026-12-31T14:00:00.000Z" },
      { label: "Monday", when: "Mon 4 Jan 2027, 09:00", at: "2027-01-04T14:00:00.000Z" },
      { label: "In a week", when: "Wed 6 Jan 2027, 09:00", at: "2027-01-06T14:00:00.000Z" },
    ]);
    // Thursday: tomorrow is a holiday, then the weekend: Monday, once.
    assert.deepEqual(holdChoices(wed + 86_400_000, "America/New_York", hours).map((c) => [c.label, c.at]), [
      ["Monday", "2027-01-04T14:00:00.000Z"],
      ["In a week", "2027-01-07T14:00:00.000Z"],
    ]);
    // An agent in Tokyo reads the team's opening in their own time.
    const tokyo = holdChoices(wed, "Asia/Tokyo", hours)[0];
    assert.deepEqual([tokyo.label, tokyo.when], ["Monday", "Mon 4 Jan 2027, 23:00"]);
  });
  test("a chosen day, and what is refused", () => {
    const now = Date.parse("2026-12-30T20:00:00Z");
    const read = (v: unknown) => readHoldUntil(v, now, "America/New_York", hours);
    assert.deepEqual(read("2027-01-05"), { ok: true, at: Date.parse("2027-01-05T14:00:00Z") });
    assert.deepEqual(read("2027-01-02"), { ok: true, at: Date.parse("2027-01-02T14:00:00Z") }, "a Saturday: 9 in the morning");
    for (const bad of ["2026-12-30", "2026-12-01", "2029-01-01", "tomorrow", "", null, 5, "2027-02-31"]) assert.equal(read(bad).ok, false, String(bad));
  });

  test("a reply that holds: out of the queue, back that morning, its owner told", async () => {
    const t = await raise(A, "Part ordered");
    await tickets.updateTicket(t.id, { assignee_id: P.sam.id }, { id: P.sam.id, name: "Sam Lee" }, {});
    const until = new Date(Date.now() + 3 * 86_400_000).toISOString();
    assert.equal((await post(P.sam, t.number, { kind: "public", body: "x", then_status: "open", hold_until: until })).status, 400);
    const r = await post(P.sam, t.number, { kind: "public", body: "The part is on its way.", then_status: "on_hold", hold_until: until, undo: true });
    assert.equal(r.status, 202, JSON.stringify(r.body));
    assert.equal(await statusOf(t.id), "new");
    await undoSend.deliver(r.body.pending.id, later());
    const held = (await tickets.getTicketById(t.id))!;
    assert.equal(held.status, "on_hold");
    assert.equal(new Date(held.parked_until!).toISOString(), until);
    assert.equal(held.park_reason, "until");
    assert.match((await lastLine(t.id)).body, /^Sam Lee put the ticket on hold until /);
    assert.deepEqual((await park.parkSweep(new Date(), { only: [t.id] })).woke, []);
    assert.deepEqual((await park.parkSweep(new Date(Date.now() + 4 * 86_400_000), { only: [t.id] })).woke, [t.id]);
    assert.equal(await statusOf(t.id), "open");
    assert.equal((await lastLine(t.id)).body, "Back from on hold: the day it was put away until came");
    const bell = await pool().query("SELECT title FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 1", [P.sam.id]);
    assert.equal(bell.rows[0]?.title, `#${t.number}: Back from on hold`);
  });

  test("on its own, another day, and sooner when the customer writes; rights and closed tickets", async () => {
    const t = await raise(A, "Hold");
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    const got = await call(holdRoute.GET as AnyHandler, req(`/api/helpdesk/tickets/${t.number}/hold`, P.sam.session), { number: String(t.number) });
    assert.equal(got.status, 200);
    assert.ok(got.body.choices.length >= 1);
    assert.equal((await hold(P.other, t.number, day(2))).status, 404);
    assert.equal((await hold(P.req, t.number, day(2))).status, 403);
    assert.equal((await hold(P.sam, t.number, "soon")).status, 400);
    assert.equal((await hold(P.sam, t.number, day(2))).status, 200);
    assert.equal((await hold(P.sam, t.number, day(5))).status, 200);
    const h = (await tickets.getTicketById(t.id))!;
    assert.equal(Math.round((Date.parse(new Date(h.parked_until!).toISOString()) - Date.now()) / 86_400_000), 5);
    assert.equal((await pool().query("SELECT count(*)::int AS n FROM hd_ticket_parkings WHERE ticket_id = $1 AND woke_at IS NULL", [t.id])).rows[0].n, 1);
    await customer(t.id, "Any news?");
    assert.equal(await statusOf(t.id), "open");
    await tickets.updateTicket(t.id, { status: "solved" }, { id: P.sam.id, name: "Sam Lee" }, {});
    assert.equal((await hold(P.sam, t.number, day(2))).status, 409);
  });

  test("its event, its team's calendar and the desk's prep window never move the day", async () => {
    const t = await raise(A, "Hold with an event");
    const until = new Date(Date.now() + 2 * 86_400_000);
    assert.equal((await hold(P.sam, t.number, until.toISOString())).status, 200);
    await park.recomputeParked({ kind: "team", ticketId: t.id });
    await park.recomputeParked({ kind: "desk_prep" }, { only: [t.id] });
    await park.followEventChange(t.id, "removed");
    await park.setPrepDays(t.id, 3, { id: P.sam.id, name: "Sam Lee" });
    const h = (await tickets.getTicketById(t.id))!;
    assert.equal(h.status, "on_hold");
    assert.equal(new Date(h.parked_until!).toISOString(), until.toISOString());
  });
});

describe("a call from someone without an account", () => {
  const raiseFor = (caller: unknown, more: object = {}) => call(ticketsRoute.POST as AnyHandler, req("/api/helpdesk/tickets", P.sam.session, { subject: "Called in", team_id: A, caller, ...more }));
  after(() => requesterChange.setRequesterOutsideSendersForTests(null));

  test("a name and a number: nobody is emailed, only agents see the number", async () => {
    const m0 = mails.length;
    const r = await raiseFor({ name: "Rosa Diaz", phone: "+1 555 010 0199" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    ticketIds.push(r.body.ticket.id);
    const t = (await tickets.getTicketById(r.body.ticket.id))!;
    assert.deepEqual([t.requester_id, t.requester_name, t.requester_email], [null, "Rosa Diaz", ""]);
    const line = await lastLine(t.id);
    assert.equal(line.kind, "internal");
    assert.match(line.body, /Rosa Diaz.*\+1 555 010 0199/);
    assert.equal((await post(P.sam, t.number, { kind: "public", body: "We called back." })).status, 201);
    await mailed();
    assert.ok(!mails.slice(m0).some((m) => !m.to.includes("@example.test")));
  });

  test("with an address: an account's is linked; an outside one only while the desk takes outside mail", async () => {
    const own = await raiseFor({ name: "Someone", email: P.req.email.toUpperCase() });
    assert.equal(own.status, 201, JSON.stringify(own.body));
    ticketIds.push(own.body.ticket.id);
    assert.equal((await tickets.getTicketById(own.body.ticket.id))!.requester_id, P.req.id);
    requesterChange.setRequesterOutsideSendersForTests(false);
    const no = await raiseFor({ name: "Rosa Diaz", email: "rosa@outside.example" });
    assert.equal(no.status, 400);
    assert.match(no.body.error, /outside the workspace isn't accepted/);
    requesterChange.setRequesterOutsideSendersForTests(true);
    const yes = await raiseFor({ name: "Rosa Diaz", email: "rosa@outside.example" });
    assert.equal(yes.status, 201, JSON.stringify(yes.body));
    ticketIds.push(yes.body.ticket.id);
    assert.equal((await tickets.getTicketById(yes.body.ticket.id))!.requester_email, "rosa@outside.example");
  });

  test("what is refused", async () => {
    for (const bad of [{}, { name: "" }, { name: "A", phone: "call me" }, { name: "A", email: "nope" }, { name: "x".repeat(300) }]) assert.equal((await raiseFor(bad)).status, 400, JSON.stringify(bad));
    assert.equal((await raiseFor({ name: "A" }, { requester_id: P.req.id })).status, 400);
  });
});

describe("the next ticket", () => {
  test("the ticket's place in its list, and once it has left it", () => {
    assert.deepEqual(placeIn([5, 9, 2], 9, null), { prev: 5, next: 2, at: 2, of: 3 });
    assert.deepEqual(placeIn([5, 9, 2], 5, null), { prev: null, next: 9, at: 1, of: 3 });
    // Solved and gone: what moved up into its place is next.
    assert.deepEqual(placeIn([5, 2], 9, 1), { prev: 5, next: 2, at: null, of: 2 });
    assert.deepEqual(placeIn([5, 9], 2, 2), { prev: 9, next: null, at: null, of: 2 });
    // Opened from a link, never in the list; or the last one solved.
    assert.equal(placeIn([5, 9], 77, null), null);
    assert.equal(placeIn([], 9, 0), null);
  });

  test("where Solve leaves the agent is theirs, and saved", async () => {
    assert.equal(defaultPrefs().after_solve, "stay");
    assert.equal(resolvePrefs({ after_solve: "sideways" }).after_solve, "stay");
    const put = (body: unknown) => call(prefsRoute.PUT as AnyHandler, req("/api/helpdesk/me/notification-prefs", P.sam.session, body, "PUT"));
    assert.equal((await put({ after_solve: "next" })).status, 200);
    const got = await call(prefsRoute.GET as AnyHandler, req("/api/helpdesk/me/notification-prefs", P.sam.session));
    assert.equal(got.body.prefs.after_solve, "next");
    assert.equal((await put({ after_solve: "home" })).status, 400);
  });
});

describe("events on the calendar", () => {
  const tz = "America/New_York";
  const item = (over: Partial<CalItem>): CalItem =>
    ({ kind: "event", key: "e1", number: 1, title: "Room", cancelled: false, status: "open", allDay: false, startDate: null, endDate: null, start: Date.parse("2026-03-06T19:10:00Z"), end: Date.parse("2026-03-06T20:40:00Z"), ready: 0, ...over }) as CalItem;

  test("a move keeps the length, the time of day across a clock change, and quarter hours", () => {
    // 14:10 on Friday to the same time on Monday, after the clocks went forward.
    assert.deepEqual(movedTimes(item({}), 3, 0, tz), { all_day: false, starts_at: "2026-03-09T18:10:00.000Z", ends_at: "2026-03-09T19:40:00.000Z" });
    // Down an hour and a bit: 15:15.
    assert.deepEqual(movedTimes(item({}), 0, 67, tz), { all_day: false, starts_at: "2026-03-06T20:15:00.000Z", ends_at: "2026-03-06T21:45:00.000Z" });
    // Off the top of the day stops at midnight.
    assert.equal((movedTimes(item({}), 0, -2000, tz) as { starts_at: string }).starts_at, "2026-03-06T05:00:00.000Z");
    assert.equal(movedTimes(item({}), 0, 4, tz), null, "a shaky click moves nothing");
    const days = item({ allDay: true, startDate: "2026-03-30", endDate: "2026-04-01" });
    assert.deepEqual(movedTimes(days, 2, 400, tz), { all_day: true, start_date: "2026-04-01", end_date: "2026-04-03" });
    assert.equal(movedTimes(days, 0, 400, tz), null);
    assert.deepEqual([canMove(item({})), canMove(item({ cancelled: true })), canMove(item({ status: "closed" })), canMove(item({ kind: "due" }))], [true, false, false, false]);
  });

  test("an added event starts where the calendar was clicked", () => {
    const now = Date.parse("2026-03-06T19:10:00Z");
    assert.equal(spotStart({ day: "2026-03-10", minutes: 630 }, tz, now), Date.parse("2026-03-10T14:30:00Z"));
    assert.equal(spotStart({ day: "2026-03-10", minutes: null }, tz, now), Date.parse("2026-03-10T13:00:00Z"));
    assert.equal(spotStart({ day: "2026-03-06", minutes: null }, tz, now), Date.parse("2026-03-06T20:00:00Z"));
  });

  test("what a drag sends leaves the place and the setup time alone, and moves back exactly; another team's ticket is not found", async () => {
    const t = await raise(A, "Room setup");
    const put = (who: Person, body: unknown) => call(eventRoute.PUT as AnyHandler, req(`/api/helpdesk/tickets/${t.number}/event`, who.session, body, "PUT"), { number: String(t.number) });
    const made = await put(P.sam, { starts_at: "2026-11-20T14:00:00Z", ends_at: "2026-11-20T15:30:00Z", place: "Boardroom", setup_minutes: 45 });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const at = item({ start: Date.parse("2026-11-20T14:00:00Z"), end: Date.parse("2026-11-20T15:30:00Z") });
    const moved = await put(P.sam, movedTimes(at, 4, 60, "UTC"));
    assert.deepEqual([moved.body.event.starts_at, moved.body.event.ends_at, moved.body.event.place, moved.body.event.setup_minutes], ["2026-11-24T15:00:00.000Z", "2026-11-24T16:30:00.000Z", "Boardroom", 45]);
    const back = await put(P.sam, timesOf(at));
    assert.deepEqual([back.body.event.starts_at, back.body.event.ready_at], ["2026-11-20T14:00:00.000Z", "2026-11-20T13:15:00.000Z"]);
    assert.ok([403, 404].includes((await put(P.req, timesOf(at))).status));
  });
});
