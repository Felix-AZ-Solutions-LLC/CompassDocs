// One workspace with one of everything in it, and one person of every role,
// for the access grid (test/access-*.test.ts): who may call which route and
// open which page (RELEASE-TESTING.md 11.3).
//
// "One of everything" is read from the database: every table without a row
// gets one, its required columns filled by type and its foreign keys pointed
// at the rows already there. So a route about a new table finds something to
// refuse on the day it is written. Tables whose columns have rules of their
// own are in ROWS. Everything belongs to one viewer (`owner`), what only an agent
// can have to `agent`, and all of it carries MARKER in its text.
//
// Import this before any module of the app (./help-harness explains).

import { sha256 } from "./help-harness";
import { edition } from "./ee-stub";
import { withRequest } from "./route-harness";
import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";

// Everything core itself carries that a licence opens (test/support/licensed-edition).
edition.features = ["helpdesk", "policy_ack", "training", "audit_export", "sso", "scim"];

/** In the text of every row: a refusal that contains it has given something away. */
export const MARKER = "qzmarker";
/** An id nothing has. */
export const NOBODY = 2147483000;

/** Who tries every door. `owner`: the viewer the rows belong to (the ticket's requester, the approver named on it,
 * the training's taker). `stranger`: an agent of another team. `token`: a real API token, no browser. `customer`:
 * signed in to the portal. */
export const ACTORS = [
  "nobody",
  "customer",
  "token",
  "viewer",
  "owner",
  "editor",
  "approver",
  "trainer",
  "compliance",
  "announcer",
  "writer",
  "publisher",
  "stranger",
  "newbie",
  "agent",
  "lead",
  "manager",
  "deskadmin",
  "admin",
] as const;
export type Actor = (typeof ACTORS)[number];

/** Workspace roles that are not on the ladder, by what they run. */
const DELEGATES: Partial<Record<Actor, string>> = {
  trainer: "training-manager",
  compliance: "compliance-manager",
  announcer: "announcements-manager",
  writer: "newsletter-contributor",
  publisher: "newsletter-approver",
};
/** Desk roles. */
const DESK: Partial<Record<Actor, string>> = { newbie: "newbie", agent: "agent", lead: "team_lead", manager: "manager", deskadmin: "admin", stranger: "agent" };

// A page brings its style sheets with it; outside Next they have no names to give.
require.extensions[".css"] = (m) => void (m.exports = {});

// What a page leaves for after its answer (a view counted) has no answer to wait for here.
Object.assign(require("next/server"), { after: () => undefined }); // eslint-disable-line @typescript-eslint/no-require-imports

// Nothing here may leave the machine. A route that tries is told the network is down.
export const outside: string[] = [];
for (const k of ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"]) delete process.env[k];
{
  const real = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
    const first = (Array.isArray(args[0]) ? args[0][0] : args[0]) as { host?: string; path?: string } | number | string;
    const host = typeof first === "object" ? (first.path ? "" : (first.host ?? "")) : typeof args[1] === "string" ? args[1] : "";
    if (host && !/^(127\.|localhost$|::1$)/.test(host)) {
      outside.push(host);
      process.nextTick(() => this.destroy(Object.assign(new Error(`connect ECONNREFUSED ${host}`), { code: "ECONNREFUSED" })));
      return this;
    }
    return (real as (...a: unknown[]) => net.Socket).apply(this, args);
  } as typeof real;
}

type Row = Record<string, unknown>;
type Ids = Record<string, number | string>;

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();


/** A stored file's name, as an upload makes one. */
const stored = (of: string, ext = "txt") => `${sha256(of).slice(0, 32)}.${ext}`;

/** Tables whose rows need more than "something of the right type". In the order they are made. */
const ROWS: [string, (id: Ids) => Row][] = [
  ["spaces", () => ({ slug: "grid", name: `${MARKER} space`, visibility: "internal" })],
  ["documents", (id) => ({ space_id: id.spaces, slug: "grid-doc", status: "published", content: `# ${MARKER}`, ack_required: 1, author: "Somebody Else" })],
  ["doc_relations", (id) => ({ doc_id: id.documents, target_id: 1 })],
  ["doc_versions", () => ({ content: `# ${MARKER}` })],
  ["hd_teams", () => ({ name: `${MARKER} team` })],
  ["hd_workflows", () => ({ published: 1, version: 1 })],
  ["hd_request_types", (id) => ({ slug: "grid-type", team_id: id.hd_teams, visibility: "everyone", active: 1 })],
  ["hd_portal_contacts", () => ({ email: "customer@customer.test" })],
  ["hd_tickets", (id) => ({ number: 7001, requester_id: id.users, requester_name: "Somebody Else", requester_email: "owner@grid.test", team_id: id.hd_teams, status: "open", reply_token: "gridreplytoken" })],
  ["hd_messages", (id) => ({ ticket_id: id.hd_tickets, kind: "internal", body: MARKER, author_id: id.users })],
  ["hd_workflow_runs", (id) => ({ workflow_id: id.hd_workflows, state: "running" })],
  ["hd_workflow_steps", () => ({ kind: "task", state: "active", step_key: "one" })],
  ["hd_approvals", (id) => ({ approver_kind: "user", approver_user_id: id.asked, step_id: id.hd_workflow_steps })],
  ["hd_on_call", () => ({ starts_at: day(-1), ends_at: day(1) })],
  ["hd_ticket_events", () => ({ starts_at: day(3), ends_at: day(4), ready_at: day(2) })],
  ["hd_saved_views", (id) => ({ owner_id: id.agent })],
  ["hd_dashboards", (id) => ({ owner_id: id.agent, visibility: "private" })],
  ["hd_desk_art", (id) => ({ owner_user_id: id.agent, files: JSON.stringify({ 1920: stored("picture", "png"), 2560: stored("picture", "png"), 3840: stored("picture", "png") }) })],
  ["hd_integrations", () => ({ kind: "grafana" })],
  ["hd_time_entries", (id) => ({ minutes: 5, user_id: id.agent, ticket_id: id.hd_tickets })],
  ["hd_claude_cards", (id) => ({ kind: "reply", user_id: id.agent, ticket_id: id.hd_tickets })],
  ["hd_claude_messages", () => ({ role: "user" })],
  ["hd_pending_sends", (id) => ({ ticket_id: id.hd_tickets, user_id: id.agent, kind: "public", due_at: day(1) })],
  ["hd_calendar_feeds", (id) => ({ owner_id: id.agent })],
  ["hd_push_subscriptions", (id) => ({ user_id: id.agent, endpoint: "https://push.example.test/1" })],
  ["hd_claude_chats", (id) => ({ user_id: id.agent, ticket_id: id.hd_tickets })],
  ["hd_api_tokens", (id) => ({ role: "agent", principal_id: id.service, team_ids: [id.hd_teams] })],
  ["hd_workflow_start_ids", () => ({ mode: "this" })],
  ["hd_webhook_deliveries", () => ({ state: "failed" })],
  ["hd_category_draft", () => ({ id: 1 })],
  ["hd_recurring", () => ({ pattern: JSON.stringify({ every: "week", weekday: 1, hour: 9 }) })],
  ["hd_sla_policies", () => ({ priority: "normal" })],
  ["hd_ticket_parkings", () => ({ parked_at: day(0) })],
  ["file_requests", (id) => ({ kind: "file", user_id: id.users, document_id: id.documents, expires_at: day(1), token_hash: sha256("grid-file-request") })],
  ["space_contacts", (id) => ({ user_id: id.users })],
  ["user_favorites", (id) => ({ document_id: id.documents })],
  ["role_assignments", (id) => ({ user_id: id.users, scope_type: "space", space_id: id.spaces })],
  ["handbooks", () => ({ title: `${MARKER} handbook`, status: "published", confirm_whole: 1 })],
  ["hd_incidents", (id) => ({ ticket_id: id.hd_tickets, title: MARKER, banner: "none" })],
  ["hd_import_jobs", () => ({ source: "csv", mapping: JSON.stringify({ columns: { tickets: {}, messages: {}, comments: {} } }) })],
  ["diag_reports", () => ({ id: "CD-23456789", report: JSON.stringify({ id: "CD-23456789", created_at: day(0), note: MARKER }) })],
  ["workspace_exports", () => ({ id: sha256("export").slice(0, 32), status: "expired" })],
  ["handbook_sections", (id) => ({ handbook_id: id.handbooks })],
  ["handbook_items", (id) => ({ handbook_id: id.handbooks, section_id: id.handbook_sections, document_id: id.documents })],
  ["hd_attachments", (id) => ({ ticket_id: id.hd_tickets, uploaded_by: id.users, filename: "grid.txt", stored_name: stored("desk"), mime_type: "text/plain", size: MARKER.length })],
  ["newsletters", (id) => ({ status: "draft", created_by: id.users })],
  ["newsletter_assets", () => ({ stored_name: stored("picture", "png") })],
  ["announcements", () => ({ state: "posted", audience: "everyone" })],
  ["newsletter_files", (id) => ({ newsletter_id: id.newsletters, filename: "grid.txt", stored_name: stored("newsletter"), size: MARKER.length })],
  ["attachments", () => ({ filename: "grid.txt", stored_name: stored("document"), mime_type: "text/plain", size: MARKER.length })],
  ["hd_deleted_settings", () => ({ kind: "macro", item_id: 9000, data: JSON.stringify({ id: 9000, title: MARKER, body: MARKER }) })],
];

/** Tables the schema fills itself, or that a boot or a request writes for itself. */
const LEAVE = new Set(["settings", "role_permissions", "roles", "directory_fields", "mail_outbox_control", "hd_desk_departments", "sessions", "authz_shadow", "audit_log", "hd_agent_roles", "hd_team_members", "support_requests", "support_sessions", "support_token_uses", "duo_states", "hd_portal_previews", "directory_person_links", "mail_outbox", "ack_outbox"]);

export interface World {
  ids: Ids;
  /** The same kinds of row, of a document in a private space nobody here belongs to. */
  hidden: Ids;
  people: Record<Actor, number>;
  token: string;
  deskToken: string;
  q: (sql: string, args?: unknown[]) => Promise<Row[]>;
  /** What the writes of a run use up before the deletes come: the page is out of the recycle bin again, the phone forgotten. */
  again: () => Promise<void>;
}

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../../src/lib/db") as typeof import("../../src/lib/db");
/* eslint-enable @typescript-eslint/no-require-imports */

interface Column {
  table: string;
  name: string;
  type: string;
  required: boolean;
  unique: boolean;
  to: string | null;
  to_column: string | null;
}

export async function makeWorld(): Promise<World> {
  await db().getSetting("__schema_bootstrap__");
  const q = async (sql: string, args: unknown[] = []) => (await db().pool().query(sql, args)).rows as Row[];
  const columns = (await q(`
    SELECT c.table_name AS table, c.column_name AS name, c.data_type AS type,
           c.is_nullable = 'NO' AND c.column_default IS NULL AND c.is_identity = 'NO' AS required,
           f.confrelid::regclass::text AS to, ta.attname AS to_column
      FROM information_schema.columns c
      JOIN information_schema.tables t USING (table_schema, table_name)
      JOIN pg_attribute a ON a.attrelid = format('%I', c.table_name)::regclass AND a.attname = c.column_name
      LEFT JOIN pg_constraint f ON f.contype = 'f' AND f.conrelid = a.attrelid AND f.conkey = ARRAY[a.attnum]
      LEFT JOIN pg_attribute ta ON ta.attrelid = f.confrelid AND ta.attnum = f.confkey[1]
     WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' ORDER BY c.table_name, c.ordinal_position`)) as unknown as Column[];
  const tables = new Map<string, Column[]>();
  for (const c of columns) tables.set(c.table, [...(tables.get(c.table) ?? []), c]);

  const ids: Ids = {};
  const people = {} as Record<Actor, number>;
  const person = async (tag: string, role: string): Promise<number> =>
    (await q("INSERT INTO users (username, name, email, role, status) VALUES ($1, $2, $3, $4, 'active') RETURNING id", [`grid-${tag}`, `${tag} grid`, `${tag}@grid.test`, role]))[0].id as number;
  for (const a of ACTORS) {
    if (a === "nobody" || a === "customer" || a === "token") continue;
    people[a] = await person(a, a === "editor" || a === "approver" || a === "admin" ? a : "viewer");
    if (DELEGATES[a]) await q("INSERT INTO role_assignments (role_id, user_id, scope_type) SELECT id, $1, 'global' FROM roles WHERE key = $2", [people[a], DELEGATES[a]]);
  }
  ids.users = people.owner;
  ids.agent = people.agent;
  ids.asked = people.approver; // the approval waits for them; nobody decides their own request
  ids.spare = await person("spare", "viewer"); // an account to change and delete
  ids.service = await person("service", "viewer"); // who an API token of the desk works as

  // A table in ROWS says all it needs; for the others the optional owner (ticket, document, person) is filled too.
  const rowsOf = new Map(ROWS);
  const add = async (table: string, given?: Row) => {
    const row: Row = { ...given };
    const cols = tables.get(table)!;
    for (const c of cols) {
      if (c.name in row) continue;
      if (c.to && c.required && ids[c.to] === undefined) await add(c.to, rowsOf.get(c.to)?.(ids));
      if (c.to && ids[c.to] !== undefined && (c.required || (!given && /^(ticket|document|team|user|deck|handbook|person|space)_id$/.test(c.name)))) {
        row[c.name] = c.to_column === "id" ? ids[c.to] : (await q(`SELECT ${c.to_column} AS v FROM ${c.to} LIMIT 1`))[0]?.v;
      } else if (c.required) {
        row[c.name] = /json/.test(c.type) ? "{}" : /timestamp|date/.test(c.type) ? day(1) : /int|numeric|double|real/.test(c.type) ? 1 : c.type === "boolean" ? true : c.type === "ARRAY" ? [] : `${MARKER}-${table}`;
      }
    }
    const names = Object.keys(row);
    const made = (await q(
      names.length ? `INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING *` : `INSERT INTO ${table} DEFAULT VALUES RETURNING *`,
      names.map((n) => row[n])
    ))[0];
    ids[table] = (made.id ?? made[cols[0].name]) as number | string;
  };

  for (const t of LEAVE) ids[t] = ((await q(`SELECT * FROM ${t} LIMIT 1`))[0]?.id as number) ?? NOBODY;
  for (const t of [...rowsOf.keys(), ...tables.keys()]) {
    if (ids[t] !== undefined) continue;
    try {
      await add(t, rowsOf.get(t)?.(ids));
    } catch (e) {
      throw new Error(`The access grid needs a row for ${t} (test/support/access-world.ts, ROWS): ${(e as Error).message}`);
    }
  }

  // What only its own kind of reader gets: a customer's request, a ticket in the recycle bin, an email the requester sent.
  const one = async (table: string, row: Row) => {
    const names = Object.keys(row);
    return (await q(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`, Object.values(row)))[0].id as number;
  };
  const contact = ids.hd_portal_contacts;
  ids.customer_ticket = await one("hd_tickets", { number: 7003, subject: MARKER, team_id: ids.hd_teams, status: "open", portal_contact_id: contact, requester_email: "customer@customer.test", source: "portal" });
  ids.customer_message = await one("hd_messages", { ticket_id: ids.customer_ticket, kind: "public", via: "email", body: MARKER, author_email: "customer@customer.test" });
  ids.customer_file = await one("hd_attachments", { ticket_id: ids.customer_ticket, message_id: ids.customer_message, portal_contact_id: contact, filename: "grid.txt", stored_name: stored("customer"), mime_type: "text/plain", size: MARKER.length });
  ids.own_message = await one("hd_messages", { ticket_id: ids.hd_tickets, kind: "public", via: "email", body: MARKER, author_id: ids.users });
  // And what anybody may read: a public space, on the public site and in the help centre, and a shared page.
  ids.public_space = await one("spaces", { slug: "grid-public", name: "Public", visibility: "public" });
  ids.public_document = await one("documents", { space_id: ids.public_space, slug: "open", title: "Open", status: "published", content: "Text" });
  ids.public_file = await one("attachments", { document_id: ids.public_document, filename: "grid.txt", stored_name: stored("public"), mime_type: "text/plain", size: MARKER.length });
  const space_id = await one("spaces", { slug: "grid-hidden", name: MARKER, visibility: "private" });
  const document_id = await one("documents", { space_id, slug: "hidden", title: MARKER, status: "published", content: MARKER, ack_required: 1 });
  const hidden: Ids = {
    spaces: space_id,
    documents: document_id,
    attachments: await one("attachments", { document_id, filename: `${MARKER}.txt`, stored_name: stored("hidden"), mime_type: "text/plain", size: MARKER.length }),
    doc_comments: await one("doc_comments", { document_id, user_id: people.owner, body: MARKER }),
    doc_versions: await one("doc_versions", { document_id, title: MARKER, content: MARKER }),
    doc_dms_links: await one("doc_dms_links", { document_id, title: MARKER, url: "https://dms.example.test/1" }),
    change_requests: await one("change_requests", { document_id, title: MARKER, content: MARKER, created_by: people.owner }),
    suggestions: await one("suggestions", { document_id, body: MARKER, created_by: people.owner }),
  };
  await db().setSetting("nested_pages_enabled", "1");
  await db().setSetting("public_site_enabled", "1");
  await db().setSetting("share_links_enabled", "1");
  const { HD_HELP_CENTRE_SETTINGS_KEY } = await import("../../src/lib/helpdesk/help-centre");
  await db().setSetting(HD_HELP_CENTRE_SETTINGS_KEY, JSON.stringify({ enabled: true, from_spaces: true, spaces: [ids.public_space] }));
  for (const status of ["in_review", "approved", "sent"]) ids[`newsletter_${status}`] = await one("newsletters", { subject: MARKER, body: MARKER, status, created_by: people.owner });
  for (const m of [ids.customer_message, ids.own_message]) await q("INSERT INTO hd_message_html (message_id, html) VALUES ($1, $2)", [m, `<p>${MARKER}</p>`]);
  ids.v1_document = await one("documents", { space_id: ids.spaces, slug: "v1", title: MARKER, status: "draft", content: MARKER });
  ids.second_cc = await one("hd_ticket_ccs", { ticket_id: ids.hd_tickets, email: "second@customer.test" });
  ids.finished = await one("training_assignments", { deck_id: ids.training_decks, user_id: ids.spare, completed_at: day(-1) });
  ids.trashed = await one("documents", { space_id: ids.spaces, slug: "trashed", title: MARKER, status: "draft", content: MARKER, deleted_at: day(-1) });
  ids.cover = await one("hd_on_call", { team_id: ids.hd_teams, user_id: people.agent, starts_at: day(5), ends_at: day(6), source: "override" });
  await q("INSERT INTO hd_languages (code) VALUES ('fr') ON CONFLICT DO NOTHING");
  await one("hd_tickets", { number: 7002, subject: MARKER, team_id: ids.hd_teams, status: "open", deleted_at: day(-1), deleted_by: people.agent });

  for (const { f } of await q("SELECT stored_name AS f FROM attachments UNION SELECT stored_name FROM hd_attachments UNION SELECT stored_name FROM newsletter_files UNION SELECT stored_name FROM newsletter_assets")) {
    writeFileSync(path.join(process.env.COMPASSDOCS_UPLOAD_DIR!, String(f)), MARKER);
  }

  // The desk's people, in the team that has the ticket; the stranger in another.
  const other = (await q("INSERT INTO hd_teams (name, position) VALUES ('Another team', 99) RETURNING id"))[0].id;
  for (const [a, role] of Object.entries(DESK)) {
    const uid = people[a as Actor];
    await q("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2)", [uid, role]);
    await q("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, $3)", [a === "stranger" ? other : ids.hd_teams, uid, a === "lead" ? "lead" : "agent"]);
  }
  await q("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, 'agent')", [ids.spare]);
  await q("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, 'agent')", [ids.hd_teams, ids.spare]);
  await db().setSetting("helpdesk_portal", JSON.stringify({ enabled: true, brand_name: "Grid", types: [{ id: ids.hd_request_types, team_id: null }] }));

  const { token } = await db().createApiToken(people.admin, "grid");
  const desk = await (await import("../../src/lib/helpdesk/api-tokens")).createApiToken({ name: "grid", shown_as: "grid", role: "agent", team_ids: [ids.hd_teams as number], expires_at: null }, { id: people.admin, name: "admin grid", role: "admin" } as never);
  const phone = (await q("SELECT * FROM hd_push_subscriptions WHERE id = $1", [ids.hd_push_subscriptions]))[0];
  const again = async () => {
    await q("UPDATE documents SET deleted_at = $2 WHERE id = $1", [ids.trashed, day(-1)]);
    await q("INSERT INTO hd_push_subscriptions OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_record(NULL::hd_push_subscriptions, $1::jsonb) ON CONFLICT DO NOTHING", [JSON.stringify(phone)]);
  };
  return { ids, hidden, people, again, token, deskToken: desk.token, q };
}

/** Lets the test's process end: a workspace export somebody was allowed to start, the live queue's listener, and the pool. */
export async function endWorld(): Promise<void> {
  await (await import("../../src/lib/workspace-export")).abortWorkspaceExports();
  const exports = (globalThis as { __compassExports?: Map<string, unknown> }).__compassExports;
  for (let i = 0; exports?.size && i < 100; i++) await new Promise((r) => setTimeout(r, 100));
  await (await import("../../src/lib/helpdesk/live")).stopLive();
  await db().pool().end();
}

// --- Trying a door -------------------------------------------------------------

const ORIGIN = "http://localhost";
let ip = 0;

/** The request this person's browser sends, signed in afresh: a route that signs somebody out must not end the next try. */
export async function requestAs(w: World, who: Actor, method: string, url: string, body?: unknown): Promise<Request> {
  ip = (ip + 1) % 60_000;
  const headers: Record<string, string> = { host: "localhost", origin: ORIGIN, "sec-fetch-site": "same-origin", ...(url.includes("inline=1") ? { "sec-fetch-dest": "iframe" } : {}), "x-forwarded-for": `10.9.${ip >> 8}.${ip & 255}`, "user-agent": "AccessGrid/1.0" };
  // The helpdesk's own API takes its own tokens.
  if (who === "token") headers.authorization = `Bearer ${url.startsWith("/api/helpdesk/v1/") ? w.deskToken : w.token}`;
  else if (who === "customer") {
    const t = randomBytes(32).toString("hex");
    await w.q("INSERT INTO hd_portal_sessions (contact_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [w.ids.hd_portal_contacts, sha256(t)]);
    headers.cookie = `compass_portal=${t}`;
  } else if (who !== "nobody") {
    const t = randomBytes(32).toString("hex");
    await db().createSession(t, w.people[who], day(1 / 24));
    headers.cookie = `compass_session=${t}`;
  }
  if (method === "GET" || method === "HEAD") return new NextRequest(ORIGIN + url, { method, headers });
  headers["content-type"] = "application/json";
  return new NextRequest(ORIGIN + url, { method, headers, body: JSON.stringify(body ?? {}) });
}

export interface Tried {
  status: number;
  text: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function tryRoute(req: Request, handler: any, params: Record<string, unknown>): Promise<Tried> {
  return withRequest(req, async () => {
    try {
      const res: Response = await handler(req, { params: Promise.resolve(params) });
      // A live stream never ends by itself.
      if (/event-stream/.test(res.headers.get("content-type") ?? "")) {
        await res.body?.cancel();
        return { status: res.status, text: "" };
      }
      return { status: res.status, text: await res.text() };
    } catch (e) {
      return { status: 599, text: `threw ${(e as Error).stack ?? e}` };
    }
  });
}

/** What a layout has around it: drawn by one that lets the page through. */
const PAGE = "qz-the-page-goes-here";

/**
 * Open a page, or one of the layouts around it, as Next would call it: "open", "404", "to /login", or "refused" when
 * it draws a screen that says so. A browser may ask for a page alone (moving between pages reloads no layout), so the
 * two are tried one by one. `text`: every word it draws. What a page calls itself is test/page-titles.test.ts's.
 */
export async function tryPage(req: Request, file: any, props: { params: Record<string, unknown>; searchParams?: Record<string, string>; layout?: boolean }): Promise<Opened> {
  return withRequest(req, async () => {
    try {
      const drawn = await file.default({ params: Promise.resolve(props.params), searchParams: Promise.resolve(props.searchParams ?? {}), children: PAGE });
      const text = words(drawn);
      return { answer: REFUSES.test(text) || (props.layout && !text.includes(PAGE)) ? "refused" : "open", text };
    } catch (e) {
      return { answer: thrown(e), text: "" };
    }
  });
}

export interface Opened {
  answer: string;
  text: string;
}

/** The components that stand where a page would be, for someone it is not for. */
const REFUSES = /^<(DeskPageForbidden|DeskForbidden|DeskLicenceGate|PortalClosed)>$/m;

function thrown(e: unknown): string {
  const digest = String((e as { digest?: string }).digest ?? "");
  if (digest.startsWith("NEXT_REDIRECT")) return `to ${digest.split(";")[2]}`;
  if (/^NEXT_(NOT_FOUND|HTTP_ERROR_FALLBACK;404)/.test(digest)) return "404";
  return `threw ${(e as Error).stack ?? e}`;
}

/** Every string anywhere in what a page draws, and the components it draws them with, as "<Name>". */
function words(v: unknown, seen = new Set<unknown>()): string {
  if (typeof v === "string") return v + "\n";
  if (!v || typeof v !== "object" || seen.has(v)) return "";
  seen.add(v);
  const type = (v as { type?: { name?: string } }).type;
  if (typeof type === "function") return `<${(type as { name: string }).name}>\n` + words((v as { props?: unknown }).props, seen);
  return Object.values(v).map((x) => words(x, seen)).join("");
}
