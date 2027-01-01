"use client";

// A space's documents in the layout that was chosen (1.37.0). A small space
// is here whole and its layouts are worked out on the spot; of a large one
// there is a page of rows, in the layout's own order, and more as the end is
// scrolled to (space/use-space-list). The board's columns each have their
// own rows and their own "Show more"; the tree has every page's title and
// place, since putting pages in order needs their neighbors, and draws them
// a hundred rows at a time.

import { useMemo, type ReactNode } from "react";
import { SectionEmpty } from "@/components/form";
import { busyClass, LoadingRow } from "@/components/Spinner";
import { keeps, reviewOverdue, type Show, type TypeFilter } from "@/lib/space-filter";
import { BOARD_PAGE, groupCount, listQuery, PAGE, SORT, type CensusRow, type Group, type IndexDoc, type ListPage, type ListQuery, type SpaceDoc } from "@/lib/space-list-shared";
import type { SpaceView } from "@/lib/types";
import { oneOf, useListParam, whole } from "@/lib/use-list-state";
import { HandbookOnlyContext } from "./doc-row";
import { BOARD_COLUMNS, BoardColumn, BoardView, byTag, CardsView, grouped, TagsView, TimelineView, type Category } from "./layouts";
import { MoreRows } from "./MoreRows";
import { PageTree } from "./PageTree";
import { SpaceTable } from "./SpaceTable";
import { useSpaceList, type FirstPages } from "./use-space-list";

export interface ListRights {
  /** Changes several at once (the table's checkboxes). */
  bulk: boolean;
  /** Puts pages in order in the tree. */
  canMove: boolean;
  canPublish: boolean;
  moveTargets: { id: number; name: string }[];
}

export interface SpaceListProps {
  view: SpaceView;
  show: Show;
  type: TypeFilter;
  spaceId: number;
  /** Every document of a small space; null where there are more than a page of them. */
  docs: SpaceDoc[] | null;
  /** The whole space, counted. */
  census: CensusRow[];
  /** Of a large space: what the server sent for the layout it drew. */
  first?: FirstPages;
  categories: Category[];
  nestedPages: boolean;
  rights: ListRights;
  me: string[];
}

const BY = oneOf(["status", "type"], "status");
const newest = (docs: SpaceDoc[]) => [...docs].sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0));

export function SpaceList(props: SpaceListProps) {
  return props.docs ? <Whole {...props} docs={props.docs} /> : <Large {...props} />;
}

function Whole({ view, show, type, spaceId, docs, census, categories, nestedPages, rights, me }: SpaceListProps & { docs: SpaceDoc[] }) {
  const filtered = show !== "" || type !== "";
  const shown = useMemo(() => (filtered ? docs.filter((d) => keeps(d, show, type, me)) : docs), [docs, filtered, show, type, me]);
  const [by, setBy] = useListParam("by", BY);
  const [sort, setSort] = useListParam("sort", SORT);
  if (view === "table") return <SpaceTable docs={shown} sort={sort} onSort={setSort} categories={categories} {...rights} spaceId={spaceId} />;
  if (view === "tree" && nestedPages) return <PageTree docs={shown} canMove={rights.canMove && !filtered} />;
  if (view === "board") {
    const inGroup = (g: Group) => shown.filter((d) => (g === "overdue" ? reviewOverdue(d) : g === "draft" || g === "published" ? d.status === g : d.type === g));
    return (
      <BoardView by={by} onBy={setBy}>
        {BOARD_COLUMNS[by].map((c) => (
          <BoardColumn key={c.key} label={c.label} count={groupCount(census, show, type, c.key)} docs={inGroup(c.key)} />
        ))}
      </BoardView>
    );
  }
  if (view === "timeline") return <TimelineView docs={newest(shown)} overdue={shown.filter((d) => reviewOverdue(d))} />;
  if (view === "tags") return <TagsView groups={byTag(shown)} />;
  return <CardsView docs={shown} categories={categories} nestedPages={nestedPages} />;
}

function Large(props: SpaceListProps) {
  const { view, show, type, spaceId, census, first, categories, nestedPages, rights } = props;
  const [by, setBy] = useListParam("by", BY);
  const [sort, setSort] = useListParam("sort", SORT);
  const filter = { show, type };
  const total = groupCount(census, show, type, "");
  const list = { spaceId, first };

  if (view === "table") {
    return (
      <Rows {...list} query={listQuery({ list: "table", sort, ...filter })} total={total}>
        {(page) => <SpaceTable docs={page.docs} inOrder sort={sort} onSort={setSort} categories={categories} {...rights} spaceId={spaceId} />}
      </Rows>
    );
  }
  if (view === "tree" && nestedPages) {
    return (
      <Rows<IndexDoc> {...list} query={listQuery({ list: "index", ...filter })}>
        {(page) => <PageTree docs={page.docs} large canMove={rights.canMove && !show && !type} />}
      </Rows>
    );
  }
  if (view === "board") {
    return (
      <BoardView by={by} onBy={setBy}>
        {BOARD_COLUMNS[by].map((c) => (
          <LargeColumn key={c.key} {...list} label={c.label} count={groupCount(census, show, type, c.key)} query={listQuery({ list: "rows", group: c.key, ...filter })} />
        ))}
      </BoardView>
    );
  }
  if (view === "timeline") return <LargeTimeline {...props} total={total} />;
  if (view === "tags") {
    return (
      <Rows {...list} query={listQuery({ list: "tags", ...filter })}>
        {(page) => <TagsView groups={grouped(page.docs, page.under ?? [])} />}
      </Rows>
    );
  }
  return (
    <Rows {...list} query={listQuery({ list: "cards", ...filter })}>
      {(page) => <CardsView docs={page.docs} categories={categories} nestedPages={nestedPages} />}
    </Rows>
  );
}

/** One list that grows as its end is scrolled to. How far it had grown is in the address, for Back. */
function Rows<D extends IndexDoc = SpaceDoc>({ spaceId, first, query, total, children }: { spaceId: number; first?: FirstPages; query: ListQuery; /** When rows are documents: how many there are. */ total?: number; children: (page: ListPage<D>) => ReactNode }) {
  const [want, setWant] = useListParam("rows", whole(PAGE));
  const list = useSpaceList<D>(spaceId, query, first, { want, onRows: query.list === "index" ? undefined : setWant });
  return (
    <Body list={list}>
      {(page) => (
        <>
          {children(page)}
          {page.next !== null && <MoreRows onMore={list.more} busy={list.busy} failed={list.failed} shown={total === undefined ? undefined : page.rows} total={total} />}
        </>
      )}
    </Body>
  );
}

/** What a list of a large space is drawn in: waiting, dimmed while another is read, or why there is none. */
export function Body<D extends IndexDoc>({ list, children }: { list: ReturnType<typeof useSpaceList<D>>; children: (page: ListPage<D>) => ReactNode }) {
  if (list.failed && (list.stale || !list.page)) {
    return (
      <div role="alert" className="rounded-xl border border-slate-200 bg-surface">
        <SectionEmpty className="px-4 py-6" action={{ label: "Try again", onClick: list.more }}>
          Couldn&apos;t load the documents.
        </SectionEmpty>
      </div>
    );
  }
  if (!list.page) return <LoadingRow />;
  return (
    <HandbookOnlyContext.Provider value={list.page.handbooks}>
      <div aria-busy={list.stale || undefined} className={busyClass(list.stale)}>
        {children(list.page)}
      </div>
    </HandbookOnlyContext.Provider>
  );
}

function LargeColumn({ spaceId, first, query, label, count }: { spaceId: number; first?: FirstPages; query: ListQuery; label: string; count: number }) {
  const list = useSpaceList(spaceId, query, first, { want: BOARD_PAGE, step: BOARD_PAGE });
  const page = count === 0 ? null : list.page;
  return (
    <HandbookOnlyContext.Provider value={page?.handbooks ?? {}}>
      <div aria-busy={list.stale || undefined} className={`min-w-0 ${busyClass(list.stale)}`}>
        <BoardColumn label={label} count={count} docs={page?.docs ?? []}>
          {((page && page.next !== null) || list.failed) && <MoreRows onMore={list.more} busy={list.busy} failed={list.failed} auto={false} className="pb-1" />}
        </BoardColumn>
      </div>
    </HandbookOnlyContext.Provider>
  );
}

function LargeTimeline({ spaceId, first, show, type, total }: SpaceListProps & { total: number }) {
  const overdue = useSpaceList(spaceId, listQuery({ list: "rows", group: "overdue", show, type }), first, { want: BOARD_PAGE, step: BOARD_PAGE });
  return (
    <Rows spaceId={spaceId} first={first} query={listQuery({ list: "rows", show, type })} total={total}>
      {(page) => (
        <TimelineView
          docs={page.docs}
          overdue={overdue.page?.docs ?? []}
          moreOverdue={overdue.page && overdue.page.next !== null && <MoreRows onMore={overdue.more} busy={overdue.busy} failed={overdue.failed} auto={false} className="pb-1 pt-2" />}
        />
      )}
    </Rows>
  );
}
