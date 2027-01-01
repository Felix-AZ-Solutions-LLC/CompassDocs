"use client";

// The Steps tab of a request (1.41.0, STYLEGUIDE §Helpdesk: the desk, "The
// Steps tab"): what is next and how far it is, then the steps, one line
// each, in stages that fold. The circle finishes a step (its hand-off fields
// are asked for right there), the name opens it: its instructions, its
// checklist, who does it and when, and what can be changed for this request
// only. Steps still to come are listed too, and can be given to someone
// ahead. Used on the request's ticket, on a step's own ticket ("You are
// here") and on the read-only request a step's team opens.
//
// GET /api/helpdesk/tickets/[number]/steps (lib/helpdesk/steps-view); the
// changes are /api/helpdesk/steps/[id]/… and /api/helpdesk/runs/[id]/….

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, CircleCheck, Plus } from "lucide-react";
import { Button } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { formDialog, promptDialog } from "@/components/Dialog";
import { EmptyState } from "@/components/form";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { toastUndo, type UndoAnswer } from "@/components/toast-undo";
import type { HdStepLine, HdStepsView } from "@/lib/helpdesk/run-steps-shared";
import { sendJson } from "../api";
import { useDeskCounts } from "../counts";
import { CantDoDialog } from "../workflow-multi/TaskOutcome";
import { StepRow, type StepActions } from "./StepRow";
import type { StepsState } from "./useSteps";

export function StepsPane({ number, steps, onChanged, banner }: { number: number; steps: StepsState; onChanged?: () => void; banner?: React.ReactNode }) {
  const { view, error, reload } = steps;
  const { counts } = useDeskCounts();
  const teams = (counts?.teams ?? []).map((t) => ({ id: t.team_id, name: t.name }));
  const [open, setOpen] = useState<string | null>(null);
  const [finishing, setFinishing] = useState<string | null>(null);
  const [cant, setCant] = useState<HdStepLine | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Which stages are folded: decided as the list first shows (finished ones; on a phone also the ones after the current), then the reader's.
  const [folds, setFolds] = useState<Set<string> | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const first = view !== null && folds === null;
  useEffect(() => {
    if (!first || !view) return;
    const narrow = (box.current?.clientWidth ?? 1000) < 640;
    const now = view.stages.findIndex((g) => g.done < g.of);
    const here = view.steps.find((s) => s.key === view.here)?.stage;
    setFolds(new Set(view.stages.filter((g, i) => g.key !== here && (g.done === g.of || (narrow && now >= 0 && i > now))).map((g) => g.key)));
    if (view.here) setOpen(view.here);
  }, [first, view]);

  async function run(key: string, ask: () => Promise<unknown>, ok: string, undo?: () => Promise<UndoAnswer>): Promise<boolean> {
    setBusy(key);
    try {
      await ask();
      if (ok && undo) toastUndo(ok, undo, { refresh: false });
      else if (ok) toast("ok", ok);
      await reload();
      onChanged?.();
      return true;
    } catch (e) {
      toast("error", (e as Error).message);
      await reload();
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (!view) {
    return (
      <div ref={box} className="min-w-0">
        {error ? <EmptyState icon={<CircleCheck />} title="Couldn't show the steps" body={error} action={{ onClick: () => void reload(), label: "Try again" }} /> : <LoadingRow className="py-16" />}
      </div>
    );
  }

  const runUrl = (what: string) => `/api/helpdesk/runs/${view.run_id}/${what}`;
  const openAgain = (s: HdStepLine, note?: string) =>
    run(s.key, () => (s.kind === "task" && s.id ? sendJson(`/api/helpdesk/steps/${s.id}/reopen`, "POST", { note }, "Couldn't open the step again.") : sendJson(runUrl("send-back"), "POST", { step_key: s.key, note }, "Couldn't send it back.")), `"${s.title}" is open again.`);

  const act: StepActions = {
    async tick(s) {
      // What it hands over is asked for on the line; so is a required checklist item still open.
      if (s.outputs.length || s.checklists.some((c) => c.required_open > 0)) {
        setOpen(s.key);
        setFinishing(s.key);
        return;
      }
      await run(s.key, () => sendJson(`/api/helpdesk/steps/${s.id}/complete`, "POST", { outcome: "done" }, "Couldn't finish the step."), `Done: ${s.title}.`, () => openAgain(s));
    },
    finished(s) {
      setOpen(null);
      setFinishing(null);
      toastUndo(`Done: ${s.title}.`, () => openAgain(s), { refresh: false });
      void reload();
      onChanged?.();
    },
    finish: (s) => setFinishing(s?.key ?? null),
    cantDo: setCant,
    async change(s, patch, ok) {
      await run(
        s.key,
        () => (s.id && s.state !== "pending" ? sendJson(`/api/helpdesk/steps/${s.id}`, "PATCH", patch, "Couldn't change the step.") : sendJson(runUrl("plan"), "PATCH", { step_key: s.key, ...patch }, "Couldn't change the step.")),
        ok
      );
    },
    async item(s, itemId, done) {
      await run(s.key, () => sendJson(`/api/helpdesk/steps/${s.id}/checklist/${itemId}`, "PATCH", { done }, "Couldn't tick that."), "");
    },
    async skip(s) {
      const note = await promptDialog({
        title: `Skip "${s.title}"?`,
        body: s.state === "active" ? "The request carries on without it, and whoever has it is told. Only this request changes." : "The request carries on without it when its turn comes. Only this request changes.",
        label: "Why (optional)",
        required: false,
        confirmLabel: "Skip step",
      });
      if (note === null) return;
      const back = s.state === "pending" ? () => act.unskip(s) : undefined;
      await run(s.key, () => sendJson(runUrl("skip"), "POST", { step_key: s.key, note: note.trim() || undefined }, "Couldn't skip the step."), `Skipped: ${s.title}.`, back);
    },
    async unskip(s) {
      await run(s.key, () => sendJson(runUrl("skip"), "POST", { step_key: s.key, undo: true }, "Couldn't bring the step back."), `"${s.title}" is back.`);
    },
    async sendBack(s) {
      const note = await promptDialog({
        title: s.kind === "approval" ? `Ask again for "${s.title}"?` : `Do "${s.title}" again?`,
        body: `${s.kind === "approval" ? "The approver is asked once more." : "It opens again for whoever did it."} Steps after it that are done stay done, and steps under way stay open.`,
        label: "What needs doing (optional)",
        required: false,
        confirmLabel: s.kind === "approval" ? "Ask again" : "Open it again",
      });
      if (note !== null) await openAgain(s, note.trim() || undefined);
    },
    async addAfter(s) {
      const v = await formDialog({
        title: `Add a step after "${s.title}"`,
        body: "Only this request gets it. The workflow stays as it is.",
        fields: [
          { key: "title", label: "What has to be done", validate: (x) => (x.length > 200 ? "Keep it under 200 characters." : undefined) },
          { key: "team", label: "Team", options: teams.map((t) => ({ value: String(t.id), label: t.name })), initial: s.team_id ? String(s.team_id) : undefined },
          { key: "due", label: "Due (optional)", type: "date", required: false },
          { key: "description", label: "Note for whoever does it (optional)", type: "textarea", required: false },
        ],
        confirmLabel: "Add step",
      });
      if (!v) return;
      await run(s.key, () => sendJson(runUrl("steps"), "POST", { after: s.key, title: v.title, team_id: Number(v.team), due: v.due || undefined, description: v.description || undefined }, "Couldn't add the step."), `Added: ${v.title.trim()}.`);
    },
  };

  const last = [...view.steps].reverse().find((s) => s.kind !== "finish");
  const sections = view.stages.length ? view.stages.map((g) => ({ ...g, steps: view.steps.filter((s) => s.stage === g.key) })) : [{ key: "", title: "", done: view.done, of: view.of, steps: view.steps }];
  const row = (s: HdStepLine, i: number, all: HdStepLine[]) => (
    <StepRow
      key={s.key}
      s={s}
      v={view}
      number={number}
      teams={teams}
      groupStart={s.group !== null && all[i - 1]?.group !== s.group}
      open={open === s.key}
      finishing={finishing === s.key}
      busy={busy === s.key}
      onOpen={() => {
        setOpen(open === s.key ? null : s.key);
        setFinishing(null);
      }}
      act={act}
    />
  );

  return (
    <div ref={box} className="@container flex min-w-0 flex-col gap-3">
      {banner}
      <section aria-label={`Steps of ${view.workflow_title}`} data-testid="steps" className={`${CARD_CLASS} overflow-clip`}>
        <Summary v={view} />
        {sections.map((g) => {
          const shut = g.key !== "" && (folds?.has(g.key) ?? false);
          return (
            <div key={g.key}>
              {g.key !== "" && (
                <h3>
                  <button
                    type="button"
                    aria-expanded={!shut}
                    onClick={() =>
                      setFolds((f) => {
                        const next = new Set(f);
                        if (!next.delete(g.key)) next.add(g.key);
                        return next;
                      })
                    }
                    className="flex w-full items-center gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-left text-sm font-semibold text-slate-900 hover:bg-slate-100"
                  >
                    {shut ? <ChevronRight className="h-4 w-4 text-slate-500" aria-hidden /> : <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden />}
                    <span className="min-w-0 flex-1 truncate">{g.title}</span>
                    <span className="text-xs font-medium tabular-nums text-slate-500">
                      {g.done} of {g.of}
                    </span>
                  </button>
                </h3>
              )}
              {!shut && <ol aria-label={g.title || "Steps"}>{g.steps.map(row)}</ol>}
            </div>
          );
        })}
      </section>
      {view.can_change && last && (
        <div className="print:hidden">
          <Button variant="secondary" size="sm" icon={<Plus />} onClick={() => void act.addAfter(last)}>
            Add a step
          </Button>
        </div>
      )}
      {cant && (
        <CantDoDialog
          open
          url={`/api/helpdesk/steps/${cant.id}/complete`}
          onClose={() => setCant(null)}
          number={number}
          title={cant.title}
          mode={cant.on_cant_do}
          coordinator={null}
          onDone={() => {
            setCant(null);
            void reload();
            onChanged?.();
          }}
        />
      )}
    </div>
  );
}

const ENDED: Partial<Record<HdStepsView["state"], string>> = { done: "All steps are done", cancelled: "The workflow was stopped", declined: "Declined" };

/** What is next, and how far the request is. */
function Summary({ v }: { v: HdStepsView }) {
  const pct = v.of ? Math.round((v.done / v.of) * 100) : 0;
  return (
    <div className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 truncate text-sm font-semibold text-slate-900">{ENDED[v.state] ?? (v.next ? `Next: ${v.next}` : "Steps")}</h2>
        <span className="shrink-0 text-sm tabular-nums text-slate-500" data-testid="steps-count">
          {v.done} of {v.of}
        </span>
      </div>
      <div role="progressbar" aria-label="Steps done" aria-valuemin={0} aria-valuemax={v.of} aria-valuenow={v.done} className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-compass-600 transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
