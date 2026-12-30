"use client";

// The grip of a flat list people put in order (1.29.14, STYLEGUIDE §Putting a
// list in order): hold it to drag the row, press it for Move up and Move
// down. `useRowOrder` is the rest: which row is dragged, the line where it
// would land, and the place it asks for by its neighbor.

import { useRef, useState, type DragEvent } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { iconButtonClass } from "./Button";
import { MenuItem, Popover } from "./Popover";

export type Beside = { before: number } | { after: number };

/** The list with one row put beside another. */
export function placed<T extends { id: number }>(rows: T[], id: number, to: Beside): T[] {
  const moving = rows.find((r) => r.id === id);
  const rest = rows.filter((r) => r.id !== id);
  const at = rest.findIndex((r) => r.id === ("before" in to ? to.before : to.after));
  if (!moving || at < 0) return rows;
  rest.splice("before" in to ? at : at + 1, 0, moving);
  return rest;
}

const LINE = "before:pointer-events-none before:absolute before:inset-x-0 before:h-0.5 before:rounded-full before:bg-compass-600 before:content-['']";

/** `movable`: the ids that may move, in the order shown. Only beside one of these can a row go. */
export function useRowOrder(movable: number[], onMove: (id: number, to: Beside) => void) {
  const [held, setHeld] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<{ id: number; where: "before" | "after" } | null>(null);
  const stop = () => {
    setHeld(null);
    setDragging(null);
    setOver(null);
  };
  return {
    row: (id: number) => ({
      draggable: held === id,
      onDragStart: (e: DragEvent<HTMLElement>) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", String(id));
        setDragging(id);
      },
      onDragEnd: stop,
      onDragOver: (e: DragEvent<HTMLElement>) => {
        if (dragging === null || dragging === id || !movable.includes(id)) return setOver(null);
        const box = e.currentTarget.getBoundingClientRect();
        const where = e.clientY - box.top < box.height / 2 ? "before" : "after";
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (over?.id !== id || over.where !== where) setOver({ id, where });
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        const [moving, to] = [dragging, over];
        stop();
        if (moving !== null && to) onMove(moving, to.where === "before" ? { before: to.id } : { after: to.id });
      },
    }),
    rowClass: (id: number) =>
      `relative ${over?.id === id ? `${LINE} ${over.where === "before" ? "before:-top-px" : "before:-bottom-px"}` : ""} ${dragging === id ? "opacity-50" : ""}`.trim(),
    grip: (id: number) => {
      const at = movable.indexOf(id);
      return {
        up: at > 0 ? () => onMove(id, { before: movable[at - 1] }) : undefined,
        down: at >= 0 && at < movable.length - 1 ? () => onMove(id, { after: movable[at + 1] }) : undefined,
        onHold: (on: boolean) => setHeld(on ? id : null),
      };
    },
  };
}

export function OrderGrip({
  id,
  name,
  busy,
  up,
  down,
  onHold,
}: {
  id: number;
  name: string;
  busy?: boolean;
  up?: () => void;
  down?: () => void;
  onHold: (on: boolean) => void;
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
        data-grip={id}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Move ${name}`}
        data-tt={open ? undefined : "Drag to move, or click for the menu"}
        // Not `disabled`: that would drop the focus of the grip that asked. A move meanwhile is ignored.
        aria-disabled={busy || undefined}
        onPointerDown={(e) => onHold(e.pointerType !== "touch")}
        onPointerUp={() => onHold(false)}
        onClick={() => setOpen((o) => !o)}
        className={`${iconButtonClass("quiet", "sm")} cursor-grab text-slate-400 hover:text-slate-500 focus-visible:text-slate-500 active:cursor-grabbing`}
      >
        <GripVertical aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} role="menu" label={`Move ${name}`} width="w-44">
        <MenuItem icon={<ArrowUp />} disabled={!up} onClick={() => act(up)}>
          Move up
        </MenuItem>
        <MenuItem icon={<ArrowDown />} disabled={!down} onClick={() => act(down)}>
          Move down
        </MenuItem>
      </Popover>
    </span>
  );
}
