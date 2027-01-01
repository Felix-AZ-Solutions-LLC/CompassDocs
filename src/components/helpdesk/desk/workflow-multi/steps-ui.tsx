"use client";

// What a workflow's steps hand over, in the desk: one step's fields
// (OutputList, also on the Steps tab) and a request's hand-offs in a list.

import { RelativeTime } from "@/components/RelativeTime";
import { SectionEmpty } from "@/components/form";
import type { HdHandoff, HdWorkflowProgressB } from "./contract";

export function OutputList({ outputs, className = "" }: { outputs: { key: string; label: string; value: string }[]; className?: string }) {
  return (
    <dl className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-md bg-slate-50 px-2.5 py-2 text-sm ${className}`}>
      {outputs.map((o) => (
        <div key={o.key} className="contents">
          <dt className="text-xs leading-5 text-slate-500">{o.label}</dt>
          <dd className="break-words font-medium text-slate-800">{o.value || "None"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A hand-off with who handed it on, when the progress knows. */
export type HandoffRow = HdHandoff & { by_name?: string | null };

/** Hand-offs from a progress (each finished task with fields or a note). */
export function handoffsOf(workflow: HdWorkflowProgressB | null | undefined): HandoffRow[] {
  if (!workflow) return [];
  return workflow.steps
    .flatMap((s) => (s.children?.length ? s.children : [s]))
    .filter((s) => s.outputs?.length || s.handoff_note)
    .map((s) => ({ step_key: s.key, title: s.title, team_name: s.team_name ?? null, outputs: s.outputs ?? [], note: s.handoff_note ?? "", at: s.acted_at ?? s.finished_at, by_name: s.actor ?? s.assignee_name ?? null }));
}

export function HandoffList({ handoffs, empty }: { handoffs: HandoffRow[]; empty?: string }) {
  if (!handoffs.length) return <SectionEmpty className="mt-2">{empty ?? "What each team hands on appears here as they finish their tasks."}</SectionEmpty>;
  return (
    <ul className="mt-2 space-y-3">
      {handoffs.map((h) => (
        <li key={h.step_key}>
          <p className="text-sm font-medium text-slate-800">{h.title}</p>
          <p className="text-xs text-slate-500">
            {[h.team_name, h.by_name].filter(Boolean).join(" · ")}
            {h.at && (
              <>
                {h.team_name || h.by_name ? " · " : ""}
                <RelativeTime value={h.at} />
              </>
            )}
          </p>
          {h.outputs.length > 0 && <OutputList outputs={h.outputs} className="mt-1.5" />}
          {h.note && <p className="mt-1.5 whitespace-pre-line text-sm text-slate-700">&ldquo;{h.note}&rdquo;</p>}
        </li>
      ))}
    </ul>
  );
}
