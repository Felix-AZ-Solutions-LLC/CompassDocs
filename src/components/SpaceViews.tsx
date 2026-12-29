"use client";

// A space's documents (STYLEGUIDE §A space's page): the filter chips, the
// front page, and the list in one of six layouts: cards (the original), a
// sortable table, a nested-pages tree, a status/type board, a freshness
// timeline, and a by-tag grouping. A segmented switcher picks the layout; the
// choice persists per space per browser, defaulting to the admin-configured
// space view. A filter (1.29.5) goes for every layout, and puts the front
// page away: somebody filtering is looking for something.

import { useContext, useEffect, useMemo, useState } from "react";
import { ids, oneOf, useListParam } from "@/lib/use-list-state";
import { chipClass } from "@/components/Chip";
import Link from "next/link";
import { LayoutGrid, Table2, ListTree, SquareKanban, History, Tags, CornerDownRight, AlarmClock } from "lucide-react";
import { DocCard } from "./DocCard";
import { SectionEmpty } from "./form";
import { SectionHeading } from "./Heading";
import { Segmented } from "./Segmented";
import type { LucideIcon } from "lucide-react";
import type { DocumentWithSpace, SpaceView } from "@/lib/types";
import { pageTree } from "@/lib/page-order";
import { keeps, reviewOverdue, SHOW, TYPES } from "@/lib/space-filter";
import type { SpaceFrontData } from "@/lib/space-front-shared";
import { DocRowLink, HandbookOnlyContext } from "./space/doc-row";
import { PageTree } from "./space/PageTree";
import { frontIsEmpty, SpaceFront } from "./space/SpaceFront";
import { SpaceFilters, TYPE_PLURAL } from "./space/SpaceFilters";
import { SpaceTable } from "./space/SpaceTable";

interface Category {
  id: number;
  name: string;
}

const VIEWS: { key: SpaceView; label: string; icon: LucideIcon }[] = [
  { key: "cards", label: "Cards", icon: LayoutGrid },
  { key: "table", label: "Table", icon: Table2 },
  { key: "tree", label: "Tree", icon: ListTree },
  { key: "board", label: "Board", icon: SquareKanban },
  { key: "timeline", label: "Timeline", icon: History },
  { key: "tags", label: "By tag", icon: Tags },
];

export function SpaceViews({
  docs,
  categories,
  spaceId,
  defaultView,
  nestedPages,
  bulk = false,
  canMove = false,
  canPublish = false,
  moveTargets = [],
  handbookOnly = {},
  me = [],
  front,
}: {
  docs: DocumentWithSpace[];
  categories: Category[];
  spaceId: number;
  defaultView: SpaceView;
  nestedPages: boolean;
  /** Show multi-select bulk actions in the table view (user can author here). */
  bulk?: boolean;
  /** May put pages in order in the tree (document.move here). */
  canMove?: boolean;
  /** Whether bulk Publish/Unpublish apply (approver+, or open approval mode). */
  canPublish?: boolean;
  /** Spaces the user may move documents into. */
  moveTargets?: { id: number; name: string }[];
  /** Handbook-only documents (id → handbook titles), marked in every view. */
  handbookOnly?: Record<number, string[]>;
  /** The names the viewer's own documents carry, for "Mine". */
  me?: string[];
  /** What goes above the list (lib/space-front); nothing, or an empty one, and the list is the page. */
  front?: SpaceFrontData;
}) {
  const storageKey = `compass_space_view_${spaceId}`;
  // 1.29.0: a layout picked on this visit is in the address, so a link shows it; a plain address shows this
  // browser's usual one.
  const [picked, setPicked] = useListParam("view", oneOf(["", ...VIEWS.filter((v) => v.key !== "tree" || nestedPages).map((v) => v.key)], ""), {
    clears: ["sort", "by", "folded", "more"],
  });
  const [usual, setUsual] = useState<SpaceView>(defaultView === "tree" && !nestedPages ? "cards" : defaultView);
  const view = picked || usual;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey) as SpaceView | null;
      if (saved && VIEWS.some((v) => v.key === saved) && (saved !== "tree" || nestedPages)) {
        setUsual(saved);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pick(v: SpaceView) {
    setPicked(v);
    setUsual(v);
    try {
      localStorage.setItem(storageKey, v);
    } catch {}
  }

  const visible = VIEWS.filter((v) => v.key !== "tree" || nestedPages);

  const [show, setShow] = useListParam("show", oneOf(SHOW, ""));
  const [type, setType] = useListParam("type", oneOf(["", ...TYPES], ""));
  const filtered = show !== "" || type !== "";
  const shown = useMemo(() => (filtered ? docs.filter((d) => keeps(d, show, type, me)) : docs), [docs, filtered, show, type, me]);
  const withFront = !filtered && !!front && !frontIsEmpty(front);

  // The one segmented control (STYLEGUIDE §Segmented controls), not a tab
  // list that never behaved like one (1.9.3).
  const layouts = (
    <Segmented
      label="Space layout"
      size="sm"
      options={visible.map((v) => ({ value: v.key, label: v.label, icon: v.icon }))}
      value={view}
      onChange={pick}
      className="max-w-full flex-wrap"
    />
  );

  return (
    <HandbookOnlyContext.Provider value={handbookOnly}>
      <SpaceFilters docs={docs} me={me} show={show} type={type} onShow={setShow} onType={setType} />
      {withFront && <SpaceFront spaceId={spaceId} front={front} docs={docs} />}
      <section aria-label="Documents">
        {withFront ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <SectionHeading className="">All documents</SectionHeading>
            {layouts}
          </div>
        ) : (
          <div className="mb-4 flex justify-end">{layouts}</div>
        )}
        {shown.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-surface">
            <SectionEmpty
              className="px-4 py-6"
              action={{
                label: "Show all documents",
                onClick: () => {
                  setShow("");
                  setType("");
                },
              }}
            >
              No documents match this filter.
            </SectionEmpty>
          </div>
        ) : (
          <>
            {view === "cards" && <CardsView docs={shown} categories={categories} nestedPages={nestedPages} />}
            {view === "table" && (
              <SpaceTable docs={shown} categories={categories} bulk={bulk} canPublish={canPublish} spaceId={spaceId} moveTargets={moveTargets} />
            )}
            {view === "tree" && nestedPages && <PageTree docs={shown} canMove={canMove && !filtered} />}
            {view === "board" && <BoardView docs={shown} />}
            {view === "timeline" && <TimelineView docs={shown} />}
            {view === "tags" && <TagsView docs={shown} />}
          </>
        )}
      </section>
    </HandbookOnlyContext.Provider>
  );
}

// --- Shared helpers ------------------------------------------------------------

/** Category sections: named categories in admin order, then General last —
 *  labeled only when named sections exist (mirrors the original layout). */
function sectionize(docs: DocumentWithSpace[], categories: Category[]) {
  const known = new Set(categories.map((c) => c.id));
  const byCat = new Map<number | null, DocumentWithSpace[]>();
  for (const d of docs) {
    // A category this user can't see (or a deleted one) folds into General.
    const k = d.category_id !== null && known.has(d.category_id) ? d.category_id : null;
    if (!byCat.has(k)) byCat.set(k, []);
    byCat.get(k)!.push(d);
  }
  const sections: { name: string | null; docs: DocumentWithSpace[] }[] = [];
  for (const c of categories) {
    const list = byCat.get(c.id);
    if (list?.length) sections.push({ name: c.name, docs: list });
  }
  const general = byCat.get(null);
  if (general?.length) {
    sections.push({ name: sections.length > 0 ? "General" : null, docs: general });
  }
  return sections;
}

// --- Cards (the original layout) ----------------------------------------------

/** The sub-page tree under a card, flattened to (doc, depth) rows so the
 *  visible-count cap spans the whole subtree, not just one level. */
function flattenSubtree(
  parentId: number,
  map: Map<number, DocumentWithSpace[]>,
  depth = 1,
  out: { doc: DocumentWithSpace; depth: number }[] = []
): { doc: DocumentWithSpace; depth: number }[] {
  if (depth > 3) return out;
  for (const k of map.get(parentId) ?? []) {
    out.push({ doc: k, depth });
    flattenSubtree(k.id, map, depth + 1, out);
  }
  return out;
}

/** How many sub-page rows a card shows before folding into "+ N more". */
const CARD_SUBS_CAP = 4;

function CardSubs({ parentId, map }: { parentId: number; map: Map<number, DocumentWithSpace[]> }) {
  const [more, setMore] = useListParam("more", ids());
  const expanded = more.includes(parentId);
  const setExpanded = (on: boolean) => setMore((m) => (on ? [...m, parentId] : m.filter((x) => x !== parentId)));
  const rows = useMemo(() => flattenSubtree(parentId, map), [parentId, map]);
  if (!rows.length) return null;
  // Folding a single row behind a "+ 1 more" button would be pure friction —
  // only fold when at least two rows are hidden.
  const fold = !expanded && rows.length > CARD_SUBS_CAP + 1;
  const visible = fold ? rows.slice(0, CARD_SUBS_CAP) : rows;
  return (
    <ul className="ml-2 mt-1.5 space-y-0.5 border-l-2 border-slate-100 pl-3">
      {visible.map(({ doc: k, depth }) => (
        <li key={k.id} style={depth > 1 ? { paddingLeft: (depth - 1) * 16 } : undefined}>
          <Link
            href={`/doc/${k.id}`}
            className="flex items-center gap-1.5 rounded-sm px-1 py-0.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-compass-700"
          >
            <CornerDownRight className="h-3 w-3 shrink-0 text-slate-300" aria-hidden />
            <span className="min-w-0 truncate" title={k.title}>
              {k.title}
            </span>
            {k.status === "draft" && (
              <span className={chipClass("neutral", "sm", "shrink-0")}>
                Draft
              </span>
            )}
          </Link>
        </li>
      ))}
      {fold && (
        <li>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="flex items-center gap-1.5 rounded-sm px-1 py-0.5 text-sm font-medium text-compass-700 hover:bg-slate-50"
          >
            <CornerDownRight className="h-3 w-3 shrink-0 text-slate-300" aria-hidden />
            {rows.length - CARD_SUBS_CAP} more sub-pages…
          </button>
        </li>
      )}
      {expanded && rows.length > CARD_SUBS_CAP + 1 && (
        <li>
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="flex items-center gap-1.5 rounded-sm px-1 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-600"
          >
            show fewer
          </button>
        </li>
      )}
    </ul>
  );
}

function CardsView({
  docs,
  categories,
  nestedPages,
}: {
  docs: DocumentWithSpace[];
  categories: Category[];
  nestedPages: boolean;
}) {
  const map = useMemo(() => pageTree(docs).kids, [docs]);
  const handbookOnly = useContext(HandbookOnlyContext);
  // With nesting on, visible children live under their parent's card instead
  // of getting their own; a child whose parent isn't visible stays top-level.
  const topLevel = useMemo(() => {
    if (!nestedPages) return docs;
    const ids = new Set(docs.map((d) => d.id));
    return docs.filter((d) => d.parent_id === null || !ids.has(d.parent_id));
  }, [docs, nestedPages]);
  const sections = useMemo(() => sectionize(topLevel, categories), [topLevel, categories]);
  return (
    <div className="space-y-8">
      {sections.map((s, i) => (
        <section key={s.name ?? `general-${i}`}>
          {s.name && (
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{s.name}</h2>
          )}
          {/* CSS-column masonry: cards pack top-to-bottom, so one sub-heavy
              card can't open a row-height hole beside its neighbors. 18rem
              columns, so the count follows the page width, not the viewport. */}
          <div className="columns-2xs gap-4">
            {s.docs.map((d) => (
              <div key={d.id} className="mb-4 break-inside-avoid">
                <DocCard doc={d} inSpace handbookOnly={handbookOnly[d.id]} />
                {nestedPages && <CardSubs parentId={d.id} map={map} />}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// --- Board ---------------------------------------------------------------------

function BoardView({ docs }: { docs: DocumentWithSpace[] }) {
  const [groupBy, setGroupBy] = useListParam("by", oneOf(["status", "type"], "status"));
  const columns = useMemo(() => {
    if (groupBy === "status") {
      return [
        { key: "draft", label: "Drafts", docs: docs.filter((d) => d.status === "draft") },
        { key: "published", label: "Published", docs: docs.filter((d) => d.status === "published") },
        {
          key: "overdue",
          label: "Review overdue",
          docs: docs.filter((d) => reviewOverdue(d)),
        },
      ];
    }
    return (["sop", "technical", "policy", "knowledge"] as const).map((t) => ({
      key: t,
      label: TYPE_PLURAL[t],
      docs: docs.filter((d) => d.type === t),
    }));
  }, [docs, groupBy]);

  return (
    <div>
      <div className="mb-3 flex items-center gap-2 text-xs text-slate-500">
        Group by
        {(["status", "type"] as const).map((g) => (
          <button
            key={g}
            onClick={() => setGroupBy(g)}
            className={`rounded-full px-2.5 py-1 font-medium ${
              groupBy === g ? "bg-compass-100 text-compass-700" : "hover:bg-slate-100"
            }`}
          >
            {g === "status" ? "Status" : "Type"}
          </button>
        ))}
      </div>
      {/* auto-fit rather than a fixed xl:grid-cols-4: columns keep a usable
          minimum on a phone and take the extra room on a wide monitor. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">
        {columns.map((c) => (
          <div key={c.key} className="min-w-0 rounded-xl border border-slate-200 bg-surface p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{c.label}</span>
              <span className={chipClass("neutral")}>
                {c.docs.length}
              </span>
            </div>
            <div className="space-y-1">
              {c.docs.length === 0 && <p className="px-2 py-1 text-sm text-slate-500">None</p>}
              {c.docs.map((d) => (
                <DocRowLink key={d.id} d={d} stacked />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// --- Timeline ------------------------------------------------------------------

function TimelineView({ docs }: { docs: DocumentWithSpace[] }) {
  const buckets = useMemo(() => {
    const now = Date.now();
    const day = 86400_000;
    const groups: { label: string; test: (age: number) => boolean }[] = [
      { label: "Updated this week", test: (a) => a <= 7 * day },
      { label: "This month", test: (a) => a <= 31 * day },
      { label: "This quarter", test: (a) => a <= 92 * day },
      { label: "Older", test: () => true },
    ];
    const out = groups.map((g) => ({ label: g.label, docs: [] as DocumentWithSpace[] }));
    for (const d of [...docs].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))) {
      const age = now - new Date(d.updated_at).getTime();
      out[groups.findIndex((g) => g.test(age))].docs.push(d);
    }
    return out.filter((b) => b.docs.length);
  }, [docs]);

  const overdue = docs.filter((d) => reviewOverdue(d));

  return (
    <div className="space-y-6">
      {overdue.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-800/60 dark:bg-amber-950/30">
          <h2 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ink-warn">
            <AlarmClock className="h-3.5 w-3.5" /> Review overdue
          </h2>
          {overdue.map((d) => (
            <DocRowLink key={d.id} d={d} />
          ))}
        </section>
      )}
      {buckets.map((b) => (
        <section key={b.label}>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{b.label}</h2>
          <div className="rounded-xl border border-slate-200 bg-surface p-2">
            {b.docs.map((d) => (
              <DocRowLink key={d.id} d={d} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// --- By tag --------------------------------------------------------------------

function TagsView({ docs }: { docs: DocumentWithSpace[] }) {
  const groups = useMemo(() => {
    const byTag = new Map<string, DocumentWithSpace[]>();
    const untagged: DocumentWithSpace[] = [];
    for (const d of docs) {
      if (!d.tags.length) untagged.push(d);
      for (const t of d.tags) {
        if (!byTag.has(t)) byTag.set(t, []);
        byTag.get(t)!.push(d);
      }
    }
    const named = [...byTag.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    return { named, untagged };
  }, [docs]);

  return (
    <div className="space-y-6">
      {groups.named.map(([tag, list]) => (
        <section key={tag}>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">#{tag}</h2>
          <div className="rounded-xl border border-slate-200 bg-surface p-2">
            {list.map((d) => (
              <DocRowLink key={d.id} d={d} />
            ))}
          </div>
        </section>
      ))}
      {groups.untagged.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Untagged</h2>
          <div className="rounded-xl border border-slate-200 bg-surface p-2">
            {groups.untagged.map((d) => (
              <DocRowLink key={d.id} d={d} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
