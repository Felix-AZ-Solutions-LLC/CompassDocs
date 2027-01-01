"use client";

// Number boxes for a step's times (1.40.0, STYLEGUIDE §Helpdesk: workflows,
// "How long and how many days"): a box for the number and a list for its
// unit or direction. They replaced lists of ready-made amounts, which
// showed the wrong one for a stored amount they didn't hold ("30 days
// before" read "10 days before") and had no way to say a month.
//
//   <HoursField>   a delay in hours or days (a wait, a due, a reminder);
//                  a business day is eight hours, a calendar day 24.
//   <OffsetField>  days before or after a date in the form, or on the day.
//
// The box keeps what is typed while it is typed: an empty or impossible
// number says so under the box and leaves the step as it was.

import { useEffect, useState } from "react";
import { Field, Select, TextInput, rangeError } from "@/components/form";
import type { HdCountMode } from "@/lib/helpdesk/business-waits-shared";
import type { HdFormField } from "@/lib/helpdesk/types";
import { dayHours } from "./model";

/** What was typed, kept while it can't be used yet; follows the step when that changes underneath (an Undo). */
function useTyped(value: number) {
  const [raw, setRaw] = useState(String(value));
  useEffect(() => setRaw((r) => (r !== "" && Number(r) === value ? r : String(value))), [value]);
  return [raw, setRaw] as const;
}

export function HoursField({
  label,
  hours,
  mode,
  max,
  onChange,
}: {
  label: string;
  hours: number;
  mode: HdCountMode;
  /** The most hours the step may hold (lib/helpdesk/workflows WORKFLOW_LIMITS). */
  max: number;
  onChange: (hours: number) => void;
}) {
  const perDay = dayHours(mode);
  const [unit, setUnit] = useState<"hours" | "days">(hours % perDay === 0 ? "days" : "hours");
  // A stored amount that isn't whole days is always shown in hours.
  const days = unit === "days" && hours % perDay === 0;
  const per = days ? perDay : 1;
  const [raw, setRaw] = useTyped(hours / per);
  const top = Math.floor(max / per);
  const error = rangeError(raw, 1, top);
  return (
    <Field label={label} error={error}>
      <span className="flex gap-2">
        <TextInput
          type="number"
          inputMode="numeric"
          min={1}
          max={top}
          step={1}
          aria-label={label}
          className="w-24 shrink-0"
          hasError={!!error}
          value={raw}
          onChange={(e) => {
            const v = e.target.value;
            setRaw(v);
            if (!rangeError(v, 1, top)) onChange(Number(v) * per);
          }}
        />
        <Select
          aria-label={`${label}: hours or days`}
          value={days ? "days" : "hours"}
          onChange={(e) => {
            const to = e.target.value as "hours" | "days";
            const n = Math.max(1, Math.round(hours / per));
            setUnit(to);
            onChange(to === "days" ? Math.min(n, Math.floor(max / perDay)) * perDay : n);
          }}
        >
          <option value="hours">{mode === "business" ? "business hours" : "hours"}</option>
          <option value="days">{mode === "business" ? "business days" : "days"}</option>
        </Select>
      </span>
    </Field>
  );
}

type Direction = "before" | "on" | "after";

export function OffsetField({
  legend,
  offset,
  field,
  dates,
  max,
  note,
  onChange,
}: {
  /** "Due", "Wait until". */
  legend: string;
  /** Days before (negative) or after the date; 0 = on the day. */
  offset: number;
  field: string;
  dates: HdFormField[];
  max: number;
  note?: React.ReactNode;
  onChange: (next: { field: string; offset: number }) => void;
}) {
  const dir: Direction = offset < 0 ? "before" : offset > 0 ? "after" : "on";
  const [raw, setRaw] = useTyped(Math.abs(offset));
  const error = dir === "on" ? undefined : rangeError(raw, 1, max);
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium text-slate-700">{legend}</legend>
      <span className="flex gap-2">
        {dir !== "on" && (
          <TextInput
            type="number"
            inputMode="numeric"
            min={1}
            max={max}
            step={1}
            aria-label="How many days"
            className="w-24 shrink-0"
            hasError={!!error}
            value={raw}
            onChange={(e) => {
              const v = e.target.value;
              setRaw(v);
              if (!rangeError(v, 1, max)) onChange({ field, offset: dir === "after" ? Number(v) : -Number(v) });
            }}
          />
        )}
        <Select
          aria-label="Before, on or after the date"
          value={dir}
          onChange={(e) => {
            const to = e.target.value as Direction;
            const n = Math.abs(offset) || 1;
            onChange({ field, offset: to === "on" ? 0 : to === "after" ? n : -n });
          }}
        >
          <option value="before">days before</option>
          <option value="on">on the day of</option>
          <option value="after">days after</option>
        </Select>
      </span>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <Select aria-label="The date" value={field} onChange={(e) => onChange({ field: e.target.value, offset })}>
        {!dates.some((f) => f.key === field) && <option value={field}>{field ? "A question that is no longer on the form" : "Choose a date"}</option>}
        {dates.map((f) => (
          <option key={f.key} value={f.key}>
            {f.label}
          </option>
        ))}
      </Select>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </fieldset>
  );
}
