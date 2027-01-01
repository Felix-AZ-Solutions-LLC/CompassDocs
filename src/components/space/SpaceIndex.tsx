"use client";

// Everything in a space on its front page (1.37.0): every title, under the
// document it belongs to, in two columns (one on a phone), by category where
// the space uses them. It needs titles and places only, so the whole of a
// large space is here and a hundred or so lines are drawn at a time.

import { useContext, useMemo, useState } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/Badges";
import { HandbookOnlyChip } from "@/components/handbooks/HandbookOnlyChip";
import { pageTree, type PageTree } from "@/lib/page-order";
import { PAGE, type IndexDoc } from "@/lib/space-list-shared";
import { useListParam, whole } from "@/lib/use-list-state";
import { HandbookOnlyContext } from "./doc-row";
import type { Category } from "./layouts";
import { MoreRows } from "./MoreRows";

/** A document with its own pages, or `head: null`, the documents that have none. */
export interface IndexGroup {
  head: IndexDoc | null;
  /** In the tree's order; `deep` is a page under one of them. */
  pages: { d: IndexDoc; deep: boolean }[];
}
export interface IndexSection {
  /** The category; null in a space that uses none. */
  name: string | null;
  groups: IndexGroup[];
}

/** Lines of one piece: its columns are balanced once, so drawing the next piece moves nothing. */
const PIECE = 60;
/** Pages of one document before "Show all". */
const FEW = 8;

export function indexOf(docs: IndexDoc[], categories: Category[], nested: boolean): IndexSection[] {
  const tree: PageTree<IndexDoc> = nested ? pageTree(docs) : { roots: docs, kids: new Map() };
  const under = (d: IndexDoc, deep: boolean): IndexGroup["pages"] => (tree.kids.get(d.id) ?? []).flatMap((k) => [{ d: k, deep }, ...under(k, true)]);
  const section = (name: string | null, roots: IndexDoc[]): IndexSection[] => {
    const own = roots.filter((d) => !tree.kids.has(d.id));
    const groups: IndexGroup[] = roots.filter((d) => tree.kids.has(d.id)).map((head) => ({ head, pages: under(head, false) }));
    for (let i = 0; i < own.length; i += PIECE) groups.push({ head: null, pages: own.slice(i, i + PIECE).map((d) => ({ d, deep: false })) });
    return groups.length ? [{ name, groups }] : [];
  };
  const known = new Set(categories.map((c) => c.id));
  const in_ = (d: IndexDoc) => (d.category_id !== null && known.has(d.category_id) ? d.category_id : null);
  if (!tree.roots.some((d) => in_(d) !== null)) return section(null, tree.roots);
  const of = (id: number | null) => tree.roots.filter((d) => in_(d) === id);
  return [...categories.flatMap((c) => section(c.name, of(c.id))), ...section("General", of(null))];
}

const linesOf = (g: IndexGroup) => (g.head ? 1 + Math.min(FEW, g.pages.length) : g.pages.length) + 1;

/** As much of a section as fits `budget` lines, in pieces. */
function pieces(groups: IndexGroup[], budget: number): { shown: IndexGroup[][]; lines: number; cut: boolean } {
  const shown: IndexGroup[][] = [];
  let lines = 0;
  let piece = 0;
  for (const g of groups) {
    if (lines >= budget) return { shown, lines, cut: true };
    if (shown.length === 0 || piece >= PIECE) {
      shown.push([]);
      piece = 0;
    }
    shown.at(-1)!.push(g);
    piece += linesOf(g);
    lines += linesOf(g);
  }
  return { shown, lines, cut: false };
}

export function SpaceIndex({ docs, categories, nested }: { docs: IndexDoc[]; categories: Category[]; nested: boolean }) {
  const sections = useMemo(() => indexOf(docs, categories, nested), [docs, categories, nested]);
  const [rows, setRows] = useListParam("rows", whole(PAGE));
  let left = rows;
  let more = false;
  const drawn = sections.flatMap((s) => {
    if (left <= 0) {
      more = true;
      return [];
    }
    const p = pieces(s.groups, left);
    left -= p.lines;
    more ||= p.cut;
    return [{ ...s, pieces: p.shown }];
  });
  return (
    <div className="space-y-7">
      {drawn.map((s) => (
        <div key={s.name ?? ""}>
          {s.name !== null && <h3 className="mb-3 border-b border-slate-200 pb-1.5 font-semibold text-slate-900">{s.name}</h3>}
          {s.pieces.map((groups, i) => (
            <div key={i} className="gap-x-10 @2xl:columns-2">
              {groups.map((g, n) => (
                <Group key={g.head?.id ?? `own${n}`} group={g} under={s.name !== null} alone={s.groups.every((x) => x.head === null)} first={s.groups.find((x) => x.head === null) === g} />
              ))}
            </div>
          ))}
        </div>
      ))}
      {/* By hand: what changed and who to ask come after it on a phone, and must be reached. */}
      {more && <MoreRows onMore={() => setRows((n) => n + PAGE)} auto={false} />}
    </div>
  );
}

function Group({ group, under, alone, first }: { group: IndexGroup; /** A category's heading is over it. */ under: boolean; /** Nothing here has pages: no need to call them "More". */ alone: boolean; first: boolean }) {
  const [all, setAll] = useState(false);
  const { head, pages } = group;
  const Name = under ? "h4" : "h3";
  const shown = head && !all ? pages.slice(0, FEW) : pages;
  return (
    <div className={`pb-5 ${head && !all ? "break-inside-avoid" : ""}`.trim()}>
      {head ? (
        <Name className="mb-1 font-semibold text-slate-900">
          <IndexLink d={head} className="hover:text-compass-700" />
        </Name>
      ) : (
        !alone && first && <Name className="mb-1 font-semibold text-slate-900">More</Name>
      )}
      <ul>
        {shown.map(({ d, deep }) => (
          <li key={d.id} className={`break-inside-avoid ${deep ? "pl-4" : ""}`.trim()}>
            <IndexLink d={d} className="text-compass-700 hover:underline" />
          </li>
        ))}
      </ul>
      {shown.length < pages.length && (
        <button type="button" onClick={() => setAll(true)} aria-label={`Show all ${pages.length} under ${head!.title}`} className="mt-0.5 py-1 text-sm font-medium text-slate-500 hover:text-slate-800 print:hidden">
          Show all {pages.length}
        </button>
      )}
    </div>
  );
}

function IndexLink({ d, className }: { d: IndexDoc; className: string }) {
  const handbooks = useContext(HandbookOnlyContext)[d.id];
  return (
    <Link href={`/doc/${d.id}`} className={`block break-words py-1 pointer-coarse:py-2 ${className}`}>
      {d.title}
      {d.status === "draft" && (
        <span className="ml-2 align-middle">
          <StatusBadge status="draft" />
        </span>
      )}
      {handbooks && (
        <span className="ml-2 align-middle">
          <HandbookOnlyChip handbooks={handbooks} inLink />
        </span>
      )}
    </Link>
  );
}
