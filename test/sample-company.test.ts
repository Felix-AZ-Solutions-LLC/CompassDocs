// The sample company (test/sample, RELEASE-TESTING.md sections 4 to 6) is
// what every release check loads, so it is checked itself on every change:
// it goes in, it is the same every time, every table of the product is in it
// or named here with the reason, the app accepts what is in it, and the
// reports say what was worked out beforehand (9.8).
//
// New table? Put something into it in test/sample, or name it in
// NOT_IN_SAMPLE. New column a row needs? write.ts says which one is missing.
//
// What happens when a server starts on it: test/sample-company-quiet.test.ts.
//
// Run: npm run test:integration -- test/sample-company.test.ts

import "./support/dom";
import "./support/route-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { Editor } from "@tiptap/core";
import { Client } from "pg";
import { richTextExtensions } from "../src/components/RichTextEditor";
import { parseDeck } from "../src/lib/training";
import type { Company } from "./sample/build";
import { AGENT_IDS, DOCUMENTS, FILE_LIMIT, HANDBOOKS, PASSWORD, PEOPLE, POLICIES, PORTAL_CUSTOMER, REPORTS, SIZE, SPACES, TEAMS, TICKETS, TICKET_STATUSES } from "./sample/company";
import { counts, type Counts } from "./sample/counts";
import { KINDS } from "./sample/files";
import { loadCompany } from "./sample/load";
import { expectedReport } from "./sample/report";
import { call, fixtures, request } from "./support/route-harness";
import { TEAM_ICON_NAMES } from "../src/components/helpdesk/desk/TeamIcon";

/* eslint-disable @typescript-eslint/no-require-imports */
const lib = () => require("../src/lib/db") as typeof import("../src/lib/db");
const desk = <T,>(name: string) => require(`../src/lib/helpdesk/${name}`) as T;
/* eslint-enable @typescript-eslint/no-require-imports */

/** Tables the sample leaves empty, and why. */
const NOT_IN_SAMPLE: Readonly<Record<string, string>> = {
  ai_usage: "what an assistant cost: none is connected",
  api_tokens: "a secret: only its hash is kept, so a made-up one opens nothing",
  authz_shadow: "a log of the permission change in 1.7, no longer written",
  compliance_snapshots: "sealed by the app, which signs what it found",
  diag_events: "what went wrong on this server",
  diag_jobs: "what this server's own jobs did",
  diag_reports: "what this server would send about itself",
  diag_starts: "when this server started",
  doc_editing_presence: "who is typing right now",
  duo_states: "sign-in steps, gone after minutes",
  email_template_compositions: "emails as the product words them",
  email_template_parts: "emails as the product words them",
  file_requests: "upload links, gone after an hour",
  hd_alert_keys: "alerts from other systems: none is connected",
  hd_api_tokens: "a secret: only its hash is kept",
  hd_automation_quiet: "the app's own notes on quiet tickets, written once a rule about them runs",
  hd_category_draft: "one draft at a time, and it would stand in every check of the categories",
  hd_chat_drafts: "Teams and Slack: neither is connected",
  hd_chat_people: "Teams and Slack: neither is connected",
  hd_chat_seen: "Teams and Slack: neither is connected",
  hd_chat_threads: "Teams and Slack: neither is connected",
  hd_claude_cards: "the desk's assistant: none is connected",
  hd_claude_chat_tickets: "the desk's assistant: none is connected",
  hd_claude_chats: "the desk's assistant: none is connected",
  hd_claude_messages: "the desk's assistant: none is connected",
  hd_claude_usage: "the desk's assistant: none is connected",
  hd_desk_art: "pictures a person uploads for the desk's look",
  hd_desk_departments: "the product makes the one everything is in",
  hd_import_jobs: "an import under way, picked up by any server that starts",
  hd_intake_deliveries: "alerts from other systems: none is connected",
  hd_intake_requests: "alerts from other systems: none is connected",
  hd_integrations: "alerts from other systems: none is connected",
  hd_m365_links: "a live mailbox: a server would call Microsoft",
  hd_m365_mailboxes: "a live mailbox: a server would call Microsoft",
  hd_m365_messages: "a live mailbox: a server would call Microsoft",
  hd_mailboxes: "an address to send from: nothing in the sample may send",
  hd_pending_sends: "replies that go out in the next seconds",
  hd_portal_links: "sign-in links, gone after minutes",
  hd_portal_previews: "previews an admin has open right now",
  hd_portal_sessions: "who is signed in right now",
  hd_push_subscriptions: "a browser to call: nothing in the sample may send",
  hd_reply_locks: "who is typing right now",
  hd_send_addresses: "an address to send from: nothing in the sample may send",
  hd_ticket_presence: "who is looking right now",
  hd_timers: "a clock that runs while someone works",
  hd_webhook_deliveries: "calls to another system: nothing in the sample may call out",
  hd_webhooks: "calls to another system: nothing in the sample may call out",
  mail_outbox: "mail on its way: nothing in the sample may send",
  mail_outbox_control: "the product's own single row",
  mail_send_ledger: "how much was sent in the last hours",
  notify_digest_queue: "mail on its way: nothing in the sample may send",
  notify_digest_state: "mail on its way: nothing in the sample may send",
  oauth_clients: "apps that signed in: none is connected",
  oauth_codes: "apps that signed in: none is connected",
  oauth_tokens: "apps that signed in: none is connected",
  plan_active_users: "what a plan counts about this server",
  plan_banner_dismissals: "what a plan counts about this server",
  plan_notices: "what a plan counts about this server",
  plan_usage_daily: "what a plan counts about this server",
  purged_files: "files this server still has to take off its disk",
  saml_seen_responses: "sign-in steps, gone after minutes",
  sessions: "who is signed in right now",
  site_icons: "pictures fetched from other sites: nothing in the sample may call out",
  support_requests: "access given to the vendor for an hour",
  support_sessions: "access given to the vendor for an hour",
  support_token_uses: "access given to the vendor for an hour",
  training_snapshots: "sealed by the app, which signs what it found",
  webhooks: "calls to another system: nothing in the sample may call out",
  workspace_exports: "an export under way, picked up by any server that starts",
};

const url = process.env.DATABASE_URL!;
const uploads = process.env.COMPASSDOCS_UPLOAD_DIR!;
const now = Date.parse(REPORTS.now);
let company: Company;
let found: Counts;

/** Another empty database like this file's own, for `fn` alone. */
async function elsewhere<T>(fn: (db: string, uploads: string) => Promise<T>): Promise<T> {
  const name = `${process.env.COMPASS_TEST_OWN}_twin`;
  const server = new Client({ connectionString: process.env.COMPASS_TEST_SERVER });
  await server.connect();
  try {
    await server.query(`CREATE DATABASE "${name}" TEMPLATE "${process.env.COMPASS_TEST_TEMPLATE}"`);
    return await fn(Object.assign(new URL(url), { pathname: `/${name}` }).toString(), path.join(uploads, "twin"));
  } finally {
    await server.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await server.end();
  }
}
const withClient = async <T,>(db: string, fn: (c: Client) => Promise<T>): Promise<T> => {
  const c = new Client({ connectionString: db });
  await c.connect();
  return fn(c).finally(() => c.end());
};
const sql = async <T = Record<string, any>,>(text: string, params: unknown[] = []): Promise<T[]> => (await lib().pool().query(text, params)).rows as T[];
const one = async (text: string, params: unknown[] = []): Promise<number> => Number(Object.values((await sql(text, params))[0])[0]);

before(async () => {
  company = await loadCompany({ db: url, uploads, now });
  found = await counts({ db: url, uploads });
});
after(async () => {
  await lib().pool().end();
});

describe("the sample company goes into a new database", () => {
  test("with as much of everything as company.ts says", async () => {
    assert.deepEqual(found.tickets, { ...TICKET_STATUSES });
    assert.equal(Object.values<number>(TICKET_STATUSES).reduce((a, b) => a + b), SIZE.tickets);
    assert.equal(found.people, SIZE.people);
    assert.equal(found.customers, SIZE.customers);
    assert.equal(found.handbooks, SIZE.handbooks);
    assert.equal(found.rules, SIZE.rules);
    assert.equal(await one("SELECT count(*) FROM documents WHERE id >= 1001"), SIZE.documents);
    assert.equal(await one("SELECT count(*) FROM spaces WHERE id >= 1001"), SIZE.spaces);
    assert.equal(await one("SELECT count(*) FROM hd_teams"), SIZE.teams);
    assert.equal(await one("SELECT count(DISTINCT user_id) FROM hd_team_members"), SIZE.agents);
    assert.equal(await one("SELECT count(*) FROM hd_tickets WHERE merged_into IS NOT NULL"), SIZE.merged);
    assert.equal(await one("SELECT count(*) FROM hd_tickets WHERE deleted_at IS NOT NULL"), SIZE.binned);
  });

  test("and every table of the product is in it, or named with the reason", async () => {
    const tables = (await sql<{ t: string }>("SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' ORDER BY 1")).map((r) => r.t);
    const filled = (t: string) => company.tables.of(t).length > 0;
    assert.deepEqual(tables.filter((t) => !filled(t) && !(t in NOT_IN_SAMPLE)), [], "put something into it in test/sample, or name it in NOT_IN_SAMPLE");
    assert.deepEqual(Object.keys(NOT_IN_SAMPLE).filter((t) => filled(t) || !tables.includes(t)), [], "filled after all, or gone");
  });

  test("the same --now gives the same company, another one does not", async () => {
    const again = await elsewhere(async (db, dir) => {
      const twin = await loadCompany({ db, uploads: dir, now });
      // Every value of every row, not only what the hashes look at.
      for (const [table, rows] of company.tables.rows) assert.deepEqual(twin.tables.of(table), rows, table);
      return counts({ db, uploads: dir });
    });
    assert.deepEqual(again, found);
    const later = await elsewhere(async (db, dir) => (await loadCompany({ db, uploads: dir, now: Date.parse("2028-02-29T22:30:00Z") }), counts({ db, uploads: dir })));
    assert.notEqual(later.hashes.hd_tickets, found.hashes.hd_tickets);
    // As many of everything on a leap day, late in the evening.
    assert.deepEqual({ ...later.tickets, people: later.people, documents: later.documents, versions: undefined }, { ...found.tickets, people: found.people, documents: found.documents, versions: undefined });
  });

  test("an unknown column stops it; an earlier release's database goes without, and the hashes stay", async () => {
    await elsewhere(async (db, dir) => {
      await withClient(db, (c) => c.query("ALTER TABLE hd_tickets DROP COLUMN step_ref; DROP TABLE hd_incident_updates"));
      await assert.rejects(loadCompany({ db, uploads: dir, now }), /no hd_tickets\.step_ref/);
      const said: string[] = [];
      const error = console.error;
      console.error = (...a: unknown[]) => void said.push(a.join(" "));
      try {
        await loadCompany({ db, uploads: dir, now, older: true });
      } finally {
        console.error = error;
      }
      assert.match(said.join("\n"), /hd_tickets\.step_ref/);
      assert.match(said.join("\n"), /hd_incident_updates/);
      assert.deepEqual((await counts({ db, uploads: dir })).hashes, found.hashes);
    });
  });

  test("not twice into the same one", async () => {
    await assert.rejects(loadCompany({ db: url, uploads, now }), /already has people/);
  });
});

describe("documents", () => {
  test("public, internal and private spaces, and pages five deep", async () => {
    const kinds = (await sql<{ visibility: string }>("SELECT DISTINCT visibility FROM spaces WHERE id >= 1001 ORDER BY 1")).map((r) => r.visibility);
    assert.deepEqual(kinds, ["internal", "private", "public"]);
    const chain = await sql<{ id: number }>("WITH RECURSIVE up AS (SELECT id, parent_id FROM documents WHERE id = $1 UNION ALL SELECT d.id, d.parent_id FROM documents d JOIN up ON d.id = up.parent_id) SELECT id FROM up", [DOCUMENTS.fifthLevel]);
    assert.equal(chain.length, 5);
    assert.equal(await one("SELECT space_id FROM documents WHERE id = $1", [DOCUMENTS.private]), SPACES.finance.id);
  });

  test("in every state a document can be in", async () => {
    const states = {
      draft: "status = 'draft' AND publish_at IS NULL AND branch_of IS NULL", scheduled: "status = 'draft' AND publish_at IS NOT NULL", "working copy": "branch_of IS NOT NULL", published: "status = 'published' AND deleted_at IS NULL", leaving: "archive_at IS NOT NULL",
      deleted: "deleted_at IS NOT NULL", retired: "ack_retired_at IS NOT NULL", "sent back": "id IN (SELECT document_id FROM change_requests WHERE status = 'rejected')", waiting: "id IN (SELECT document_id FROM change_requests WHERE status = 'pending')",
    };
    const n: Record<string, number> = {};
    for (const [name, where] of Object.entries(states)) n[name] = await one(`SELECT count(*) FROM documents WHERE id >= 1001 AND ${where}`);
    assert.deepEqual(n, { draft: 20, scheduled: 6, "working copy": 4, published: 458, leaving: 3, deleted: 12, retired: SIZE.retiredPolicies, "sent back": 8, waiting: 6 });
    for (const [id, where] of [[DOCUMENTS.draft, states.draft], [DOCUMENTS.scheduled, states.scheduled], [DOCUMENTS.sentBack, states["sent back"]], [DOCUMENTS.deleted, states.deleted]] as const) assert.equal(await one(`SELECT count(*) FROM documents WHERE id = $1 AND ${where}`, [id]), 1, String(id));
  });

  test("every block the editor can make is in the one page, and the two newsletter blocks in a newsletter", async () => {
    const editor = new Editor({ extensions: richTextExtensions(), content: "" });
    const seen = (content: string) => {
      const names = new Set<string>();
      editor.commands.setContent(content);
      editor.state.doc.descendants((n) => void [n.type.name, ...n.marks.map((m) => m.type.name)].forEach((x) => names.add(x)));
      return names;
    };
    const [{ content }] = await sql<{ content: string }>("SELECT content FROM documents WHERE id = $1", [DOCUMENTS.everyBlock]);
    const [{ body }] = await sql<{ body: string }>("SELECT body FROM newsletters WHERE id = 1003");
    const inPage = seen(content);
    const inLetter = seen(body);
    const all = [...Object.keys(editor.schema.nodes), ...Object.keys(editor.schema.marks)].filter((x) => x !== "doc");
    editor.destroy();
    const onlyLetters = ["emailButton", "spacerBlock"];
    assert.ok(all.length > 30, "the editor's own list");
    assert.deepEqual(all.filter((x) => !(onlyLetters.includes(x) ? inLetter : inPage).has(x)), [], "a new block: give it a section in src/lib/mcp/writing-guide.ts, which the page is made from");
    // The files it shows are there.
    for (const [, id] of content.matchAll(/\/api\/attachments\/(\d+)/g)) assert.equal(await one("SELECT count(*) FROM attachments WHERE id = $1 AND document_id = $2", [id, DOCUMENTS.everyBlock]), 1, id);
  });

  test("the very long page has its headings, and the training deck its quiz", async () => {
    const [{ content }] = await sql<{ content: string }>("SELECT content FROM documents WHERE id = $1", [DOCUMENTS.veryLong]);
    assert.equal(content.match(/^#{2,3} /gm)!.length, SIZE.longHeadings);
    const deck = parseDeck(company.docs[DOCUMENTS.training - 1001].content);
    assert.equal(deck.quizzes.flat().length, 2);
  });

  test("files of every kind the product takes", async () => {
    const { HD_FILE_TYPES } = desk<typeof import("../src/lib/helpdesk/attachments")>("attachments");
    assert.deepEqual(Object.fromEntries(Object.entries(KINDS).map(([ext, type]) => [`.${ext}`, type]).sort()), Object.fromEntries(Object.entries(HD_FILE_TYPES).sort()), "a new kind: add one to test/sample/files.ts");
    const names = (await sql<{ filename: string }>("SELECT filename FROM attachments WHERE document_id = $1", [DOCUMENTS.files])).map((r) => r.filename);
    assert.deepEqual(Object.keys(KINDS).filter((ext) => !names.includes(`sample.${ext}`)), []);
    assert.ok("missing" in found.files && found.files.missing === 0 && found.files.rows === found.files.onDisk, "every file named is on the disk, and no other");
    for (const f of await sql<{ stored_name: string; size: number }>("SELECT stored_name, size FROM attachments UNION ALL SELECT stored_name, size FROM hd_attachments")) assert.equal(statSync(path.join(uploads, f.stored_name)).size, f.size, f.stored_name);
  });

  test("the largest file is exactly at the limit: that one is taken, one byte more is refused", async () => {
    const { attachments } = { attachments: await sql<{ stored_name: string; size: number }>("SELECT stored_name, size FROM attachments WHERE document_id = $1 AND size = $2", [DOCUMENTS.files, FILE_LIMIT.bytes]) };
    assert.equal(attachments.length, 1);
    assert.ok(existsSync(path.join(uploads, attachments[0].stored_name)));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { POST } = require("../src/app/api/documents/[id]/attachments/route") as { POST: any };
    const session = await fixtures("sample").session(PEOPLE.admin.id);
    const send = async (bytes: number) => {
      const form = new FormData();
      form.set("file", new File([new Uint8Array(bytes)], "messdaten.bin", { type: "application/octet-stream" }));
      return call(POST, request("POST", `/api/documents/${DOCUMENTS.draft}/attachments`, session, form), { id: String(DOCUMENTS.draft) });
    };
    const over = await send(FILE_LIMIT.refused);
    assert.ok(over.status === 400 || over.status === 413, `${over.status} ${over.text}`);
    assert.match(over.text, new RegExp(`${FILE_LIMIT.megabytes} MB`));
    const at = await send(FILE_LIMIT.bytes);
    assert.ok(at.status < 300, `${at.status} ${at.text}`);
  });

  test("the app counts the policies' people as they were made: confirmed, late, with time left", async () => {
    const list = (await lib().complianceDocs()).filter((d) => d.id >= DOCUMENTS.firstPolicy);
    const live = list.filter((d) => !d.ack_retired_at);
    assert.equal(live.length, SIZE.policies);
    assert.equal(list.length - live.length, SIZE.retiredPolicies);
    const sum = (of: (d: (typeof live)[number]) => number) => live.reduce((n, d) => n + of(d), 0);
    const { policies } = company;
    assert.deepEqual({ asked: sum((d) => d.required), confirmed: sum((d) => d.acked) }, { asked: policies.asked, confirmed: policies.confirmed });
    // Due and late are read against the clock on the wall, so they are counted at the sample's own.
    const open = (where: string) => one(`SELECT count(*) FROM policy_assignments pa JOIN documents d ON d.id = pa.document_id WHERE d.ack_retired_at IS NULL AND pa.exempt_at IS NULL AND NOT EXISTS (SELECT 1 FROM acknowledgements a WHERE a.document_id = pa.document_id AND a.user_id = pa.user_id) AND ${where}`, [REPORTS.now]);
    assert.deepEqual({ late: await open("pa.due_at < $1"), due: await open("pa.due_at > $1") }, { late: policies.late, due: policies.due });
    assert.ok(policies.late > 20 && policies.due > 20);
    for (const id of POLICIES.done) assert.equal(live.find((d) => d.id === id)!.acked, live.find((d) => d.id === id)!.required, String(id));
  });

  test("the handbooks count who confirmed them as they stand today", async () => {
    const hb = require("../src/lib/handbooks") as typeof import("../src/lib/handbooks"); // eslint-disable-line @typescript-eslint/no-require-imports
    assert.equal(found.handbookConfirmations, company.handbookConfirmations);
    for (const id of [HANDBOOKS.employee, HANDBOOKS.production]) {
      const made = company.tables.of("handbook_confirmations").find((c) => c.handbook_id === id)!;
      assert.ok(await hb.handbookConfirmedAt(id, made.user_id as number, made.fingerprint as string));
      const items = await sql<{ doc_id: number; version_id: number }>("SELECT i.document_id AS doc_id, (SELECT max(v.id) FROM doc_versions v WHERE v.document_id = i.document_id) AS version_id FROM handbook_items i JOIN handbook_sections s ON s.id = i.section_id WHERE i.handbook_id = $1 ORDER BY s.position, i.position", [id]);
      assert.equal(hb.handbookFingerprint(items), made.fingerprint);
    }
  });
});

describe("people", () => {
  test("every role, a chain of managers, someone disabled, two time zones", async () => {
    assert.equal(await one("SELECT count(*) FROM roles r WHERE NOT EXISTS (SELECT 1 FROM role_assignments a WHERE a.role_id = r.id)"), 0, "a role nobody has");
    const [{ depth }] = await sql<{ depth: number }>("WITH RECURSIVE up AS (SELECT person_id, target_id, 1 AS depth FROM directory_person_links WHERE field_key = 'manager' UNION ALL SELECT up.person_id, l.target_id, depth + 1 FROM up JOIN directory_person_links l ON l.person_id = up.target_id AND l.field_key = 'manager' WHERE depth < 20) SELECT max(depth)::int AS depth FROM up");
    assert.equal(depth, 3, "board, head, team lead, everyone else");
    assert.equal(await one("SELECT count(*) FROM users WHERE id = $1 AND status = 'disabled'", [PEOPLE.disabled.id]), 1);
    assert.equal(await one("SELECT count(DISTINCT browser_timezone) FROM users WHERE id >= 1001"), 2);
    assert.equal(await one("SELECT count(DISTINCT timezone) FROM hd_calendars"), 2);
  });

  test("the named ones are who company.ts says, and sign in with its password", async () => {
    const { verifyPassword } = require("../src/lib/password") as { verifyPassword: (p: string, hash: string, salt: string) => Promise<boolean> | boolean }; // eslint-disable-line @typescript-eslint/no-require-imports
    for (const p of Object.values(PEOPLE)) assert.deepEqual(await sql("SELECT id, username, name FROM users WHERE id = $1", [p.id]), [{ ...p }]);
    const [u] = await sql<{ password_salt: string; password_hash: string }>("SELECT password_salt, password_hash FROM users WHERE id = $1", [PEOPLE.viewer.id]);
    assert.equal(await verifyPassword(PASSWORD, u.password_hash, u.password_salt), true);
    assert.equal(await verifyPassword(`${PASSWORD}x`, u.password_hash, u.password_salt), false);
    assert.deepEqual(await sql("SELECT id, email, name FROM hd_portal_contacts WHERE id = $1", [PORTAL_CUSTOMER.id]), [{ ...PORTAL_CUSTOMER }]);
  });

  test("holidays, a year end and a clock change are inside the 18 months", async () => {
    assert.ok((await one("SELECT extract(epoch FROM max(created_at) - min(created_at)) / 86400 FROM hd_tickets")) > 500);
    assert.ok((await one("SELECT count(*) FROM hd_holidays WHERE recurring_yearly = 1")) >= 8);
    const offset = (iso: string) => new Intl.DateTimeFormat("en", { timeZone: "Europe/Berlin", timeZoneName: "longOffset" }).formatToParts(new Date(iso)).find((p) => p.type === "timeZoneName")!.value;
    const over = company.tickets.filter((k) => k.solved && offset(new Date(k.created).toISOString()) !== offset(new Date(k.solved).toISOString()));
    assert.ok(over.length >= 3, "tickets that were open while the clocks changed");
    assert.ok(company.tickets.some((k) => k.solved && new Date(k.created).getUTCFullYear() !== new Date(k.solved).getUTCFullYear()), "and over the new year");
  });
});

describe("the helpdesk", () => {
  test("every way of sharing tickets out, and one agent away", async () => {
    const shared = desk<typeof import("../src/lib/helpdesk/assignment/shared")>("assignment/shared");
    const modes = (await sql<{ mode: string }>("SELECT DISTINCT mode FROM hd_team_assignment ORDER BY 1")).map((r) => r.mode);
    assert.deepEqual(modes, [...shared.HD_ASSIGN_MODES].sort());
    const ways = new Set((await sql<{ a: string }>("SELECT action->>'assign' AS a FROM hd_assignment_rules")).map((r) => r.a));
    assert.deepEqual(shared.HD_ASSIGN_ACTIONS.filter((a) => !ways.has(a)), [], "a new way: give it a rule in test/sample/desk.ts");
    assert.deepEqual(await sql("SELECT user_id FROM hd_agent_prefs WHERE availability = 'away'"), [{ user_id: PEOPLE.away.id }]);
    assert.equal(AGENT_IDS.length, SIZE.agents);
  });

  test("the app takes its workflows, rules, macros, forms, schedules and replies as they are", async () => {
    const refused: string[] = [];
    const ok = (what: string, r: { ok: boolean; error?: string }) => void (r.ok || refused.push(`${what}: ${r.error}`));
    const wf = desk<typeof import("../src/lib/helpdesk/workflows")>("workflows");
    for (const w of await sql("SELECT id, title, definition, draft FROM hd_workflows")) ok(w.title, await wf.validateWorkflowDefinition(w.published === 0 ? w.draft : w.definition.steps.length ? w.definition : w.draft, w.id));
    const rules = desk<typeof import("../src/lib/helpdesk/automations")>("automations");
    for (const a of await sql("SELECT name, event, conditions, actions FROM hd_automations")) ok(a.name, await rules.validateAutomationInput(a));
    const shared = desk<typeof import("../src/lib/helpdesk/assignment/shared")>("assignment/shared");
    for (const a of await sql("SELECT name, conditions, action FROM hd_assignment_rules")) ok(a.name, shared.validateRuleInput(a));
    const macros = desk<typeof import("../src/lib/helpdesk/macros")>("macros");
    for (const m of await sql("SELECT title, body, actions, team_id FROM hd_macros")) ok(m.title, await macros.validateMacroInput(m));
    const recurring = desk<typeof import("../src/lib/helpdesk/recurring")>("recurring");
    for (const s of await sql("SELECT team_id, subject, body, priority, pattern, holiday_rule, timezone, assign_mode FROM hd_recurring")) ok(s.subject, await recurring.validateRecurringInput(s));
    const calendars = desk<typeof import("../src/lib/helpdesk/calendars-shared")>("calendars-shared");
    for (const c of await sql("SELECT name, schedule FROM hd_calendars")) ok(c.name, calendars.validateSchedule(c.schedule));
    const portal = desk<typeof import("../src/lib/helpdesk/portal")>("portal");
    const { types } = await portal.getPortalSettings();
    assert.equal(types.length, 2);
    for (const rt of await sql("SELECT id, title, active, visibility, form, workflow_id FROM hd_request_types WHERE id = ANY($1)", [types.map((x) => x.id)])) {
      const why = await portal.portalBlockers(rt as never);
      ok(rt.title, { ok: !why.length, error: why.join() });
    }
    // Words the database takes as they come and a page then has no picture or color for.
    const { NOTICE_KINDS } = desk<typeof import("../src/lib/helpdesk/help-front-shared")>("help-front-shared");
    const known = async (table: string, column: string, words: readonly string[]) => {
      for (const { w } of await sql<{ w: string }>(`SELECT DISTINCT ${column} AS w FROM ${table}`)) ok(`${table}.${column}`, { ok: words.includes(w), error: w });
    };
    await known("hd_portal_notices", "kind", NOTICE_KINDS);
    await known("hd_teams", "icon", TEAM_ICON_NAMES);
    await known("newsletter_comments", "kind", ["comment", "submitted", "approved", "changes_requested", "scheduled"]);
    await known("links", "icon_type", ["favicon", "brand", "custom"]);
    assert.deepEqual(refused, []);
  });

  test("the 16 steps and the 40 items are partly done", async () => {
    const { getWorkflowProgress } = desk<typeof import("../src/lib/helpdesk/engine")>("engine");
    const p = (await getWorkflowProgress(TICKETS.workflow, "agent"))!;
    const { stepPlaces } = desk<typeof import("../src/lib/helpdesk/workflow-steps-shared")>("workflow-steps-shared");
    assert.equal(stepPlaces(company.desk.workflow as never).size, SIZE.workflowSteps);
    assert.ok(p, "the app shows how far it is");
    assert.deepEqual(await sql("SELECT s.state, count(*)::int AS n FROM hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id WHERE r.ticket_id = $1 GROUP BY 1 ORDER BY 1", [TICKETS.workflow]), [{ state: "active", n: 2 }, { state: "done", n: 7 }]);
    const [items] = await sql("SELECT count(*)::int AS n, count(done_at)::int AS done, count(cant_at)::int AS cant FROM hd_ticket_checklist_items WHERE ticket_id = $1", [TICKETS.checklist]);
    assert.deepEqual(items, { n: SIZE.checklistItems, done: 23, cant: 2 });
  });

  test("long conversations, pictures, zips and the named tickets", async () => {
    assert.ok((await one("SELECT count(*) FROM (SELECT ticket_id FROM hd_messages GROUP BY 1 HAVING count(*) > 60) x")) >= 3);
    assert.ok((await one("SELECT count(*) FROM hd_messages WHERE ticket_id = $1", [TICKETS.longThread])) > 60);
    assert.ok((await one("SELECT count(*) FROM hd_attachments WHERE mime_type = 'application/zip'")) >= 10);
    assert.ok((await one("SELECT count(*) FROM hd_attachments WHERE mime_type = 'image/png'")) >= 100);
    assert.equal(await one("SELECT portal_contact_id FROM hd_tickets WHERE id = $1", [TICKETS.portal]), PORTAL_CUSTOMER.id);
    assert.equal(await one("SELECT merged_into FROM hd_tickets WHERE id = $1", [TICKETS.merged]), TICKETS.mergeTarget);
    assert.equal(await one("SELECT count(*) FROM hd_tickets WHERE merged_into = $1", [TICKETS.mergeTarget]), 3);
    assert.equal(await one("SELECT count(*) FROM hd_tickets WHERE number <> id"), 0);
    assert.deepEqual(Object.values(TEAMS).map((t) => t.name), (await sql<{ name: string }>("SELECT name FROM hd_teams ORDER BY position")).map((r) => r.name));
    assert.equal(await one("SELECT count(*) FROM hd_tickets t WHERE workflow_run_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM hd_workflow_runs r WHERE r.id = t.workflow_run_id AND r.ticket_id = t.id)"), 0);
  });

  // Worked out once from what the sample is made of (test/sample/report.ts) and written down.
  test("the reports say exactly what was counted beforehand", async () => {
    const { reportSummary } = desk<typeof import("../src/lib/helpdesk/reports")>("reports");
    for (const { from, to, team, ...fixed } of REPORTS.ranges) {
      const said = await reportSummary({ from, to, team_id: team ? TEAMS[team].id : null }, { now });
      assert.deepEqual(Object.fromEntries(Object.keys(fixed).map((k) => [k, said[k as "created"]])), fixed, `${from} to ${to} ${team ?? ""}`);
      const want = expectedReport(company, from, to, team);
      const got = {
        ...Object.fromEntries(Object.keys(want).map((k) => [k, said[k as "created"]])),
        by_team: Object.fromEntries(said.by_team.map(({ name, created, solved, sla_met_percent }) => [name, { created, solved, sla_met_percent }])),
        by_agent: Object.fromEntries(said.by_agent.map(({ name, solved, first_reply_median_minutes }) => [name, { solved, first_reply_median_minutes }])),
        by_category: Object.fromEntries(said.by_category.map(({ category, created, solved }) => [category, { created, solved }])),
      };
      assert.deepEqual(got, want, `${from} to ${to} ${team ?? ""}`);
      assert.equal(said.series.reduce((n, p) => n + p.created, 0), want.created);
      assert.equal(said.series.reduce((n, p) => n + p.solved, 0), want.solved);
    }
  });

  // Last: it adds to what the others count.
  test("the app's next rows carry on from the sample's", async () => {
    const top = Object.fromEntries(await Promise.all(["hd_tickets", "hd_messages", "documents", "doc_versions", "users"].map(async (t) => [t, await one(`SELECT max(id) FROM ${t}`)])));
    const { createTicket } = desk<typeof import("../src/lib/helpdesk/tickets")>("tickets");
    const k = await createTicket({ subject: "One more", body: "Hello", requester: { id: PEOPLE.viewer.id, name: PEOPLE.viewer.name, email: "" }, team_id: TEAMS.people.id }, { silent: true });
    assert.deepEqual([k.id, k.number], [top.hd_tickets + 1, 1001 + SIZE.tickets]);
    assert.equal(await one("SELECT min(id) FROM hd_messages WHERE ticket_id = $1", [k.id]), top.hd_messages + 1);
    const d = await lib().createDocument({ space_id: SPACES.company.id, title: "One more", type: "knowledge", status: "draft", content: "Hello", summary: "", tags: [], author: PEOPLE.admin.name } as never);
    assert.equal(d.id, top.documents + 1);
    // Every table that counts up: its counter is past the last id, or the app's next row would be refused.
    const counters = await sql<{ t: string; c: string; s: string }>("SELECT c.relname AS t, a.attname AS c, pg_get_serial_sequence(quote_ident(c.relname), a.attname) AS s FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid AND c.relkind = 'r' WHERE c.relnamespace = 'public'::regnamespace AND a.attnum > 0 AND pg_get_serial_sequence(quote_ident(c.relname), a.attname) IS NOT NULL");
    assert.ok(counters.length > 100);
    for (const { t, c, s } of counters) {
      const [r] = await sql<{ max: string; last: string }>(`SELECT COALESCE(max("${c}"), 0) AS max, (SELECT last_value FROM ${s}) AS last FROM "${t}"`);
      assert.ok(Number(r.last) >= Number(r.max), `${t}.${c}: ${r.last} < ${r.max}`);
    }
  });
});
