"use client";

// A document's checklist (STYLEGUIDE §Reading measure, "Checklists"): the
// boxes readers tick, and the line above the first one that says how far they
// are. Ticks belong to the step's words (lib/checklist-steps) and are kept in
// this browser (lib/checklist-store), never written to the document.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { ListChecks, RotateCcw } from "lucide-react";
import { buttonClass } from "./Button";
import { toastUndo } from "./toast-undo";
import { readSteps } from "@/lib/checklist-steps";
import { carryOver, doneSteps, onChecklistChange, setDone, toggleStep } from "@/lib/checklist-store";

const NONE: readonly string[] = [];

function useDone(doc: string): readonly string[] {
  return useSyncExternalStore(
    onChecklistChange,
    useCallback(() => doneSteps(doc), [doc]),
    () => NONE
  );
}

/** One step's checkbox. */
export function ChecklistBox({ doc, step, name }: { doc: string; step: string; name: string }) {
  const done = useDone(doc);
  return (
    <input
      type="checkbox"
      checked={done.includes(step)}
      onChange={() => toggleStep(doc, step)}
      className="mr-1.5 h-4 w-4 cursor-pointer accent-compass-600 align-middle"
      aria-label={name || "Step"}
    />
  );
}

/** "3 of 8 done", with Start over once something is. `quiet` where a comparison or a slide shows the list. */
export function ChecklistProgress({ doc, steps: raw, quiet = false }: { doc: string; steps: string; quiet?: boolean }) {
  const steps = useMemo(() => readSteps(raw), [raw]);
  const done = useDone(doc);
  useEffect(() => carryOver(doc, steps), [doc, steps]);
  if (quiet || steps.length < 2) return null;
  const n = steps.filter((s) => done.includes(s.key)).length;
  return (
    <div className="my-3 flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500 print:hidden">
      <span className="inline-flex items-center gap-1.5">
        <ListChecks className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        <span>
          <span className="font-medium text-slate-700">{n === steps.length ? `All ${n} done` : `${n} of ${steps.length} done`}</span>, kept on this device
        </span>
      </span>
      {n > 0 && (
        <button
          type="button"
          className={buttonClass("ghost", "sm")}
          onClick={() => {
            const before = doneSteps(doc);
            setDone(doc, []);
            toastUndo("The checklist starts over.", () => setDone(doc, before), { refresh: false });
          }}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          Start over
        </button>
      )}
    </div>
  );
}
