"use client";

import { SectionEmpty } from "@/components/form";

/** A filter that leaves nothing, and the way out of it. */
export function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-surface">
      <SectionEmpty className="px-4 py-6" action={{ label: "Show all documents", onClick: onClear }}>
        No documents match this filter.
      </SectionEmpty>
    </div>
  );
}
