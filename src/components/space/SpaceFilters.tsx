"use client";

// The chips over a space's documents (1.29.5, STYLEGUIDE §A space's page):
// one of All, Drafts, Mine and Review overdue, and one type. A chip shows
// what it would leave; one that would leave nothing isn't there. Pressing the
// chosen one again takes it off.

import { SHOW, TYPES, type Show, type TypeFilter } from "@/lib/space-filter";
import { censusCounts, countOf, type CensusRow } from "@/lib/space-list-shared";

const SHOW_LABEL: Record<Show, string> = { "": "All", drafts: "Drafts", mine: "Mine", overdue: "Review overdue" };
export const TYPE_PLURAL: Record<(typeof TYPES)[number], string> = { sop: "SOPs", technical: "Technical", policy: "Policies", knowledge: "Knowledge" };

function FilterChip({ on, count, onClick, children }: { on: boolean; count: number; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition pointer-coarse:h-9 ${
        on
          ? "border-compass-200 bg-compass-50 text-compass-ink-strong dark:border-compass-500/40"
          : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300 hover:text-slate-800"
      }`}
    >
      {children} <span className="tabular-nums">{count.toLocaleString("en-US")}</span>
    </button>
  );
}

export function SpaceFilters({
  census,
  show,
  type,
  onShow,
  onType,
}: {
  /** The whole space, counted. */
  census: CensusRow[];
  show: Show;
  type: TypeFilter;
  onShow: (v: Show) => void;
  onType: (v: TypeFilter) => void;
}) {
  const n = censusCounts(census, show, type);
  // Which types there are at all: one kind of document needs no choice of type.
  const kinds = TYPES.filter((t) => t === type || census.some((r) => r.type === t));
  const shows = SHOW.filter((s) => s !== "" && (s === show || n.show[s] > 0));
  if (shows.length === 0 && kinds.length < 2 && !type) return null;
  return (
    <div role="group" aria-label="Filter documents" className="mb-6 flex flex-wrap items-center gap-1.5 print:hidden">
      <FilterChip
        on={!show && !type}
        count={countOf(census)}
        onClick={() => {
          onShow("");
          onType("");
        }}
      >
        {SHOW_LABEL[""]}
      </FilterChip>
      {shows.map((s) => (
        <FilterChip key={s} on={show === s} count={n.show[s]} onClick={() => onShow(show === s ? "" : s)}>
          {SHOW_LABEL[s]}
        </FilterChip>
      ))}
      {kinds.length > 1 && (
        <>
          {shows.length > 0 && <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden />}
          {kinds
            .filter((t) => t === type || n.type[t] > 0)
            .map((t) => (
              <FilterChip key={t} on={type === t} count={n.type[t]} onClick={() => onType(type === t ? "" : t)}>
                {TYPE_PLURAL[t]}
              </FilterChip>
            ))}
        </>
      )}
    </div>
  );
}
