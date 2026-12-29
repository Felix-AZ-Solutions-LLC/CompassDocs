import "server-only";

// News (1.29.11): the announcements and newsletters a person was meant to
// get, newest first, for as long as they exist: dismissed ones, ones past
// their time on the dashboard, and newsletters long sent.
//
// Who sees what is lib/db's announcementReadersSql and newsletterReadersSql.
// One thing is narrower here: a newsletter sent to chosen groups before
// 1.29.11 stays open to everyone who has its address, as it always was, but
// is listed only for the people in those groups.

import { pool, dbReady, announcementReadersSql, inNewsletterGroupsSql, newsletterReadersSql } from "./db";
import { newsExcerpt } from "./light-markdown";
import { NEWS_PAGE, type NewsItem, type NewsKind } from "./news-shared";

const NOTICES = `SELECT 'notice' AS kind, a.id, a.title, a.body, a.level, a.author_name, COALESCE(a.posted_at, a.created_at) AS at, a.edited_at,
    CASE WHEN a.audience = 'groups' THEN COALESCE((SELECT json_agg(g.name ORDER BY g.name) FROM announcement_groups ag JOIN groups g ON g.id = ag.group_id
       JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1::int WHERE ag.announcement_id = a.id), '[]'::json) ELSE '[]'::json END AS groups
  FROM announcements a WHERE a.target_user_id IS NULL AND ${announcementReadersSql("a", "$1::int")}`;

const NEWSLETTERS = `SELECT 'newsletter' AS kind, n.id, n.subject AS title, n.body, 'info' AS level, n.author_name, n.sent_at AS at, NULL::timestamptz AS edited_at,
    CASE WHEN n.mode = 'groups' THEN COALESCE((SELECT json_agg(g.name ORDER BY g.name) FROM groups g JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1::int
       WHERE strpos(',' || n.group_ids || ',', ',' || g.id || ',') > 0), '[]'::json) ELSE '[]'::json END AS groups
  FROM newsletters n WHERE ${newsletterReadersSql("n", "$1::int")} AND (n.mode <> 'groups' OR ${inNewsletterGroupsSql("n", "$1::int")})`;

/** One page (from 0) of the feed for this person, and how many there are in all. */
export async function newsFor(userId: number, opts: { kind?: NewsKind; q?: string; page?: number }): Promise<{ items: NewsItem[]; total: number }> {
  await dbReady();
  const from = opts.kind === "notices" ? NOTICES : opts.kind === "newsletters" ? NEWSLETTERS : `${NOTICES} UNION ALL ${NEWSLETTERS}`;
  const words = (opts.q ?? "").trim().toLowerCase().slice(0, 200);
  const r = await pool().query(
    `WITH f AS (SELECT * FROM (${from}) x WHERE ($2::text = '' OR strpos(lower(x.title || E'\\n' || x.body), $2::text) > 0))
     SELECT f.kind, f.id, f.title, left(f.body, 4000) AS body, f.level, f.author_name, f.at, f.edited_at, f.groups, (SELECT count(*)::int FROM f) AS total
       FROM f ORDER BY f.at DESC, f.kind, f.id DESC LIMIT $3::int OFFSET $4::bigint`,
    [userId, words, NEWS_PAGE, (opts.page ?? 0) * NEWS_PAGE]
  );
  const items: NewsItem[] = r.rows.map(({ total: _total, ...x }) => ({
    ...x,
    at: new Date(x.at).toISOString(),
    body: x.kind === "newsletter" || x.level === "info" ? newsExcerpt(x.body) : x.body,
  }));
  return { items, total: r.rows[0]?.total ?? 0 };
}

/** One announcement, if this person may read it. */
export async function noticeFor(userId: number, id: number): Promise<NewsItem | null> {
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) return null;
  await dbReady();
  const r = await pool().query(`${NOTICES} AND a.id = $2::int`, [userId, id]);
  return r.rows[0] ? { ...r.rows[0], at: new Date(r.rows[0].at).toISOString() } : null;
}
