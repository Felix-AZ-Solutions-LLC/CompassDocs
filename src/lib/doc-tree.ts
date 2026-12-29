// Nested pages: an optional parent_id on documents turns a space's flat list
// into a shallow tree (capped at MAX_DEPTH levels — deep hierarchy is where
// documents go to die). Rules enforced here: parent must be in the same
// space, neither side may be a draft branch, no cycles, and the resulting
// depth of the moved page's deepest descendant stays within the cap.
// The whole feature is admin-gated (Settings → Workspace, off by default);
// callers check the setting — this module only cares about integrity.

import "server-only";
import { pool } from "./db";
import type { Document } from "./types";
// Handbooks 1.18.0 (H6): a handbook-only sub-page stays out of a reader's list.
import { handbookFilterSql } from "./handbook-visibility";
import type { FindScope } from "./handbook-visibility";
import { draftFilterSql, type DraftScope } from "./space-scope";

export const MAX_DEPTH = 3; // 1 = top level, 3 = grandchild

async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}

/** Live (non-deleted, non-branch) children of a document, in manual order. */
export async function childrenOf(
  docId: number,
  /** `find` — Handbooks 1.18.0 (H6): hide handbook-only sub-pages outside these spaces; omit for none hidden. */
  opts: { includeDrafts: boolean; find?: FindScope }
): Promise<Pick<Document, "id" | "title" | "slug" | "status" | "position">[]> {
  const params: unknown[] = [docId];
  const hidden = handbookFilterSql("d", opts.find, params); // Handbooks 1.18.0 (H6)
  return q(
    `SELECT d.id, d.title, d.slug, d.status, d.position FROM documents d
     WHERE d.parent_id = $1 AND d.deleted_at IS NULL AND d.branch_of IS NULL
       ${opts.includeDrafts ? "" : "AND d.status = 'published'"}${hidden}
     ORDER BY d.position, LOWER(d.title)`,
    params
  );
}

/** Who a chain of pages is for: where a viewer may read drafts and find handbook-only pages, or "all" for the tree's own arithmetic (never shown). */
export type ChainFor = "all" | { includeDrafts: DraftScope; find: FindScope };

/**
 * The pages above a document, nearest parent first, as far up as this viewer
 * can see: a parent in the Trash, a draft they may not read or a handbook-only
 * page ends the chain, where the sidebar's tree puts the page at the top too
 * (pagesUnder). `viewer` has no default on purpose (1.29.3): the titles go in
 * breadcrumbs, search results and Claude's read_doc, and leaving it out
 * showed readers the titles of draft parents.
 */
export async function ancestorsOf(docId: number, viewer: ChainFor): Promise<{ id: number; title: string; space_id: number }[]> {
  const params: unknown[] = [docId];
  const seen =
    viewer === "all"
      ? "true"
      : `(up.branch_of IS NULL${draftFilterSql(viewer.includeDrafts, "up")}${handbookFilterSql("up", viewer.find, params)})`;
  const rows = await q<{ id: number; title: string; space_id: number; shown: boolean }>(
    `WITH RECURSIVE up AS (
       SELECT d.id, d.title, d.space_id, d.parent_id, d.deleted_at, d.status, d.branch_of, d.find_mode, 1 AS depth
       FROM documents d WHERE d.id = (SELECT parent_id FROM documents WHERE id = $1)
       UNION ALL
       SELECT d.id, d.title, d.space_id, d.parent_id, d.deleted_at, d.status, d.branch_of, d.find_mode, up.depth + 1
       FROM documents d JOIN up ON d.id = up.parent_id
       WHERE up.depth < 10
     )
     SELECT id, title, space_id, (up.deleted_at IS NULL AND ${seen}) AS shown FROM up ORDER BY depth`,
    params
  );
  const cut = rows.findIndex((r) => !r.shown);
  return (cut === -1 ? rows : rows.slice(0, cut)).map(({ id, title, space_id }) => ({ id, title, space_id }));
}

/** 1-based depth of a document (1 = top level). */
export async function depthOf(docId: number): Promise<number> {
  return (await ancestorsOf(docId, "all")).length + 1;
}

/** Height of a document's live subtree (1 = no children). */
async function subtreeHeight(docId: number): Promise<number> {
  const rows = await q<{ h: number }>(
    `WITH RECURSIVE down AS (
       SELECT id, 1 AS h FROM documents WHERE id = $1
       UNION ALL
       SELECT d.id, down.h + 1 FROM documents d
       JOIN down ON d.parent_id = down.id
       WHERE d.deleted_at IS NULL AND d.branch_of IS NULL AND down.h < 10
     )
     SELECT MAX(h)::int AS h FROM down`,
    [docId]
  );
  return rows[0]?.h ?? 1;
}

/**
 * Set (or clear, with null) a document's parent. Returns an error string on
 * rejection, undefined on success. The parent it already has changes nothing:
 * the editor and update_doc send it with every save, and taking a new place
 * each time moved the page to the end of its siblings.
 */
export async function setParent(docId: number, parentId: number | null): Promise<string | undefined> {
  const doc = (await q("SELECT id, space_id, branch_of, parent_id FROM documents WHERE id = $1 AND deleted_at IS NULL", [docId]))[0];
  if (!doc) return "Document not found.";
  if (doc.branch_of !== null) return "Draft branches can't be nested.";
  if ((doc.parent_id ?? null) === parentId) return undefined;

  if (parentId === null) {
    await q("UPDATE documents SET parent_id = NULL WHERE id = $1", [docId]);
    return undefined;
  }

  if (parentId === docId) return "A page can't be its own parent.";
  const parent = (
    await q("SELECT id, space_id, branch_of FROM documents WHERE id = $1 AND deleted_at IS NULL", [parentId])
  )[0];
  if (!parent) return "Parent page not found.";
  if (parent.branch_of !== null) return "Draft branches can't have sub-pages.";
  if (parent.space_id !== doc.space_id) return "A sub-page must be in the same space as its parent.";

  // No cycles: the parent may not be a descendant of the doc being moved.
  const parentAncestors = await ancestorsOf(parentId, "all");
  if (parentAncestors.some((a) => a.id === docId)) {
    return "A page can't be nested under its own sub-page.";
  }

  const depth = parentAncestors.length + 1; // parent's depth
  const height = await subtreeHeight(docId);
  if (depth + height > MAX_DEPTH) {
    return `Pages can nest at most ${MAX_DEPTH} levels deep.`;
  }

  const next = await q<{ p: number }>(
    "SELECT COALESCE(MAX(position), 0) + 1 AS p FROM documents WHERE parent_id = $1",
    [parentId]
  );
  await q("UPDATE documents SET parent_id = $2, position = $3 WHERE id = $1", [
    docId,
    parentId,
    next[0]?.p ?? 1,
  ]);
  return undefined;
}

/** Swap a page with its previous/next sibling in the manual order. */
export async function moveSibling(docId: number, dir: -1 | 1): Promise<boolean> {
  const doc = (await q("SELECT id, parent_id, position FROM documents WHERE id = $1", [docId]))[0];
  if (!doc || doc.parent_id === null) return false;
  const siblings = await q<{ id: number; position: number }>(
    `SELECT id, position FROM documents
     WHERE parent_id = $1 AND deleted_at IS NULL AND branch_of IS NULL
     ORDER BY position, LOWER(title)`,
    [doc.parent_id]
  );
  const idx = siblings.findIndex((s) => s.id === docId);
  const other = siblings[idx + dir];
  if (idx === -1 || !other) return false;
  // Renumber the whole sibling list so ties can't stick together.
  const order = [...siblings];
  [order[idx], order[idx + dir]] = [order[idx + dir], order[idx]];
  for (let i = 0; i < order.length; i++) {
    await q("UPDATE documents SET position = $2 WHERE id = $1", [order[i].id, i + 1]);
  }
  return true;
}

/** How many pages one level of the sidebar's tree lists; past it the space's own page has them all. */
export const PAGES_PER_LEVEL = 100;

/** One row of the sidebar's page tree (GET /api/spaces/[id]/tree). */
export interface PageRow {
  id: number;
  title: string;
  status: string;
  /** Has sub-pages this viewer can see. */
  children: boolean;
}

/**
 * One level of a space's page tree as this viewer sees it (1.29.2: a level
 * at a time, so a space with thousands of documents costs one short list).
 * `parent` null is the top: pages with no parent, and pages whose parent
 * this viewer can't see (in the Trash, a draft, handbook-only), which
 * surface there rather than vanish. With `nested` off (the Settings switch)
 * every page is at the top and none has children. `also` is a page to list
 * even past the limit: the one being read, or the one it is under.
 *
 * Handbooks 1.18.0 (H6): `find` is the viewer's find scope (findScopeFor):
 * an effectively handbook-only page is left out for a viewer who does not
 * look after its space, as the space page leaves it out. Omit for none
 * hidden.
 */
export async function pagesUnder(
  spaceId: number,
  parent: number | null,
  opts: { includeDrafts: boolean; find?: FindScope; nested: boolean; also?: number | null; limit?: number }
): Promise<{ pages: PageRow[]; more: boolean }> {
  if (parent !== null && !opts.nested) return { pages: [], more: false };
  const limit = opts.limit ?? PAGES_PER_LEVEL;
  const seen = (alias: string, params: unknown[]) =>
    `${alias}.space_id = $1 AND ${alias}.deleted_at IS NULL AND ${alias}.branch_of IS NULL${
      opts.includeDrafts ? "" : ` AND ${alias}.status = 'published'`
    }${handbookFilterSql(alias, opts.find, params)}`;
  const level = async (only: number | null) => {
    const params: unknown[] = [spaceId];
    let where = seen("d", params);
    if (opts.nested) {
      const visibleParent = `SELECT 1 FROM documents p WHERE p.id = d.parent_id AND ${seen("p", params)}`;
      if (parent === null) where += ` AND NOT EXISTS (${visibleParent})`;
      else {
        params.push(parent);
        where += ` AND d.parent_id = $${params.length} AND EXISTS (${visibleParent})`;
      }
    }
    const children = opts.nested ? `EXISTS (SELECT 1 FROM documents c WHERE c.parent_id = d.id AND ${seen("c", params)})` : "false";
    if (only !== null) {
      params.push(only);
      where += ` AND d.id = $${params.length}`;
    }
    return q<PageRow>(
      `SELECT d.id, d.title, d.status, ${children} AS children FROM documents d
       WHERE ${where}
       ORDER BY ${opts.nested ? "d.position, " : ""}LOWER(d.title), d.id
       LIMIT ${Math.max(1, Math.trunc(limit)) + 1}`,
      params
    );
  };
  const rows = await level(null);
  const more = rows.length > limit;
  const pages = rows.slice(0, limit);
  if (more && opts.also && !pages.some((p) => p.id === opts.also)) pages.push(...(await level(opts.also)));
  return { pages, more };
}

/**
 * The pages a document is under in the sidebar's tree, outermost first: its
 * ancestors up to the first one this viewer can't see, where the tree puts
 * it at the top (pagesUnder).
 */
export async function trailOf(docId: number, spaceId: number, opts: { includeDrafts: boolean; find: FindScope }): Promise<number[]> {
  const up = await ancestorsOf(docId, opts);
  return up
    .filter((a) => a.space_id === spaceId)
    .map((a) => a.id)
    .reverse();
}
