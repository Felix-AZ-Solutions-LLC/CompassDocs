"use client";

// The plain-sentence rule editor (1.44.0, STYLEGUIDE §A sentence of chips):
// three rows, When, If and Then, each a line of chips that read as one
// sentence. A chip is a button: it opens its settings under the row, one at
// a time, and puts the cursor in them; Escape or Done closes them and goes
// back to the chip. "Add a condition" and "Add an action" are menus whose
// choice becomes a chip, open. Everything works from the keyboard, and on a
// phone the rows stack.

import { useEffect, useRef, type ReactNode } from "react";
import { Plus, TriangleAlert, X } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { Field, SectionEmpty, Select, TextInput, Textarea, Toggle } from "@/components/form";
import { RadioCards } from "@/components/PolicyFields";
import { Segmented } from "@/components/Segmented";
import { PickMenu } from "../PickMenu";
import { CategoryChecks } from "../categories/CategoryChecks";
import { CategoryFields } from "../categories/CategoryFields";
import { ChecklistPicker } from "../checklists/ChecklistPicker";
import { SkillsActionPanel } from "../skills/SkillsActionPanel";
import { CopyValuesAction, PatternField, REQUESTER_EVENTS, RequesterAction, newCopy, type RuleField } from "../settings/AutomationBodyFields";
import { DeskDepartmentSelect, deptPayload } from "../settings/DeskDepartmentField";
import { keywordHelp, notInTeam } from "../settings/rule-list";
import { HD_ASSIGN_ACTION_HINT, HD_ASSIGN_OP_LABEL, HD_MIN_ROLES, opTakesValue, type HdAssignActionKind } from "@/lib/helpdesk/assignment/shared";
import type { HdDeskDepartmentChoices } from "@/lib/helpdesk/desk-departments-shared";
import { HD_ROLE_LABEL, type HdRole } from "@/lib/helpdesk/roles-shared";
import { QUIET_LIMITS } from "@/lib/helpdesk/rule-checks";
import { HD_PRIORITIES, HD_PRIORITY_LABEL, HD_SOURCE_LABEL, HD_STATUSES, HD_STATUS_LABEL, type HdAutomationEvent } from "@/lib/helpdesk/types";
import {
  ACTS,
  actProblem,
  actText,
  checksLeft,
  cond as newCond,
  condProblem,
  condText,
  whenText,
  type ActType,
  type Cond,
  type CondOp,
  type FieldChoice,
  type GiveHow,
  type RuleDraft,
  type RuleNames,
} from "./rule-draft";

/** What the pickers list, and what a rule already names that they don't. */
export interface RuleChoices {
  names: RuleNames;
  fields: FieldChoice[];
  events: Record<string, string>;
  depts: HdDeskDepartmentChoices | null;
  /** The desk agents a rule can name, each with their teams. */
  people: { id: number; name: string; team_ids?: number[]; all_teams?: boolean }[];
  languages: { code: string; name: string }[];
  requesters: { id: number; name: string }[];
  copyFields: RuleField[];
}

export const ACT_LABEL: Record<ActType, string> = {
  team: "Move to a team",
  give: "Give it to someone",
  priority: "Set the priority",
  status: "Set the status",
  category: "Set the category",
  tags: "Add tags",
  macro: "Send a macro reply",
  checklists: "Add checklists",
  notify: "Tell someone",
  note: "Add an internal note",
  requester: "Change the requester",
  copy: "Copy a value into a field",
  stop: "Stop here",
};

interface Props {
  draft: RuleDraft;
  onChange: (next: RuleDraft) => void;
  choices: RuleChoices;
  /** The open chip: "when", "c<id>" a condition, an action's key; null = none. */
  open: string | null;
  onOpen: (key: string | null) => void;
  /** After a save was tried: say what is missing. */
  tried: boolean;
  problem: { at: string; text: string } | null;
  /** A new rule can still become an assignment rule, and back. */
  onKind?: (kind: RuleDraft["kind"]) => void;
}

const CHIP = "inline-flex min-h-9 max-w-full items-center rounded-lg border px-3 py-1.5 text-left text-sm font-medium transition [overflow-wrap:anywhere] max-sm:min-h-11";
const CHIP_TONE = {
  set: "border-compass-200 bg-compass-50 text-compass-700 hover:border-compass-400 dark:border-compass-500/40 dark:bg-compass-500/10 dark:text-compass-300",
  open: "border-compass-500 bg-compass-100 text-compass-800 dark:border-compass-400 dark:bg-compass-500/20 dark:text-compass-200",
  missing: "border-dashed border-slate-300 bg-surface text-slate-600 hover:border-slate-400",
  wrong: "border-red-400 bg-surface text-red-700 dark:text-red-300",
};

function SentenceChip({ id, text, open, missing, wrong, onOpen }: { id: string; text: string; open: boolean; missing?: boolean; wrong?: boolean; onOpen: (key: string | null) => void }) {
  return (
    <button
      type="button"
      data-chip={id}
      aria-expanded={open}
      aria-controls={open ? `rule-panel-${id}` : undefined}
      onClick={() => onOpen(open ? null : id)}
      className={`${CHIP} ${wrong ? CHIP_TONE.wrong : open ? CHIP_TONE.open : missing ? CHIP_TONE.missing : CHIP_TONE.set}`}
    >
      {text}
    </button>
  );
}

/** One row of the sentence, the open chip's settings under it, and what can be added. */
function Row({ word, children, panel, add, problem }: { word: string; children: ReactNode; panel?: ReactNode; add?: ReactNode; problem?: string }) {
  return (
    <section aria-label={word} className="rounded-xl border border-slate-200 bg-surface shadow-xs">
      <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-3">
        <h2 className="w-12 shrink-0 text-sm font-semibold text-slate-900 sm:pt-2">{word}</h2>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
      </div>
      {problem && (
        <p role="alert" className="px-4 pb-3 text-xs text-red-600">
          {problem}
        </p>
      )}
      {panel}
      {add && <div className="border-t border-slate-100 px-2 py-1.5">{add}</div>}
    </section>
  );
}

function Panel({ id, title, onClose, onRemove, error, children }: { id: string; title: string; onClose: () => void; onRemove?: () => void; error?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // The cursor goes to the first thing to fill in.
  useEffect(() => {
    const first = box.current?.querySelector<HTMLElement>("[data-panel-body] :is(input, select, textarea, button):not([disabled])");
    (first ?? box.current)?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: "nearest" });
  }, [id]);
  return (
    <div
      ref={box}
      id={`rule-panel-${id}`}
      role="group"
      aria-label={title}
      tabIndex={-1}
      data-testid="rule-panel"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.stopPropagation();
        onClose();
      }}
      className="border-t border-slate-100 bg-slate-50 px-4 py-3 outline-none"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-700">{title}</h3>
        <button type="button" onClick={onClose} aria-label={`Close ${title}`} data-tt="Close" className={iconButtonClass("quiet", "sm", "-my-1 -mr-1")}>
          <X aria-hidden />
        </button>
      </div>
      <div data-panel-body className="space-y-3">
        {children}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {error}
        </p>
      )}
      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" variant="secondary" onClick={onClose}>
          Done
        </Button>
        {onRemove && (
          <Button size="sm" variant="ghost" className="hover-danger" onClick={onRemove}>
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}

const AddRow = ({ label, options, onPick, disabled }: { label: string; options: { value: string; label: string }[]; onPick: (v: string) => void; disabled?: string }) =>
  disabled ? (
    <p className="px-2 py-1.5 text-xs text-slate-500">{disabled}</p>
  ) : (
    <PickMenu
      label={label}
      value={null}
      options={options}
      align="start"
      width="w-72"
      onPick={onPick}
      trigger={(p) => (
        <button {...p} type="button" className="inline-flex min-h-8 items-center gap-2 rounded-md px-2 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900 max-sm:min-h-11">
          <Plus className="h-4 w-4" aria-hidden />
          {label}
        </button>
      )}
    />
  );

export function RuleSentence(props: Props) {
  const { draft: d, onChange, choices, open, onOpen, tried, problem, onKind } = props;
  const { fields, names } = choices;
  const root = useRef<HTMLDivElement>(null);
  const focusChip = (key: string) => requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-chip="${key}"]`)?.focus());
  const close = () => {
    const was = open;
    onOpen(null);
    if (was) focusChip(was);
  };
  const setCond = (c: Cond, patch: Partial<Cond>) => onChange({ ...d, conds: d.conds.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) });
  const cut = (next: RuleDraft, row: "if" | "then") => {
    onChange(next);
    onOpen(null);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-row="${row}"] [data-chip], [data-row="${row}"] button`)?.focus());
  };

  const openCond = d.conds.find((c) => open === `c${c.id}`);
  const openAct = d.acts.find((t) => t === open);
  const addable = fields.filter((f) => !f.once || !d.conds.some((c) => c.field === f.key));
  const wrong = (key: string) => (tried && problem?.at === key ? problem.text : undefined);

  function addCond(key: string) {
    const f = fields.find((x) => x.key === key)!;
    const c = newCond(key, f.ops[0]);
    onChange({ ...d, conds: [...d.conds, c] });
    onOpen(`c${c.id}`);
  }
  function addAct(t: ActType) {
    // "Stop here" has nothing to set, and is always last.
    const acts = t === "stop" ? [...d.acts, t] : [...d.acts.filter((x) => x !== "stop"), t, ...d.acts.filter((x) => x === "stop")];
    onChange({ ...d, acts, ...(t === "copy" && !d.copies.length ? { copies: [newCopy()] } : {}), ...(t === "requester" && d.requester.mode === "none" ? { requester: { ...d.requester, mode: "person" as const } } : {}) });
    onOpen(t);
  }

  return (
    <div ref={root} className="space-y-3" data-testid="rule-sentence">
      <Row
        word="When"
        problem={open === "when" ? undefined : wrong("when")}
        panel={
          open === "when" && (
            <Panel id="when" title="When it runs" onClose={close} error={wrong("when")}>
              <WhenPanel d={d} onChange={onChange} choices={choices} onKind={onKind} />
            </Panel>
          )
        }
      >
        <SentenceChip id="when" text={whenText(d, choices.events, names)} wrong={!!wrong("when")} open={open === "when"} onOpen={onOpen} />
      </Row>

      <div data-row="if">
        <Row
          word="If"
          problem={openCond ? undefined : d.conds.map((c) => wrong(`c${c.id}`)).find(Boolean)}
          panel={
            openCond && (
              <Panel
                key={openCond.id}
                id={`c${openCond.id}`}
                title={fields.find((f) => f.key === openCond.field)?.label ?? openCond.field}
                onClose={close}
                onRemove={() => cut({ ...d, conds: d.conds.filter((c) => c.id !== openCond.id) }, "if")}
                error={wrong(`c${openCond.id}`)}
              >
                <CondPanel c={openCond} f={fields.find((f) => f.key === openCond.field)} event={d.event} set={(p) => setCond(openCond, p)} />
              </Panel>
            )
          }
          add={
            <AddRow
              label="Add a condition"
              options={addable.map((f) => ({ value: f.key, label: f.label }))}
              onPick={addCond}
              disabled={checksLeft(d) ? undefined : "This rule has as many conditions as it can hold."}
            />
          }
        >
          {d.conds.length > 1 && (
            <PickMenu
              label="How the conditions go together"
              value={d.match}
              align="start"
              options={[
                { value: "all", label: "All of these", hint: "Every one has to be true." },
                { value: "any", label: "Any of these", hint: "One is enough." },
              ]}
              onPick={(match) => onChange({ ...d, match })}
              trigger={(p) => (
                <button {...p} type="button" className={`${CHIP} ${CHIP_TONE.set}`}>
                  {d.match === "any" ? "Any of these" : "All of these"}
                </button>
              )}
            />
          )}
          {d.conds.length === 0 && <span className="py-2 text-sm text-slate-500">Any ticket</span>}
          {d.conds.map((c) => (
            <SentenceChip key={c.id} id={`c${c.id}`} text={condText(c, fields)} missing={!!condProblem(c, fields)} wrong={!!wrong(`c${c.id}`)} open={open === `c${c.id}`} onOpen={onOpen} />
          ))}
        </Row>
      </div>

      <div data-row="then">
        <Row
          word="Then"
          problem={openAct ? undefined : (wrong("then") ?? d.acts.map((t) => wrong(t)).find(Boolean))}
          panel={
            openAct && (
              <Panel key={openAct} id={openAct} title={ACT_LABEL[openAct]} onClose={close} onRemove={() => cut({ ...d, acts: d.acts.filter((t) => t !== openAct) }, "then")} error={openAct === "requester" || openAct === "copy" ? undefined : wrong(openAct)}>
                <ActPanel t={openAct} d={d} onChange={onChange} choices={choices} tried={tried} error={wrong(openAct)} />
              </Panel>
            )
          }
          add={d.acts.length < ACTS[d.kind].length && <AddRow label="Add an action" options={ACTS[d.kind].filter((t) => !d.acts.includes(t)).map((t) => ({ value: t, label: ACT_LABEL[t] }))} onPick={(t) => addAct(t as ActType)} />}
        >
          {d.acts.length === 0 && <SectionEmpty className="py-2">Nothing yet</SectionEmpty>}
          {d.acts.map((t) => (
            <SentenceChip key={t} id={t} text={actText(t, d, names)} missing={!!actProblem(t, d)} wrong={!!wrong(t)} open={open === t} onOpen={onOpen} />
          ))}
        </Row>
        <LeftOut d={d} choices={choices} />
      </div>
    </div>
  );
}

/** The rule's person can't be given that team's tickets: said before it is saved. */
function LeftOut({ d, choices }: { d: RuleDraft; choices: RuleChoices }) {
  if (d.kind !== "automation" || !d.acts.includes("team") || !d.acts.includes("give") || d.give.how !== "person") return null;
  const p = choices.people.find((x) => x.id === d.give.user_id);
  const text = notInTeam(p && { name: p.name, team_ids: p.team_ids ?? [], all_teams: !!p.all_teams }, choices.names.teams.find((t) => t.id === d.team));
  if (!text) return null;
  return (
    <p role="status" className="notice-warn mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm" data-testid="rule-left-out">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{text}</span>
    </p>
  );
}

// --- When -----------------------------------------------------------------------------------------

const ASSIGN_WHEN = "assignment";

function WhenPanel({ d, onChange, choices, onKind }: { d: RuleDraft; onChange: (next: RuleDraft) => void; choices: RuleChoices; onKind?: (kind: RuleDraft["kind"]) => void }) {
  const q = d.quiet;
  const setQ = (p: Partial<RuleDraft["quiet"]>) => {
    const next = { ...q, ...p };
    onChange({ ...d, quiet: { waiting_for: next.waiting_for, amount: next.amount, unit: next.unit, ...(next.working === false ? { working: false } : {}) } });
  };
  return (
    <>
      {(d.kind === "automation" || onKind) && (
        <Field label="When" help={d.kind === "assignment" ? "It runs once, before the other rules, and says who gets the ticket." : undefined}>
          <Select
            value={d.kind === "assignment" ? ASSIGN_WHEN : d.event}
            onChange={(e) => {
              const v = e.target.value;
              if (v === ASSIGN_WHEN) onKind?.("assignment");
              else if (d.kind === "assignment") onKind?.("automation");
              else onChange({ ...d, event: v as HdAutomationEvent });
            }}
          >
            {d.kind === "automation" ? Object.entries(choices.events).map(([k, l]) => <option key={k} value={k}>{l}</option>) : <option value="ticket_created">{choices.events.ticket_created}</option>}
            {onKind && <option value={ASSIGN_WHEN}>A ticket is created, and needs an owner</option>}
          </Select>
        </Field>
      )}
      {d.kind === "automation" && d.event === "ticket_quiet" && (
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <Field label="Who it waits for">
            <Select value={q.waiting_for} onChange={(e) => setQ({ waiting_for: e.target.value as typeof q.waiting_for })}>
              <option value="us">Us: nobody has answered the requester</option>
              <option value="requester">The requester: they haven&apos;t answered</option>
              <option value="anyone">Anyone: nobody has written</option>
            </Select>
          </Field>
          <Field label="For" help={`1 to ${QUIET_LIMITS[q.unit]}`}>
            <TextInput type="number" inputMode="numeric" min={1} max={QUIET_LIMITS[q.unit]} value={q.amount || ""} onChange={(e) => setQ({ amount: Math.min(QUIET_LIMITS[q.unit], Math.max(0, Math.floor(Number(e.target.value) || 0))) })} />
          </Field>
          <Field label="Counted in">
            <Select value={q.unit} onChange={(e) => setQ({ unit: e.target.value as typeof q.unit, amount: Math.min(q.amount, QUIET_LIMITS[e.target.value as typeof q.unit]) })}>
              <option value="days">Days</option>
              <option value="hours">Hours</option>
            </Select>
          </Field>
          <Toggle className="sm:col-span-3" label={q.unit === "days" ? "Count working days only" : "Count office hours only"} help="By the team's office hours. Each ticket is done once each time it goes quiet, and tickets that are quiet already when you turn the rule on are left alone." checked={q.working !== false} onChange={(v) => setQ({ working: v })} />
        </div>
      )}
      {d.kind === "automation" && (
        <DeskDepartmentSelect
          choices={choices.depts}
          value={d.dept}
          onChange={(dept) => onChange({ ...d, dept })}
          help="It runs on tickets of this desk department's teams; a ticket with no team counts as the default department's. Shared with all departments, it runs on every ticket."
        />
      )}
      {d.kind === "assignment" && (
        <Field label="Applies to">
          <Select value={d.scope ?? ""} onChange={(e) => onChange({ ...d, scope: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Tickets of every team</option>
            {d.scope && !choices.names.teams.some((t) => t.id === d.scope) && <option value={d.scope}>A deleted team</option>}
            {choices.names.teams.map((t) => (
              <option key={t.id} value={t.id}>
                Only {t.name}&apos;s tickets
              </option>
            ))}
          </Select>
        </Field>
      )}
    </>
  );
}

// --- If --------------------------------------------------------------------------------------------

const OP_TEXT = (f: FieldChoice, op: CondOp) => (op === "matches" ? "matches a pattern" : f.group === "Words" ? (op === "not_contains" ? "doesn't say any of" : "says any of") : HD_ASSIGN_OP_LABEL[op]);

function CondPanel({ c, f, event, set }: { c: Cond; f: FieldChoice | undefined; event: HdAutomationEvent; set: (patch: Partial<Cond>) => void }) {
  if (!f) return <SectionEmpty>This is no longer something a rule can check. Remove it, or leave it as it is.</SectionEmpty>;
  if (f.kind === "category") return <CategoryChecks label="Category is any of" value={c.pairs} onChange={(pairs) => set({ pairs })} />;
  if (f.kind === "bool")
    return (
      <Segmented
        label={f.label}
        size="sm"
        value={c.op}
        onChange={(op) => set({ op })}
        options={[
          { value: "is_true", label: "Yes" },
          { value: "is_false", label: "No" },
        ]}
      />
    );
  const list = ["in", "not_in", "contains", "not_contains"].includes(c.op);
  return (
    <>
      {f.ops.length > 1 && (
        <Field label="How to compare" size="sm">
          <Select value={c.op} onChange={(e) => set({ op: e.target.value as CondOp })}>
            {f.ops.map((o) => (
              <option key={o} value={o}>
                {OP_TEXT(f, o)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {c.op === "matches" ? (
        <PatternField label="Pattern" pattern={c.text} matchCase={c.match_case} onPattern={(text) => set({ text })} onCase={(match_case) => set({ match_case })} />
      ) : !opTakesValue(c.op) ? null : f.options ? (
        f.key === "hours" ? (
          <Field label={f.label} size="sm">
            <Select value={c.values[0] ?? ""} onChange={(e) => set({ values: e.target.value ? [e.target.value] : [] })}>
              <option value="">Choose…</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Ticks label={f.label} options={f.options} value={c.values} onChange={(values) => set({ values })} />
        )
      ) : list ? (
        <Field
          label={f.group === "Words" ? "Words or phrases" : "Any of"}
          help={f.key === "words" ? keywordHelp(event) : f.group === "Words" ? "One phrase a line. Any case, exact text (part of a word counts)." : "One a line, or with commas between."}
        >
          <Textarea value={c.text} onChange={(e) => set({ text: e.target.value })} rows={2} className="h-20" spellCheck={false} placeholder={f.group === "Words" ? "payroll\npayslip" : undefined} />
        </Field>
      ) : (
        <Field label="Exactly" size="lg">
          <TextInput value={c.text} onChange={(e) => set({ text: e.target.value })} maxLength={200} />
        </Field>
      )}
      {f.key === "source" && (
        <p className="text-xs text-slate-500">
          A workflow&apos;s steps are left alone unless {HD_SOURCE_LABEL.workflow} is ticked here. Then the rule also runs when a step&apos;s own ticket starts. A step that is a line in its request has no ticket, so no rule sees it.
        </p>
      )}
    </>
  );
}

/** A list to tick, with a box to find one in a long list, and what was deleted since shown so it can go. */
function Ticks({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string[]; onChange: (next: string[]) => void }) {
  const gone = value.filter((v) => !options.some((o) => o.value === v));
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const find = () => {
    const q = (box.current?.value ?? "").trim().toLowerCase();
    for (const el of list.current?.querySelectorAll<HTMLElement>("[data-name]") ?? []) el.hidden = !!q && !el.dataset.name!.includes(q);
  };
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-medium text-slate-500">{label}</legend>
      {options.length === 0 && <SectionEmpty>Nothing to choose from yet.</SectionEmpty>}
      {options.length > 12 && <TextInput ref={box} type="search" dense className="mb-2 max-w-xs" aria-label={`Find in ${label}`} placeholder="Find…" onChange={find} />}
      <div ref={list} className="flex max-h-56 flex-wrap items-center gap-x-4 gap-y-1.5 overflow-y-auto">
        {options.map((o) => (
          <label key={o.value} data-name={o.label.toLowerCase()} className="inline-flex items-center gap-1.5 text-sm text-slate-700 max-sm:min-h-9 [&[hidden]]:hidden">
            <input type="checkbox" checked={value.includes(o.value)} onChange={() => onChange(value.includes(o.value) ? value.filter((v) => v !== o.value) : [...value, o.value])} />
            {o.label}
          </label>
        ))}
        {gone.length > 0 && (
          <span className={chipClass("warn", "md", "pr-1 text-sm")}>
            <span>{gone.length === 1 ? "A deleted one" : `${gone.length} deleted`}</span>
            <button type="button" className="ml-0.5 rounded-full p-0.5 hover:bg-slate-200" aria-label="Remove what was deleted" data-tt="Remove" onClick={() => onChange(value.filter((v) => !gone.includes(v)))}>
              <X className="h-3 w-3" aria-hidden />
            </button>
          </span>
        )}
      </div>
    </fieldset>
  );
}

// --- Then ------------------------------------------------------------------------------------------

const GIVE_CARDS: Record<RuleDraft["kind"], readonly GiveHow[]> = {
  automation: ["person", "team", "round_robin", "load_balanced", "on_call"],
  assignment: ["team", "round_robin", "load_balanced", "skills", "on_call", "person", "queue"],
};
const GIVE_LABEL: Record<GiveHow, string> = {
  person: "One person",
  team: "The way the team shares tickets out",
  round_robin: "The next person in turn",
  load_balanced: "The least busy person",
  on_call: "Whoever is on call",
  skills: "Someone with the right skills or language",
  queue: "Nobody: leave it in the queue",
};
const GIVE_KIND: Record<GiveHow, HdAssignActionKind> = { team: "team_mode", person: "user", round_robin: "round_robin_in_team", load_balanced: "load_balanced_in_team", on_call: "on_call", skills: "skills", queue: "leave_unassigned" };

/** "Ticket language is French" above starts "speaks French" here. */
function saidLanguage(d: RuleDraft): string | null {
  const c = d.conds.find((x) => x.field === "language" && x.op === "equals");
  return c?.values.length === 1 ? c.values[0] : null;
}

/** What giving it out does with an owner the ticket already has (lib/helpdesk/automations applyRule). */
function ownerNote(d: RuleDraft): string {
  if (d.event === "ticket_updated" || d.event === "requester_message") return "Only when nobody owns the ticket: an owner it has stays.";
  if (d.event === "ticket_created") return d.give.how === "team" ? "A ticket that has an owner already keeps them." : "It goes to them even when the ticket has an owner already.";
  return "It goes to someone other than the owner it has.";
}

function ActPanel({ t, d, onChange, choices, tried, error }: { t: ActType; d: RuleDraft; onChange: (next: RuleDraft) => void; choices: RuleChoices; tried: boolean; error?: string }) {
  const { names, people } = choices;
  const set = (p: Partial<RuleDraft>) => onChange({ ...d, ...p });
  const setGive = (p: Partial<RuleDraft["give"]>) => set({ give: { ...d.give, ...p } });
  const person = (id: number | null) => (id && !people.some((p) => p.id === id) ? <option value={id}>Not on the desk (person {id})</option> : null);
  switch (t) {
    case "team":
      return (
        <Field label="Team" size="sm">
          <Select value={d.team ?? ""} onChange={(e) => set({ team: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Choose a team…</option>
            {d.team && !names.teams.some((x) => x.id === d.team) ? <option value={d.team}>A deleted team</option> : null}
            {names.teams.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
      );
    case "give":
      return (
        <>
          <RadioCards
            label="Who gets it"
            name="rule-give"
            value={d.give.how}
            onChange={(how) => setGive({ how, ...(how === "skills" && !d.give.skills.language && !d.give.skills.skill_ids.length ? { skills: { ...d.give.skills, language: saidLanguage(d) } } : {}) })}
            options={GIVE_CARDS[d.kind].map((how) => ({
              value: how,
              label: GIVE_LABEL[how],
              description: HD_ASSIGN_ACTION_HINT[GIVE_KIND[how]],
              extra:
                how === "person" ? (
                  <Field label="Person" size="sm">
                    <Select value={d.give.user_id ?? ""} onChange={(e) => setGive({ user_id: e.target.value ? Number(e.target.value) : null })}>
                      <option value="">Choose someone…</option>
                      {person(d.give.user_id)}
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : how === "skills" ? (
                  <SkillsActionPanel value={d.give.skills} onChange={(skills) => setGive({ skills })} skills={names.skills} languages={choices.languages} teamId={(d.acts.includes("team") && d.team) || d.scope} minRole={d.give.min_role} />
                ) : undefined,
            }))}
          />
          {d.kind === "automation" && d.give.how !== "person" && <p className="text-xs text-slate-500">{ownerNote(d)}</p>}
          {d.kind === "assignment" && d.give.how !== "person" && d.give.how !== "queue" && (
            <Field label="Only people who are at least" help="VIP and urgent work can need a team lead." size="sm">
              <Select value={d.give.min_role ?? ""} onChange={(e) => setGive({ min_role: (e.target.value || null) as HdRole | null })}>
                <option value="">Anyone the team includes</option>
                {HD_MIN_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {HD_ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </>
      );
    case "priority":
      return (
        <Field label="Priority" size="sm">
          <Select value={d.priority} onChange={(e) => set({ priority: e.target.value })}>
            <option value="">Choose a priority…</option>
            {HD_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {HD_PRIORITY_LABEL[p]}
              </option>
            ))}
            {d.kind === "assignment" && <option value="from_severity">From the alert&apos;s severity</option>}
          </Select>
        </Field>
      );
    case "status":
      return (
        <Field label="Status" size="sm">
          <Select value={d.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Choose a status…</option>
            {HD_STATUSES.filter((s) => s !== "new").map((s) => (
              <option key={s} value={s}>
                {HD_STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>
      );
    case "category":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <CategoryFields value={d.category} onChange={(category) => set({ category })} none="Choose a category…" testid="rule" />
        </div>
      );
    case "tags":
      return (
        <Field label="Tags" help="With commas between." size="lg">
          <TextInput value={d.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="payroll" />
        </Field>
      );
    case "macro":
      return (
        <Field label="Macro" help="Its reply goes to the requester." size="lg">
          <Select value={d.macro ?? ""} onChange={(e) => set({ macro: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Choose a macro…</option>
            {d.macro && !names.macros.some((m) => m.id === d.macro) ? <option value={d.macro}>Macro {d.macro}</option> : null}
            {names.macros.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </Select>
        </Field>
      );
    case "checklists":
      return (
        <div data-testid="checklist-field">
          <p className="text-xs text-slate-500">Each is added once. One that is already on the ticket stays as it is.</p>
          <ChecklistPicker ids={d.checklists} onChange={(checklists) => set({ checklists })} from="the rule" dept={deptPayload(d.dept)} />
        </div>
      );
    case "notify": {
      const id = d.notify.startsWith("user:") ? Number(d.notify.slice(5)) : null;
      return (
        <Field label="Who to tell" help={d.notify === "assignee" ? "With no owner, the team is told." : undefined} size="sm">
          <Select value={d.notify} onChange={(e) => set({ notify: e.target.value })}>
            <option value="">Choose someone…</option>
            <option value="assignee">The owner</option>
            <option value="team">The team</option>
            {id && !people.some((p) => p.id === id) ? <option value={d.notify}>Not on the desk (person {id})</option> : null}
            {people.map((p) => (
              <option key={p.id} value={`user:${p.id}`}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      );
    }
    case "note":
      return (
        <Field label="Internal note" help="Agents see it. The requester doesn't.">
          <Textarea value={d.note} onChange={(e) => set({ note: e.target.value })} className="h-20" maxLength={5000} />
        </Field>
      );
    case "requester":
      return <RequesterAction value={d.requester} onChange={(requester) => set({ requester })} names={choices.requesters} tried={tried} error={error} eventAllowed={REQUESTER_EVENTS.includes(d.event)} />;
    case "copy":
      return <CopyValuesAction rows={d.copies} onChange={(copies) => set({ copies })} fields={choices.copyFields} tried={tried} error={error} />;
    case "stop":
      return <p className="text-sm text-slate-600">When this rule matches, the rules under it {d.kind === "assignment" ? "that say who gets a new ticket " : ""}don&apos;t run on that ticket this time. Without it they run too, and a later one can change what this one did.</p>;
  }
}
