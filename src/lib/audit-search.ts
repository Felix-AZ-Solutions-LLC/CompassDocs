// The audit log by person or word (1.29.14). Server-only.
//
// Words: every word typed must begin a word of the event: who did it, what
// it was done to, the details, the address, or the action as the page says it
// ("Created macro"). Punctuation splits words, so "acme" finds
// dana@acme.com.
//
// One full-text index serves it. A workspace can hold half a million events,
// so it is built after the server has started, CONCURRENTLY (nothing waits on
// it, nothing is locked), by one instance at a time (ensureAuditIndex). Until
// it is there the same question is answered by reading the log: same
// answers, only slower. PostgreSQL's own full text needs no extension, which
// a managed database may not allow.

import "server-only";
import { pool } from "./db";
import { AUDIT_LABELS, actionLabel } from "./audit-labels";
import { logEvent } from "./log";

const PUNCTUATION = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
const sqlText = (s: string) => `E'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/** The event as plain words. The index is on this exact expression; changing it means a new index name. */
const TEXT = `(actor_name || ' ' || coalesce(target_label, '') || ' ' || coalesce(target_type, '') || ' ' || action || ' ' || coalesce(ip, '') || ' ' || left(coalesce(details::text, ''), 4000))`;
const WORDS = `translate(${TEXT}, ${sqlText(PUNCTUATION)}, ${sqlText(" ".repeat(PUNCTUATION.length))})`;
const VECTOR = `to_tsvector('simple'::regconfig, ${WORDS})`;

export const AUDIT_WORDS_INDEX = "idx_audit_words";
/** "What did this person do", newest first, without reading everything they did. */
export const AUDIT_ACTOR_INDEX = "idx_audit_actor_at";

const INDEXES: [name: string, on: string][] = [
  [AUDIT_WORDS_INDEX, `USING gin ((${VECTOR}))`],
  [AUDIT_ACTOR_INDEX, "(actor_id, at DESC, id DESC)"],
];

export const AUDIT_QUERY_MAX = 200;
const MAX_WORDS = 8;

/** The words of a query, lower-cased, as the index splits them. */
export function auditWords(raw: string): string[] {
  const split = [...raw.slice(0, AUDIT_QUERY_MAX).toLowerCase()].map((c) => (PUNCTUATION.includes(c) ? " " : c)).join("");
  return [...new Set(split.split(/\s+/).filter(Boolean))].slice(0, MAX_WORDS);
}

/** The actions whose words on the page have one that begins with `word`. */
export function actionsNamed(word: string, known: readonly string[] = Object.keys(AUDIT_LABELS)): string[] {
  return known.filter((a) => auditWords(actionLabel(a)).some((w) => w.startsWith(word)));
}

/** The rest of a filter, on columns that cost nothing to read. */
export interface PlainFilters {
  actorId?: number;
  system?: boolean;
  action?: string;
  category?: string;
  from?: string;
  to?: string;
}

/**
 * The matching events, as SQL for `WITH … m AS (id, at)`; pushes onto `params`.
 *
 * With the index, each word is answered by the index alone: words that no
 * action's name has are one question, any other is its own set of events
 * (the index, or one of those actions), and the sets are joined. The planner
 * would rather test a common word on every event it reads, which means
 * splitting half a million texts into words again; so the plain filters are
 * written so that no index can offer to go first.
 */
export function wordMatches(raw: string, f: PlainFilters, params: unknown[], indexed: boolean): string {
  const at = (v: unknown) => `$${params.push(v)}`;
  const plain: string[] = [];
  if (f.actorId != null) plain.push(`actor_id + 0 = ${at(f.actorId)}`);
  else if (f.system) plain.push("actor_id + 0 IS NULL");
  if (f.action) plain.push(`action || '' = ${at(f.action)}`);
  if (f.category) plain.push(`action || '' LIKE ${at(`${f.category}.%`)}`);
  if (f.from) plain.push(`at + interval '0' >= ${at(f.from)}::timestamptz`);
  if (f.to) plain.push(`at + interval '0' < ${at(f.to)}::timestamptz`);
  const set = (hits: string[]) => `SELECT id, at FROM audit_log WHERE ${[...hits, ...plain].join(" AND ") || "true"}`;
  const words = auditWords(raw).map((word) => ({ word, actions: actionsNamed(word) }));

  if (!indexed) {
    // Reading the log: the cheap test first, and only what passes is split into words.
    return `m AS MATERIALIZED (${set(
      words.map(({ word, actions }) => {
        const hit = `(${TEXT} ILIKE ${at(`%${word}%`)} AND lower(' ' || ${WORDS}) LIKE ${at(`% ${word}%`)})`;
        return actions.length ? `(action = ANY(${at(actions)}) OR ${hit})` : hit;
      })
    )})`;
  }
  const query = (ws: string[]) => `${VECTOR} @@ to_tsquery('simple'::regconfig, ${at(ws.map((w) => `'${w}':*`).join(" & "))})`;
  const alone = words.filter((w) => !w.actions.length).map((w) => w.word);
  const sets = [...(alone.length ? [set([query(alone)])] : []), ...words.filter((w) => w.actions.length).map((w) => set([`(${query([w.word])} OR action = ANY(${at(w.actions)}))`]))];
  if (sets.length === 0) return `m AS MATERIALIZED (${set([])})`;
  return [
    ...sets.map((q, i) => `w${i} AS MATERIALIZED (${q})`),
    `m AS MATERIALIZED (SELECT w0.id, w0.at FROM w0 ${sets.slice(1).map((_, i) => `JOIN w${i + 1} USING (id)`).join(" ")})`,
  ].join(", ");
}

/** Run a query over wordMatches with the planner told what it can't know: reading the whole log means splitting every event into words. */
export async function runWordQuery<T extends object>(sql: string, params: unknown[], indexed: boolean): Promise<T[]> {
  if (!indexed) return (await pool().query(sql, params)).rows as T[];
  const client = await pool().connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL enable_seqscan = off; SET LOCAL jit = off; SET LOCAL work_mem = '32MB'");
    const r = await client.query(sql, params);
    await client.query("COMMIT");
    return r.rows as T[];
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

const VALID = "SELECT indisvalid AS ok FROM pg_index WHERE indexrelid = to_regclass($1)";

export async function auditIndexReady(name = AUDIT_WORDS_INDEX): Promise<boolean> {
  const r = await pool().query<{ ok: boolean }>(VALID, [name]);
  return r.rows[0]?.ok === true;
}

/**
 * Build what the search reads, where it is missing. Safe to call on every
 * start and from every instance: one holds the lock, the others leave. A
 * build a restart cut short leaves an invalid index behind, which is built
 * again (REINDEX, which locks nothing either).
 */
export async function ensureAuditIndex(): Promise<void> {
  if ((await Promise.all(INDEXES.map(([name]) => auditIndexReady(name)))).every(Boolean)) return;
  const client = await pool().connect();
  try {
    const lock = await client.query<{ ok: boolean }>("SELECT pg_try_advisory_lock(hashtext('audit_log:indexes')) AS ok");
    if (!lock.rows[0]?.ok) return;
    try {
      // A long log takes longer to index than a request may take.
      await client.query("SET statement_timeout = 0");
      for (const [name, on] of INDEXES) {
        const was = await client.query<{ ok: boolean }>(VALID, [name]);
        if (was.rows[0]?.ok) continue;
        const started = Date.now();
        if (was.rows[0]) await client.query(`REINDEX INDEX CONCURRENTLY ${name}`);
        else await client.query(`CREATE INDEX CONCURRENTLY IF NOT EXISTS ${name} ON audit_log ${on}`);
        logEvent("info", "audit.index_built", { index: name, ms: Date.now() - started });
      }
      // The planner needs to know how common the words are.
      await client.query("ANALYZE audit_log");
    } finally {
      await client.query("RESET statement_timeout").catch(() => {});
      await client.query("SELECT pg_advisory_unlock(hashtext('audit_log:indexes'))").catch(() => {});
    }
  } finally {
    client.release();
  }
}

export interface AuditPerson {
  id: number;
  name: string;
}

/** The accounts whose name has `raw` in it and who are in the log, by name. */
export async function auditPeople(raw: string, limit = 20): Promise<AuditPerson[]> {
  const like = `%${raw.trim().slice(0, 100).replace(/[\\%_]/g, "\\$&")}%`;
  const r = await pool().query<AuditPerson>(
    `SELECT u.id, COALESCE(NULLIF(u.name, ''), u.username) AS name
       FROM users u
      WHERE COALESCE(NULLIF(u.name, ''), u.username) ILIKE $1
        AND EXISTS (SELECT 1 FROM audit_log a WHERE a.actor_id = u.id)
      ORDER BY 2, 1 LIMIT $2`,
    [like, limit]
  );
  return r.rows;
}

/** What to call the person a filter names: their account's name, or the one the log has for a deleted account. */
export async function auditPersonName(id: number): Promise<string | null> {
  const r = await pool().query<{ name: string | null }>(
    `SELECT COALESCE((SELECT COALESCE(NULLIF(name, ''), username) FROM users WHERE id = $1), (SELECT actor_name FROM audit_log WHERE actor_id = $1 LIMIT 1)) AS name`,
    [id]
  );
  return r.rows[0]?.name ?? null;
}
