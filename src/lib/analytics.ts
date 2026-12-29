import "server-only";
import { pool } from "./db";
import type { SessionUser } from "./types";
import { draftFilterSql, type DraftScope, type SpaceScope } from "./space-scope";

// Knowledge-base analytics: event recording (views with duration heartbeats,
// searches, downloads) and the aggregations behind the /analytics dashboard.
// Raw events live in doc_views / search_events / download_events; everything
// here is computed at read time — no rollup jobs to maintain.

async function q<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}

// --- Recording ----------------------------------------------------------------

export async function recordView(
  documentId: number,
  userId: number | null,
  source: "app" | "public"
): Promise<number> {
  const r = await q<{ id: number }>(
    "INSERT INTO doc_views (document_id, user_id, source) VALUES ($1,$2,$3) RETURNING id",
    [documentId, userId, source]
  );
  return r[0].id;
}

/** Heartbeat: extend a view's duration (capped at 30 minutes). The user check
 * stops one session from inflating another user's rows, and the wall clock
 * bounds the claim: a heartbeat can never record more time than has passed
 * since the view began, so the read time a confirmation sums (C3) is the
 * server's measure of how long the tab was open, not a number the browser
 * asserted. */
export async function touchView(
  viewId: number,
  userId: number | null,
  seconds: number
): Promise<void> {
  await q(
    `UPDATE doc_views
        SET duration_seconds = LEAST(1800, GREATEST(duration_seconds,
              LEAST($1, GREATEST(0, EXTRACT(EPOCH FROM now() - viewed_at))::int)))
      WHERE id = $2 AND user_id IS NOT DISTINCT FROM $3`,
    [Math.max(0, Math.floor(seconds)), viewId, userId]
  );
}

/**
 * Record a search. Typing produces prefix bursts ("dep", "deplo", "deploy"),
 * so an event from the same user+source in the last 15s that is a prefix of
 * the new query (or vice versa) is replaced instead of double-counted.
 */
export async function recordSearch(
  userId: number | null,
  query: string,
  results: number,
  source: "search" | "ask" | "public"
): Promise<number | null> {
  const trimmed = query.trim().slice(0, 200);
  if (!trimmed) return null;
  await q(
    `DELETE FROM search_events
     WHERE user_id IS NOT DISTINCT FROM $1 AND source = $2
       AND searched_at > now() - interval '15 seconds' AND helpful IS NULL
       AND (lower($3) LIKE lower(query) || '%' OR lower(query) LIKE lower($3) || '%')`,
    [userId, source, trimmed]
  );
  const [row] = await q<{ id: number }>("INSERT INTO search_events (user_id, query, results, source) VALUES ($1,$2,$3,$4) RETURNING id", [
    userId,
    trimmed,
    results,
    source,
  ]);
  return row.id;
}

/**
 * Whether an answer was right (1.29.6), on the question the asker put: their
 * own, a day at most after they asked it. null takes it back. The answer was
 * never kept, so this says only which questions go wrong.
 */
export async function rateAnswer(userId: number, askedId: number, helpful: boolean | null): Promise<boolean> {
  const rows = await q(
    `UPDATE search_events SET helpful = $3
      WHERE id = $1 AND user_id = $2 AND source = 'ask' AND searched_at > now() - interval '1 day' RETURNING id`,
    [askedId, userId, helpful === null ? null : helpful ? 1 : 0]
  );
  return rows.length > 0;
}

/** Questions whose answer somebody said was not right (1.29.6), the most often first. */
export async function wrongAnswers(days: number, limit = 10) {
  return q(
    `SELECT lower(query) AS query, COUNT(*)::int AS count, MAX(searched_at) AS last
     FROM search_events
     WHERE searched_at > now() - ($1 * interval '1 day') AND source = 'ask' AND helpful = 0
     GROUP BY lower(query) ORDER BY count DESC, MAX(searched_at) DESC LIMIT $2`,
    [days, limit]
  );
}

/**
 * Reading evidence for a confirmation (C3): the seconds this person had the
 * document open on screen since `since` (the confirmation marker, so the
 * sum covers the text everyone was asked to read), or over the last 30 days
 * when there is no marker to count from. Summed from the view heartbeats,
 * each view capped at 30 minutes by touchView. null when no view was
 * recorded, which the record shows as an unknown read time rather than
 * zero. Nothing from the client is trusted for time: the route calls this
 * and stores the answer.
 */
export async function readSecondsSince(
  docId: number,
  userId: number,
  since: string | Date | null
): Promise<number | null> {
  const r = await q<{ seconds: number | null }>(
    `SELECT SUM(duration_seconds)::int AS seconds
     FROM doc_views
     WHERE document_id = $1 AND user_id = $2
       AND viewed_at >= COALESCE($3::timestamptz, now() - interval '30 days')`,
    [docId, userId, since]
  );
  return r[0]?.seconds ?? null;
}

export async function recordDownload(
  attachmentId: number,
  documentId: number,
  userId: number | null,
  filename: string
): Promise<void> {
  await q(
    "INSERT INTO download_events (attachment_id, document_id, user_id, filename) VALUES ($1,$2,$3,$4)",
    [attachmentId, documentId, userId, filename]
  );
}

// --- Aggregation --------------------------------------------------------------

export interface AnalyticsFilters {
  /** Days of history (window ends now). */
  days: number;
  spaceId?: number;
  categoryId?: number;
  author?: string;
  tag?: string;
  /** Space ids visible to the caller ("all" = unrestricted). */
  scope: SpaceScope;
  /** Where the caller reads drafts (1.29.13): elsewhere a draft's title, author and readers are left out. */
  drafts: DraftScope;
}

const RANGES = [7, 30, 90, 365];

/** The dashboard's filters as its address and its CSV carry them, within what this person may see. */
export async function analyticsFilters(params: URLSearchParams, user: SessionUser): Promise<AnalyticsFilters> {
  const { draftScopeFor, spaceScopeFor } = await import("./access");
  const [scope, drafts] = await Promise.all([spaceScopeFor(user), draftScopeFor(user)]);
  const days = Number(params.get("days"));
  const id = (name: string) => {
    const n = Number(params.get(name));
    return Number.isInteger(n) && n > 0 && n <= 2_147_483_647 ? n : undefined;
  };
  const words = (name: string) => params.get(name)?.trim().slice(0, 200) || undefined;
  return { days: RANGES.includes(days) ? days : 30, scope, drafts, spaceId: id("space"), categoryId: id("category"), author: words("author"), tag: words("tag") };
}

/** WHERE fragment + params for doc-scoped filters. Every condition references
 * the `d` (documents) alias only, so the fragment is safe in any query that
 * joins documents AS d. */
function docFilter(f: AnalyticsFilters, params: unknown[]): string {
  const conds = ["d.deleted_at IS NULL", "d.branch_of IS NULL"];
  if (Array.isArray(f.scope)) {
    params.push(f.scope);
    conds.push(`d.space_id = ANY($${params.length})`);
  }
  if (f.spaceId) {
    params.push(f.spaceId);
    conds.push(`d.space_id = $${params.length}`);
  }
  if (f.categoryId) {
    params.push(f.categoryId);
    conds.push(`d.category_id = $${params.length}`);
  }
  if (f.author) {
    params.push(f.author.toLowerCase());
    conds.push(`lower(d.author) = $${params.length}`);
  }
  if (f.tag) {
    params.push(f.tag.toLowerCase());
    conds.push(`EXISTS (SELECT 1 FROM unnest(string_to_array(d.tags, ',')) AS x(tag) WHERE lower(btrim(x.tag)) = $${params.length})`);
  }
  return conds.join(" AND ") + draftFilterSql(f.drafts);
}

const DOC_JOIN = "JOIN documents d ON d.id = v.document_id";

/** KPI totals for the window plus the immediately preceding window (deltas). */
export async function overview(f: AnalyticsFilters) {
  const params: unknown[] = [f.days];
  const filter = docFilter(f, params);
  const [row] = await q(
    `WITH cur AS (
       SELECT v.* FROM doc_views v ${DOC_JOIN}
       WHERE v.viewed_at > now() - ($1 * interval '1 day') AND ${filter}
     ), prev AS (
       SELECT v.* FROM doc_views v ${DOC_JOIN}
       WHERE v.viewed_at <= now() - ($1 * interval '1 day')
         AND v.viewed_at > now() - (2 * $1 * interval '1 day') AND ${filter}
     )
     SELECT
       (SELECT COUNT(*) FROM cur)::int                                   AS views,
       (SELECT COUNT(*) FROM prev)::int                                  AS views_prev,
       (SELECT COUNT(DISTINCT COALESCE(user_id::text, 'anon-' || id::text)) FROM cur)::int AS unique_viewers,
       (SELECT COUNT(DISTINCT COALESCE(user_id::text, 'anon-' || id::text)) FROM prev)::int AS unique_viewers_prev,
       (SELECT COUNT(DISTINCT document_id) FROM cur)::int                AS docs_viewed,
       (SELECT COUNT(*) FROM cur WHERE source = 'public')::int           AS public_views,
       (SELECT COALESCE(ROUND(AVG(NULLIF(duration_seconds, 0))), 0) FROM cur)::int AS avg_seconds,
       (SELECT COALESCE(ROUND(AVG(NULLIF(duration_seconds, 0))), 0) FROM prev)::int AS avg_seconds_prev`,
    params
  );

  const dparams: unknown[] = [f.days];
  const dfilter = docFilter(f, dparams);
  const [dl] = await q(
    `SELECT
       (SELECT COUNT(*) FROM download_events e JOIN documents d ON d.id = e.document_id
         WHERE e.downloaded_at > now() - ($1 * interval '1 day') AND ${dfilter})::int AS downloads,
       (SELECT COUNT(*) FROM download_events e JOIN documents d ON d.id = e.document_id
         WHERE e.downloaded_at <= now() - ($1 * interval '1 day')
           AND e.downloaded_at > now() - (2 * $1 * interval '1 day') AND ${dfilter})::int AS downloads_prev`,
    dparams
  );

  const [s] = await q(
    `SELECT
       (SELECT COUNT(*) FROM search_events WHERE searched_at > now() - ($1 * interval '1 day'))::int AS searches,
       (SELECT COUNT(*) FROM search_events WHERE searched_at <= now() - ($1 * interval '1 day')
          AND searched_at > now() - (2 * $1 * interval '1 day'))::int AS searches_prev,
       (SELECT COUNT(*) FROM search_events WHERE searched_at > now() - ($1 * interval '1 day') AND results = 0)::int AS zero_searches`,
    [f.days]
  );
  return { ...row, ...dl, ...s };
}

/** Daily view counts (app vs public) and daily active users, for the chart.
 *
 * `day` stays a `to_char`'d calendar day on purpose: it is a *bucket key*, not
 * an instant. `date_trunc` already grouped the rows into the database's
 * calendar days, so re-projecting the label into another time zone would put
 * the wrong date under a bar. Render it with `formatDayShort`, which honors the
 * workspace date format without shifting the day. Every column below that is a
 * real instant returns raw ISO and goes through formatDate/formatDateTime. */
export async function viewsOverTime(f: AnalyticsFilters) {
  const params: unknown[] = [f.days];
  const filter = docFilter(f, params);
  return q(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day,
            COALESCE(app_views, 0)::int AS app_views,
            COALESCE(public_views, 0)::int AS public_views,
            COALESCE(active_users, 0)::int AS active_users
     FROM generate_series(
       date_trunc('day', now() - (($1 - 1) * interval '1 day')),
       date_trunc('day', now()), interval '1 day') AS day
     LEFT JOIN (
       SELECT date_trunc('day', v.viewed_at) AS d,
              COUNT(*) FILTER (WHERE v.source = 'app') AS app_views,
              COUNT(*) FILTER (WHERE v.source = 'public') AS public_views,
              COUNT(DISTINCT v.user_id) AS active_users
       FROM doc_views v ${DOC_JOIN}
       WHERE v.viewed_at > now() - ($1 * interval '1 day') AND ${filter}
       GROUP BY 1
     ) x ON x.d = day
     ORDER BY day`,
    params
  );
}

/** Most-viewed documents with uniques, avg time, downloads, and daily spark. */
export async function topDocuments(f: AnalyticsFilters, limit = 10) {
  const params: unknown[] = [f.days];
  const filter = docFilter(f, params);
  params.push(limit);
  return q(
    `SELECT d.id, d.title, d.author, s.name AS space_name, s.icon AS space_icon,
            COUNT(v.id)::int AS views,
            COUNT(DISTINCT v.user_id)::int AS unique_viewers,
            COUNT(v.id) FILTER (WHERE v.source = 'public')::int AS public_views,
            COALESCE(ROUND(AVG(NULLIF(v.duration_seconds, 0))), 0)::int AS avg_seconds,
            (SELECT COUNT(*) FROM download_events e
              WHERE e.document_id = d.id AND e.downloaded_at > now() - ($1 * interval '1 day'))::int AS downloads
     FROM doc_views v ${DOC_JOIN} JOIN spaces s ON s.id = d.space_id
     WHERE v.viewed_at > now() - ($1 * interval '1 day') AND ${filter}
     GROUP BY d.id, d.title, d.author, s.name, s.icon
     ORDER BY views DESC, unique_viewers DESC
     LIMIT $${params.length}`,
    params
  );
}

/** Published documents with the FEWEST views in the window (including zero). */
export async function leastViewed(f: AnalyticsFilters, limit = 10) {
  const params: unknown[] = [f.days];
  const filter = docFilter(f, params);
  params.push(limit);
  return q(
    `SELECT d.id, d.title, d.author, s.name AS space_name, s.icon AS space_icon,
            d.updated_at AS updated,
            COALESCE(x.views, 0)::int AS views
     FROM documents d
     JOIN spaces s ON s.id = d.space_id
     LEFT JOIN (
       SELECT dv.document_id, COUNT(*) AS views FROM doc_views dv
       WHERE dv.viewed_at > now() - ($1 * interval '1 day')
       GROUP BY dv.document_id
     ) x ON x.document_id = d.id
     WHERE d.status = 'published' AND ${filter}
     ORDER BY views ASC, d.updated_at ASC
     LIMIT $${params.length}`,
    params
  );
}

/** Documents gaining the most vs the previous window. */
export async function trendingDocuments(f: AnalyticsFilters, limit = 8) {
  const params: unknown[] = [f.days];
  const filter = docFilter(f, params);
  params.push(limit);
  return q(
    `SELECT d.id, d.title, s.name AS space_name, s.icon AS space_icon,
            COUNT(v.id) FILTER (WHERE v.viewed_at > now() - ($1 * interval '1 day'))::int AS views,
            COUNT(v.id) FILTER (WHERE v.viewed_at <= now() - ($1 * interval '1 day'))::int AS prev_views
     FROM doc_views v ${DOC_JOIN} JOIN spaces s ON s.id = d.space_id
     WHERE v.viewed_at > now() - (2 * $1 * interval '1 day') AND ${filter}
     GROUP BY d.id, d.title, s.name, s.icon
     HAVING COUNT(v.id) FILTER (WHERE v.viewed_at > now() - ($1 * interval '1 day')) > 0
     ORDER BY (COUNT(v.id) FILTER (WHERE v.viewed_at > now() - ($1 * interval '1 day'))
             - COUNT(v.id) FILTER (WHERE v.viewed_at <= now() - ($1 * interval '1 day'))) DESC,
             views DESC
     LIMIT $${params.length}`,
    params
  );
}

export async function topSearches(days: number, limit = 10) {
  return q(
    `SELECT lower(query) AS query, COUNT(*)::int AS count,
            ROUND(AVG(results))::int AS avg_results,
            COUNT(*) FILTER (WHERE results = 0)::int AS zero_hits
     FROM search_events WHERE searched_at > now() - ($1 * interval '1 day')
     GROUP BY lower(query) ORDER BY count DESC, query LIMIT $2`,
    [days, limit]
  );
}

export async function zeroResultSearches(days: number, limit = 10) {
  return q(
    `SELECT lower(query) AS query, COUNT(*)::int AS count,
            MAX(searched_at) AS last
     FROM search_events
     WHERE searched_at > now() - ($1 * interval '1 day') AND results = 0
     GROUP BY lower(query) ORDER BY count DESC, MAX(searched_at) DESC LIMIT $2`,
    [days, limit]
  );
}

/** The most rows one CSV holds. */
export const ANALYTICS_CSV_MAX = 20_000;

/** Every document these filters show, with its numbers: the "Pages" CSV (1.29.13). */
export async function pagesForCsv(f: AnalyticsFilters) {
  const params: unknown[] = [f.days];
  const filter = docFilter(f, params);
  return q<{ id: number; title: string; space_name: string; author: string; status: string; updated: string; views: number; people: number; public_views: number; avg_seconds: number; downloads: number }>(
    `SELECT d.id, d.title, s.name AS space_name, d.author, d.status, d.updated_at AS updated,
            COALESCE(x.views, 0)::int AS views, COALESCE(x.people, 0)::int AS people,
            COALESCE(x.public_views, 0)::int AS public_views, COALESCE(x.avg_seconds, 0)::int AS avg_seconds,
            COALESCE(y.downloads, 0)::int AS downloads
     FROM documents d JOIN spaces s ON s.id = d.space_id
     LEFT JOIN (SELECT v.document_id, COUNT(*) AS views, COUNT(DISTINCT v.user_id) AS people,
                       COUNT(*) FILTER (WHERE v.source = 'public') AS public_views, ROUND(AVG(NULLIF(v.duration_seconds, 0))) AS avg_seconds
                  FROM doc_views v WHERE v.viewed_at > now() - ($1 * interval '1 day') GROUP BY v.document_id) x ON x.document_id = d.id
     LEFT JOIN (SELECT e.document_id, COUNT(*) AS downloads FROM download_events e
                 WHERE e.downloaded_at > now() - ($1 * interval '1 day') GROUP BY e.document_id) y ON y.document_id = d.id
     WHERE ${filter}
     ORDER BY views, d.updated_at, d.id LIMIT ${ANALYTICS_CSV_MAX}`,
    params
  );
}

/** Everything people searched for: the "Searches" CSV (1.29.13). */
export async function searchesForCsv(days: number) {
  return q<{ query: string; count: number; zero_hits: number; avg_results: number; not_right: number; last: string }>(
    `SELECT lower(query) AS query, COUNT(*)::int AS count, COUNT(*) FILTER (WHERE results = 0)::int AS zero_hits,
            COALESCE(ROUND(AVG(results)), 0)::int AS avg_results, COUNT(*) FILTER (WHERE helpful = 0)::int AS not_right, MAX(searched_at) AS last
     FROM search_events WHERE searched_at > now() - ($1 * interval '1 day')
     GROUP BY lower(query) ORDER BY zero_hits DESC, count DESC, query LIMIT ${ANALYTICS_CSV_MAX}`,
    [days]
  );
}

/** Most engaged readers: views, breadth, and time spent. */
export async function topReaders(f: AnalyticsFilters, limit = 10) {
  const params: unknown[] = [f.days];
  const filter = docFilter(f, params);
  params.push(limit);
  return q(
    `SELECT u.id, u.name, u.username, u.role,
            COUNT(v.id)::int AS views,
            COUNT(DISTINCT v.document_id)::int AS docs,
            COALESCE(SUM(v.duration_seconds), 0)::int AS seconds,
            MAX(v.viewed_at) AS last_active
     FROM doc_views v ${DOC_JOIN} JOIN users u ON u.id = v.user_id
     WHERE v.viewed_at > now() - ($1 * interval '1 day') AND ${filter}
     GROUP BY u.id, u.name, u.username, u.role
     ORDER BY views DESC LIMIT $${params.length}`,
    params
  );
}

/** Author scoreboard: reach of each author's live documents in the window. */
export async function authorStats(f: AnalyticsFilters, limit = 10) {
  const params: unknown[] = [f.days];
  const filter = docFilter(f, params);
  params.push(limit);
  return q(
    `SELECT d.author,
            COUNT(DISTINCT d.id)::int AS docs,
            COUNT(v.id)::int AS views,
            COUNT(DISTINCT v.user_id)::int AS unique_viewers,
            COALESCE(ROUND(AVG(NULLIF(v.duration_seconds, 0))), 0)::int AS avg_seconds,
            ROUND(COUNT(v.id)::numeric / GREATEST(COUNT(DISTINCT d.id), 1), 1)::float AS views_per_doc
     FROM documents d
     LEFT JOIN doc_views v ON v.document_id = d.id AND v.viewed_at > now() - ($1 * interval '1 day')
     WHERE d.status = 'published' AND ${filter}
     GROUP BY d.author
     ORDER BY views DESC, docs DESC LIMIT $${params.length}`,
    params
  );
}

/** Latest view / search / download events, merged, for the activity feed. */
export async function recentActivity(f: AnalyticsFilters, limit = 15) {
  const params: unknown[] = [f.days];
  const filter = docFilter(f, params);
  params.push(limit);
  return q(
    `SELECT * FROM (
       SELECT 'view' AS kind, v.viewed_at AS at, u.name AS user_name, v.source,
              d.id AS doc_id, d.title AS doc_title, NULL AS detail
       FROM doc_views v ${DOC_JOIN} LEFT JOIN users u ON u.id = v.user_id
       WHERE v.viewed_at > now() - ($1 * interval '1 day') AND ${filter}
       UNION ALL
       SELECT 'search', se.searched_at, u.name, se.source, NULL, NULL,
              se.query || ' (' || se.results || ')'
       FROM search_events se LEFT JOIN users u ON u.id = se.user_id
       WHERE se.searched_at > now() - ($1 * interval '1 day')
       UNION ALL
       SELECT 'download', e.downloaded_at, u.name, 'app', d.id, d.title, e.filename
       FROM download_events e JOIN documents d ON d.id = e.document_id
       LEFT JOIN users u ON u.id = e.user_id
       WHERE e.downloaded_at > now() - ($1 * interval '1 day') AND ${filter}
     ) x ORDER BY at DESC LIMIT $${params.length}`,
    params
  );
}

/** Per-document drill-down: daily views, top readers, and totals. */
export async function documentDetail(documentId: number, days: number) {
  const [daily, readers, [totals], downloads] = await Promise.all([
    q(
      // `day` is a calendar bucket key, not an instant — see viewsOverTime.
      `SELECT to_char(day, 'YYYY-MM-DD') AS day,
              COALESCE(app_views, 0)::int AS app_views,
              COALESCE(public_views, 0)::int AS public_views
       FROM generate_series(
         date_trunc('day', now() - (($2 - 1) * interval '1 day')),
         date_trunc('day', now()), interval '1 day') AS day
       LEFT JOIN (
         SELECT date_trunc('day', viewed_at) AS d,
                COUNT(*) FILTER (WHERE source = 'app') AS app_views,
                COUNT(*) FILTER (WHERE source = 'public') AS public_views
         FROM doc_views WHERE document_id = $1 AND viewed_at > now() - ($2 * interval '1 day')
         GROUP BY 1
       ) x ON x.d = day ORDER BY day`,
      [documentId, days]
    ),
    q(
      `SELECT u.name, u.username, COUNT(*)::int AS views,
              COALESCE(SUM(v.duration_seconds), 0)::int AS seconds
       FROM doc_views v JOIN users u ON u.id = v.user_id
       WHERE v.document_id = $1 AND v.viewed_at > now() - ($2 * interval '1 day')
       GROUP BY u.id, u.name, u.username ORDER BY views DESC LIMIT 8`,
      [documentId, days]
    ),
    q(
      `SELECT COUNT(*)::int AS views,
              COUNT(DISTINCT COALESCE(user_id::text, 'anon-' || id::text))::int AS unique_viewers,
              COUNT(*) FILTER (WHERE source = 'public')::int AS public_views,
              COALESCE(ROUND(AVG(NULLIF(duration_seconds, 0))), 0)::int AS avg_seconds
       FROM doc_views WHERE document_id = $1 AND viewed_at > now() - ($2 * interval '1 day')`,
      [documentId, days]
    ),
    q(
      `SELECT COUNT(*)::int AS downloads FROM download_events
       WHERE document_id = $1 AND downloaded_at > now() - ($2 * interval '1 day')`,
      [documentId, days]
    ),
  ]);
  return { daily, readers, totals: { ...totals, downloads: downloads[0].downloads } };
}
