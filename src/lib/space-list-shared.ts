// A space's list of documents, a page at a time (1.37.0): what the space's
// page and GET /api/spaces/[id]/documents hand over, and the counts for the
// whole space. Pure, for the server half (lib/space-list) and the browser
// (components/space/use-space-list).
//
// A space of SMALL documents or fewer comes whole, and its layouts are worked
// out in the browser. A larger one comes PAGE at a time in the order the
// layout has, and is never worked out from what happens to be loaded.

import { keeps, reviewOverdue, SHOW, TYPES, type FilterCounts, type Show, type TypeFilter } from "./space-filter";
import { oneOf, sortBy, whole, type ListSort } from "./list-params";
import type { DocumentWithSpace } from "./types";

/** Rows in one page, and the size up to which a space is sent whole. */
export const PAGE = 100;
/** One column of the board. */
export const BOARD_PAGE = 30;
/** As many rows as one request answers: Back asks for all that were on screen. */
export const MOST = 500;

/** A document as the space's layouts draw it. */
export type SpaceDoc = Pick<DocumentWithSpace, "id" | "title" | "type" | "status" | "author" | "updated_at" | "summary" | "tags" | "category_id" | "parent_id" | "position"> & { review_due_at?: string | null };
/** Its title and place: what a whole space can be sent as. */
export type IndexDoc = Pick<SpaceDoc, "id" | "title" | "type" | "status" | "updated_at" | "category_id" | "parent_id" | "position">;

export const SORT_KEYS = ["title", "type", "status", "author", "updated_at"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export const SORT = sortBy(SORT_KEYS, { key: "updated_at", dir: -1 });

/** One pile of documents: a column of the board, or what is overdue. */
export const GROUPS = ["", "draft", "published", "overdue", ...TYPES] as const;
export type Group = (typeof GROUPS)[number];

/**
 * What a request lists:
 *   cards  top-level documents by category, newest first, each with the pages under it
 *   table  every document, by `sort`
 *   rows   every document of `group`, newest first (the board's columns, the timeline)
 *   tags   a document once under each of its tags, by tag; the untagged last
 *   index  every document at once, by title and place only (the tree, the front page)
 */
export const LISTS = ["cards", "table", "rows", "tags", "index"] as const;
export type ListName = (typeof LISTS)[number];

export interface ListQuery {
  list: ListName;
  show: Show;
  type: TypeFilter;
  sort: ListSort<SortKey>;
  group: Group;
}

const LIST = oneOf(LISTS, "rows");
const SHOWN = oneOf(SHOW, "");
const TYPE = oneOf(["", ...TYPES], "");
const GROUP = oneOf(GROUPS, "");

export const listQuery = (q: Partial<ListQuery> & { list: ListName }): ListQuery => ({ show: "", type: "", sort: { key: "updated_at", dir: -1 }, group: "", ...q });

/** The query as text: the address to ask, and the name its rows are kept under. */
export function listKey(q: ListQuery): string {
  const sp = new URLSearchParams({ list: q.list });
  for (const [k, v] of [["show", SHOWN.write(q.show)], ["type", TYPE.write(q.type)], ["group", GROUP.write(q.group)], ["sort", q.list === "table" ? SORT.write(q.sort) : null]] as const) if (v) sp.set(k, v);
  return sp.toString();
}

export function readListQuery(sp: URLSearchParams): ListQuery & { offset: number; limit: number } {
  return {
    list: LIST.read(sp.get("list")),
    show: SHOWN.read(sp.get("show")),
    type: TYPE.read(sp.get("type")),
    group: GROUP.read(sp.get("group")),
    sort: SORT.read(sp.get("sort")),
    offset: whole(0, 1_000_000).read(sp.get("offset")),
    limit: Math.max(1, whole(PAGE, MOST).read(sp.get("limit"))),
  };
}

export interface ListPage<D extends IndexDoc = SpaceDoc> {
  docs: D[];
  /** `tags` only: the tag each of `docs` is under, null for none. */
  under?: (string | null)[];
  /** How many cards or rows this is, and where the next page starts; null when there is no more. */
  rows: number;
  next: number | null;
  /** Handbook-only documents among them, with their handbooks (people who look after the space see them here). */
  handbooks: Record<number, string[]>;
}

/** The whole space counted by what the filters tell apart. */
export interface CensusRow {
  type: SpaceDoc["type"];
  draft: boolean;
  overdue: boolean;
  mine: boolean;
  n: number;
}

export function censusOf(docs: SpaceDoc[], me: string[]): CensusRow[] {
  return docs.map((d) => ({ type: d.type, draft: d.status === "draft", overdue: reviewOverdue(d), mine: keeps(d, "mine", "", me), n: 1 }));
}

const counted = (r: CensusRow, show: Show, type: TypeFilter) =>
  (!type || r.type === type) && (show === "" || (show === "drafts" ? r.draft : show === "overdue" ? r.overdue : r.mine));

/** How many documents a filter leaves in the whole space. */
export const countOf = (census: CensusRow[], show: Show = "", type: TypeFilter = ""): number => census.reduce((n, r) => (counted(r, show, type) ? n + r.n : n), 0);

/** What each chip would leave, with the other choice as it is. */
export function censusCounts(census: CensusRow[], show: Show, type: TypeFilter): FilterCounts {
  return {
    show: Object.fromEntries(SHOW.map((s) => [s, countOf(census, s, type)])) as FilterCounts["show"],
    type: Object.fromEntries(TYPES.map((t) => [t, countOf(census, show, t)])) as FilterCounts["type"],
  };
}

/** One pile, counted under the filter that is on. */
export function groupCount(census: CensusRow[], show: Show, type: TypeFilter, group: Group): number {
  return census.reduce((n, r) => {
    const in_ = group === "" || (group === "draft" ? r.draft : group === "published" ? !r.draft : group === "overdue" ? r.overdue : r.type === group);
    return in_ && counted(r, show, type) ? n + r.n : n;
  }, 0);
}
