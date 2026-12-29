"use client";

// The Directory's View menu (1.29.12): what used to be three selects and a Columns button in the toolbar. Each view
// shows only what it has: sections in List and Cards, the grouping in Groups, the columns in Table.

import { useRef, useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { Field, Select } from "@/components/form";
import { Popover } from "@/components/Popover";
import { NAME_SORT_KEYS, type NameSortMode } from "@/lib/directory-display";

type Choice = { key: string; label: string };

export function ViewMenu({
  sections,
  group,
  names,
  columns,
}: {
  sections?: { value: string; options: Choice[]; onChange: (key: string) => void };
  group?: { value: string; options: Choice[]; onChange: (key: string) => void };
  names: { value: NameSortMode; onChange: (mode: string) => void };
  /** `count`: how many people have a value. */
  columns?: { value: string[]; options: Choice[]; count: (key: string) => number; onChange: (keys: string[]) => void; onReset: () => void };
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <div className="relative">
      <button ref={btn} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={buttonClass("secondary", "md", "px-3!")}>
        <SlidersHorizontal className="h-4 w-4" aria-hidden /> View <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="dialog" label="View" align="end" width="w-72" padding="p-3" className="max-h-[28rem] space-y-3 overflow-y-auto">
        {sections && sections.options.length > 0 && (
          <Field label="Sections">
            <Select value={sections.value} onChange={(e) => sections.onChange(e.target.value)} className="w-full">
              <option value="">No sections</option>
              {sections.options.map((o) => <option key={o.key} value={o.key}>By {o.label}</option>)}
            </Select>
          </Field>
        )}
        {group && group.options.length > 0 && (
          <Field label="Group by">
            <Select value={group.value} onChange={(e) => group.onChange(e.target.value)} className="w-full">
              {group.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Sort names by">
          <Select value={names.value} onChange={(e) => names.onChange(e.target.value)} className="w-full">
            <option value="full">Full name</option>
            {NAME_SORT_KEYS.map((k) => <option key={k.key} value={k.key.slice("name:".length)}>{k.label}</option>)}
          </Select>
        </Field>
        {columns && (
          <fieldset>
            <legend className="mb-1 text-xs font-medium text-slate-500">Columns</legend>
            {columns.options.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-sm px-1 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={columns.value.includes(c.key)}
                  onChange={(e) => {
                    const next = e.target.checked ? [...columns.value, c.key] : columns.value.filter((x) => x !== c.key);
                    if (next.length) columns.onChange(next);
                  }}
                />
                <span className="flex-1">{c.label}</span>
                <span className="text-xs tabular-nums text-slate-500" data-tt="How many people have a value">{open ? columns.count(c.key) : ""}</span>
              </label>
            ))}
            <button type="button" className="mt-1 text-xs font-medium text-compass-600 hover:underline" onClick={columns.onReset}>Reset to defaults</button>
          </fieldset>
        )}
      </Popover>
    </div>
  );
}
