import "server-only";

// Favorites (1.29.2): the spaces and documents a person starred, at the top
// of the sidebar's panel and in Ctrl K.
//
// A row is only a pointer. Whether the person may open what it points at is
// asked again in the same query that reads the name, every time: a space
// they lost, a document moved to a space they can't read, set back to draft
// or put in the Trash is left out, title and all, and comes back by itself
// if the right does. Nobody else sees the list, so changes aren't audited.

import { pool } from "./db";
import { draftScopeFor, spaceScopeFor } from "./access";
import { draftFilterSql } from "./space-scope";
import { MAX_FAVORITES, type Favorite, type FavoriteKind } from "./favorites-shared";
import type { Role } from "./types";

export { MAX_FAVORITES };
export type { Favorite, FavoriteKind };

type Viewer = { id: number; role: Role };

/** Rows one person can hold in all, the ones they can't open now included. */
const MAX_ROWS = MAX_FAVORITES * 4;

/** The person's favorites they may open right now, in their order. */
export async function listFavorites(user: Viewer): Promise<Favorite[]> {
  const [scope, drafts] = await Promise.all([spaceScopeFor(user), draftScopeFor(user)]);
  const params: unknown[] = [user.id];
  let inScope = "";
  if (Array.isArray(scope)) {
    params.push(scope);
    inScope = ` AND s.id = ANY($2::int[])`;
  }
  const r = await pool().query(
    `SELECT f.position, f.space_id, f.document_id,
            s.name AS space_name, s.slug AS space_slug, s.icon AS space_icon,
            d.title, d.status
     FROM user_favorites f
     LEFT JOIN documents d ON d.id = f.document_id
     JOIN spaces s ON s.id = COALESCE(f.space_id, d.space_id)
     WHERE f.user_id = $1${inScope}
       AND (f.document_id IS NULL OR (d.deleted_at IS NULL AND d.branch_of IS NULL${draftFilterSql(drafts)}))
     ORDER BY f.position, f.id
     LIMIT ${MAX_FAVORITES}`,
    params
  );
  return r.rows.map((row) =>
    row.document_id === null
      ? { kind: "space", id: row.space_id, label: row.space_name, icon: row.space_icon, href: `/spaces/${row.space_slug}`, position: row.position }
      : {
          kind: "doc",
          id: row.document_id,
          label: row.title,
          icon: row.space_icon,
          sub: row.space_name,
          href: `/doc/${row.document_id}`,
          draft: row.status === "draft" || undefined,
          position: row.position,
        }
  );
}

/** May this person open it? The same answer the space or document page gives. */
async function openable(user: Viewer, kind: FavoriteKind, id: number): Promise<boolean> {
  const [scope, drafts] = await Promise.all([spaceScopeFor(user), draftScopeFor(user)]);
  const params: unknown[] = [id];
  let inScope = "";
  if (Array.isArray(scope)) {
    params.push(scope);
    inScope = ` AND ${kind === "space" ? "s.id" : "d.space_id"} = ANY($2::int[])`;
  }
  const r = await pool().query(
    kind === "space"
      ? `SELECT 1 FROM spaces s WHERE s.id = $1${inScope}`
      : `SELECT 1 FROM documents d WHERE d.id = $1 AND d.deleted_at IS NULL AND d.branch_of IS NULL${draftFilterSql(drafts)}${inScope}`,
    params
  );
  return (r.rowCount ?? 0) > 0;
}

/**
 * Star it. "gone": it isn't there, or not for this person (never which).
 * "full": they keep as many as one person may. Starring twice changes
 * nothing. `position` puts it back where it was (Undo); otherwise it goes
 * last. The count and the insert share a lock on the person's row.
 */
export async function addFavorite(user: Viewer, kind: FavoriteKind, id: number, position?: number): Promise<"ok" | "gone" | "full"> {
  if (!(await openable(user, kind, id))) return "gone";
  const shown = (await listFavorites(user)).filter((f) => !(f.kind === kind && f.id === id)).length;
  const col = kind === "space" ? "space_id" : "document_id";
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [user.id]);
    const held = await client.query(`SELECT 1 FROM user_favorites WHERE user_id = $1 AND ${col} = $2`, [user.id, id]);
    if (held.rowCount) {
      await client.query("COMMIT");
      return "ok";
    }
    const { n, last } = (
      await client.query("SELECT COUNT(*)::int AS n, COALESCE(MAX(position), 0)::int AS last FROM user_favorites WHERE user_id = $1", [user.id])
    ).rows[0];
    if (shown >= MAX_FAVORITES || n >= MAX_ROWS) {
      await client.query("ROLLBACK");
      return "full";
    }
    await client.query(`INSERT INTO user_favorites (user_id, ${col}, position) VALUES ($1, $2, $3)`, [user.id, id, position ?? last + 1]);
    await client.query("COMMIT");
    return "ok";
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Take the star off: the place it had, for Undo; null when it wasn't one of theirs. */
export async function removeFavorite(userId: number, kind: FavoriteKind, id: number): Promise<number | null> {
  const r = await pool().query(
    `DELETE FROM user_favorites WHERE user_id = $1 AND ${kind === "space" ? "space_id" : "document_id"} = $2 RETURNING position`,
    [userId, id]
  );
  return r.rows[0]?.position ?? null;
}

/** Is it starred by this person (the star on a space's or a document's own page, which has already let them in)? */
export async function isFavorite(userId: number, kind: FavoriteKind, id: number): Promise<boolean> {
  const r = await pool().query(`SELECT 1 FROM user_favorites WHERE user_id = $1 AND ${kind === "space" ? "space_id" : "document_id"} = $2`, [userId, id]);
  return (r.rowCount ?? 0) > 0;
}
