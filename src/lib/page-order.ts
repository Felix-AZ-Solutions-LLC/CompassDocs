// The order of pages beside each other, and where one may be dropped: the
// browser's half of lib/doc-tree. Pure.

export interface OrderedPage {
  id: number;
  title: string;
  position: number;
  parent_id: number | null;
}

/** 1 = the top level, 3 = a sub-page's sub-page (lib/doc-tree MAX_DEPTH is this). */
export const MAX_PAGE_DEPTH = 3;

/** lib/doc-tree SIBLING_ORDER: placed pages in their order, then the ones nobody has placed, by title. */
export function comparePages(a: OrderedPage, b: OrderedPage): number {
  return (
    Number(a.position === 0) - Number(b.position === 0) ||
    a.position - b.position ||
    a.title.toLowerCase().localeCompare(b.title.toLowerCase()) ||
    a.id - b.id
  );
}

export interface PageTree<T extends OrderedPage> {
  /** The pages at the top: those with no parent, then those whose parent isn't in the list. */
  roots: T[];
  kids: Map<number, T[]>;
}

export function pageTree<T extends OrderedPage>(pages: T[]): PageTree<T> {
  const here = new Set(pages.map((p) => p.id));
  const kids = new Map<number, T[]>();
  const roots: T[] = [];
  for (const p of pages) {
    if (p.parent_id === null || !here.has(p.parent_id)) roots.push(p);
    else kids.set(p.parent_id, [...(kids.get(p.parent_id) ?? []), p]);
  }
  roots.sort((a, b) => Number(a.parent_id !== null) - Number(b.parent_id !== null) || comparePages(a, b));
  for (const k of kids.values()) k.sort(comparePages);
  return { roots, kids };
}

/** Where a dragged page would go, relative to the page under the pointer. */
export type DropWhere = "before" | "under" | "after";

/** The request a drop is (POST /api/documents/[id]/move), or null where it can't go: under itself, or past the third level. */
export function dropAt<T extends OrderedPage>(
  tree: PageTree<T>,
  moving: T,
  over: T,
  where: DropWhere
): { parent_id: number | null; before?: number; after?: number } | null {
  if (moving.id === over.id) return null;
  const height = (id: number): number => 1 + Math.max(0, ...(tree.kids.get(id) ?? []).map((k) => height(k.id)));
  const byId = new Map([...tree.roots, ...[...tree.kids.values()].flat()].map((p) => [p.id, p]));
  const up = (p: T | undefined): number[] => {
    const out: number[] = [];
    for (let at = p; at && out.length <= MAX_PAGE_DEPTH; at = at.parent_id === null ? undefined : byId.get(at.parent_id)) out.push(at.id);
    return out;
  };
  const chain = up(over); // the page under the pointer, then the ones above it
  if (chain.includes(moving.id)) return null;
  const depth = where === "under" ? chain.length + 1 : chain.length;
  if (depth + height(moving.id) - 1 > MAX_PAGE_DEPTH) return null;
  if (where === "under") return { parent_id: over.id };
  return { parent_id: over.parent_id, [where]: over.id };
}
