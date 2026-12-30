// What the workspace holds and does, in numbers (1.31.0), for a diagnostics
// report: every table counted, what each feature is used for, thirty days of
// activity, the settings that are on, and what was changed lately. Never a
// title, a name, an address or anything someone wrote: counts, dates, kinds
// and switches only.
//
// Tables are read from the database's own catalogue, so a new module is
// counted without being listed here. It all runs on one connection with a
// short time limit per question and a budget for the whole; a question that
// takes too long falls back to Postgres's own estimate. Server-only.

import "server-only";
import type { PoolClient } from "pg";
import { dbReady, pool } from "../db";
import { SETTINGS_ACTIONS } from "../settings-changes";
import { browserOf } from "./browser-name";
import { scrub } from "./scrub";

const QUESTION_MS = 2_000;
const BUDGET_MS = 20_000;

/** The column that says when a row was made, the first of these a table has. */
const MADE = ["created_at", "at", "viewed_at", "searched_at", "clicked_at", "downloaded_at", "used_at", "acknowledged_at", "confirmed_at", "decided_at", "started_at", "logged_at", "counted_at", "taken_at", "declared_at", "added_at", "assigned_at", "linked_at", "last_at", "last_seen", "seen_at", "updated_at", "sent_at"];

export interface TableUse {
  table: string;
  rows: number;
  /** Counted, or Postgres's own estimate (a very large table). */
  exact: boolean;
  bytes: number;
  day?: number;
  week?: number;
  month?: number;
}

type Ask = <T extends Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[] | null>;

/** One connection, read only, each question limited. A question that fails answers null. */
async function reading<T>(run: (ask: Ask, late: () => boolean) => Promise<T>): Promise<T> {
  await dbReady();
  const client: PoolClient = await pool().connect();
  const started = Date.now();
  let broken: Error | undefined;
  try {
    await client.query(`SET statement_timeout = ${QUESTION_MS}`);
    await client.query("SET default_transaction_read_only = on");
    const ask: Ask = async (sql, params) => {
      try {
        return (await client.query(sql, params)).rows;
      } catch {
        return null;
      }
    };
    return await run(ask, () => Date.now() - started > BUDGET_MS);
  } finally {
    // A connection whose settings can't be put back is thrown away, not returned.
    await client.query("RESET statement_timeout; RESET default_transaction_read_only").catch((e: Error) => (broken = e));
    client.release(broken);
  }
}

const ident = (s: string) => `"${s.replaceAll('"', '""')}"`;

export async function tableUse(ask: Ask, late: () => boolean): Promise<TableUse[]> {
  const tables =
    (await ask<{ name: string; estimate: number; bytes: number; columns: string[] | null }>(
      `SELECT c.relname AS name, GREATEST(c.reltuples, 0)::float8 AS estimate, pg_total_relation_size(c.oid)::float8 AS bytes,
              (SELECT array_agg(a.attname::text) FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.atttypid = 'timestamptz'::regtype) AS columns
         FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') ORDER BY c.relname`
    )) ?? [];
  const out: TableUse[] = [];
  for (const t of tables) {
    const made = MADE.find((m) => t.columns?.includes(m));
    const since = (days: number) => `count(*) FILTER (WHERE ${ident(made!)} > now() - interval '${days} days')::int`;
    const r = late() ? null : await ask<{ rows: number; day?: number; week?: number; month?: number }>(`SELECT count(*)::float8 AS rows${made ? `, ${since(1)} AS day, ${since(7)} AS week, ${since(30)} AS month` : ""} FROM ${ident(t.name)}`);
    out.push(r?.[0] ? { table: t.name, exact: true, bytes: t.bytes, ...r[0] } : { table: t.name, rows: Math.round(t.estimate), exact: false, bytes: t.bytes });
  }
  return out;
}

// --- Features -----------------------------------------------------------------------

/** What each part of the app keeps its work in: the first table is what is counted, all of them say whether it is used. */
export const FEATURES: { key: string; label: string; tables: string[] }[] = [
  { key: "documents", label: "Documents", tables: ["documents", "doc_versions", "doc_views"] },
  { key: "comments", label: "Comments", tables: ["doc_comments"] },
  { key: "suggestions", label: "Suggested edits", tables: ["suggestions"] },
  { key: "review", label: "Review and approval", tables: ["change_requests"] },
  { key: "attachments", label: "Files on documents", tables: ["attachments", "attachment_versions"] },
  { key: "sharing", label: "Shared links", tables: ["doc_shares"] },
  { key: "templates", label: "Document templates", tables: ["doc_templates"] },
  { key: "search", label: "Search", tables: ["search_events"] },
  { key: "ai", label: "AI assistant", tables: ["ai_usage"] },
  { key: "subscriptions", label: "Followed spaces", tables: ["space_subscriptions"] },
  { key: "favorites", label: "Favorites", tables: ["user_favorites", "user_favorite_people"] },
  { key: "announcements", label: "Announcements", tables: ["announcements"] },
  { key: "newsletters", label: "Newsletters", tables: ["newsletters", "newsletter_deliveries"] },
  { key: "handbooks", label: "Handbooks", tables: ["handbooks", "handbook_confirmations"] },
  { key: "policies", label: "Policies to confirm", tables: ["policy_assignments", "acknowledgements"] },
  { key: "training", label: "Training", tables: ["training_decks", "training_assignments"] },
  { key: "directory", label: "Directory", tables: ["directory_people", "directory_corrections"] },
  { key: "links", label: "Links", tables: ["links", "link_clicks"] },
  { key: "status", label: "Status of services", tables: ["status_services", "status_incidents"] },
  { key: "webhooks", label: "Messages to channels", tables: ["webhooks"] },
  { key: "api", label: "Personal API tokens", tables: ["api_tokens"] },
  { key: "connector", label: "Claude connector", tables: ["oauth_tokens", "oauth_clients"] },
  { key: "groups", label: "Groups", tables: ["groups", "group_members"] },
  { key: "exports", label: "Workspace exports", tables: ["workspace_exports"] },
  { key: "desk", label: "Helpdesk tickets", tables: ["hd_tickets", "hd_messages"] },
  { key: "desk_mail", label: "Help mailboxes", tables: ["hd_mailboxes", "hd_m365_mailboxes", "hd_m365_messages"] },
  { key: "desk_portal", label: "Customer portal", tables: ["hd_portal_contacts", "hd_portal_sessions"] },
  { key: "desk_help_center", label: "Help Center", tables: ["hd_hc_journeys", "hd_hc_searches"] },
  { key: "desk_approvals", label: "Desk approvals", tables: ["hd_approvals"] },
  { key: "desk_workflows", label: "Desk workflows", tables: ["hd_workflows", "hd_workflow_runs"] },
  { key: "desk_automations", label: "Desk automations", tables: ["hd_automations"] },
  { key: "desk_macros", label: "Macros", tables: ["hd_macros"] },
  { key: "desk_canned", label: "Canned responses", tables: ["hd_canned_responses", "hd_canned_uses"] },
  { key: "desk_checklists", label: "Checklists", tables: ["hd_checklist_templates", "hd_ticket_checklists"] },
  { key: "desk_calendar", label: "Event calendar", tables: ["hd_ticket_events", "hd_calendar_feeds"] },
  { key: "desk_recurring", label: "Recurring tickets", tables: ["hd_recurring", "hd_recurring_runs"] },
  { key: "desk_time", label: "Time tracking", tables: ["hd_time_entries"] },
  { key: "desk_incidents", label: "Major incidents", tables: ["hd_incidents"] },
  { key: "desk_assets", label: "Assets", tables: ["hd_assets"] },
  { key: "desk_claude", label: "Claude in the desk", tables: ["hd_claude_chats", "hd_claude_messages"] },
  { key: "desk_chat", label: "Desk in Teams and Slack", tables: ["hd_chat_threads"] },
  { key: "desk_webhooks", label: "Desk webhooks and API", tables: ["hd_webhooks", "hd_webhook_deliveries", "hd_api_tokens"] },
  { key: "desk_push", label: "Desk notifications in the browser", tables: ["hd_push_subscriptions"] },
];

export interface FeatureUse {
  key: string;
  label: string;
  state: "used this month" | "set up, quiet" | "not used";
  items: number;
  month: number;
}

export function featureUse(tables: TableUse[]): FeatureUse[] {
  const by = new Map(tables.map((t) => [t.table, t]));
  return FEATURES.map((f) => {
    const all = f.tables.map((t) => by.get(t)).filter((t) => t !== undefined);
    const month = all.reduce((n, t) => n + (t.month ?? 0), 0);
    const any = all.some((t) => t.rows > 0);
    return { key: f.key, label: f.label, state: month ? "used this month" : any ? "set up, quiet" : "not used", items: all[0]?.rows ?? 0, month };
  });
}

// --- Kinds and activity ---------------------------------------------------------------

/** Columns with a fixed set of values, each counted by value. Never one people type into. */
export const KINDS: [name: string, table: string, value: string][] = [
  ["documents_by_status", "documents", "CASE WHEN deleted_at IS NOT NULL THEN 'in the trash' WHEN branch_of IS NOT NULL THEN 'proposed change' ELSE status END"],
  ["documents_by_type", "documents", "type"],
  ["users_by_role", "users", "role"],
  ["users_by_status", "users", "status"],
  ["users_by_sign_in", "users", "auth_provider"],
  ["users_with_authenticator", "users", "CASE WHEN totp_enabled = 1 THEN 'on' ELSE 'off' END"],
  ["open_sessions_by_sign_in", "sessions", "coalesce(auth_method, 'unknown')"],
  ["changes_by_status", "change_requests", "status"],
  ["suggestions_by_status", "suggestions", "status"],
  ["newsletters_by_status", "newsletters", "status"],
  ["views_by_source", "doc_views", "source"],
  ["files_by_kind", "attachments", "split_part(mime_type, '/', 1)"],
  ["email_by_status", "mail_outbox", "status"],
  ["tickets_by_status", "hd_tickets", "CASE WHEN deleted_at IS NOT NULL THEN 'in the bin' ELSE status END"],
  ["tickets_by_priority", "hd_tickets", "priority"],
  ["tickets_by_source", "hd_tickets", "source"],
  ["ticket_messages_by_kind", "hd_messages", "kind"],
  ["ticket_messages_by_channel", "hd_messages", "via"],
  ["logged_contacts_by_kind", "hd_messages", "coalesce(contact, 'not a contact')"],
  ["approvals_by_decision", "hd_approvals", "decision"],
  ["workflow_runs_by_state", "hd_workflow_runs", "state"],
  ["webhook_deliveries_by_state", "hd_webhook_deliveries", "state"],
  ["mailbox_messages_by_state", "hd_m365_messages", "state"],
];

/** Thirty days, day by day. */
export const DAILY: [name: string, table: string, at: string, where?: string][] = [
  ["sign_ins", "audit_log", "at", "action = 'auth.login'"],
  ["failed_sign_ins", "audit_log", "at", "action = 'auth.login_failed'"],
  ["document_views", "doc_views", "viewed_at"],
  ["searches", "search_events", "searched_at"],
  ["document_edits", "doc_versions", "created_at"],
  ["ai_requests", "ai_usage", "at"],
  ["emails_queued", "mail_outbox", "created_at"],
  ["notifications", "notifications", "created_at"],
  ["tickets_opened", "hd_tickets", "created_at"],
  ["ticket_messages", "hd_messages", "created_at"],
  ["everything_audited", "audit_log", "at"],
];

const tally = (rows: { value: string | null; n: number }[] | null) => (rows === null ? null : Object.fromEntries(rows.map((r) => [String(r.value ?? "none").slice(0, 40), r.n])));

// --- Settings ---------------------------------------------------------------------------

/** The words a setting may be shown with. Any other text is only said to be set. */
const WORDS = new Set(
  "on off auto strict relaxed simple none all any never always yes no true false enabled disabled smtp m365 acs relay hourly daily weekly monthly instant digest microsoft google generic okta openai anthropic azure voyage ollama local blob s3 everyone admins admin approver editor viewer agents staff public internal private members light dark system slate graphite black medium long short iso us eu 12h 24h tls starttls ssl internal_ca custom acme next previous queue stay".split(" ")
);

/** Numbers that are someone's own (a code, a tenant, a phone) stay out whatever they look like. */
const NEVER = /(?:secret|pass|token|key|hash|salt|code|phone|tenant|client|account|(?:^|_)pin(?:$|_))/i;

/** A date, a time of day or a version. */
const PLAIN = /^(?:\d{4}-\d{2}-\d{2}(?:T[\d:.]{5,12}Z?)?|\d{2}:\d{2}|\d{1,3}\.\d{1,3}\.\d{1,3})$/;

function isZone(s: string): boolean {
  if (!/^[A-Z][A-Za-z_]{1,20}\/[A-Za-z_/-]{2,40}$/.test(s)) return false;
  try {
    return !!new Intl.DateTimeFormat("en", { timeZone: s });
  } catch {
    return false;
  }
}

/** One stored setting: switches, numbers and known words as they are; anything else only as "set". */
export function shownSetting(raw: unknown, depth = 0): unknown {
  if (raw === null || raw === "" || raw === undefined) return "empty";
  if (typeof raw === "boolean" || typeof raw === "number") return raw;
  if (Array.isArray(raw)) return `${raw.length} listed`;
  if (typeof raw === "object") {
    if (depth >= 3) return "set";
    const entries = Object.entries(raw);
    // Keys can be data (an address, a name): only plain ones are kept.
    return Object.fromEntries(entries.filter(([k]) => /^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(k)).slice(0, 80).map(([k, v]) => [k, NEVER.test(k) ? (v ? "set" : "empty") : shownSetting(v, depth + 1)]));
  }
  const s = String(raw);
  if (/enc:v1:/.test(s)) return "set (sealed)";
  if (/^-?\d{1,6}(?:\.\d{1,3})?$/.test(s)) return Number(s);
  if (WORDS.has(s.toLowerCase()) || PLAIN.test(s) || isZone(s)) return s;
  if (depth === 0 && /^[[{]/.test(s)) {
    try {
      return shownSetting(JSON.parse(s), 1);
    } catch {
      return "set";
    }
  }
  return "set";
}

// --- All of it -----------------------------------------------------------------------------

export interface WorkspaceUse {
  features: FeatureUse[];
  tables: TableUse[];
  kinds: Record<string, Record<string, number> | null>;
  people: Record<string, number> | null;
  daily: Record<string, { day: string; n: number }[] | null>;
  actions: Record<string, number> | null;
  browsers: Record<string, number> | null;
  settings: Record<string, unknown>;
  changes: { at: string; action: string }[] | null;
  /** The budget ran out, so some counts are estimates. */
  cut_short: boolean;
}

export async function workspaceUse(): Promise<WorkspaceUse> {
  return reading(async (ask, late) => {
    // The short questions first, so a very large database still answers them.
    const people = await ask<Record<string, number>>(
      `SELECT (SELECT count(*) FROM users)::int AS accounts,
              (SELECT count(*) FROM users WHERE status = 'active')::int AS active_accounts,
              (SELECT count(*) FROM users WHERE last_login_at > now() - interval '1 day')::int AS signed_in_day,
              (SELECT count(*) FROM users WHERE last_login_at > now() - interval '7 days')::int AS signed_in_week,
              (SELECT count(*) FROM users WHERE last_login_at > now() - interval '30 days')::int AS signed_in_month,
              (SELECT count(*) FROM users WHERE last_login_at IS NULL)::int AS never_signed_in,
              (SELECT count(DISTINCT user_id) FROM doc_views WHERE viewed_at > now() - interval '7 days')::int AS readers_week,
              (SELECT count(*) FROM sessions WHERE expires_at > now())::int AS open_sessions`
    );
    const settingsRows = (await ask<{ key: string; value: string }>("SELECT key, value FROM settings ORDER BY key")) ?? [];
    const settings = Object.fromEntries(settingsRows.map((r) => [scrub(r.key, 80), NEVER.test(r.key) ? (r.value ? "set" : "empty") : shownSetting(r.value)]));
    const changes = await ask<{ at: Date; action: string }>("SELECT at, action FROM audit_log WHERE action = ANY($1::text[]) AND at > now() - interval '30 days' ORDER BY at DESC LIMIT 100", [SETTINGS_ACTIONS]);
    const kinds: WorkspaceUse["kinds"] = {};
    for (const [name, table, value] of KINDS) kinds[name] = tally(await ask(`SELECT ${value} AS value, count(*)::int AS n FROM ${ident(table)} GROUP BY 1 ORDER BY 2 DESC LIMIT 20`));
    const daily: WorkspaceUse["daily"] = {};
    for (const [name, table, at, where] of DAILY)
      daily[name] = await ask(`SELECT to_char(${ident(at)} AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*)::int AS n FROM ${ident(table)} WHERE ${ident(at)} > now() - interval '30 days'${where ? ` AND ${where}` : ""} GROUP BY 1 ORDER BY 1`);
    const actions = tally(await ask("SELECT action AS value, count(*)::int AS n FROM audit_log WHERE at > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 150"));
    const agents = await ask<{ ua: string; n: number }>("SELECT left(coalesce(user_agent, ''), 300) AS ua, count(*)::int AS n FROM sessions WHERE created_at > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 500");
    const browsers: Record<string, number> = {};
    for (const a of agents ?? []) browsers[browserOf(a.ua)] = (browsers[browserOf(a.ua)] ?? 0) + a.n;
    const tables = await tableUse(ask, late);
    return {
      features: featureUse(tables),
      tables,
      kinds,
      people: people?.[0] ?? null,
      daily,
      actions,
      browsers: agents ? browsers : null,
      settings,
      changes: changes?.map((c) => ({ at: new Date(c.at).toISOString(), action: c.action })) ?? null,
      cut_short: late(),
    };
  });
}
