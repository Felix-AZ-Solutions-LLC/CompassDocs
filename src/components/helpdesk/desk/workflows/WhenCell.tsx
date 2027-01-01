"use client";

// When a line is due (1.42.0, STYLEGUIDE §The workflow outline): a quiet
// button with the day on it. It opens one number and one list ("days before
// the start date", "hours after it starts"), the number first, so typing 7
// on the button and pressing Enter is the whole of it. A wait says when it
// ends and an approval when it reminds, in the same place. The same form
// sets several selected steps at once.

import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { Popover } from "@/components/Popover";
import { Button } from "@/components/Button";
import { Select, TextInput, rangeError } from "@/components/form";
import { countMode } from "@/lib/helpdesk/business-waits-shared";
import type { HdCountDef, HdDueDef, HdFormField } from "@/lib/helpdesk/types";
import { useBuilder } from "./builder-context";
import { dateFields, dayHours } from "./model";
import { setDue, type LineStep } from "./outline";
import { whenText } from "./who-text";
import { CELL, typed } from "./WhoCell";

/** lib/helpdesk/workflows WORKFLOW_LIMITS. */
const MAX = { days: 365, hours: 8760, remind: 720 };

/** The list's values: "none", "hours", "days", or "before:start", "on:start", "after:start". */
type Unit = string;
interface Pick {
  unit: Unit;
  n: number;
}

const takes = (k: LineStep["kind"]): k is "task" | "wait" | "approval" => k === "task" || k === "wait" || k === "approval";

function dueOf(s: LineStep): HdDueDef | undefined {
  if (s.kind === "task") return s.due;
  if (s.kind === "wait") return s.until;
  if (s.kind === "approval") return s.remind_after_hours ? { after_hours: s.remind_after_hours } : undefined;
}

function toPick(d: HdDueDef | undefined, perDay: number): Pick | null {
  if (!d) return null;
  if ("after_hours" in d) return d.after_hours % perDay === 0 ? { unit: "days", n: d.after_hours / perDay } : { unit: "hours", n: d.after_hours };
  const n = d.offset_days ?? 0;
  return { unit: `${n < 0 ? "before" : n > 0 ? "after" : "on"}:${d.field}`, n: Math.abs(n) || 1 };
}

function toDue(p: Pick, perDay: number): HdDueDef | undefined {
  if (p.unit === "none") return undefined;
  if (p.unit === "hours") return { after_hours: p.n };
  if (p.unit === "days") return { after_hours: p.n * perDay };
  const [dir, field] = [p.unit.slice(0, p.unit.indexOf(":")), p.unit.slice(p.unit.indexOf(":") + 1)];
  // 0 days before is the day itself.
  return dir === "on" || !p.n ? { field } : { field, offset_days: dir === "before" ? -p.n : p.n };
}

/** The step with this date on it, whatever its kind. */
export function withWhen(s: LineStep, d: HdDueDef | undefined): LineStep {
  if (s.kind !== "approval") return setDue(s, d);
  const { remind_after_hours: _was, count, count_team_id, ...rest } = s as typeof s & HdCountDef;
  if (!d || !("after_hours" in d)) return rest as LineStep;
  return { ...rest, remind_after_hours: Math.min(d.after_hours, MAX.remind), ...(count ? { count } : {}), ...(count_team_id ? { count_team_id } : {}) } as LineStep;
}

const maxOf = (kind: LineStep["kind"], unit: Unit, perDay: number) => {
  const top = kind === "approval" ? MAX.remind : MAX.hours;
  return unit === "hours" ? top : unit === "days" ? Math.floor(top / perDay) : MAX.days;
};

export function WhenForm({
  kind,
  form,
  start,
  mode,
  first = "",
  onSet,
  onCount,
}: {
  kind: "task" | "wait" | "approval";
  form: HdFormField[];
  /** What it is now, or what a first number would most likely be. */
  start: { due: HdDueDef | undefined; like: Unit };
  mode: "calendar" | "business";
  first?: string;
  onSet: (d: HdDueDef | undefined) => void;
  /** Opens the line's settings, where what counts is chosen. */
  onCount?: () => void;
}) {
  const perDay = dayHours(mode);
  const was = toPick(start.due, perDay);
  const [unit, setUnit] = useState<Unit>(was?.unit ?? (kind === "approval" ? "days" : start.like));
  const [raw, setRaw] = useState(/^\d$/.test(first) ? first : was ? String(was.unit.startsWith("on:") ? 0 : was.n) : "1");
  const num = useRef<HTMLInputElement>(null);
  const dates = dateFields(form);
  const dated = unit.includes(":");
  const onDay = unit.startsWith("on:");
  const needs = unit !== "none" && !onDay;
  const max = maxOf(kind, unit, perDay);
  const error = needs ? rangeError(raw, dated ? 0 : 1, max) : undefined;
  useEffect(() => {
    const el = num.current;
    el?.focus({ preventScroll: true });
    if (!/^\d$/.test(first)) el?.select();
  }, [first]);
  const gone = dated && !dates.some((f) => f.key === unit.slice(unit.indexOf(":") + 1));
  const set = () => {
    if (!error && !gone) onSet(toDue({ unit, n: Number(raw) || 0 }, perDay));
  };
  const word = mode === "business" ? "business " : "";
  const after = kind === "wait" ? "" : kind === "approval" ? " without an answer" : " after it starts";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        set();
      }}
    >
      <p className="mb-2 text-sm font-medium text-slate-700">{kind === "wait" ? "Wait" : kind === "approval" ? "Remind them" : "Due"}</p>
      <div className="flex gap-2">
        {needs && (
          <TextInput ref={num} dense type="number" inputMode="numeric" min={dated ? 0 : 1} max={max} step={1} aria-label="How many" className="w-20 shrink-0" value={raw} hasError={!!error} onChange={(e) => setRaw(e.target.value)} />
        )}
        <Select
          dense
          aria-label="Before or after what"
          value={unit}
          hasError={gone}
          onChange={(e) => {
            const to = e.target.value;
            // From the day itself to before or after it, a number again.
            if (!to.startsWith("on:") && (raw === "0" || raw === "")) setRaw("1");
            setUnit(to);
            if (to === "none" || to.startsWith("on:")) onSet(toDue({ unit: to, n: 0 }, perDay));
            else requestAnimationFrame(() => num.current?.select());
          }}
        >
          {kind === "task" && <option value="none">No due date</option>}
          {kind === "approval" && <option value="none">No reminder</option>}
          {gone && <option value={unit}>A date that is no longer on the form</option>}
          {kind !== "approval" &&
            dates.map((f) => (
              <optgroup key={f.key} label={f.label}>
                <option value={`before:${f.key}`}>{`${word}days before`}</option>
                <option value={`on:${f.key}`}>on that day</option>
                <option value={`after:${f.key}`}>{`${word}days after`}</option>
              </optgroup>
            ))}
          <optgroup label={kind === "wait" ? "For a while" : kind === "approval" ? "After asking" : "After it starts"}>
            <option value="days">{`${word}days${after}`}</option>
            <option value="hours">{`${word}hours${after}`}</option>
          </optgroup>
        </Select>
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {!dates.length && kind !== "approval" && <p className="mt-2 text-xs text-slate-500">To count from a date such as a start date, add a date question to the request form.</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={!!error || gone}>
          Set
        </Button>
        {onCount && unit !== "none" && (
          <Button variant="ghost" size="sm" onClick={onCount}>
            {mode === "business" ? "Counts business time" : "Weekends count"}
          </Button>
        )}
      </div>
    </form>
  );
}

/** What a first number on this line most likely means: as the last line above that has one, else before the form's date. */
export function likely(lines: readonly { step: LineStep }[], key: string | null, form: HdFormField[]): Unit {
  const at = key ? lines.findIndex((l) => l.step.key === key) : lines.length;
  for (let i = at - 1; i >= 0; i--) {
    const s = lines[i].step;
    const d = s.kind === "task" ? s.due : undefined;
    if (d) {
      const u = toPick(d, 24)?.unit ?? "";
      return u.startsWith("on:") ? `after:${u.slice(3)}` : u === "hours" ? "days" : u;
    }
  }
  const f = dateFields(form)[0];
  return f ? `before:${f.key}` : "days";
}

const ASKS = { task: "When it is due", wait: "How long it waits", approval: "When they are reminded" } as const;

export function WhenCell({ step, name, bad, onCount }: { step: LineStep; name: string; bad?: string; onCount: () => void }) {
  const b = useBuilder();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState("");
  if (!takes(step.kind)) return null;
  const kind = step.kind;
  const text = whenText(step, b.form);
  if (b.readOnly) return text ? <p className="px-2 text-sm text-slate-700">{text}</p> : null;
  const none = kind === "approval" ? "No reminder" : "No due date";
  return (
    <div className="relative min-w-0">
      <button
        ref={ref}
        type="button"
        data-cell="when"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${ASKS[kind]}, ${name}: ${text || none}`}
        aria-describedby={bad}
        onClick={() => {
          setFirst("");
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          const c = typed(e);
          if (!c || open || !/\d/.test(c)) return;
          e.preventDefault();
          setFirst(c);
          setOpen(true);
        }}
        className={`${CELL} ${bad ? "border-red-300! text-red-600!" : !text ? "text-slate-500!" : ""}`}
      >
        <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400 @max-2xl:hidden" aria-hidden />
        <span className="min-w-0 flex-1 @2xl:truncate">{text || none}</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} align="end" label={`${ASKS[kind]}: ${name}`} width="w-80" padding="p-3">
        <WhenForm
          kind={kind}
          form={b.form}
          start={{ due: dueOf(step), like: likely(b.outline.lines, step.key, b.form) }}
          mode={countMode(step as HdCountDef)}
          first={first}
          onSet={(d) => {
            setOpen(false);
            ref.current?.focus();
            b.edit([step.key], (s) => withWhen(s, d));
          }}
          onCount={() => {
            setOpen(false);
            onCount();
          }}
        />
      </Popover>
    </div>
  );
}
