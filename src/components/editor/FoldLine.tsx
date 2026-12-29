"use client";

// A part of a form most people leave alone, folded into one line that shows
// what it is set to now (1.29.4; STYLEGUIDE §Folded lines). Open it by itself
// where something in it is wrong or has to be filled in.

import { useId, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export function FoldLine({
  label,
  value,
  open,
  onToggle,
  className = "",
  children,
}: {
  label: string;
  /** What it is set to now, in a few words ("Not scheduled"). */
  value: string;
  open: boolean;
  onToggle: () => void;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className={className}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-1.5 rounded-md px-1 py-1.5 text-left text-xs transition hover:bg-slate-50 pointer-coarse:py-2.5"
      >
        <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden />
        <span className="shrink-0 font-medium text-slate-500">{label}</span>
        {!open && <span className="ml-auto min-w-0 truncate text-slate-700">{value}</span>}
      </button>
      {open && (
        <div id={id} className="pb-1 pt-1.5">
          {children}
        </div>
      )}
    </div>
  );
}
