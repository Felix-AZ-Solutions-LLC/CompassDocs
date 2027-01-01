// Nested pages: an optional parent_id on documents turns a space's flat list
// into a shallow tree (capped at MAX_DEPTH levels — deep hierarchy is where
// documents go to die). Rules enforced here: parent must be in the same
// space, neither side may be a draft branch, no cycles, and the resulting
// depth of the moved page's deepest descendant stays within the cap.
// The whole feature is admin-gated (Settings → Workspace, off by default);
// callers check the setting — this module only cares about integrity.

import "server-only";
import type { PoolClient } from "pg";
import { LOCK_TREE_SQL, pool } from "./db";
import type { Document } from "./types";
// Handbooks 1.18.0 (H6): a handbook-only sub-page stays out of a reader's list.
import { handbookFilterSql } from "./handbook-visibility";
import type { FindScope } from "./handbook-visibility";
import { draftFilterSql, type DraftScope } from "./space-scope";
import { MAX_PAGE_DEPTH } from "./page-order";

export const MAX_DEPTH = MAX_PAGE_DEPTH;

async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}

/**
 * The order of pages beside each other (1.29.5), on the documents table
 * aliased `d`: the ones somebody placed, in that order, then the ones nobody
 * has (position 0: a new page), by title. So a level nobody arranged reads
 * alphabetically, and a new page in an arranged one waits at its end.
 * `comparePages` is the same order in the browser (lib/page-order).
 */
export const SIBLING_ORDER = "(d.position = 0), d.position, LOWER(d.title), d.id";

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
     ORDER BY ${SIBLING_ORDER}`,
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

type Run = <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;

/** Everything a change to the tree reads and writes, one change to a space's pages at a time (LOCK_TREE_SQL). Rolled back when `fn` answers a refusal. */
async function changingTree<T extends object>(spaceId: number, fn: (run: Run) => Promise<T | { error: string }>): Promise<T | { error: string }> {
  const client: PoolClient = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query(LOCK_TREE_SQL, [spaceId]);
    const out = await fn(async (sql, params = []) => (await client.query(sql, params)).rows);
    await client.query("error" in out ? "ROLLBACK" : "COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Height of a document's live subtree (1 = no children). */
async function subtreeHeight(docId: number, run: Run = q): Promise<number> {
  const rows = await run<{ h: number }>(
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

/** Why this page can't go under that one (null: the top, always allowed); undefined when it can. Inside changingTree, so it stays true until it is done. */
async function parentRefusal(run: Run, docId: number, parentId: number | null): Promise<string | undefined> {
  if (parentId === null) return undefined;
  if (parentId === docId) return "A page can't be its own parent.";
  const pair = await run<{ id: number; space_id: number; branch_of: number | null }>(
    "SELECT id, space_id, branch_of FROM documents WHERE id = ANY($1::int[]) AND deleted_at IS NULL FOR SHARE",
    [[docId, parentId]]
  );
  const doc = pair.find((d) => d.id === docId);
  const parent = pair.find((d) => d.id === parentId);
  if (!doc) return "Document not found.";
  if (!parent) return "Parent page not found.";
  if (parent.branch_of !== null) return "Draft branches can't have sub-pages.";
  if (parent.space_id !== doc.space_id) return "A sub-page must be in the same space as its parent.";
  // No cycles: the parent may not be a descendant of the doc being moved.
  const above = await run<{ id: number }>(
    `WITH RECURSIVE up AS (
       SELECT id, parent_id, 1 AS depth FROM documents WHERE id = $1
       UNION ALL
       SELECT d.id, d.parent_id, up.depth + 1 FROM documents d JOIN up ON d.id = up.parent_id WHERE up.depth < 10
     ) SELECT id FROM up`,
    [parentId]
  );
  if (above.some((a) => a.id === docId)) return "A page can't be nested under its own sub-page.";
  if (above.length + (await subtreeHeight(docId, run)) > MAX_DEPTH) return `Pages can nest at most ${MAX_DEPTH} levels deep.`;
  return undefined;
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

  const done = await changingTree(doc.space_id, async (run) => {
    const refused = await parentRefusal(run, docId, parentId);
    if (refused) return { error: refused };
    // At the top it is not placed; under a page it goes last.
    const [{ p }] =
      parentId === null ? [{ p: 0 }] : await run<{ p: number }>("SELECT COALESCE(MAX(position), 0) + 1 AS p FROM documents WHERE parent_id = $1", [parentId]);
    await run("UPDATE documents SET parent_id = $2, position = $3 WHERE id = $1", [docId, parentId, p]);
    return {};
  });
  return "error" in done ? done.error : undefined;
}

// --- Putting pages in order (1.29.5) ------------------------------------------------

/** Where a page goes: under `parent` (null: the top), right before or after one of its pages, or last. */
export interface PlaceAt {
  parent: number | null;
  before?: number;
  after?: number;
}

/** What Undo needs (signed: lib/undo-token): the page's place, and every number the change wrote. */
export interface PlacedBefore {
  id: number;
  parent: number | null;
  position: number;
  /** The pages it was between, when somebody has moved others since. */
  prev: number | null;
  next: number | null;
  to: number | null;
  /** [page, position before, position after], for each page of the level it went to. */
  level: [id: number, was: number, now: number][];
}

const STALE = "The pages have changed since you opened this. Nothing was moved; look again and try once more.";
const LEVEL = `SELECT d.id, d.position FROM documents d
  WHERE d.space_id = $1 AND d.parent_id IS NOT DISTINCT FROM $2 AND d.deleted_at IS NULL AND d.branch_of IS NULL ORDER BY ${SIBLING_ORDER}`;

async function writeOrder(run: Run, order: [id: number, position: number][]): Promise<void> {
  await run(
    `UPDATE documents d SET position = x.p FROM unnest($1::int[], $2::int[]) AS x(id, p) WHERE d.id = x.id AND d.position <> x.p`,
    [order.map((o) => o[0]), order.map((o) => o[1])]
  );
}

/**
 * Put a page, with its sub-pages, somewhere else in its space. The pages of
 * the level it goes to are numbered afresh in the order they read now, the
 * ones the person can't see included, and the place is named by a neighbor,
 * never by a number: two people moving pages at once each get what they
 * asked for, one after the other. `before` is null when it was there already.
 */
export async function placePage(docId: number, spaceId: number, at: PlaceAt): Promise<{ before: PlacedBefore | null } | { error: string }> {
  return changingTree(spaceId, (run) => place(run, docId, spaceId, at));
}

async function place(run: Run, docId: number, spaceId: number, at: PlaceAt): Promise<{ before: PlacedBefore | null } | { error: string }> {
  const doc = (
    await run<{ parent_id: number | null; position: number; branch_of: number | null }>(
      "SELECT parent_id, position, branch_of FROM documents WHERE id = $1 AND space_id = $2 AND deleted_at IS NULL FOR UPDATE",
      [docId, spaceId]
    )
  )[0];
  if (!doc) return { error: STALE };
  if (doc.branch_of !== null) return { error: "Draft branches can't be nested." };
  if (doc.parent_id !== at.parent) {
    const refused = await parentRefusal(run, docId, at.parent);
    if (refused) return { error: refused };
  }
  const from = await run<{ id: number; position: number }>(LEVEL, [spaceId, doc.parent_id]);
  const to = doc.parent_id === at.parent ? from : await run<{ id: number; position: number }>(LEVEL, [spaceId, at.parent]);

  const others = to.map((p) => p.id).filter((id) => id !== docId);
  const beside = at.before ?? at.after;
  let index = others.length;
  if (beside !== undefined) {
    index = others.indexOf(beside);
    if (index < 0) return { error: beside === docId ? "A page can't be moved next to itself." : STALE };
    if (at.before === undefined) index++;
  }
  const order = [...others.slice(0, index), docId, ...others.slice(index)];
  if (doc.parent_id === at.parent && order.every((id, i) => id === to[i].id)) return { before: null };

  const was = new Map(to.map((p) => [p.id, p.position]));
  const here = from.findIndex((p) => p.id === docId);
  const before: PlacedBefore = {
    id: docId,
    parent: doc.parent_id,
    position: doc.position,
    prev: from[here - 1]?.id ?? null,
    next: from[here + 1]?.id ?? null,
    to: at.parent,
    level: order.map((id, i) => [id, was.get(id) ?? doc.position, i + 1]),
  };
  await run("UPDATE documents SET parent_id = $2 WHERE id = $1", [docId, at.parent]);
  await writeOrder(run, order.map((id, i) => [id, i + 1]));
  return { before };
}

/**
 * Undo of placePage. While nobody has touched that level since, every number
 * is what it was, "not placed" included; otherwise the page goes back beside
 * the pages it was between, and the others stay where they are now.
 */
export async function unplacePage(spaceId: number, was: PlacedBefore): Promise<{ ok: true } | { error: string }> {
  return changingTree(spaceId, async (run) => {
    const now = await run<{ id: number; position: number }>(LEVEL, [spaceId, was.to]);
    if (!now.some((p) => p.id === was.id)) return { error: "This page has been moved since. Nothing was undone." };
    const refused = was.parent === was.to ? undefined : await parentRefusal(run, was.id, was.parent);
    if (refused) return { error: refused };
    if (now.length === was.level.length && now.every((p, i) => p.id === was.level[i][0] && p.position === was.level[i][2])) {
      await run("UPDATE documents SET parent_id = $2 WHERE id = $1", [was.id, was.parent]);
      await writeOrder(run, was.level.map(([id, before]) => [id, before]));
      return { ok: true as const };
    }
    for (const at of [was.next === null ? null : { before: was.next }, was.prev === null ? null : { after: was.prev }, {}]) {
      if (!at) continue;
      const done = await place(run, was.id, spaceId, { parent: was.parent, ...at });
      if (!("error" in done)) return { ok: true as const };
      if (done.error !== STALE) return done;
    }
    return { error: STALE };
  });
}

/** Move a page past its previous or next sibling (the arrows of a document's Sub-pages). False at the end of the list. */
export async function moveSibling(docId: number, dir: -1 | 1): Promise<boolean> {
  const doc = (await q("SELECT space_id, parent_id FROM documents WHERE id = $1 AND deleted_at IS NULL AND branch_of IS NULL", [docId]))[0];
  if (!doc || doc.parent_id === null) return false;
  const done = await changingTree(doc.space_id, async (run) => {
    const level = await run<{ id: number }>(LEVEL, [doc.space_id, doc.parent_id]);
    const other = level[level.findIndex((p) => p.id === docId) + dir];
    if (!other || !level.some((p) => p.id === docId)) return { error: STALE };
    return place(run, docId, doc.space_id, { parent: doc.parent_id, [dir === -1 ? "before" : "after"]: other.id });
  });
  return !("error" in done);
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

/** Who the tree is drawn for. `find`: handbook-only pages outside these spaces are left out; omit for none hidden. */
export interface TreeViewer {
  includeDrafts: boolean;
  find?: FindScope;
}

/** What of the space in $1 the tree shows this viewer, for the documents table aliased `alias`. */
export function seenInTree(alias: string, viewer: TreeViewer, params: unknown[]): string {
  return `${alias}.space_id = $1 AND ${alias}.deleted_at IS NULL AND ${alias}.branch_of IS NULL${
    viewer.includeDrafts ? "" : ` AND ${alias}.status = 'published'`
  }${handbookFilterSql(alias, viewer.find, params)}`;
}

/** The order of one level of the tree, on `d`. At the top, pages whose parent this viewer can't see come last. */
export function levelOrder(nested: boolean, top: boolean): string {
  if (!nested) return "LOWER(d.title), d.id";
  return `${top ? "(d.parent_id IS NOT NULL), " : ""}${SIBLING_ORDER}`;
}

/**
 * One level of a space's page tree as this viewer sees it (1.29.2: a level
 * at a time, so a space with thousands of documents costs one short list).
 * `parent` null is the top: pages with no parent, and pages whose parent
 * this viewer can't see (in the Trash, a draft, handbook-only), which
 * surface there, after the others, rather than vanish. With `nested` off (the Settings switch)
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
  const seen = (alias: string, params: unknown[]) => seenInTree(alias, opts, params);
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
       ORDER BY ${levelOrder(opts.nested, parent === null)}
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
