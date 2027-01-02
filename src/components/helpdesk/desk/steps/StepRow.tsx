"use client";

// One step on the Steps tab (./StepsPane): its circle, name, who has it,
// when it is due and how it stands; opened, everything about it.

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronDown, CircleCheck, CircleSlash, CornerDownRight, ListChecks, Minus, Plus, SkipForward, Split, Undo2, X } from "lucide-react";
import { Button, buttonClass } from "@/components/Button";
import { Chip, type ChipTone } from "@/components/Chip";
import { Field, FormError, Select, TextInput, Textarea } from "@/components/form";
import { MarkdownView } from "@/components/MarkdownView";
import { UserAvatar } from "@/components/UserAvatar";
import type { HdStepLine, HdStepPatch, HdStepsView } from "@/lib/helpdesk/run-steps-shared";
import { DeskLink } from "../DeskLink";
import { useCan, useDeskMe } from "../me";
import { PickMenu } from "../PickMenu";
import { OutputInput, outputError, postOutcome, toValue } from "../workflow-multi/TaskOutcome";
import { OutputList } from "../workflow-multi/steps-ui";
import { useTeamAgents } from "./useSteps";

export interface StepActions {
  tick: (s: HdStepLine) => Promise<void>;
  /** Show or hide the questions a step asks when it is done. */
  finish: (s: HdStepLine | null) => void;
  finished: (s: HdStepLine) => void;
  cantDo: (s: HdStepLine) => void;
  change: (s: HdStepLine, patch: HdStepPatch, ok: string) => Promise<void>;
  item: (s: HdStepLine, itemId: number, done: boolean) => Promise<void>;
  skip: (s: HdStepLine) => Promise<void>;
  unskip: (s: HdStepLine) => Promise<void>;
  sendBack: (s: HdStepLine) => Promise<void>;
  addAfter: (s: HdStepLine) => Promise<void>;
}

type Team = { id: number; name: string };

function stateChip(s: HdStepLine): { tone: ChipTone; label: string } {
  if (s.state === "failed") return { tone: "error", label: "Can't be done" };
  if (s.late) return { tone: "error", label: "Late" };
  if (s.state === "active") return { tone: "accent", label: s.kind === "wait" || (s.kind === "task" && s.detail) ? "Waiting" : s.kind === "approval" ? "To approve" : "In progress" };
  if (s.state === "done") return { tone: "ok", label: "Done" };
  if (s.state === "declined") return { tone: "error", label: "Declined" };
  if (s.state === "skipped") return { tone: "neutral", label: "Skipped" };
  if (s.state === "cancelled") return { tone: "neutral", label: "Stopped" };
  return { tone: "neutral", label: "Later" };
}

const CIRCLE = "grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 [&_svg]:h-3.5 [&_svg]:w-3.5";

/** The circle: a button while the step is the viewer's to finish, else how it stands. */
function Tick({ s, busy, onTick }: { s: HdStepLine; busy: boolean; onTick: () => void }) {
  if (s.can_finish) {
    return (
      <button
        type="button"
        aria-label={`Mark ${s.title} done`}
        data-tt="Mark done"
        data-tt-align="start"
        disabled={busy}
        onClick={onTick}
        className={`${CIRCLE} border-compass-600 text-transparent transition hover:bg-compass-50 hover:text-compass-600 disabled:opacity-50 pointer-coarse:after:absolute pointer-coarse:after:-inset-2 relative`}
      >
        <Check aria-hidden />
      </button>
    );
  }
  if (s.state === "done") return <span className={`${CIRCLE} border-emerald-600 bg-emerald-600 text-white`} aria-hidden><Check /></span>;
  if (s.state === "skipped" || s.state === "cancelled") return <span className={`${CIRCLE} border-slate-300 text-slate-400`} aria-hidden><Minus /></span>;
  if (s.state === "failed" || s.state === "declined") return <span className={`${CIRCLE} border-red-600 text-red-600`} aria-hidden><X /></span>;
  return <span className={`${CIRCLE} ${s.state === "active" ? "border-compass-600" : "border-slate-300"}`} aria-hidden />;
}

export function StepRow({
  s,
  v,
  number,
  teams,
  groupStart,
  open,
  finishing,
  busy,
  onOpen,
  act,
}: {
  s: HdStepLine;
  v: HdStepsView;
  number: number;
  teams: Team[];
  groupStart: boolean;
  open: boolean;
  finishing: boolean;
  busy: boolean;
  onOpen: () => void;
  act: StepActions;
}) {
  const id = useId();
  const chip = stateChip(s);
  const over = s.state === "done" || s.state === "skipped" || s.state === "cancelled";
  const here = s.key === v.here;
  const items = s.checklists.reduce((n, c) => n + c.total, 0);
  const ticked = s.checklists.reduce((n, c) => n + c.done, 0);
  const handed = s.handoff.map((h) => (h.key === "_note" ? h.value : `${h.label}: ${h.value}`)).join(" · ");
  const due = s.state === "done" || s.state === "declined" ? s.done : s.due ? `${s.kind === "wait" ? "until" : "due"} ${s.due}` : "";
  return (
    <li data-testid="step" data-step={s.key} data-state={s.state} aria-current={here ? "step" : undefined} className={`border-t border-slate-200 first:border-t-0 [h3+ol>&]:first:border-t ${here ? "bg-compass-50/50" : ""}`}>
      {groupStart && (
        <p className="flex items-center gap-1.5 px-4 pt-2 text-xs font-medium text-slate-500 @2xl:pl-11">
          <Split className="h-3.5 w-3.5" aria-hidden />
          {s.group_title}
        </p>
      )}
      <div className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-4 py-2 @2xl:min-h-10.5 @2xl:grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,10.5rem)_6.5rem_6rem] @2xl:py-1.5 @2xl:pl-11">
        <span className="row-span-2 self-start @2xl:row-span-1 @2xl:self-center">
          <Tick s={s} busy={busy} onTick={() => void act.tick(s)} />
        </span>
        <div className="col-start-2 row-start-1 min-w-0">
          <button type="button" aria-expanded={open} aria-controls={id} onClick={onOpen} className="group flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded text-left">
            <span className={`min-w-0 break-words text-sm ${over ? "text-slate-500" : "font-medium text-slate-900"} group-hover:underline`}>{s.title}</span>
            {items > 0 && (
              <Chip tone="neutral" size="sm">
                {ticked} of {items} ticked
              </Chip>
            )}
            {here && (
              <Chip tone="accent" size="sm">
                You are here
              </Chip>
            )}
            {s.added && (
              <Chip tone="neutral" size="sm">
                Added
              </Chip>
            )}
          </button>
          {!open && s.kind === "task" && s.state === "active" && s.detail && <p className="truncate text-xs text-slate-500">{s.detail}</p>}
          {!open && s.state === "done" && handed && <p className="truncate text-xs text-slate-500">{handed}</p>}
        </div>
        <div className="col-start-2 row-start-2 min-w-0 @2xl:col-start-3 @2xl:row-start-1">
          <Who s={s} act={act} busy={busy} />
        </div>
        <span className={`col-start-3 row-start-2 justify-self-end whitespace-nowrap text-sm @2xl:col-start-4 @2xl:row-start-1 @2xl:justify-self-start ${s.late ? "font-medium text-red-600" : "text-slate-600"}`}>{due}</span>
        <span className="col-start-3 row-start-1 justify-self-end @2xl:col-start-5">
          <Chip tone={chip.tone}>{chip.label}</Chip>
        </span>
      </div>
      {open && (
        <div id={id} className="space-y-3 px-4 pb-4 pl-13 @2xl:pl-20">
          <Details s={s} v={v} number={number} teams={teams} finishing={finishing} busy={busy} act={act} />
        </div>
      )}
    </li>
  );
}

/** Who has it: a menu of the team's people while it can change hands. */
function Who({ s, act, busy }: { s: HdStepLine; act: StepActions; busy: boolean }) {
  const people = useTeamAgents(s.team_id, s.can_assign);
  const me = useDeskMe();
  const can = useCan();
  const given = can("tickets.assign_any") || can("tickets.assign_team");
  const face = (
    <span className="flex min-w-0 items-center gap-2">
      {s.assignee_name ? <UserAvatar name={s.assignee_name} size="2xs" /> : null}
      <span className={`min-w-0 truncate text-sm ${s.assignee_name ? "text-slate-700" : "text-slate-500"}`}>{s.assignee_name || s.who || s.team_name || (s.kind === "task" ? "No team" : "")}</span>
    </span>
  );
  if (!s.can_assign || !s.team_id) return face;
  const options = [
    ...(given ? [{ value: 0, label: s.state === "pending" ? "As the workflow says" : "Nobody yet", hint: s.team_name ?? undefined }] : []),
    ...people.filter((p) => given || p.user_id === me.id).map((p) => ({ value: p.user_id, label: p.user_id === me.id ? `${p.name} (you)` : p.name, hint: p.availability && p.availability !== "available" ? p.availability.charAt(0).toUpperCase() + p.availability.slice(1) : undefined })),
  ];
  return (
    <PickMenu
      label={`Who does ${s.title}`}
      value={s.assignee_id ?? 0}
      align="start"
      options={options}
      onPick={(v) => void act.change(s, { assignee_id: v || null }, v ? `"${s.title}" is ${v === me.id ? "yours" : `with ${people.find((p) => p.user_id === v)?.name ?? "them"}`}.` : `"${s.title}" is back with ${s.team_name ?? "its team"}.`)}
      trigger={(p) => (
        <button {...p} type="button" disabled={busy} aria-label={`Who does ${s.title}: ${s.assignee_name || s.who || s.team_name || "nobody"}`} className="group -mx-1.5 flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-slate-100 disabled:opacity-60">
          {face}
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 group-aria-expanded:opacity-100 pointer-coarse:opacity-100 print:hidden" aria-hidden />
        </button>
      )}
    />
  );
}

function Details({ s, v, number, teams, finishing, busy, act }: { s: HdStepLine; v: HdStepsView; number: number; teams: Team[]; finishing: boolean; busy: boolean; act: StepActions }) {
  const where = [`#${s.ref}`, s.team_name, s.done_by && s.state === "done" ? `done by ${s.done_by}` : "", s.detail].filter(Boolean).join(" · ");
  const teamOptions = s.team_id && !teams.some((t) => t.id === s.team_id) ? [{ id: s.team_id, name: s.team_name ?? "Team" }, ...teams] : teams;
  const day = s.due_at && s.can_assign ? s.due_at.slice(0, 10) : "";
  const own = s.ticket_number !== null && s.ticket_number === number;
  return (
    <>
      <p className="text-xs text-slate-500">{where}</p>
      {s.reason && <p className="text-sm text-slate-600">{s.state === "skipped" ? `Skipped: ${s.reason}` : s.reason}</p>}
      {s.queued && <p className="text-sm text-slate-600">Nobody in {s.team_name ?? "the team"} can take it right now. It goes to the next person who can.</p>}
      {s.late_start && <p className="text-sm text-slate-600">It started after the day it was due, so it is due at the end of the working day.</p>}
      {s.description && (
        <div className="text-sm [&_.doc-prose]:text-sm! [&_.doc-prose_p]:my-1">
          <MarkdownView content={s.description} headingOffset={3} />
        </div>
      )}
      {s.checklists.map((c) => (
        <fieldset key={c.id} className="min-w-0">
          <legend className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
            <ListChecks className="h-3.5 w-3.5 text-slate-400" aria-hidden />
            {c.name}
            <span className="text-xs font-normal tabular-nums text-slate-500">
              {c.done} of {c.total}
            </span>
          </legend>
          <ul className="mt-1 space-y-1">
            {c.items.map((i) => (
              <li key={i.id}>
                <label className={`flex items-start gap-2 text-sm ${i.done ? "text-slate-500" : "text-slate-800"}`}>
                  <input type="checkbox" className="mt-0.5" checked={i.done} disabled={!s.can_finish || busy} onChange={(e) => void act.item(s, i.id, e.target.checked)} />
                  <span className="min-w-0 break-words">{i.title}</span>
                  {i.required && !i.done && (
                    <Chip tone="warn" size="sm">
                      Required
                    </Chip>
                  )}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ))}
      {s.note && <p className={`whitespace-pre-line text-sm ${s.state === "failed" ? "rounded-md bg-red-50 px-2 py-1 text-red-700 dark:bg-red-500/10 dark:text-red-300" : "text-slate-700"}`}>{s.note}</p>}
      {s.handoff.length > 0 && <OutputList outputs={s.handoff} />}

      {s.can_assign && !finishing && (
        <div className="flex flex-wrap gap-3 print:hidden">
          <Field label="Team" className="min-w-0 basis-44">
            <Select dense value={s.team_id ?? ""} disabled={busy} onChange={(e) => void act.change(s, { team_id: Number(e.target.value) }, `"${s.title}" goes to ${teamOptions.find((t) => t.id === Number(e.target.value))?.name ?? "that team"}.`)}>
              {!s.team_id && <option value="">{s.who || "No team"}</option>}
              {teamOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <DueField key={day} value={day} disabled={busy} onPick={(d) => void act.change(s, { due: d || null }, d ? "Due date set." : "Due date taken off.")} />
        </div>
      )}

      {finishing && s.can_finish ? (
        <FinishForm s={s} onCancel={() => act.finish(null)} onDone={() => act.finished(s)} />
      ) : (
        <div className="flex flex-wrap gap-2 print:hidden">
          {s.can_finish && (
            <Button size="sm" icon={<CircleCheck />} disabled={busy} onClick={() => void act.tick(s)}>
              Mark done
            </Button>
          )}
          {s.can_open && !own && (
            <DeskLink href={`/desk/tickets/${s.ticket_number}`} className={buttonClass("secondary", "sm")}>
              <ArrowUpRight aria-hidden /> Open #{s.ref}
            </DeskLink>
          )}
          {s.can_finish && (
            <Button variant="secondary" size="sm" icon={<CircleSlash />} disabled={busy} onClick={() => act.cantDo(s)}>
              Can&apos;t be done
            </Button>
          )}
          {s.can_send_back && (
            <Button variant="secondary" size="sm" icon={<Undo2 />} disabled={busy} onClick={() => void act.sendBack(s)}>
              {s.kind === "approval" ? "Ask again" : "Send back to this step"}
            </Button>
          )}
          {s.can_skip && (
            <Button variant="secondary" size="sm" icon={<SkipForward />} disabled={busy} onClick={() => void act.skip(s)}>
              Skip
            </Button>
          )}
          {s.ahead && v.can_change && (
            <Button variant="secondary" size="sm" icon={<CornerDownRight />} disabled={busy} onClick={() => void act.unskip(s)}>
              Bring it back
            </Button>
          )}
          {v.can_change && s.kind !== "finish" && (
            <Button variant="secondary" size="sm" icon={<Plus />} disabled={busy} onClick={() => void act.addAfter(s)}>
              Add a step after
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/** A day, saved when the box is left: a date half typed is not one. */
function DueField({ value, disabled, onPick }: { value: string; disabled: boolean; onPick: (d: string) => void }) {
  const [day, setDay] = useState(value);
  return (
    <Field label="Due">
      <TextInput dense type="date" value={day} disabled={disabled} onChange={(e) => setDay(e.target.value)} onBlur={() => day !== value && onPick(day)} onKeyDown={(e) => e.key === "Enter" && day !== value && onPick(day)} />
    </Field>
  );
}

/** What the step hands over, asked where the step is. */
function FinishForm({ s, onCancel, onDone }: { s: HdStepLine; onCancel: () => void; onDone: () => void }) {
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const held = s.checklists.reduce((n, c) => n + c.required_open, 0);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => form.current?.querySelector<HTMLElement>("input, select, textarea")?.focus(), []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    for (const o of s.outputs) {
      const m = outputError(o, raw[o.key] ?? "");
      if (m) errs[o.key] = m;
    }
    setErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) return form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    setBusy(true);
    setError("");
    const r = await postOutcome(`/api/helpdesk/steps/${s.id}/complete`, { outcome: "done", outputs: Object.fromEntries(s.outputs.map((o) => [o.key, toValue(o, raw[o.key] ?? "")])), handoff_note: note.trim() || undefined }).catch(() => ({
      ok: false as const,
      error: "Couldn't reach the server.",
      missing: [],
    }));
    setBusy(false);
    if (r.ok) return onDone();
    setError(r.error);
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-3 rounded-lg border border-slate-200 bg-surface p-3 print:hidden" aria-label={`Finish ${s.title}`}>
      {held > 0 && <p className="notice-warn rounded-md border px-2.5 py-1.5 text-sm">{held === 1 ? "One required item" : `${held} required items`} on the checklist above {held === 1 ? "is" : "are"} still open.</p>}
      {s.outputs.map((o, i) => (
        <OutputInput
          key={o.key}
          out={o}
          autoFocus={i === 0}
          value={raw[o.key] ?? ""}
          error={errors[o.key]}
          onChange={(x) => {
            setRaw((r) => ({ ...r, [o.key]: x }));
            setErrors(({ [o.key]: _gone, ...rest }) => rest);
          }}
        />
      ))}
      <Field label="Note for the next teams (optional)">
        <Textarea dense value={note} maxLength={2000} className="h-16" onChange={(e) => setNote(e.target.value)} />
      </Field>
      <FormError>{error}</FormError>
      <div className="flex gap-2">
        <Button type="submit" size="sm" icon={<CircleCheck />} busy={busy}>
          Mark done
        </Button>
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
