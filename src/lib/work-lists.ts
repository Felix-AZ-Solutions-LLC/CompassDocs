import "server-only";

// "My drafts" and "Due for review" as whole lists (1.29.2). The dashboard
// shows their first rows and their real totals; /my-drafts and
// /due-for-review show all of them, a page at a time, found by title or space.
//
// Both keep to spaces the person can open and may read drafts in: someone
// moved off a space no longer gets the title of what they left there, and a
// review is work for the people who look after a space, not for its readers.

import { pool } from "./db";
import { draftScopeFor, spaceScopeFor } from "./access";
import type { SessionUser } from "./types";

export interface WorkDoc {
  id: number;
  title: string;
  type: string;
  updated_at: string;
  review_due_at: string | null;
  /** Who last said it is still correct (1.29.13). */
  last_reviewed_by: string | null;
  space_id: number;
  space_name: string;
  space_icon: string;
  space_color: string;
}

export interface WorkPage {
  rows: WorkDoc[];
  /** Every row that matches, not only this page's. */
  total: number;
}

export interface WorkQuery {
  /** Part of the title or the space's name. */
  q?: string;
  limit: number;
  offset?: number;
}

async function page(user: SessionUser, own: string, order: string, params: unknown[], { q = "", limit, offset = 0 }: WorkQuery): Promise<WorkPage> {
  const [scope, drafts] = await Promise.all([spaceScopeFor(user), draftScopeFor(user)]);
  let where = `d.deleted_at IS NULL AND d.branch_of IS NULL AND ${own}`;
  if (drafts === false) return { rows: [], total: 0 };
  for (const ids of [scope, drafts]) {
    if (!Array.isArray(ids)) continue;
    params.push(ids);
    where += ` AND d.space_id = ANY($${params.length}::int[])`;
  }
  if (q.trim()) {
    params.push(q.trim().toLowerCase());
    where += ` AND (strpos(lower(d.title), $${params.length}) > 0 OR strpos(lower(s.name), $${params.length}) > 0)`;
  }
  const from = `FROM documents d JOIN spaces s ON s.id = d.space_id WHERE ${where}`;
  const [rows, count] = await Promise.all([
    pool().query(
      `SELECT d.id, d.title, d.type, d.updated_at, d.review_due_at, d.last_reviewed_by, d.space_id, s.name AS space_name, s.icon AS space_icon, s.color AS space_color
       ${from} ORDER BY ${order} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
    pool().query(`SELECT COUNT(*)::int AS n ${from}`, params),
  ]);
  return { rows: rows.rows as WorkDoc[], total: count.rows[0].n };
}

/** The person's own unpublished drafts, newest first. By name, as a document keeps its author. */
export const myDrafts = (user: SessionUser, query: WorkQuery): Promise<WorkPage> =>
  page(user, "d.status = 'draft' AND d.author = $1", "d.updated_at DESC, d.id DESC", [user.name || user.username], query);

/** Published documents whose review date has come, the longest overdue first. */
export const reviewsDue = (user: SessionUser, query: WorkQuery): Promise<WorkPage> =>
  page(user, "d.status = 'published' AND d.review_due_at IS NOT NULL AND d.review_due_at <= now()", "d.review_due_at, d.id", [], query);
