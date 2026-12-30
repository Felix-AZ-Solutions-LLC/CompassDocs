// The record of errors (1.31.0): what the server logs as an error or a
// warning, and what a browser reports, kept 30 days as one row per distinct
// one with how often and when. It changes nothing about the log itself.
//
// Kept in memory first and written once a minute, so an error costs no query
// and a database that is down loses nothing but the last minute of a process
// that dies. Nothing here logs: it would be listening to itself.
// Server-only.

import "server-only";
import { createHash } from "node:crypto";
import { format } from "node:util";
import { splitTag } from "../log";
import { browserOf } from "./browser-name";
import { scrub } from "./scrub";
import pkg from "../../../package.json";

export type EventLevel = "error" | "warn";
export interface NotedEvent {
  level: EventLevel;
  source: "server" | "browser";
  tag: string;
  message: string;
  stack: string;
}
interface Pending extends NotedEvent {
  count: number;
  first: number;
  last: number;
}
interface JobRun {
  ok: number | null;
  failed: number | null;
  ms: number;
}
interface Journal {
  events: Map<string, Pending>;
  jobs: Map<string, JobRun>;
  installed: boolean;
  flushing: boolean;
}

/** Distinct events held between two writes; past it, new ones are left out (the log has them). */
const MAX_PENDING = 200;
const KEEP_DAYS = 30;
const MAX_ROWS = 1000;

const G = globalThis as unknown as { __compassJournal?: Journal; __compassNote?: (level: string, text: string) => void; __compassJobRan?: (name: string, ok: boolean, ms: number) => void };
const journal = (): Journal => (G.__compassJournal ??= { events: new Map(), jobs: new Map(), installed: false, flushing: false });

/** The same error said of another row, person or minute is one error. */
export function fingerprint(e: NotedEvent): string {
  const shape = e.message
    .slice(0, 300)
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "#")
    .replace(/\d+/g, "#");
  return createHash("sha1").update(`${e.level}|${e.source}|${e.tag}|${shape}`).digest("hex").slice(0, 16);
}

export function note(e: NotedEvent, now = Date.now()): void {
  const clean: NotedEvent = { level: e.level, source: e.source, tag: e.tag.slice(0, 60), message: scrub(e.message, 600), stack: scrub(e.stack, 2000) };
  if (!clean.message.trim()) return;
  const key = fingerprint(clean);
  const { events } = journal();
  const had = events.get(key);
  if (had) {
    had.count++;
    had.last = now;
    return;
  }
  if (events.size < MAX_PENDING) events.set(key, { ...clean, count: 1, first: now, last: now });
}

/** A console line as an event: its first line, and what follows as the stack. */
export function noteText(level: EventLevel, text: string): void {
  const line = text.trim();
  // Next prints a request's error itself ("⨯ …"); onRequestError has it with its route.
  if (!line || line.startsWith("⨯")) return;
  const { event, message } = splitTag(line);
  const [first, ...rest] = message.split("\n");
  note({ level, source: "server", tag: event ?? "", message: first, stack: rest.slice(0, 14).join("\n") });
}

/** An error in a page or a route (instrumentation onRequestError): the route's pattern, never the address asked for. */
export function noteRequestError(error: unknown, method: string, route: string, type: string): void {
  const e = error as { message?: unknown; stack?: unknown; digest?: unknown } | null;
  const message = typeof e?.message === "string" && e.message ? e.message : String(error);
  const digest = typeof e?.digest === "string" ? `Reference: ${e.digest.slice(0, 40)}\n` : "";
  const stack = typeof e?.stack === "string" ? e.stack.split("\n").slice(1, 15).join("\n") : "";
  note({ level: "error", source: "server", tag: type === "route" ? "api" : "page", message: `${method} ${route}: ${message}`, stack: digest + stack });
}

/** What kind of page an address is: settings pages as they are, anything else without the part that names something. */
export function pageKind(path: string): string {
  const parts = path.split(/[?#]/)[0].split("/").filter(Boolean);
  const settings = parts[0] === "admin" || (parts[0] === "desk" && parts[1] === "settings");
  const plain = (p: string) => (/^[a-z][a-z-]{0,30}$/.test(p) ? p : "…");
  return `/${(settings ? parts.slice(0, 4) : parts.length > 1 ? [parts[0], "…"] : parts).map((p) => (p === "…" ? p : plain(p))).join("/")}`;
}

/** An error in someone's browser (POST /api/client-errors). */
export function noteBrowserError(message: string, stack: string, path: string, userAgent: string): void {
  // A stack names the scripts it ran through, and sometimes the page: only the scripts are kept.
  const lines = stack
    .slice(0, 6000)
    .split("\n")
    .filter((l) => /_next\/|\bat [\w.$<>]+ \(<anonymous>\)/.test(l))
    .slice(0, 12)
    .map((l) => l.trim().replace(/https?:\/\/[^/\s]+/g, ""));
  note({ level: "error", source: "browser", tag: pageKind(path), message: message.split("\n")[0], stack: [browserOf(userAgent), ...lines].join("\n") });
}

/** The start could not be written down: said nowhere, since the log would be this module listening to itself. */
export const noteFailure = (): void => undefined;

/** Listen to the console from here on. Idempotent. */
export function installJournal(): void {
  const j = journal();
  if (j.installed) return;
  j.installed = true;
  for (const level of ["error", "warn"] as const) {
    const before = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      before(...args);
      try {
        noteText(level, format(...args));
      } catch {
        /* a line that can't be read is only in the log */
      }
    };
  }
  G.__compassJobRan = (name, ok, ms) => noteJob(name, ok, ms);
  // lib/log writes its JSON lines past the console.
  G.__compassNote = (level, text) => {
    if (level === "error" || level === "warn") noteText(level, text);
  };
}

/** A background job ran (lib/shutdown runJob). */
export function noteJob(name: string, ok: boolean, ms: number, now = Date.now()): void {
  const { jobs } = journal();
  const had = jobs.get(name);
  jobs.set(name, { ok: ok ? now : (had?.ok ?? null), failed: ok ? (had?.failed ?? null) : now, ms: Math.round(ms) });
}

const at = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

/** Write what was noted since the last time. What can't be written is kept for the next try. */
export async function flushJournal(): Promise<void> {
  const j = journal();
  if (j.flushing || (!j.events.size && !j.jobs.size)) return;
  j.flushing = true;
  const events = [...j.events];
  const jobs = [...j.jobs];
  j.events.clear();
  j.jobs.clear();
  try {
    const { pool, dbReady } = await import("../db");
    await dbReady();
    const version = (pkg as { version?: string }).version ?? "";
    if (events.length) {
      const col = <T,>(f: (e: Pending, k: string) => T) => events.map(([k, e]) => f(e, k));
      await pool().query(
        `INSERT INTO diag_events AS d (fingerprint, level, source, tag, message, stack, version, count, first_at, last_at)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::int[], $9::timestamptz[], $10::timestamptz[])
         ON CONFLICT (fingerprint) DO UPDATE SET count = d.count + EXCLUDED.count, message = EXCLUDED.message, version = EXCLUDED.version,
           stack = CASE WHEN EXCLUDED.stack = '' THEN d.stack ELSE EXCLUDED.stack END, last_at = GREATEST(d.last_at, EXCLUDED.last_at)`,
        [col((_, k) => k), col((e) => e.level), col((e) => e.source), col((e) => e.tag), col((e) => e.message), col((e) => e.stack), col(() => version), col((e) => e.count), col((e) => at(e.first)), col((e) => at(e.last))]
      );
    }
    if (jobs.length) {
      await pool().query(
        `INSERT INTO diag_jobs AS d (name, last_ok_at, last_failed_at, last_ms)
         SELECT * FROM unnest($1::text[], $2::timestamptz[], $3::timestamptz[], $4::int[])
         ON CONFLICT (name) DO UPDATE SET last_ok_at = GREATEST(d.last_ok_at, EXCLUDED.last_ok_at), last_failed_at = GREATEST(d.last_failed_at, EXCLUDED.last_failed_at), last_ms = EXCLUDED.last_ms`,
        [jobs.map(([n]) => n), jobs.map(([, r]) => at(r.ok)), jobs.map(([, r]) => at(r.failed)), jobs.map(([, r]) => r.ms)]
      );
    }
  } catch {
    for (const [k, e] of events) {
      const newer = j.events.get(k);
      if (newer) {
        newer.count += e.count;
        newer.first = e.first;
      } else if (j.events.size < MAX_PENDING) j.events.set(k, e);
    }
    for (const [n, r] of jobs) if (!j.jobs.has(n)) j.jobs.set(n, r);
  } finally {
    j.flushing = false;
  }
}

/** This process started. */
export async function noteStart(): Promise<void> {
  const { pool, dbReady } = await import("../db");
  await dbReady();
  await pool().query("INSERT INTO diag_starts (version) VALUES ($1)", [(pkg as { version?: string }).version ?? ""]);
}

/** Hourly (lib/db runDbMaintenance): 30 days of errors and starts, and the last ten reports. */
export async function sweepDiagnostics(): Promise<void> {
  const { pool } = await import("../db");
  await pool().query(`DELETE FROM diag_events WHERE last_at < now() - interval '${KEEP_DAYS} days' OR fingerprint IN (SELECT fingerprint FROM diag_events ORDER BY last_at DESC OFFSET ${MAX_ROWS})`);
  await pool().query(`DELETE FROM diag_starts WHERE at < now() - interval '${KEEP_DAYS} days'`);
  await pool().query("DELETE FROM diag_reports WHERE id IN (SELECT id FROM diag_reports ORDER BY created_at DESC OFFSET 10)");
}

export interface RecentEvent extends NotedEvent {
  fingerprint: string;
  version: string;
  count: number;
  first_at: string;
  last_at: string;
}

export async function recentEvents(limit = 50, days = 7): Promise<RecentEvent[]> {
  await flushJournal();
  const { pool } = await import("../db");
  const r = await pool().query<RecentEvent>(
    `SELECT fingerprint, level, source, tag, message, stack, version, count, first_at, last_at FROM diag_events
      WHERE last_at > now() - make_interval(days => $2) ORDER BY (level = 'error') DESC, last_at DESC LIMIT $1`,
    [limit, days]
  );
  return r.rows.map((e) => ({ ...e, first_at: new Date(e.first_at).toISOString(), last_at: new Date(e.last_at).toISOString() }));
}

export function resetJournalForTests(): void {
  journal().events.clear();
  journal().jobs.clear();
}
