"use client";

// The layouts of a space's list (STYLEGUIDE §A space's page): cards, a board,
// a timeline and by tag. Each draws the documents it is given: the whole of a
// small space, or as much of a large one as has been loaded, in order
// (space/SpaceList). The table and the tree have files of their own.

import { useContext, useMemo, type ReactNode } from "react";
import Link from "next/link";
import { AlarmClock, CornerDownRight } from "lucide-react";
import { chipClass } from "@/components/Chip";
import { DocCard } from "@/components/DocCard";
import { pageTree } from "@/lib/page-order";
import { ids, useListParam } from "@/lib/use-list-state";
import type { Group, SpaceDoc } from "@/lib/space-list-shared";
import { DocRowLink, HandbookOnlyContext } from "./doc-row";
import { TYPE_PLURAL } from "./SpaceFilters";

export interface Category {
  id: number;
  name: string;
}

// --- Shared helpers ------------------------------------------------------------

/** Category sections: named categories in admin order, then General last —
 *  labeled only when named sections exist (mirrors the original layout). */
function sectionize(docs: SpaceDoc[], categories: Category[]) {
  const known = new Set(categories.map((c) => c.id));
  const byCat = new Map<number | null, SpaceDoc[]>();
  for (const d of docs) {
    // A category this user can't see (or a deleted one) folds into General.
    const k = d.category_id !== null && known.has(d.category_id) ? d.category_id : null;
    if (!byCat.has(k)) byCat.set(k, []);
    byCat.get(k)!.push(d);
  }
  const sections: { name: string | null; docs: SpaceDoc[] }[] = [];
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
  map: Map<number, SpaceDoc[]>,
  depth = 1,
  out: { doc: SpaceDoc; depth: number }[] = []
): { doc: SpaceDoc; depth: number }[] {
  if (depth > 3) return out;
  for (const k of map.get(parentId) ?? []) {
    out.push({ doc: k, depth });
    flattenSubtree(k.id, map, depth + 1, out);
  }
  return out;
}

/** How many sub-page rows a card shows before folding into "+ N more". */
const CARD_SUBS_CAP = 4;

function CardSubs({ parentId, map }: { parentId: number; map: Map<number, SpaceDoc[]> }) {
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

export function CardsView({
  docs,
  categories,
  nestedPages,
}: {
  docs: SpaceDoc[];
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

export type BoardBy = "status" | "type";
export const BOARD_COLUMNS: Record<BoardBy, { key: Group; label: string }[]> = {
  status: [
    { key: "draft", label: "Drafts" },
    { key: "published", label: "Published" },
    { key: "overdue", label: "Review overdue" },
  ],
  type: (["sop", "technical", "policy", "knowledge"] as const).map((t) => ({ key: t, label: TYPE_PLURAL[t] })),
};

export function BoardView({ by, onBy, children }: { by: BoardBy; onBy: (by: BoardBy) => void; children: ReactNode }) {
  return (
    <div>
      <div className="mb-3 flex items-center gap-2 text-xs text-slate-500">
        Group by
        {(["status", "type"] as const).map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={by === g}
            onClick={() => onBy(g)}
            className={`rounded-full px-2.5 py-1 font-medium ${by === g ? "bg-compass-100 text-compass-700" : "hover:bg-slate-100"}`}
          >
            {g === "status" ? "Status" : "Type"}
          </button>
        ))}
      </div>
      {/* auto-fit rather than a fixed xl:grid-cols-4: columns keep a usable
          minimum on a phone and take the extra room on a wide monitor. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">{children}</div>
    </div>
  );
}

export function BoardColumn({ label, count, docs, children }: { label: string; /** In the whole space, not only on screen. */ count: number; docs: SpaceDoc[]; children?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-surface p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</span>
        <span className={chipClass("neutral")}>{count.toLocaleString("en-US")}</span>
      </div>
      <div className="space-y-1">
        {count === 0 && <p className="px-2 py-1 text-sm text-slate-500">None</p>}
        {docs.map((d) => (
          <DocRowLink key={d.id} d={d} stacked />
        ))}
      </div>
      {children}
    </div>
  );
}

// --- Timeline ------------------------------------------------------------------

/** `docs` newest first. */
export function TimelineView({ docs, overdue, moreOverdue }: { docs: SpaceDoc[]; overdue: SpaceDoc[]; moreOverdue?: ReactNode }) {
  const buckets = useMemo(() => {
    const now = Date.now();
    const day = 86400_000;
    const groups: { label: string; test: (age: number) => boolean }[] = [
      { label: "Updated this week", test: (a) => a <= 7 * day },
      { label: "This month", test: (a) => a <= 31 * day },
      { label: "This quarter", test: (a) => a <= 92 * day },
      { label: "Older", test: () => true },
    ];
    const out = groups.map((g) => ({ label: g.label, docs: [] as SpaceDoc[] }));
    for (const d of docs) {
      const age = now - new Date(d.updated_at).getTime();
      out[groups.findIndex((g) => g.test(age))].docs.push(d);
    }
    return out.filter((b) => b.docs.length);
  }, [docs]);

  return (
    <div className="space-y-6">
      {overdue.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-800/60 dark:bg-amber-950/30">
          <h2 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ink-warn">
            <AlarmClock className="h-3.5 w-3.5" aria-hidden /> Review overdue
          </h2>
          {overdue.map((d) => (
            <DocRowLink key={d.id} d={d} />
          ))}
          {moreOverdue}
        </section>
      )}
      {buckets.map((b) => (
        <RowsSection key={b.label} title={b.label} docs={b.docs} />
      ))}
    </div>
  );
}

function RowsSection({ title, docs }: { title: string; docs: SpaceDoc[] }) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h2>
      <div className="rounded-xl border border-slate-200 bg-surface p-2">
        {docs.map((d) => (
          <DocRowLink key={d.id} d={d} />
        ))}
      </div>
    </section>
  );
}

// --- By tag --------------------------------------------------------------------

export interface TagGroup {
  /** null: the ones without a tag. */
  tag: string | null;
  docs: SpaceDoc[];
}

/** The whole of a small space by tag, as the database orders a large one (lib/space-list). */
export function byTag(docs: SpaceDoc[]): TagGroup[] {
  const groups = new Map<string | null, SpaceDoc[]>();
  for (const d of docs) for (const t of d.tags.length ? new Set(d.tags) : [null]) groups.set(t, [...(groups.get(t) ?? []), d]);
  return [...groups].map(([tag, docs]) => ({ tag, docs })).sort((a, b) => Number(a.tag === null) - Number(b.tag === null) || (a.tag ?? "").localeCompare(b.tag ?? ""));
}

/** A page of documents, each under the tag beside it, as groups. */
export function grouped(docs: SpaceDoc[], under: (string | null)[]): TagGroup[] {
  const out: TagGroup[] = [];
  docs.forEach((d, i) => {
    const tag = under[i] ?? null;
    if (out.at(-1)?.tag !== tag) out.push({ tag, docs: [] });
    out.at(-1)!.docs.push(d);
  });
  return out;
}

export function TagsView({ groups }: { groups: TagGroup[] }) {
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <RowsSection key={g.tag === null ? "" : `#${g.tag}`} title={g.tag === null ? "Untagged" : `#${g.tag}`} docs={g.docs} />
      ))}
    </div>
  );
}
