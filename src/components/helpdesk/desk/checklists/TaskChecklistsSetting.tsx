"use client";

// The workflow builder's Task step: "Checklists" (1.19.2, agent W3). The
// templates the task's ticket gets when the task starts (checklist_ids on
// the step, HdTaskStepDefB), chosen with the shared ChecklistPicker.
// Required items on them must be ticked before the task can be marked done.

import { ListChecks } from "lucide-react";
import { SUB_HEADING_TEXT } from "@/components/Heading";
import type { HdTaskStepDefB } from "@/lib/helpdesk/types";
import { ChecklistPicker } from "./ChecklistPicker";

export function TaskChecklistsSetting({ step, onChange }: { step: HdTaskStepDefB; onChange: (ids: number[] | undefined) => void }) {
  return (
    <section className="border-t border-slate-100 pt-4" aria-labelledby={`task-checklists-${step.key}`}>
      <h3 id={`task-checklists-${step.key}`} className={`${SUB_HEADING_TEXT} mb-1 flex items-center gap-1.5`}>
        <ListChecks className="h-3.5 w-3.5 text-slate-400" aria-hidden />
        Checklists
      </h3>
      <p className="text-xs text-slate-500">Added when the step starts. Its required items must be ticked before the step is done.</p>
      <ChecklistPicker ids={step.checklist_ids ?? []} onChange={(ids) => onChange(ids.length ? ids : undefined)} from="the step" />
    </section>
  );
}
