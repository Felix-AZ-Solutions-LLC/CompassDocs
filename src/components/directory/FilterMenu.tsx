"use client";

// The Directory's one Filter button and the chips it leaves (1.29.12, lib/directory-filters). Every field with
// sections or a list of values, several at once; each value says how many people it would show.

import { useId, useRef, useState } from "react";
import { ChevronDown, ListFilter as FilterIcon, X } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { SectionEmpty, TextInput } from "@/components/form";
import { Popover } from "@/components/Popover";
import { filterChoices, filterCount, withFilter, type DirectoryFilters } from "@/lib/directory-filters";
import { displayValue, type FieldLike, type PersonLike } from "@/lib/directory-display";
import { fold } from "@/lib/people-search";

/** Past this many values in all, a box finds one. */
const FIND_FROM = 12;

export function FilterMenu({ found, filters, fields, onChange }: { found: PersonLike[]; filters: DirectoryFilters; fields: FieldLike[]; onChange: (next: DirectoryFilters) => void }) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const n = filterCount(filters);
  const groups = open ? filterChoices(found, filters, fields) : [];
  const many = groups.reduce((s, g) => s + g.choices.length, 0) > FIND_FROM;
  const wanted = fold(find);
  const shown = groups.map((g) => ({ ...g, choices: g.choices.filter((c) => !wanted || c.on || fold(c.label).includes(wanted)) })).filter((g) => g.choices.length);
  return (
    <div className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => { setFind(""); setOpen((o) => !o); }}
        className={buttonClass("secondary", "md", "px-3!")}
      >
        <FilterIcon className="h-4 w-4" aria-hidden /> Filter{n > 0 && <span className={chipClass("accent", "sm")}><span className="sr-only">, </span>{n}<span className="sr-only"> on</span></span>}
        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="dialog" label="Filter people" width="w-72" padding="p-2" className="max-h-96 overflow-y-auto">
        {many && <TextInput value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a filter" placeholder="Find a filter…" autoComplete="off" className="mb-1" />}
        {groups.length === 0 && <SectionEmpty className="px-2 py-1.5">Nobody here has anything to filter by.</SectionEmpty>}
        {groups.length > 0 && shown.length === 0 && <SectionEmpty className="px-2 py-1.5">No filter is called that.</SectionEmpty>}
        {shown.map(({ field, choices }) => (
          <div key={field.key} role="group" aria-labelledby={`${id}-${field.key}`} className="pb-1">
            <p id={`${id}-${field.key}`} className="px-2 pb-0.5 pt-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">{field.label}</p>
            {choices.map((c) => (
              <label key={c.value} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                <input type="checkbox" checked={c.on} onChange={(e) => onChange(withFilter(filters, field.key, c.value, e.target.checked))} />
                <span className="min-w-0 flex-1 wrap-anywhere">{c.label}</span>
                <span className="text-xs tabular-nums text-slate-500">{c.count}</span>
              </label>
            ))}
          </div>
        ))}
      </Popover>
    </div>
  );
}

export function FilterChips({ filters, fields, onChange }: { filters: DirectoryFilters; fields: FieldLike[]; onChange: (next: DirectoryFilters) => void }) {
  const chips = Object.entries(filters).flatMap(([key, values]) => {
    const field = fields.find((f) => f.key === key);
    return field ? values.map((value) => ({ key, value, text: `${field.label}: ${displayValue({ ...field, multi: 0 }, value)}` })) : [];
  });
  if (!chips.length) return null;
  return (
    <>
      {chips.map((c) => (
        <button
          key={`${c.key}.${c.value}`}
          type="button"
          onClick={() => onChange(withFilter(filters, c.key, c.value, false))}
          aria-label={`Remove filter ${c.text}`}
          className={chipClass("accent", "md", "max-w-full py-1! hover:bg-compass-100")}
        >
          <span className="truncate">{c.text}</span>
          <X className="h-3 w-3 shrink-0" aria-hidden />
        </button>
      ))}
      {chips.length > 1 && (
        <button type="button" onClick={() => onChange({})} className="text-xs font-medium text-compass-600 hover:underline">
          Clear all
        </button>
      )}
    </>
  );
}
