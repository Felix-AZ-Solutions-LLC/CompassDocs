"use client";

// One document's row in a space's layouts (board, timeline, tree, tags), and
// what the layouts share about a document.

import { createContext, useContext } from "react";
import Link from "next/link";
import { CornerDownRight } from "lucide-react";
import { StatusBadge, TypeBadge } from "@/components/Badges";
import { HandbookOnlyChip } from "@/components/handbooks/HandbookOnlyChip";
import { RelativeTime } from "@/components/RelativeTime";
import type { IndexDoc } from "@/lib/space-list-shared";

// Handbooks 1.18.0 (H6): document id → the published handbooks its readers
// find it in, for the handbook-only documents this viewer still sees here
// (they look after the space). Every view marks those rows.
export const HandbookOnlyContext = createContext<Record<number, string[]>>({});

/** One document row. `stacked` puts the title on its own line above the
 *  badges/timestamp — in a narrow board column the single-line form squeezes
 *  the title down to a few pixels, because the badges can't shrink. */
export function DocRowLink({
  d,
  indent = 0,
  stacked = false,
}: {
  d: Pick<IndexDoc, "id" | "title" | "type" | "status" | "updated_at">;
  indent?: number;
  stacked?: boolean;
}) {
  const handbooks = useContext(HandbookOnlyContext)[d.id];
  const meta = (
    <>
      {handbooks && <HandbookOnlyChip handbooks={handbooks} inLink />}
      {/* On one line on a phone the title needs the room: "Bac…" says nothing. */}
      <span className={stacked ? "contents" : "hidden sm:contents"}>
        <TypeBadge type={d.type} />
      </span>
      {d.status === "draft" && <StatusBadge status="draft" />}
      <RelativeTime value={d.updated_at} className={`ml-auto shrink-0 text-xs text-slate-500 ${stacked ? "" : "hidden sm:inline"}`} />
    </>
  );
  return (
    <Link
      href={`/doc/${d.id}`}
      className={`min-w-0 rounded-md px-2 py-1.5 hover:bg-slate-50 ${
        stacked ? "block" : "flex items-center gap-2"
      }`}
      style={indent ? { paddingLeft: `${0.5 + indent * 1.25}rem` } : undefined}
    >
      {stacked ? (
        <>
          <span className="block truncate font-medium text-slate-700" title={d.title}>
            {d.title}
          </span>
          <span className="mt-1 flex items-center gap-2">{meta}</span>
        </>
      ) : (
        <>
          {indent > 0 && (
            <CornerDownRight className="h-3 w-3 shrink-0 text-slate-300" aria-hidden />
          )}
          <span className="min-w-0 truncate font-medium text-slate-700" title={d.title}>
            {d.title}
          </span>
          {meta}
        </>
      )}
    </Link>
  );
}
