"use client";

// A step's other settings, opened under its line (1.42.0, STYLEGUIDE §The
// workflow outline). The line itself holds the name, who does it and when;
// here is the rest: where it is done, what to do, how its time is counted,
// what it starts together with, and the rules (Only if, Route to team, If
// the team can't do it, Hand-off fields, Checklists). Every change goes
// straight into the working draft.

import { Split } from "lucide-react";
import { SUB_HEADING_TEXT } from "@/components/Heading";
import { Button } from "@/components/Button";
import { Field, Select, TextInput, Textarea, Toggle } from "@/components/form";
import { RadioCards } from "@/components/PolicyFields";
import type { HdCountDef, HdWorkflowStep } from "@/lib/helpdesk/types";
import { countMode } from "@/lib/helpdesk/business-waits-shared";
import { MACRO_PLACEHOLDERS } from "../ticket/MacroPicker";
import { conditionFields, routeFields } from "../workflow-multi/conditions";
import type { HdStepCondition, HdTaskStepDefB } from "../workflow-multi/contract";
import { StepTeam } from "../workflow-multi/WhoDoesIt";
import { OnlyIfEditor } from "../workflow-multi/OnlyIfEditor";
import { CantDoSetting, OutputsEditor, RouteEditor } from "../workflow-multi/TaskExtras";
import { TaskChecklistsSetting } from "../checklists/TaskChecklistsSetting";
import { useBuilder } from "./builder-context";
import { CountSetting } from "./CountSetting";
import { KIND_LABEL, dateFields, recountHours } from "./model";
import { changeGroup, convertLine, leaveGroup, startsWith, type LineKind, type LineStep } from "./outline";

/** A step with its count fields replaced (1.19.1): calendar drops them, so the stored step stays as before. */
function withCount<T extends HdWorkflowStep>(step: T, count: HdCountDef): T {
  const { count: _c, count_team_id: _t, ...rest } = step as T & HdCountDef;
  return { ...rest, ...count } as T;
}
const modeOf = (count: HdCountDef) => (count.count === "business" ? "business" : "calendar");

/** An emptied setting leaves the step, so the stored one stays as small as it was. */
function patched(s: LineStep, extra: Partial<HdTaskStepDefB> & { when?: HdStepCondition }): LineStep {
  const next = { ...s, ...extra } as Record<string, unknown>;
  for (const k of Object.keys(extra)) if (next[k] === undefined) delete next[k];
  return next as unknown as LineStep;
}

const KINDS: LineKind[] = ["task", "approval", "wait", "notify", "finish"];
const KIND_SAYS: Record<LineKind, string> = {
  task: "Somebody does it",
  approval: "Somebody decides",
  wait: "Nothing happens until it is over",
  notify: "An email and a bell",
  finish: "Solves the request",
};

export function StepSettings({ step, name }: { step: LineStep; name: string }) {
  const b = useBuilder();
  const { form, teams, people, def } = b;
  const task = step.kind === "task" ? step : null;
  const set = (next: LineStep, tag?: string) => b.edit([step.key], () => next, tag && `${step.key}:${tag}`);
  const patch = (extra: Parameters<typeof patched>[1]) => set(patched(step, extra));
  const coordinator = teams.find((t) => t.id === b.requestTeamId)?.name ?? null;
  return (
    <fieldset disabled={b.readOnly} className="min-w-0">
      <legend className="sr-only">Settings of {name}</legend>
      <div className="grid gap-x-8 gap-y-4 @3xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Field label="Kind of step" help={KIND_SAYS[step.kind]}>
            <Select value={step.kind} onChange={(e) => b.run(convertLine(def, step.key, e.target.value as LineKind))}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </Field>
          {task && <WhereSetting step={task} onChange={(where) => patch({ where })} />}
          {task && <StepTeam step={task} teams={teams} people={people} onChange={(team_id) => set({ ...task, team_id })} />}
          {step.kind === "approval" && (
            <>
              <Field label="If they decline">
                <Select value={step.on_decline} onChange={(e) => set({ ...step, on_decline: e.target.value as "close" | "continue" })}>
                  <option value="close">Close the request and tell the requester why</option>
                  <option value="continue">Carry on with the next step anyway</option>
                </Select>
              </Field>
              <p className="text-xs text-slate-500">
                Approvers see it in Needs your attention on their CompassDocs dashboard, by email and in the bell, and approve in one click.
              </p>
            </>
          )}
          {step.kind === "notify" && (
            <>
              <Field label="Message" help={`Markdown. Placeholders: ${MACRO_PLACEHOLDERS.join(", ")}, and {{answers.<field>}} for a form answer.`}>
                <Textarea value={step.message} maxLength={4000} className="h-32" onChange={(e) => set({ ...step, message: e.target.value }, "message")} />
              </Field>
              <p className="text-xs text-slate-500">Sent by email and in the bell.</p>
            </>
          )}
          {step.kind === "finish" && (
            <Toggle
              label="Ask how it went"
              help="The requester gets the one-question satisfaction survey when the request is solved (if surveys are on)."
              checked={!!step.csat}
              onChange={(v) => set({ ...step, csat: v })}
              size="full"
            />
          )}
          {task && (
            <Field label="What to do (optional)" help="For whoever does it. Shown with the step.">
              <Textarea value={task.description ?? ""} maxLength={4000} className="h-24" onChange={(e) => set(patched(task, { description: e.target.value || undefined }), "description")} />
            </Field>
          )}
          <Counting step={step} onChange={set} />
        </div>
        <div className="min-w-0 space-y-4 @max-3xl:border-t @max-3xl:border-slate-100 @max-3xl:pt-4 [&>section:first-child]:@3xl:border-t-0 [&>section:first-child]:@3xl:pt-0">
          <OnlyIfEditor value={step.when} fields={conditionFields(form, def, step.key)} stepLabel="this step" onChange={(when) => patch({ when })} />
          {task && <Together step={task} />}
          {task && (
            <>
              <TaskChecklistsSetting step={task} onChange={(checklist_ids) => patch({ checklist_ids })} />
              <RouteEditor step={task} fields={routeFields(form)} teams={teams} onChange={(route) => patch({ route })} />
              <CantDoSetting step={task} coordinator={coordinator} onChange={(on_cant_do) => patch({ on_cant_do })} />
              <OutputsEditor step={task} onChange={(outputs) => patch({ outputs })} />
            </>
          )}
        </div>
      </div>
    </fieldset>
  );
}

/** In the request, or a ticket of its own: when to pick which is the description. */
function WhereSetting({ step, onChange }: { step: HdTaskStepDefB; onChange: (where: "line" | "ticket") => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-slate-800">Where it is done</legend>
      <RadioCards
        label="Where it is done"
        name={`where-${step.key}`}
        value={step.where ?? "ticket"}
        onChange={onChange}
        options={[
          { value: "line", label: "In the request", description: "Ticked off on the request itself, with no second number to follow. Right for most steps." },
          { value: "ticket", label: "Its own ticket", description: "For work with its own notes, files and time: a laptop build, an order, a repair." },
        ]}
      />
    </fieldset>
  );
}

/** What a step's time counts: the calendar, or a team's office hours. Only where there is a time to count. */
function Counting({ step, onChange }: { step: LineStep; onChange: (next: LineStep) => void }) {
  const b = useBuilder();
  const due = step.kind === "task" ? step.due : step.kind === "wait" ? step.until : step.kind === "approval" && step.remind_after_hours ? { after_hours: step.remind_after_hours } : null;
  if (!due) return null;
  const mode = countMode(step as HdCountDef);
  const field = "field" in due ? due : null;
  const task = step.kind === "task";
  return (
    <CountSetting
      stepKey={step.key}
      value={step as HdCountDef}
      unit={field ? "days" : "hours"}
      teams={b.teams}
      defaultTeamId={step.kind === "task" ? step.team_id || null : b.requestTeamId}
      defaultLabel={task ? "The step's team" : "The request type's team"}
      example={field ? { offset: field.offset_days ?? 0, field: dateFields(b.form).find((f) => f.key === field.field)?.label || "The date", kind: task ? "due" : "wait" } : null}
      onChange={(count) => {
        const to = modeOf(count);
        let next: LineStep = step;
        if (step.kind === "approval") next = { ...step, remind_after_hours: recountHours(step.remind_after_hours!, mode, to) };
        else if (step.kind === "wait" && "after_hours" in step.until) next = { ...step, until: { after_hours: recountHours(step.until.after_hours, mode, to) } };
        else if (step.kind === "task" && step.due && "after_hours" in step.due) next = { ...step, due: { after_hours: recountHours(step.due.after_hours, mode, to) } };
        onChange(withCount(next as HdWorkflowStep, count) as LineStep);
      }}
    />
  );
}

/** What it starts together with; the name and the Only if here are for all of them. */
function Together({ step }: { step: HdTaskStepDefB }) {
  const b = useBuilder();
  const others = startsWith(b.outline, step.key);
  const group = b.outline.lines.find((l) => l.step.key === step.key)?.group ?? "";
  if (!group) return null;
  const info = b.outline.groups[group] ?? {};
  return (
    <section className="border-t border-slate-100 pt-4" aria-label="At the same time">
      <h3 className={`${SUB_HEADING_TEXT} mb-1 flex items-center gap-1.5`}>
        <Split className="h-3.5 w-3.5 text-slate-400" aria-hidden />
        At the same time
      </h3>
      <p className="text-sm text-slate-600">
        {others.length ? `Starts together with ${others.map((l) => (l.step.title ? `“${l.step.title}”` : "an unnamed step")).join(", ")}. The next step starts when all of them are done.` : "The only step left of those that started together."}
      </p>
      <div className="mt-3 space-y-4">
        <Field label="What they are called together (optional)">
          <TextInput value={info.title ?? ""} maxLength={200} placeholder={KIND_LABEL.parallel} onChange={(e) => b.change(changeGroup(b.def, step.key, { title: e.target.value }), `${group}:title`)} />
        </Field>
        <OnlyIfEditor value={info.when} fields={conditionFields(b.form, b.def, group)} heading="All of them, only if…" stepLabel="these steps" onChange={(when) => b.change(changeGroup(b.def, step.key, { when }))} />
        <Button variant="secondary" size="sm" onClick={() => b.run(leaveGroup(b.def, step.key), { focus: step.key })}>
          Start this one on its own
        </Button>
      </div>
    </section>
  );
}
