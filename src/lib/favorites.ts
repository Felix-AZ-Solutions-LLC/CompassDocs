import "server-only";

// Favorites (1.29.2): the spaces and documents a person starred, and since
// 1.29.12 the people ("My pins" of the Directory, which one browser kept), at
// the top of the sidebar's panel and in Ctrl K.
//
// A row is only a pointer. Whether the person may open what it points at is
// asked again in the same query that reads the name, every time: a space
// they lost, a document moved to a space they can't read, set back to draft
// or put in the Trash is left out, title and all, and comes back by itself
// if the right does. Nobody else sees the list, so changes aren't audited.

import { pool } from "./db";
import { draftScopeFor, spaceScopeFor, userHolds } from "./access";
import { draftFilterSql } from "./space-scope";
import { MAX_FAVORITE_LABEL, MAX_FAVORITE_PEOPLE, MAX_FAVORITES, type Favorite, type FavoriteKind } from "./favorites-shared";
import type { Role } from "./types";

export { MAX_FAVORITES };
export type { Favorite, FavoriteKind };

type Viewer = { id: number; role: Role };

/** Rows one person can hold in all, the ones they can't open now included. */
const MAX_ROWS = MAX_FAVORITES * 4;

/** The person's favorites they may open right now, in their order: spaces and documents, then people. */
export async function listFavorites(user: Viewer): Promise<Favorite[]> {
  const [pages, people] = await Promise.all([listPages(user), listPeople(user)]);
  return [...pages, ...people];
}

/** Somebody who may not read the directory has no people here, whatever they starred before. */
const readsDirectory = (user: Viewer) => userHolds(user, "directory.read", { legacyMin: "viewer" }).catch(() => false);

async function listPeople(user: Viewer): Promise<Favorite[]> {
  const r = await pool().query<{ person_id: number; label: string; position: number; name: string; title: string }>(
    `SELECT f.person_id, f.label, f.position, p.name, p.title
     FROM user_favorite_people f JOIN directory_people p ON p.id = f.person_id AND p.hidden = 0
     WHERE f.user_id = $1 ORDER BY f.position, f.created_at, f.person_id LIMIT ${MAX_FAVORITE_PEOPLE}`,
    [user.id]
  );
  if (!r.rows.length || !(await readsDirectory(user))) return [];
  return r.rows.map((row) => ({
    kind: "person",
    id: row.person_id,
    label: row.label || row.name,
    icon: "",
    sub: [row.label ? row.name : "", row.title].filter(Boolean).join(" · ") || undefined,
    name: row.label ? row.name : undefined,
    href: `/directory/${row.person_id}`,
    position: row.position,
  }));
}

async function listPages(user: Viewer): Promise<Favorite[]> {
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
async function openable(user: Viewer, kind: Exclude<FavoriteKind, "person">, id: number): Promise<boolean> {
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
export async function addFavorite(user: Viewer, kind: FavoriteKind, id: number, position?: number, label = ""): Promise<"ok" | "gone" | "full"> {
  if (kind === "person") return addPeople(user, [id], position, label);
  if (!(await openable(user, kind, id))) return "gone";
  const shown = (await listPages(user)).filter((f) => !(f.kind === kind && f.id === id)).length;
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

/** A name of one's own, as it is kept: one line, "" for none. */
export const cleanLabel = (v: string) => v.replace(/\s+/g, " ").trim().slice(0, MAX_FAVORITE_LABEL);

/**
 * Star people, last in the list, in the order given. One of them (the star on
 * a profile, Undo) or as many as a browser had pinned before 1.29.12. Whoever
 * isn't in the directory for this person is passed over; "gone" when that is
 * everybody, "full" when none of them fits.
 */
export async function addPeople(user: Viewer, ids: number[], position?: number, label = ""): Promise<"ok" | "gone" | "full"> {
  if (!(await readsDirectory(user))) return "gone";
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [user.id]);
    const there = await client.query<{ id: number; held: boolean }>(
      `SELECT p.id, f.person_id IS NOT NULL AS held FROM directory_people p
       LEFT JOIN user_favorite_people f ON f.person_id = p.id AND f.user_id = $1
       WHERE p.id = ANY($2::int[]) AND p.hidden = 0`,
      [user.id, ids]
    );
    const held = new Set(there.rows.filter((r) => r.held).map((r) => r.id));
    const add = [...new Set(ids)].filter((id) => !held.has(id) && there.rows.some((r) => r.id === id));
    const { n, last } = (
      await client.query("SELECT COUNT(*)::int AS n, COALESCE(MAX(position), 0)::int AS last FROM user_favorite_people WHERE user_id = $1", [user.id])
    ).rows[0];
    const fit = add.slice(0, Math.max(0, MAX_FAVORITE_PEOPLE - n));
    if (fit.length) {
      await client.query(
        `INSERT INTO user_favorite_people (user_id, person_id, position, label)
         SELECT $1, x.id, $3 + x.n::int - 1, $4 FROM unnest($2::int[]) WITH ORDINALITY AS x(id, n)`,
        [user.id, fit, position ?? last + 1, cleanLabel(label)]
      );
    }
    await client.query("COMMIT");
    if (!there.rows.length) return "gone";
    return add.length && !fit.length ? "full" : "ok";
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** What this person calls somebody they starred; "" is their own name again. False when it isn't one of theirs. */
export async function renameFavoritePerson(userId: number, personId: number, label: string): Promise<boolean> {
  const r = await pool().query(
    `UPDATE user_favorite_people f SET label = CASE WHEN $3 = p.name THEN '' ELSE $3 END
     FROM directory_people p WHERE p.id = f.person_id AND p.hidden = 0 AND f.user_id = $1 AND f.person_id = $2`,
    [userId, personId, cleanLabel(label)]
  );
  return (r.rowCount ?? 0) > 0;
}

/** Take the star off: the place (and the name) it had, for Undo; null when it wasn't one of theirs. */
export async function removeFavorite(userId: number, kind: FavoriteKind, id: number): Promise<{ position: number; label?: string } | null> {
  if (kind === "person") {
    const r = await pool().query("DELETE FROM user_favorite_people WHERE user_id = $1 AND person_id = $2 RETURNING position, label", [userId, id]);
    return r.rows[0] ? { position: r.rows[0].position, ...(r.rows[0].label ? { label: r.rows[0].label } : {}) } : null;
  }
  const r = await pool().query(
    `DELETE FROM user_favorites WHERE user_id = $1 AND ${kind === "space" ? "space_id" : "document_id"} = $2 RETURNING position`,
    [userId, id]
  );
  return r.rows[0] ? { position: r.rows[0].position } : null;
}
