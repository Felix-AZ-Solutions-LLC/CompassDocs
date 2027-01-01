"use client";

// The ticket pane before a ticket is open: what to do, and the desk's
// keys while single-key shortcuts are on. Carries the page's h1 (sr-only:
// the queue's own titles are the visible headings).

import { MousePointerClick } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Kbd } from "@/components/palette/Kbd";
import { useSingleKeyOn } from "../hotkeys";
import { useDeskStart } from "../workflow-start/DeskStart";

const KEYS: [string | string[], string][] = [
  ["j", "Next ticket"],
  ["k", "Previous ticket"],
  ["Enter", "Open it"],
  ["r", "Reply"],
  ["n", "Internal note"],
  // 1.30.0: called, visited or wrote from somewhere else (./LogContact).
  ["l", "Log contact"],
  ["e", "Solve"],
  ["a", "Assign to me"],
  // 1.29.8: with a ticket open, whatever has the focus.
  ["[", "Previous ticket in the list"],
  ["]", "Next ticket in the list"],
  // 1.20.18: the reply in a window of its own (desktop widths).
  [["Shift", "O"], "Pop out the reply"],
  ["/", "Search"],
];
/** 1.41.0: for those who may (../workflow-start/DeskStart). */
const START: (typeof KEYS)[number] = ["w", "Start a workflow"];

export function NoTicketPane() {
  const keys = useSingleKeyOn();
  const canStart = useDeskStart().allowed;
  return (
    <div className="flex min-w-0 flex-1 items-center justify-center overflow-y-auto p-8">
      <PageHeader className="sr-only" title="Tickets" />
      <div className="max-w-sm text-center">
        <MousePointerClick className="mx-auto h-8 w-8 text-slate-400" aria-hidden />
        <p className="mt-3 text-base font-semibold text-slate-800">Pick a ticket from the list</p>
        <p className="mt-1 text-sm text-slate-500">It opens here, with the list still beside it.</p>
        {keys && (
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-2 text-left text-sm">
            {[...KEYS, ...(canStart ? [START] : [])].map(([k, label]) => (
              <div key={String(k)} className="flex items-center gap-2">
                <dt>
                  <Kbd keys={Array.isArray(k) ? k : [k]} />
                </dt>
                <dd className="text-slate-600">{label}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}
