"use client";

// The Insert menu (1.29.4; STYLEGUIDE §The editor's tools): every block, by
// name, in groups. The same list as "/" (insert-items.ts).

import { useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { MenuItem, Popover } from "@/components/Popover";
import { grouped, type InsertItem } from "./insert-items";

export function InsertMenu({
  items,
  onPick,
  hint,
  tight = false,
}: {
  items: InsertItem[];
  onPick: (item: InsertItem) => void;
  hint?: string;
  /** A phone's row: the word alone, so the tools stay on one line. */
  tight?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <div className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={buttonClass("secondary", "sm", tight ? "px-2!" : "")}
      >
        {!tight && <Plus className="h-4 w-4" aria-hidden />} Insert {!tight && <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="menu" label="Insert" align="end" width="w-60" className="max-h-[70vh] overflow-y-auto">
        {grouped(items).map((g) => (
          <div key={g.group} role="group" aria-label={g.group} className="py-0.5">
            <div aria-hidden className="px-2 pb-0.5 pt-1.5 text-2xs font-semibold uppercase tracking-wider text-slate-500">
              {g.group}
            </div>
            {g.items.map((i) => (
              <MenuItem
                key={i.key}
                icon={<i.Icon />}
                onClick={() => {
                  setOpen(false);
                  onPick(i);
                }}
              >
                {i.label}
              </MenuItem>
            ))}
          </div>
        ))}
        {hint && <p className="border-t border-slate-100 px-2 pb-1 pt-1.5 text-2xs text-slate-500">{hint}</p>}
      </Popover>
    </div>
  );
}
