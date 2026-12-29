import "server-only";

// "2 versions since you last read it" (1.29.3): which version of a document
// this person last had in front of them, and how many came after it.
//
// Nothing new is recorded. A page view is already a row (doc_views, written
// when a document opens, here or in a handbook), and the version on screen
// then is the newest one saved before it. So the line costs one look at an
// index (idx_views_doc_user), and only on a document somebody else changed.
//
// The view for the page being opened is written after it is drawn
// (components/ViewTracker), so the newest row is the visit before this one.

import { pool } from "./db";
import type { DocVersion, SessionUser } from "./types";

export interface SinceRead {
  /** Versions since, all by other people. */
  count: number;
  /** The version they read, to compare from. */
  from: number;
}

type Version = Pick<DocVersion, "id" | "created_at" | "author" | "published_by">;

/** Pure: `versions` newest first, as listVersions gives them; `readAt` the person's last view. */
export function sinceRead(versions: Version[], readAt: Date | null, me: { id: number; name: string; username: string }): SinceRead | null {
  if (!readAt) return null;
  const seen = versions.findIndex((v) => new Date(v.created_at).getTime() <= readAt.getTime());
  if (seen === -1) return null; // they saw it before its history starts
  // Whoever saved a version had the text in front of them, so nothing up to it is news. One with no account on it
  // (an import, the first version) goes by its byline; so does one an approver published for its author.
  const own = versions.findIndex((v) => v.published_by === me.id || v.author === (me.name || me.username));
  const at = own === -1 ? seen : Math.min(seen, own);
  return at > 0 ? { count: at, from: versions[at].id } : null;
}

/** What changed since this person last read the document; null when nothing did, or they never have. */
export async function changedSinceRead(user: SessionUser, doc: { id: number; branch_of: number | null }, versions: Version[]): Promise<SinceRead | null> {
  // A support session reads nothing on anyone's behalf (its views aren't recorded either: /api/track).
  if (user.support || doc.branch_of !== null || versions.length < 2) return null;
  // Their own save is the newest: no need to look.
  if (versions[0].published_by === user.id) return null;
  const r = await pool().query<{ at: Date | string }>(
    "SELECT viewed_at AS at FROM doc_views WHERE document_id = $1 AND user_id = $2 ORDER BY viewed_at DESC LIMIT 1",
    [doc.id, user.id]
  );
  return sinceRead(versions, r.rows[0] ? new Date(r.rows[0].at) : null, user);
}
