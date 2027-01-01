"use client";

// The grip of a line or a stage (1.42.0): hold it to drag, press it for the
// menu of places, which is how the keyboard moves things.

import { useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, CornerDownRight, GripVertical } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { MenuItem, MenuSeparator, Popover } from "@/components/Popover";
import type { useDrag } from "./use-drag";

export function OutlineGrip({
  name,
  drag,
  justDropped,
  up,
  down,
  places = [],
}: {
  name: string;
  drag: ReturnType<ReturnType<typeof useDrag>["grip"]>;
  justDropped: () => boolean;
  up?: () => void;
  down?: () => void;
  /** Stages it can go to. */
  places?: { key: string; label: ReactNode; go: () => void }[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const act = (fn?: () => void) => {
    setOpen(false);
    ref.current?.focus();
    fn?.();
  };
  return (
    <span className="relative shrink-0 print:hidden">
      <button
        ref={ref}
        type="button"
        data-grip
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Move ${name}`}
        data-tt={open ? undefined : "Drag to move, or click for the menu"}
        {...drag}
        onClick={() => !justDropped() && setOpen((o) => !o)}
        className={`${iconButtonClass("quiet", "sm")} cursor-grab touch-none text-slate-400 hover:text-slate-500 focus-visible:text-slate-500 active:cursor-grabbing`}
      >
        <GripVertical aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} role="menu" label={`Move ${name}`} width="w-60">
        <MenuItem icon={<ArrowUp />} disabled={!up} onClick={() => act(up)}>
          Move up
        </MenuItem>
        <MenuItem icon={<ArrowDown />} disabled={!down} onClick={() => act(down)}>
          Move down
        </MenuItem>
        {places.length > 0 && <MenuSeparator />}
        {places.map((p) => (
          <MenuItem key={p.key} icon={<CornerDownRight />} onClick={() => act(p.go)}>
            To {p.label}
          </MenuItem>
        ))}
      </Popover>
    </span>
  );
}
