// Previous and Next at the end of a document (1.37.0): the space's own order,
// which is the side panel's tree read from top to bottom with every branch
// open. A page comes before the pages under it. Only what the tree shows this
// reader (lib/doc-tree seenInTree) is in it, so neither ever leads to a draft
// or a handbook-only page they can't open.
//
// Found by walking: a few one-row reads, never the whole space in memory,
// which may have thousands of documents.

import "server-only";
import { pool } from "./db";
import { MAX_DEPTH, levelOrder, seenInTree, type TreeViewer } from "./doc-tree";

export interface NextDoc {
  id: number;
  title: string;
}
interface Spot extends NextDoc {
  /** The page it is under in the tree; null at the top. */
  parent: number | null;
}

/** The documents before and after this one. `nested` off (the Settings switch): one list by title. */
export async function readingNeighbors(
  doc: { id: number; space_id: number },
  viewer: TreeViewer & { nested: boolean }
): Promise<{ previous: NextDoc | null; next: NextDoc | null }> {
  const { nested } = viewer;
  const one = async (sql: string, params: unknown[]): Promise<Spot | null> => (await pool().query(sql, params)).rows[0] ?? null;
  /** The page a page is under, as this reader sees it. */
  const parentOf = (alias: string, params: unknown[]) =>
    nested ? `(SELECT p.id FROM documents p WHERE p.id = ${alias}.parent_id AND ${seenInTree("p", viewer, params)})` : "NULL::int";

  /** One level of the tree (null: the top), its pages numbered in order. */
  function level(parent: number | null): { sql: string; params: unknown[] } {
    const params: unknown[] = [doc.space_id, parent];
    const sql = `SELECT d.id, d.title, $2::int AS parent, row_number() OVER (ORDER BY ${levelOrder(nested, parent === null)}) AS n
      FROM documents d
      WHERE ${seenInTree("d", viewer, params)}${parent === null ? "" : " AND d.parent_id = $2"}
        AND ${parentOf("d", params)} IS NOT DISTINCT FROM $2::int`;
    return { sql, params };
  }
  async function endOf(parent: number | null, end: "first" | "last"): Promise<Spot | null> {
    const { sql, params } = level(parent);
    return one(`SELECT id, title, parent FROM (${sql}) l ORDER BY n ${end === "last" ? "DESC" : "ASC"} LIMIT 1`, params);
  }
  async function beside(at: Spot, step: 1 | -1): Promise<Spot | null> {
    const { sql, params } = level(at.parent);
    return one(`WITH l AS (${sql}) SELECT id, title, parent FROM l WHERE n = (SELECT n FROM l WHERE id = $${params.length + 1}) + $${params.length + 2}::int`, [
      ...params,
      at.id,
      step,
    ]);
  }
  async function spotOf(id: number): Promise<Spot | null> {
    const params: unknown[] = [doc.space_id, id];
    return one(`SELECT d.id, d.title, ${parentOf("d", params)} AS parent FROM documents d WHERE d.id = $2 AND ${seenInTree("d", viewer, params)}`, params);
  }

  // Not in the tree (a draft branch, a page only a handbook shows): it has no place to go on from.
  const here = await spotOf(doc.id);
  if (!here) return { previous: null, next: null };

  async function after(from: Spot): Promise<Spot | null> {
    const under = nested ? await endOf(from.id, "first") : null;
    if (under) return under;
    let at: Spot | null = from;
    for (let i = 0; at && i <= MAX_DEPTH; i++) {
      const sibling = await beside(at, 1);
      if (sibling) return sibling;
      at = at.parent === null ? null : await spotOf(at.parent);
    }
    return null;
  }
  async function before(from: Spot): Promise<Spot | null> {
    let at = await beside(from, -1);
    if (!at) return from.parent === null ? null : spotOf(from.parent);
    for (let i = 0; nested && i <= MAX_DEPTH; i++) {
      const last = await endOf(at.id, "last");
      if (!last) break;
      at = last;
    }
    return at;
  }

  const [previous, next] = await Promise.all([before(here), after(here)]);
  const bare = (s: Spot | null): NextDoc | null => (s ? { id: s.id, title: s.title } : null);
  return { previous: bare(previous), next: bare(next) };
}
