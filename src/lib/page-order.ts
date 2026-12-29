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

/** A place, as POST /api/documents/[id]/move takes it. */
export interface MoveTo {
  parent_id: number | null;
  before?: number;
  after?: number;
}

/**
 * The request a drop is, or null where it can't go: under itself, past the
 * third level, or beside a page whose own parent isn't in the list (there is
 * no telling what else is there).
 */
export function dropAt<T extends OrderedPage>(tree: PageTree<T>, moving: T, over: T, where: DropWhere): MoveTo | null {
  if (moving.id === over.id) return null;
  if (where !== "under" && over.parent_id !== null && tree.roots.includes(over)) return null;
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

/** The pages beside this one, itself included, in order. */
export function siblingsOf<T extends OrderedPage>(tree: PageTree<T>, page: T): T[] {
  return (page.parent_id === null || tree.roots.includes(page) ? tree.roots : tree.kids.get(page.parent_id) ?? []).filter((p) => p.parent_id === page.parent_id);
}

/** Past the page before or after it; null at the end of the list. */
export function stepBy<T extends OrderedPage>(tree: PageTree<T>, page: T, dir: -1 | 1): MoveTo | null {
  const level = siblingsOf(tree, page);
  const other = level[level.indexOf(page) + dir];
  return other ? { parent_id: page.parent_id, [dir === -1 ? "before" : "after"]: other.id } : null;
}

/** The list as it will be once the server has moved it, so the row doesn't jump back while the page is read again. */
export function applyMove<T extends OrderedPage>(pages: T[], id: number, to: MoveTo): T[] {
  const moving = pages.find((p) => p.id === id);
  if (!moving) return pages;
  const level = pages.filter((p) => p.id !== id && p.parent_id === to.parent_id).sort(comparePages);
  const beside = level.findIndex((p) => p.id === (to.before ?? to.after));
  level.splice(beside < 0 ? level.length : to.before === undefined ? beside + 1 : beside, 0, moving);
  const at = new Map(level.map((p, i) => [p.id, i + 1]));
  return pages.map((p) => (at.has(p.id) ? { ...p, parent_id: p.id === id ? to.parent_id : p.parent_id, position: at.get(p.id)! } : p));
}
