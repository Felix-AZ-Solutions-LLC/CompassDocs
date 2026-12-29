// Putting things back exactly as they were (1.29.0): the server side of the
// Undo on a notice, for the changes whose ordinary reverse is not exact.
//
//  - Documents. Publishing again after an unpublish tells the space's
//    subscribers and the webhooks, dates read confirmations afresh and may
//    ask people to re-confirm; moving back leaves the sub-pages behind; and
//    every bulk edit puts the editor's name on the byline. An Undo restores
//    each document's own values instead, and tells nobody.
//  - A disabled account, a person taken out of a group. Their read
//    confirmation rows were closed; enabling or adding again re-opens them
//    with a fresh deadline, or asks for a new confirmation
//    (AUDIENCE_REOPEN_AFRESH in lib/db). An Undo re-opens the same rows as
//    they stood.
//
// A document someone changed since is left alone and reported. Callers check
// the person's rights first, and audit. Server-only.

import "server-only";
import { createHash } from "node:crypto";
import { pool, reconcilePoliciesForGroup, reconcilePoliciesForUser } from "./db";
import { setParent } from "./doc-tree";
import type { DocStatus, DocType, Document } from "./types";

async function q<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}

// --- Documents -------------------------------------------------------------------

/** One document as it was before a change, holding only what the change touched. */
export interface DocBefore {
  id: number;
  /** updated_at right after the change: anything later means someone else changed it. */
  at: string;
  author: string;
  status?: DocStatus;
  /** With `status`: the text that was live (textHash), so nothing else can go live by Undo. */
  text?: string;
  type?: DocType;
  tags?: string[];
  space_id?: number;
  category_id?: number | null;
  /** The editor's Unpublish clears the "unpublish automatically at" date. */
  archive_at?: string | null;
  /** The category alone; with space_id it is the one there (1.29.5). */
  category?: number | null;
  /** 1.29.5: what the review schedule was, and the due date the change set, so a schedule somebody changed since stays. */
  review?: { days: number | null; due: string | null; reminded: string | null; now: string | null };
  /** 1.29.5: it was moved to the Trash (at `at`). */
  trashed?: true;
}

/** Put a review schedule back; the document itself wasn't touched, so neither is its date. False when someone set another since. */
export async function putReviewBack(id: number, was: NonNullable<DocBefore["review"]>): Promise<boolean> {
  const res = await pool().query(
    `UPDATE documents SET review_interval_days = $2, review_due_at = $3::timestamptz, review_reminded_at = $4::timestamptz
      WHERE id = $1 AND deleted_at IS NULL AND date_trunc('milliseconds', review_due_at) IS NOT DISTINCT FROM date_trunc('milliseconds', $5::timestamptz)`,
    [id, was.days, was.due, was.reminded, was.now]
  );
  return (res.rowCount ?? 0) > 0;
}

/** A sub-page's place before a move, which detaches the page and its sub-pages. */
export interface PlaceBefore {
  id: number;
  parent_id: number;
  position: number;
}

export interface DocumentsBefore {
  /** The action undone, for the audit row ("move", "status"…). */
  of: string;
  docs: DocBefore[];
  places: PlaceBefore[];
}

export function textHash(d: { title: string; content: string }): string {
  return createHash("sha256").update(`${d.title}\0${d.content}`).digest("hex");
}

/** Where these documents and their sub-pages sit. Read before the first move: moving a parent detaches its children. */
export async function placesBefore(ids: number[]): Promise<PlaceBefore[]> {
  return q<PlaceBefore>(
    "SELECT id, parent_id, position FROM documents WHERE parent_id IS NOT NULL AND (id = ANY($1) OR parent_id = ANY($1)) ORDER BY parent_id, position",
    [ids]
  );
}

/** Why a document can't be put back, or undefined when it can. */
export function docChangedSince(doc: Document, was: DocBefore): string | undefined {
  if (new Date(doc.updated_at).getTime() !== new Date(was.at).getTime()) return "changed since";
  if (was.status === "published" && was.text !== textHash(doc)) return "changed since";
  return undefined;
}

/** Put one document's own values back. False when it changed in the meantime (checked in the same statement). */
export async function putDocumentBack(was: DocBefore): Promise<boolean> {
  const moving = was.space_id !== undefined;
  const res = await pool().query(
    `UPDATE documents SET
       status = COALESCE($3::text, status),
       type = COALESCE($4::text, type),
       tags = COALESCE($5::text, tags),
       space_id = COALESCE($6::int, space_id),
       category_id = CASE WHEN $7::boolean
         THEN (SELECT c.id FROM space_categories c WHERE c.id = $8::int AND c.space_id = $6::int)
         WHEN $12::boolean THEN (SELECT c.id FROM space_categories c WHERE c.id = $13::int AND c.space_id = documents.space_id)
         ELSE category_id END,
       archive_at = CASE WHEN $9::boolean THEN $10::timestamptz ELSE archive_at END,
       author = $11,
       updated_at = now()
     WHERE id = $1 AND deleted_at IS NULL AND date_trunc('milliseconds', updated_at) = $2::timestamptz`,
    [
      was.id,
      was.at,
      was.status ?? null,
      was.type ?? null,
      was.tags ? was.tags.join(",") : null,
      was.space_id ?? null,
      moving,
      was.category_id ?? null,
      was.archive_at !== undefined,
      was.archive_at ?? null,
      was.author,
      was.category !== undefined,
      was.category ?? null,
    ]
  );
  return (res.rowCount ?? 0) > 0;
}

/**
 * Nest sub-pages again after a move was undone. `back` is the documents that
 * returned: only their own places are touched, and only a page nobody has
 * nested elsewhere since. Returns how many stayed at the top level.
 */
export async function putPlacesBack(places: PlaceBefore[], back: Set<number>): Promise<number> {
  let left = 0;
  for (const p of places) {
    if (!back.has(p.id) && !back.has(p.parent_id)) continue;
    const row = (await q<{ parent_id: number | null; deleted_at: string | null }>("SELECT parent_id, deleted_at FROM documents WHERE id = $1", [p.id]))[0];
    if (!row || row.parent_id === p.parent_id) continue;
    if (row.parent_id !== null) {
      left++;
      continue;
    }
    if (row.deleted_at) {
      // A sub-page in the Trash comes back to its place when it is restored.
      await q(
        "UPDATE documents SET parent_id = $2 WHERE id = $1 AND space_id = (SELECT space_id FROM documents WHERE id = $2)",
        [p.id, p.parent_id]
      );
    } else if ((await setParent(p.id, p.parent_id)) !== undefined) {
      left++;
      continue;
    }
    await q("UPDATE documents SET position = $2 WHERE id = $1", [p.id, p.position]);
  }
  return left;
}

// --- Read confirmation rows closed by a change to a person ---------------------------

/** A policy_assignments row a change closed: its id and the exact stamp, so a row closed again since is left alone. */
export type ClosedRow = [id: number, removedAt: string];

/** The database's clock, taken before the change whose closed rows closedSince() reads. */
export async function dbNow(): Promise<string> {
  return (await q<{ t: string }>("SELECT clock_timestamp()::text AS t"))[0].t;
}

export async function closedSince(userId: number, since: string): Promise<ClosedRow[]> {
  const rows = await q<{ id: number; at: string }>(
    "SELECT id, removed_at::text AS at FROM policy_assignments WHERE user_id = $1 AND removed_at >= $2::timestamptz ORDER BY id",
    [userId, since]
  );
  return rows.map((r) => [r.id, r.at]);
}

const REOPEN_SAME = `
  UPDATE policy_assignments pa SET removed_at = NULL, removed_reason = ''
    FROM unnest($2::int[], $3::text[]) AS w(id, at)
   WHERE pa.id = w.id AND pa.user_id = $1 AND pa.removed_at = w.at::timestamptz`;

/** Null from `fn` means it found nothing to put back: rolled back. */
async function inTransaction(fn: (run: (sql: string, params: unknown[]) => Promise<number>) => Promise<number | null>): Promise<number | null> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const n = await fn(async (sql, params) => (await client.query(sql, params)).rowCount ?? 0);
    await client.query(n === null ? "ROLLBACK" : "COMMIT");
    return n;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Undo of Disable: active again, owing what they owed and with their confirmations still counting. The number of read confirmation rows re-opened; null when the account is no longer disabled. */
export async function enableAsBefore(userId: number, closed: ClosedRow[]): Promise<number | null> {
  const n = await inTransaction(async (run) => {
    if ((await run("UPDATE users SET status = 'active' WHERE id = $1 AND status = 'disabled'", [userId])) === 0) return null;
    return run(REOPEN_SAME, [userId, closed.map((c) => c[0]), closed.map((c) => c[1])]);
  });
  // Anything that changed while they were away (a new policy) follows, as when anyone is enabled.
  if (n !== null) await reconcilePoliciesForUser(userId).catch((e) => console.error("[ack] could not reconcile the account's policies:", e));
  return n;
}

/** Undo of Remove from group: a member again, owing what they owed. The rows re-opened; null when the person or the group is gone. */
export async function rejoinAsBefore(groupId: number, userId: number, closed: ClosedRow[]): Promise<number | null> {
  const n = await inTransaction(async (run) => {
    if ((await run("SELECT 1 FROM users u, groups g WHERE u.id = $1 AND g.id = $2 FOR KEY SHARE", [userId, groupId])) === 0) return null;
    await run("INSERT INTO group_members (group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [groupId, userId]);
    return run(REOPEN_SAME, [userId, closed.map((c) => c[0]), closed.map((c) => c[1])]);
  });
  if (n !== null) await reconcilePoliciesForGroup(groupId).catch((e) => console.error("[ack] could not reconcile the group's policies:", e));
  return n;
}
