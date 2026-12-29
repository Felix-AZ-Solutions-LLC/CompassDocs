// 1.29.7 "Asking for help", the customer's side (/support), through its own
// routes: what a customer may do with their request, and what they must
// never learn: another customer's request, an internal note, a form the
// portal doesn't offer, the workspace's own words. Each route is tried by
// nobody, by a customer of another company, by the requester and by an agent.
//
// Holds the portal settings lock (728661), as every suite that sets them does.
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/asking-for-help-portal.test.ts

import { call, customer, people, settle, stamp, until, word, type Person } from "./support/help-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PoolClient } from "pg";
import { getSetting, pool, setSetting } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import * as email from "../src/lib/helpdesk/email";
import * as portal from "../src/lib/helpdesk/portal";
import * as code from "../src/lib/helpdesk/portal-code";
import * as hc from "../src/lib/helpdesk/help-centre";

/* eslint-disable @typescript-eslint/no-explicit-any */
const LOCK = 728661;
const STAMP = stamp("askport");
const CUST = `${STAMP}.clientco.test`;
const OTHER = `${STAMP}.elsewhere.test`;
const W = word();
const P = people(STAMP);
let lock: PoolClient;
let uploads = "";
let mailLock: WorkspaceMailLock | null = null;
const saved: Record<string, string | undefined> = {};
const KEYS = [portal.HD_PORTAL_SETTINGS_KEY, hc.HD_HELP_CENTRE_SETTINGS_KEY, "search_words"];
let agent: Person;
let team = 0;
const type: Record<string, number> = {};
let kim: { id: number; email: string; cookie: string };
let lee: typeof kim;
const mail: { to: string; subject: string; text: string }[] = [];
const sent: { to: string; url: string; code: string }[] = [];

async function requestType(slug: string, title: string): Promise<number> {
  return (await fixtureQuery("INSERT INTO hd_request_types (slug, title, team_id, form, eta_label, position) VALUES ($1, $2, $3, '[]', 'Usually 3 days', 900) RETURNING id", [`${STAMP}-${slug}`, title, team])).rows[0].id;
}

async function ticket(who: { id: number; email: string }, subject: string, status = "open"): Promise<{ id: number; number: number }> {
  const { createTicket } = await import("../src/lib/helpdesk/tickets");
  const t = await createTicket({ subject, body: `${subject}, please.`, requester: { id: null, name: "Kim Park", email: who.email }, team_id: team }, { silent: true });
  await pool().query("UPDATE hd_tickets SET status = $2, portal_contact_id = $3 WHERE id = $1", [t.id, status, who.id]);
  return { id: t.id, number: t.number };
}

const row = async (id: number) => (await pool().query("SELECT * FROM hd_tickets WHERE id = $1", [id])).rows[0];
const say = async (id: number, kind: string, body: string, review: string | null = null) =>
  (await pool().query("INSERT INTO hd_messages (ticket_id, author_id, author_name, kind, body, via, review_state) VALUES ($1, $2, 'Priya Shah', $3, $4, 'desk', $5) RETURNING id", [id, agent.id, kind, body, review])).rows[0].id as number;

before(async () => {
  uploads = await mkdtemp(path.join(tmpdir(), "askport-"));
  process.env.COMPASSDOCS_UPLOAD_DIR = uploads;
  mailLock = await lockWorkspaceMail("shared");
  await getSetting("__schema_bootstrap__");
  lock = await pool().connect();
  await lock.query("SELECT pg_advisory_lock($1)", [LOCK]);
  for (const k of KEYS) saved[k] = await getSetting(k);
  email.setHelpdeskTransportForTests(async (m) => {
    mail.push({ to: m.to, subject: m.subject, text: m.text });
  });
  portal.setPortalLinkSpyForTests((to, url, c) => sent.push({ to, url, code: c }));
  agent = await P.person("agent", "Priya Shah", ["helpdesk-agent"]);
  team = await P.team("Support", [agent.id]);
  type.laptop = await requestType("laptop", `Order a laptop ${W}`);
  type.hidden = await requestType("hidden", `Hidden laptop ${W}`);
  await useSettings();
  await setSetting(hc.HD_HELP_CENTRE_SETTINGS_KEY, JSON.stringify(hc.cleanHelpCentreSettings({ enabled: true, show_tiles: true })));
  kim = await customer(`kim@${CUST}`, "Kim Park");
  lee = await customer(`lee@${OTHER}`, "Lee Chen");
});

async function useSettings(over: Record<string, unknown> = {}): Promise<void> {
  await setSetting(
    portal.HD_PORTAL_SETTINGS_KEY,
    JSON.stringify(portal.cleanPortalSettings({ enabled: true, types: [{ id: type.laptop, team_id: team }], access: "anyone", domains: [], brand_name: "Acme Support", limits: { links_per_email_hour: 5, requests_per_email_hour: 50 }, blocked_words: [], blocked_domains: [], ...over }))
  );
}

after(async () => {
  email.setHelpdeskTransportForTests(null);
  portal.setPortalLinkSpyForTests(null);
  await settle(300);
  for (const k of KEYS) {
    if (saved[k] === undefined) await pool().query("DELETE FROM settings WHERE key = $1", [k]);
    else await setSetting(k, saved[k]!);
  }
  await pool().query("DELETE FROM hd_attachments WHERE portal_contact_id IN (SELECT id FROM hd_portal_contacts WHERE email LIKE $1)", [`%${STAMP}%`]);
  await pool().query("DELETE FROM hd_tickets WHERE requester_email LIKE $1", [`%${STAMP}%`]);
  await P.cleanUp();
  await rm(uploads, { recursive: true, force: true });
  await lock.query("SELECT pg_advisory_unlock($1)", [LOCK]);
  lock.release();
  await mailLock?.release(email);
  await pool().end();
});

describe("one search", () => {
  const search = async (q: string, cookie?: string) => {
    const { GET } = await import("../src/app/(portal)/support/api/help/search/route");
    return (await call(GET, `/support/api/help/search?q=${encodeURIComponent(q)}`, { cookie })).body;
  };

  test("the form comes with the words typed and with everyday ones; a form the portal doesn't offer never", async () => {
    for (const q of [`laptop ${W}`, `notebook ${W}`]) {
      const r = await search(q);
      assert.deepEqual(r.types.map((t: any) => t.title), [`Order a laptop ${W}`], q);
      assert.equal(r.types[0].eta_label, "Usually 3 days");
      assert.ok(!JSON.stringify(r).includes("Hidden laptop"), q);
    }
  });

  test("the workspace's own words are never used, so nobody outside can find them out", async () => {
    const own = word();
    await setSetting("search_words", `${own}, ${W}`);
    const { ownWords } = await import("../src/lib/search-words");
    assert.ok(JSON.stringify(await ownWords()).includes(own), "the workspace has the word");
    for (const cookie of [undefined, kim.cookie]) assert.deepEqual((await search(own, cookie)).types, []);
    const { GET } = await import("../src/app/api/helpdesk/suggest/route");
    const staff = await call(GET, `/api/helpdesk/suggest?q=${own}&forms=1`, { cookie: agent.cookie });
    assert.ok(staff.body.request_types.some((t: any) => t.id === type.laptop), "Get help does use it");
  });
});

describe("their requests", () => {
  test("what waits for their answer is said to them alone, and comes first", async () => {
    const waits = await ticket(kim, "Add a scanner", "pending");
    await ticket(kim, "Newer, not waiting", "open");
    await ticket(lee, "Somebody else's", "pending");
    const { GET } = await import("../src/app/(portal)/support/api/requests/route");
    const r = (await call(GET, "/support/api/requests", { cookie: kim.cookie })).body;
    const list = r.requests ?? r;
    assert.equal(list[0].number, waits.number);
    assert.deepEqual(list.map((x: any) => x.waiting), [true, false]);
    assert.ok(!JSON.stringify(r).includes("Somebody else's"));
  });

  test("“This is sorted”: theirs alone, with Undo, and an agent sees who did it", async () => {
    const r = await import("../src/app/(portal)/support/api/requests/[number]/sorted/route");
    const press = (n: number, cookie?: string, back = false, origin?: string | null) => call(back ? r.DELETE : r.POST, `/support/api/requests/${n}/sorted`, { cookie, method: back ? "DELETE" : "POST", origin }, { number: String(n) });
    const t = await ticket(kim, "Printer jams", "pending");
    assert.equal((await press(t.number)).status, 401);
    assert.equal((await press(t.number, agent.cookie)).status, 401, "an app session is no portal session");
    const strange = await press(t.number, lee.cookie);
    assert.deepEqual([strange.status, strange.body], [404, (await press(999_999_999, lee.cookie)).body], "as if it didn't exist");
    assert.equal((await press(t.number, kim.cookie, false, "https://evil.example")).status, 403);
    assert.equal((await row(t.id)).status, "pending");

    assert.equal((await press(t.number, kim.cookie)).status, 200);
    assert.equal((await row(t.id)).status, "solved");
    const line = (await pool().query("SELECT body FROM hd_messages WHERE ticket_id = $1 AND kind = 'system' ORDER BY id DESC LIMIT 1", [t.id])).rows[0].body;
    assert.match(line, /^Kim Park.* changed the status from Waiting on requester to Solved/);
    assert.equal((await press(t.number, lee.cookie, true)).status, 404);
    const mine = await portal.contactRequestDetail(kim, t.number);
    assert.deepEqual([mine!.can_sort, mine!.sorted_undo, mine!.can_reply], [false, true, true]);
    assert.equal((await press(t.number, kim.cookie, true)).status, 200);
    assert.equal((await row(t.id)).status, "pending");
  });
});

describe("the page updates by itself", () => {
  const ask = async (n: number, cookie?: string) => {
    const { GET } = await import("../src/app/(portal)/support/api/requests/[number]/version/route");
    return call(GET, `/support/api/requests/${n}/version`, { cookie }, { number: String(n) });
  };

  test("the mark moves for what the customer sees, never for a note, a held reply or a change of owner", async () => {
    const t = await ticket(kim, "Slow laptop");
    const v = async () => (await ask(t.number, kim.cookie)).body.v as string;
    const first = await v();
    assert.match(first, /^[a-f0-9]{16}$/);
    assert.equal((await portal.contactRequestDetail(kim, t.number))!.version, first, "the page starts from the same mark");
    await say(t.id, "internal", "This customer is difficult.");
    const held = await say(t.id, "public", "Held for review", "pending");
    await pool().query("UPDATE hd_tickets SET assignee_id = $2, priority = 'urgent' WHERE id = $1", [t.id, agent.id]);
    assert.equal(await v(), first, "nothing they can see");
    await pool().query("UPDATE hd_messages SET review_state = 'approved' WHERE id = $1", [held]);
    const second = await v();
    assert.notEqual(second, first, "the reply is out");
    await pool().query("UPDATE hd_tickets SET status = 'solved' WHERE id = $1", [t.id]);
    assert.notEqual(await v(), second);
  });

  test("nobody else may ask, and asking doesn't keep the session going", async () => {
    const t = await ticket(kim, "Mine");
    assert.equal((await ask(t.number)).status, 401);
    assert.equal((await ask(t.number, agent.cookie)).status, 401);
    assert.equal((await ask(t.number, lee.cookie)).status, 404);
    const ends = async () => String((await pool().query("SELECT expires_at FROM hd_portal_sessions WHERE contact_id = $1", [kim.id])).rows[0].expires_at);
    const was = await ends();
    assert.equal((await ask(t.number, kim.cookie)).status, 200);
    assert.equal(await ends(), was, "a page left open signs itself out in the end");
  });

  test("Get help: the same people as the request; an internal note moves nothing there either", async () => {
    const { GET } = await import("../src/app/api/helpdesk/requests/[number]/version/route");
    const asker = await P.person("asker", "Matthew Felix");
    const stranger = await P.person("stranger", "Robin Vale");
    const { createTicket } = await import("../src/lib/helpdesk/tickets");
    const t = await createTicket({ subject: "Mine", body: "Please.", requester: { id: asker.id, name: asker.name, email: asker.email }, team_id: team }, { silent: true });
    const v = (cookie?: string) => call(GET, `/api/helpdesk/requests/${t.number}/version`, { cookie }, { number: String(t.number) });
    const first = (await v(asker.cookie)).body.v;
    assert.match(first, /^[a-f0-9]{16}$/);
    await say(t.id, "internal", "A note");
    assert.equal((await v(asker.cookie)).body.v, first);
    await say(t.id, "public", "Hello");
    assert.notEqual((await v(asker.cookie)).body.v, first);
    assert.deepEqual([(await v()).status, (await v(stranger.cookie)).status], [401, 404]);
  });
});

describe("a 6-digit code as well as a link", () => {
  const cookieOf = (h: Headers, name: string) => new RegExp(`${name}=([^;,]*)`).exec(h.get("set-cookie") ?? "")?.[1] ?? "";
  const ask = async (addr: string, o: { browser?: string; ip?: string } = {}) => {
    const { POST } = await import("../src/app/(portal)/support/api/link/route");
    return call(POST, "/support/api/link", { json: { email: addr }, cookie: o.browser ? `compass_portal_try=${o.browser}` : undefined, ip: o.ip });
  };
  const enter = async (b: Record<string, unknown>, browser?: string, ip?: string) => {
    const { POST } = await import("../src/app/(portal)/support/api/session/route");
    return call(POST, "/support/api/session", { json: b, cookie: browser ? `compass_portal_try=${browser}` : undefined, ip });
  };
  /** Ask as a new browser; the mail it got. */
  const asked = async (addr: string, browser?: string) => {
    const n = sent.length;
    const r = await ask(addr, { browser });
    assert.equal(r.status, 200);
    await until(`a mail to ${addr}`, () => sent.length > n);
    return { browser: cookieOf(r.headers, "compass_portal_try"), ...sent.at(-1)! };
  };
  const wrong = (c: string) => String((Number(c) + 1) % 1_000_000).padStart(6, "0");
  const stored = async (addr: string) => (await pool().query("SELECT l.* FROM hd_portal_links l JOIN hd_portal_contacts c ON c.id = l.contact_id WHERE c.email = $1 ORDER BY l.created_at DESC", [addr])).rows;

  test("typed where it was asked for, it signs in; the mail has it and the database hasn't", async () => {
    const addr = `code1@${CUST}`;
    const a = await asked(addr);
    assert.match(a.code, /^\d{6}$/);
    await until("the mail", () => mail.some((m) => m.to === addr));
    const m = mail.find((x) => x.to === addr)!;
    assert.ok(m.text.includes(a.code) && m.text.includes("/support/signin?token="), "both are in it");
    assert.ok(!m.subject.includes(a.code), "never on a lock screen");
    const [link] = await stored(addr);
    assert.ok(!JSON.stringify(link).includes(a.code) && !JSON.stringify(link).includes(a.browser));
    const r = await enter({ code: `${a.code.slice(0, 3)} ${a.code.slice(3)}` }, a.browser);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const set = r.headers.get("set-cookie") ?? "";
    assert.match(set, /compass_portal=[a-f0-9]{64};.*HttpOnly/i);
    assert.match(set, /compass_portal_try=;.*Max-Age=0/i, "the browser's part is over");
    const { GET } = await import("../src/app/(portal)/support/api/requests/route");
    assert.equal((await call(GET, "/support/api/requests", { cookie: `compass_portal=${cookieOf(r.headers, "compass_portal")}` })).status, 200);
  });

  test("only in that browser, whatever somebody else knows", async () => {
    const a = await asked(`code2@${CUST}`);
    assert.equal((await enter({ code: a.code })).status, 400, "no cookie");
    assert.equal((await enter({ code: a.code }, "ab".repeat(32))).status, 400, "another browser");
    const thief = await asked(`thief@${CUST}`);
    const r = await enter({ code: a.code }, thief.browser);
    assert.deepEqual([r.status, r.body.error], [400, code.PORTAL_CODE_WRONG]);
    assert.equal((await enter({ code: a.code }, a.browser)).status, 200, "and none of that used it up");
  });

  test("the link ends the code and the code ends the link; so does Send again for the code before", async () => {
    const token = (url: string) => new URL(url).searchParams.get("token")!;
    const one = await asked(`code3@${CUST}`);
    assert.equal((await enter({ token: token(one.url) })).status, 200);
    assert.equal((await enter({ code: one.code }, one.browser)).status, 400);
    const two = await asked(`code4@${CUST}`);
    assert.equal((await enter({ code: two.code }, two.browser)).status, 200);
    assert.equal((await enter({ token: token(two.url) })).status, 400);
    assert.equal((await enter({ code: two.code }, two.browser)).status, 400, "once");
    const first = await asked(`code5@${CUST}`);
    const second = await asked(`code5@${CUST}`, first.browser);
    assert.equal(second.browser, first.browser, "still the same browser");
    if (first.code !== second.code) assert.equal((await enter({ code: first.code }, first.browser)).status, 400);
    assert.equal((await enter({ code: second.code }, first.browser)).status, 200);
    assert.equal((await enter({ token: token(first.url) })).status, 400, "everything that browser asked for is over");
  });

  test("five tries, all at once or one by one; then only the link", async () => {
    const addr = `code6@${CUST}`;
    const a = await asked(addr);
    const burst = await Promise.all(Array.from({ length: 12 }, () => enter({ code: wrong(a.code) }, a.browser)));
    assert.ok(burst.every((r) => r.status === 400 && r.body.error === code.PORTAL_CODE_WRONG), "no answer says how many are left");
    assert.equal((await stored(addr))[0].code_tries, portal.PORTAL_CODE_TRIES);
    assert.equal((await enter({ code: a.code }, a.browser)).status, 400, "even the right one, now");
    assert.equal((await enter({ token: new URL(a.url).searchParams.get("token") })).status, 200, "nobody can lock them out");
  });

  test("twenty wrong ones a day for one mailbox, however many codes are asked for", async () => {
    const addr = `code7@${CUST}`;
    const a = await asked(addr);
    await pool().query("INSERT INTO hd_portal_links (token_hash, contact_id, expires_at, used_at, code_tries, created_at) SELECT $1, contact_id, now(), now(), 20, now() - interval '3 hours' FROM hd_portal_links WHERE token_hash = $2", [`${STAMP}-old`, portal.hashPortalToken(new URL(a.url).searchParams.get("token")!)]);
    assert.equal((await enter({ code: a.code }, a.browser)).status, 400);
    await pool().query("UPDATE hd_portal_links SET created_at = now() - interval '25 hours' WHERE token_hash = $1", [`${STAMP}-old`]);
    assert.equal((await enter({ code: a.code }, a.browser)).status, 200);
  });

  test("after fifteen minutes, or once the contact is blocked, it is no use", async () => {
    const a = await asked(`code8@${CUST}`);
    await pool().query("UPDATE hd_portal_links SET expires_at = now() - interval '1 second' WHERE browser_hash = $1", [portal.hashPortalToken(a.browser)]);
    assert.equal((await enter({ code: a.code }, a.browser)).status, 400);
    const b = await asked(`code9@${CUST}`);
    await portal.setContactBlocked((await portal.getContactByEmail(`code9@${CUST}`))!.id, true);
    assert.equal((await enter({ code: b.code }, b.browser)).status, 400);
  });

  test("an address that gets no mail answers the same, cookie and all, and a try takes as long", async () => {
    await useSettings({ blocked_domains: [`no.${STAMP}.test`] });
    const known = await asked(`code10@${CUST}`);
    const n = sent.length;
    const yes = await ask(`code10@${CUST}`);
    const no = await ask(`x@no.${STAMP}.test`);
    const shape = (h: Headers) => (h.get("set-cookie") ?? "").replace(/[a-f0-9]{64}/, "…").replace(/Expires=[^;]+/, "");
    assert.deepEqual([no.status, no.body, shape(no.headers)], [yes.status, yes.body, shape(yes.headers)]);
    await settle(400);
    assert.equal(sent.slice(n).filter((s) => s.to.includes("@no.")).length, 0);
    const time = async (browser: string) => {
      const t = Date.now();
      const r = await enter({ code: wrong(known.code) }, browser);
      return { ms: Date.now() - t, status: r.status, body: r.body };
    };
    const real = await time(known.browser);
    const none = await time(cookieOf(no.headers, "compass_portal_try"));
    assert.deepEqual([none.status, none.body], [real.status, real.body]);
    assert.ok(real.ms >= 340 && none.ms >= 340, `${real.ms} and ${none.ms} ms`);
    await useSettings();
  });

  test("limited by network address too, with a sentence that says nothing about the address", async () => {
    const ip = "198.51.100.77";
    let last: Awaited<ReturnType<typeof enter>> | null = null;
    for (let i = 0; i < 11; i++) last = await enter({ code: "12" }, undefined, ip);
    assert.equal(last!.status, 429);
    assert.match(last!.body.error, /use the link/);
    assert.equal((await enter({ code: "12" }, undefined, "198.51.100.78")).status, 400);
  });

  test("a workspace that never changed the wording gets the new one; an edited one stays", async () => {
    const { seedEmailParts } = await import("../src/lib/email-parts");
    const { templateDef } = await import("../src/lib/email-templates");
    const def = templateDef("hd_portal_link")!;
    const content = async () => (await pool().query("SELECT content FROM email_template_parts WHERE builtin_key = 'body:hd_portal_link'")).rows[0].content;
    const was = await content();
    const put = (c: string) => pool().query("UPDATE email_template_parts SET content = $1 WHERE builtin_key = 'body:hd_portal_link'", [c]);
    try {
      await put(def.was![0]);
      await seedEmailParts();
      assert.equal(await content(), def.body);
      await put(`${def.was![0]} Our words.`);
      await seedEmailParts();
      assert.equal(await content(), `${def.was![0]} Our words.`);
    } finally {
      await put(was);
    }
  });

  test("an admin's own wording from before still carries the code", async () => {
    const { renderEmail, saveTemplateOverride, resetTemplate, templateOverride } = await import("../src/lib/email-templates");
    const was = await templateOverride("hd_portal_link");
    try {
      await saveTemplateOverride("hd_portal_link", "Come in", "[Open]({{signin_url}})");
      const vars = { portal_name: "Acme", signin_url: "https://x.test/", minutes: "15", org_name: "Acme", code_line: "Type **123456**" };
      const mine = await renderEmail("hd_portal_link", vars, "");
      assert.match(mine.text, /Open[\s\S]*Type 123456/);
      await saveTemplateOverride("hd_portal_link", "Come in", "{{ code_line }} or [open]({{signin_url}})");
      assert.equal((await renderEmail("hd_portal_link", vars, "")).text.match(/123456/g)!.length, 1, "never twice");
    } finally {
      if (was) await saveTemplateOverride("hd_portal_link", was.subject, was.body);
      else await resetTemplate("hd_portal_link");
    }
  });
});


describe("files", () => {
  const MB = 1024 * 1024;
  const PART = 8 * MB;
  const pdf = (n: number) => Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(n - 9, 7)]);
  const partsRoute = () => import("../src/app/(portal)/support/api/files/parts/route");
  const partRoute = () => import("../src/app/(portal)/support/api/files/parts/[id]/route");
  const start = async (who: { cookie?: string }, name: string, size: number, o: { ip?: string; origin?: string } = {}) => call((await partsRoute()).POST, "/support/api/files/parts", { json: { name, size }, cookie: who.cookie, ...o });
  const put = async (who: { cookie?: string }, id: string, offset: number, body: Buffer) => call((await partRoute()).PUT, `/support/api/files/parts/${id}?offset=${offset}`, { method: "PUT", cookie: who.cookie, body }, { id });
  async function upload(who: { cookie?: string }, name: string, buf: Buffer): Promise<{ id: number; name: string; size: number }> {
    const s = await start(who, name, buf.length);
    assert.equal(s.status, 201, JSON.stringify(s.body));
    for (let at = 0; ; ) {
      const r = await put(who, s.body.upload, at, buf.subarray(at, at + PART));
      if (r.body.attachment) return r.body.attachment;
      assert.equal(r.status, 200, JSON.stringify(r.body));
      at = r.body.got;
    }
  }
  const reply = async (who: { cookie?: string }, n: number, fields: Record<string, string>, files: { name: string; data: Buffer }[] = []) => {
    const { POST } = await import("../src/app/(portal)/support/api/requests/[number]/messages/route");
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    for (const x of files) f.append("files", new Blob([new Uint8Array(x.data)]), x.name);
    return call(POST, `/support/api/requests/${n}/messages`, { form: f, cookie: who.cookie }, { number: String(n) });
  };
  const file = async (id: number) => (await pool().query("SELECT * FROM hd_attachments WHERE id = $1", [id])).rows[0];
  const limits = (l: Record<string, unknown>) => useSettings({ limits: { links_per_email_hour: 5, requests_per_email_hour: 50, ...l } });

  test("as before without a setting: five files of 10 MB; the admin's number, never above the desk's", async () => {
    const { portalFormLimits } = await import("../src/lib/helpdesk/portal-uploads");
    const { getHelpdeskSettings } = await import("../src/lib/helpdesk/settings");
    const desk = (await getHelpdeskSettings()).attachment_max_mb;
    const of = (max: Record<string, unknown>) => portalFormLimits(portal.cleanPortalSettings({ limits: max }));
    assert.deepEqual(await of({}), { files: 5, mb: Math.min(10, desk) });
    assert.deepEqual(await of({ max_files: 3, max_file_mb: 500 }), { files: 3, mb: desk });
    assert.deepEqual(portal.cleanPortalSettings({ limits: { max_files: 99, max_file_mb: 0 } }).limits.max_files, 10);
  });

  test("a large file goes ahead in parts and onto the reply; it downloads for its customer and nobody else's", async () => {
    await limits({ max_file_mb: 20 });
    const t = await ticket(kim, "Here is the log", "pending");
    const buf = pdf(9 * MB);
    const a = await upload(kim, "Scan.pdf", buf);
    assert.deepEqual({ name: a.name, size: a.size }, { name: "Scan.pdf", size: buf.length });
    const waiting = await file(a.id);
    assert.deepEqual([waiting.portal_contact_id, waiting.ticket_id, waiting.message_id, waiting.uploaded_by], [kim.id, null, null, null]);
    const { GET } = await import("../src/app/(portal)/support/api/files/[id]/route");
    const get = (cookie?: string) => call(GET, `/support/api/files/${a.id}`, { cookie }, { id: String(a.id) });
    assert.equal((await get(kim.cookie)).status, 404, "not on a message yet");

    const theirs = await ticket(lee, "Mine");
    const stolen = await reply(lee, theirs.number, { body: "Hi", file_ids: JSON.stringify([a.id]) });
    assert.equal(stolen.status, 410, "another customer can't put it on theirs");
    assert.equal((await pool().query("SELECT count(*)::int AS n FROM hd_messages WHERE ticket_id = $1", [theirs.id])).rows[0].n, 1, "and nothing was posted");

    const r = await reply(kim, t.number, { body: "Attached.", file_ids: JSON.stringify([a.id]) }, [{ name: "note.txt", data: Buffer.from("small") }]);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const on = await file(a.id);
    assert.equal(on.ticket_id, t.id);
    const m = (await pool().query("SELECT attachments, kind FROM hd_messages WHERE id = $1", [on.message_id])).rows[0];
    assert.deepEqual(m.attachments.map((x: any) => x.name), ["Scan.pdf", "note.txt"]);
    assert.equal((await reply(kim, t.number, { body: "Again", file_ids: JSON.stringify([a.id]) })).status, 410, "once");
    assert.equal((await get(kim.cookie)).status, 200);
    assert.deepEqual([(await get(lee.cookie)).status, (await get()).status], [404, 401]);
  });

  test("an upload is its customer's alone, same-origin, and never the desk's", async () => {
    await limits({ max_file_mb: 20 });
    assert.equal((await start({}, "a.pdf", 100)).status, 401);
    assert.equal((await start(agent, "a.pdf", 100)).status, 401, "an app session is no portal session");
    assert.equal((await start(kim, "a.pdf", 100, { origin: "https://evil.example" })).status, 403);
    const s = await start(kim, "a.pdf", 100);
    assert.equal((await put(lee, s.body.upload, 0, pdf(100))).status, 404);
    const { PUT } = await import("../src/app/api/helpdesk/attachments/parts/[id]/route");
    const staff = await call(PUT, `/api/helpdesk/attachments/parts/${s.body.upload}?offset=0`, { method: "PUT", cookie: agent.cookie, body: pdf(100) }, { id: s.body.upload });
    assert.equal(staff.status, 404);
    const { DELETE } = await partRoute();
    await call(DELETE, "/x", { method: "DELETE", cookie: lee.cookie }, { id: s.body.upload });
    const done = await put(kim, s.body.upload, 0, pdf(100));
    assert.equal(done.status, 201, "nobody else could end it either");
    // An agent can't download it before it is on a ticket.
    const { GET } = await import("../src/app/api/helpdesk/attachments/[id]/route");
    assert.equal((await call(GET, `/api/helpdesk/attachments/${done.body.attachment.id}`, { cookie: agent.cookie }, { id: String(done.body.attachment.id) })).status, 404);
  });

  test("too large, not a kind the desk takes, too many: refused with the reason", async () => {
    await limits({ max_file_mb: 1, max_files: 2 });
    const big = await start(kim, "a.pdf", MB + 1);
    assert.deepEqual([big.status, big.body.error], [413, "Files can be up to 1 MB."]);
    const html = Buffer.from("<html><script>alert(1)</script></html>");
    const s = await start(kim, "page.html", html.length);
    assert.equal((await put(kim, s.body.upload, 0, html)).status, 415);
    const hidden = await start(kim, "page.pdf", html.length);
    assert.equal((await put(kim, hidden.body.upload, 0, html)).status, 415, "whatever it is called");
    const t = await ticket(kim, "Three files");
    const txt = (n: string) => ({ name: n, data: Buffer.from(n) });
    const three = await reply(kim, t.number, { body: "x" }, [txt("1.txt"), txt("2.txt"), txt("3.txt")]);
    assert.deepEqual([three.status, three.body.error], [400, "Attach up to 2 files at a time."]);
    const ids = [(await upload(kim, "a.txt", Buffer.from("a"))).id, (await upload(kim, "b.txt", Buffer.from("b"))).id];
    const mixed = await reply(kim, t.number, { body: "x", file_ids: JSON.stringify(ids) }, [txt("3.txt")]);
    assert.equal(mixed.status, 400, "together, too");
    for (const bad of ["{", "[\"1\"]", "[-1]", "{\"a\":1}"]) assert.equal((await reply(kim, t.number, { body: "x", file_ids: bad })).status, 400, bad);
  });

  test("a day's worth per customer and per network address, whatever the admin allows", async () => {
    await limits({ max_file_mb: 40, max_files: 1 });
    const { resetPortalBytesForTests, portalFileRules } = await import("../src/lib/helpdesk/portal-uploads");
    resetPortalBytesForTests();
    const rules = await portalFileRules(await portal.getPortalSettings());
    assert.equal(rules.dayBytes, 100 * MB);
    const max = await customer(`max@${CUST}`);
    await pool().query("INSERT INTO hd_attachments (stored_name, filename, mime_type, size, portal_contact_id) VALUES ($1, 'x.pdf', 'application/pdf', $2, $3)", [`${STAMP}.pdf`, 70 * MB, max.id]);
    const over = await start(max, "a.pdf", 40 * MB);
    assert.equal(over.status, 429);
    assert.match(over.body.error, /as many files as we can take today/);
    assert.equal((await start(max, "a.pdf", 10 * MB)).status, 201);
    // Eight new customers behind one address: the address runs out first.
    const ip = "198.51.100.200";
    const answers: number[] = [];
    for (let i = 0; i < 8; i++) answers.push((await start(await customer(`many${i}@${CUST}`), "a.pdf", 40 * MB, { ip })).status);
    assert.deepEqual(answers, [201, 201, 201, 201, 201, 201, 201, 429]);
    const { resetUploadsForTests } = await import("../src/lib/helpdesk/attachment-parts");
    await resetUploadsForTests();
    resetPortalBytesForTests();
  });

  test("a new request takes them too, and one that fails leaves them for the next try", async () => {
    await limits({ max_file_mb: 20 });
    const a = await upload(kim, "Quote.pdf", pdf(MB));
    const { POST } = await import("../src/app/(portal)/support/api/requests/route");
    const send = (over: Record<string, string>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ request_type_id: String(type.laptop), subject: "One laptop", body: "Please.", answers: "{}", file_ids: JSON.stringify([a.id]), ...over })) f.append(k, v);
      return call(POST, "/support/api/requests", { form: f, cookie: kim.cookie });
    };
    assert.equal((await send({ request_type_id: String(type.hidden) })).status, 400, "a form the portal doesn't offer");
    assert.equal((await send({ body: "" })).status, 400);
    assert.equal((await file(a.id)).message_id, null);
    const r = await send({});
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const d = await portal.contactRequestDetail(kim, r.body.number);
    assert.deepEqual(d!.messages[0].attachments.map((x) => x.name), ["Quote.pdf"]);
    assert.equal((await send({})).status, 410);
    await useSettings();
  });
});
