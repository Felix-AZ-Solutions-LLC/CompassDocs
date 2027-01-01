"use client";

// The workflow as a picture (1.42.0): the cards the builder used to be, to
// look at and to print. A column of step cards under their stage's name,
// steps that start at the same time side by side in a dashed box. Nothing
// here changes the workflow; a card opens its line in the outline.

import type { ReactNode } from "react";
import { CalendarClock, CircleCheck, ListChecks, Mail, Split, Stamp, Wrench } from "lucide-react";
import type { HdParallelStepDef, HdWorkflowStep } from "@/lib/helpdesk/types";
import { TeamIcon } from "../TeamIcon";
import { StepBadges } from "../workflow-multi/StepBadges";
import { useBuilder } from "./builder-context";
import { KIND_LABEL, stepSummary } from "./model";
import { nobodyGets, type LineStep } from "./outline";

const KIND_ICON: Record<string, ReactNode> = {
  approval: <Stamp className="h-4 w-4" aria-hidden />,
  task: <Wrench className="h-4 w-4" aria-hidden />,
  wait: <CalendarClock className="h-4 w-4" aria-hidden />,
  notify: <Mail className="h-4 w-4" aria-hidden />,
  finish: <CircleCheck className="h-4 w-4" aria-hidden />,
};

const TILE = "grid h-8 w-8 shrink-0 place-items-center rounded-full";
const TILE_ACCENT = `${TILE} bg-compass-50 text-compass-700`;
const TILE_TRIGGER = `${TILE} bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300`;
const TILE_FINISH = `${TILE} bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300`;

export function WorkflowPicture({ trigger, teamIcon, onOpen }: { /** "Someone sends the New starter form". */ trigger: string; teamIcon: (id: number) => string | null | undefined; onOpen: (key: string) => void }) {
  const b = useBuilder();
  const names = {
    team: (id: number) => b.teams.find((t) => t.id === id)?.name ?? "no team yet",
    user: (id: number) => {
      const p = b.people.find((x) => x.id === id);
      return p ? p.name || p.username : b.people.length && id ? "someone who is no longer an active account" : "a named person";
    },
  };
  const number = new Map(b.outline.lines.map((l, i) => [l.step.key, i + 1]));
  const card = (s: LineStep, compact = false) => (
    <Card
      compact={compact}
      onOpen={() => onOpen(s.key)}
      tile={s.kind === "task" ? <span className={TILE_ACCENT}><TeamIcon name={teamIcon(s.team_id)} /></span> : <span className={s.kind === "finish" ? TILE_FINISH : TILE_ACCENT}>{KIND_ICON[s.kind]}</span>}
      kind={`${number.get(s.key)} · ${s.kind === "task" ? names.team(s.team_id) : KIND_LABEL[s.kind]}`}
      title={s.title || KIND_LABEL[s.kind]}
      sub={`${stepSummary(s as HdWorkflowStep, names, b.form, { rtTeamId: b.requestTeamId })}${nobodyGets(s, b.teams) ? " · waits until someone takes it" : ""}`}
      badges={<StepBadges step={s as HdWorkflowStep} form={b.form} def={b.def} teams={b.teams} userName={names.user} rtTeamId={b.requestTeamId} className="mt-1.5" />}
    />
  );
  const group = (step: HdParallelStepDef) => (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-3 print:bg-transparent">
      <p className="mb-2 flex items-center gap-1.5 px-1 text-xs font-semibold text-slate-500">
        <Split className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {step.title ? `${step.title}: at the same time` : "At the same time"}
      </p>
      <StepBadges step={step} form={b.form} def={b.def} teams={b.teams} userName={names.user} className="-mt-1 mb-2 px-1" />
      <ul className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr))]">
        {step.steps.map((t) => (
          <li key={t.key}>{card(t as LineStep, true)}</li>
        ))}
      </ul>
    </div>
  );
  let stage = "";
  return (
    <ol className="mx-auto max-w-[40rem] px-4 py-6" aria-label="The workflow as a picture">
      <li className="break-inside-avoid">
        <Card
          tile={<span className={TILE_TRIGGER}><ListChecks className="h-4 w-4" aria-hidden /></span>}
          kind="Starts when"
          title={trigger}
          sub={b.form.length ? `Asks: ${b.form.map((f) => f.label.toLowerCase()).join(", ")}` : ""}
        />
      </li>
      {(b.def.steps as (HdWorkflowStep & { stage?: string })[]).map((s) => {
        const g = s.stage && s.stage !== stage ? b.def.stages?.find((x) => x.key === s.stage) : undefined;
        stage = s.stage ?? stage;
        return (
          <li key={s.key} className="break-inside-avoid">
            <Joint />
            {g && (
              <>
                <h3 className="rounded-lg bg-slate-100 px-3 py-1.5 text-center text-sm font-semibold text-slate-800 print:bg-transparent">{g.title}</h3>
                <Joint />
              </>
            )}
            {s.kind === "parallel" ? group(s) : card(s as LineStep)}
          </li>
        );
      })}
    </ol>
  );
}

const Joint = () => <span className="mx-auto block h-5 w-0.5 bg-slate-200 print:bg-slate-400" aria-hidden />;

function Card({ tile, kind, title, sub, badges, compact = false, onOpen }: { tile: ReactNode; kind: string; title: string; sub: string; badges?: ReactNode; compact?: boolean; onOpen?: () => void }) {
  const head = "mt-0.5 block text-left text-sm font-semibold text-slate-900";
  return (
    <div className={`relative flex gap-3 rounded-xl border border-slate-200 bg-surface shadow-xs transition print:shadow-none ${onOpen ? "hover:border-slate-300" : ""} ${compact ? "h-full flex-col p-3" : "items-start p-4"}`}>
      {tile}
      <div className="min-w-0 flex-1">
        <p className="text-2xs font-semibold uppercase tracking-wider text-slate-500">{kind}</p>
        {onOpen ? (
          // The whole card opens its line; the button's box is stretched over it.
          <button type="button" onClick={onOpen} className={`${head} after:absolute after:inset-0 after:rounded-xl`}>
            {title}
          </button>
        ) : (
          <p className={head}>{title}</p>
        )}
        {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
        {badges}
      </div>
    </div>
  );
}
