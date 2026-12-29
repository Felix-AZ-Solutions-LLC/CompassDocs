"use client";

// A space's pages as a tree (nested pages), and the place to put them in
// order (1.29.5, STYLEGUIDE §A space's page). Each row has the grip of the
// house (GripVertical): a pointer drags it before, after or onto another page;
// clicked, or from the keyboard, it opens the same moves as a menu. The
// server decides (POST /api/documents/[id]/move) and gives back an Undo; the
// row takes its new place at once and goes back if it was refused.
//
// While a filter hides pages there is no grip: "after this one" would be a
// place among pages nobody can see.

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronRight, CornerLeftUp, FolderInput, GripVertical } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { promptDialog } from "@/components/Dialog";
import { pagesChanged } from "@/components/nav/nav-place";
import { MenuItem, Popover } from "@/components/Popover";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { applyMove, dropAt, pageTree, stepBy, type DropWhere, type MoveTo, type PageTree as Tree } from "@/lib/page-order";
import type { DocumentWithSpace } from "@/lib/types";
import { ids, useListParam } from "@/lib/use-list-state";
import { DocRowLink } from "./doc-row";

type Doc = DocumentWithSpace;
interface Over {
  id: number;
  where: DropWhere;
  to: MoveTo;
}

const post = (id: number, body: unknown) =>
  fetch(`/api/documents/${id}/move`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function PageTree({ docs, canMove = false }: { docs: Doc[]; canMove?: boolean }) {
  const router = useRouter();
  // The order on screen: the server's, until a move has been asked for.
  const [shown, setShown] = useState(docs);
  const [drawn, setDrawn] = useState(docs);
  if (drawn !== docs) {
    setDrawn(docs);
    setShown(docs);
  }
  const tree = useMemo(() => pageTree(shown), [shown]);
  const [folded, setFolded] = useListParam("folded", ids());
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<Over | null>(null);

  // The row moves in the page, which drops the focus of the button that asked for it.
  const refocus = useRef<number | null>(null);
  const box = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (refocus.current === null) return;
    box.current?.querySelector<HTMLElement>(`[data-grip="${refocus.current}"]`)?.focus({ preventScroll: false });
    refocus.current = null;
  }, [shown]);

  async function move(d: Doc, to: MoveTo) {
    if (busy) return;
    setBusy(true);
    const before = shown;
    refocus.current = d.id;
    setShown((all) => applyMove(all, d.id, to));
    if (to.parent_id !== null) setFolded((f) => f.filter((x) => x !== to.parent_id));
    const res = await post(d.id, to).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { error?: string; moved?: boolean; undo?: string } | null;
    setBusy(false);
    if (!res?.ok) {
      setShown(before);
      toast("error", data?.error || `Couldn't move "${d.title}".`);
      // Somebody else moved something: show where it all is now.
      if (res?.status === 409) router.refresh();
      return;
    }
    router.refresh();
    pagesChanged();
    if (!data?.moved) return;
    const text = `Moved "${d.title}".`;
    const { undo } = data;
    if (undo) toastUndo(text, () => post(d.id, { undo }), { done: "Moved back.", after: () => pagesChanged() });
    else toast("ok", text);
  }

  async function moveUnder(d: Doc) {
    const places: { value: string; label: string }[] = [];
    const walk = (pages: Doc[], depth: number) => {
      for (const p of pages) {
        if (p.id !== d.parent_id && dropAt(tree, d, p, "under")) places.push({ value: String(p.id), label: `${"– ".repeat(depth)}${p.title}` });
        walk(tree.kids.get(p.id) ?? [], depth + 1);
      }
    };
    walk(tree.roots, 0);
    if (places.length === 0) {
      toast("error", "There is no other page it can go under: pages nest three levels deep.");
      return;
    }
    const to = await promptDialog({
      title: `Move "${d.title}" under another page`,
      body: "Its own sub-pages go with it.",
      label: "Page",
      options: places,
      validate: (v) => (v ? undefined : "Choose a page."),
      confirmLabel: "Move",
    });
    if (to) await move(d, { parent_id: Number(to) });
  }

  function overRow(e: DragEvent<HTMLElement>, d: Doc) {
    const moving = shown.find((x) => x.id === dragging);
    if (!moving) return;
    const box = e.currentTarget.getBoundingClientRect();
    const at = (e.clientY - box.top) / Math.max(1, box.height);
    let where: DropWhere = at < 0.3 ? "before" : at > 0.7 ? "after" : "under";
    const kids = folded.includes(d.id) ? [] : tree.kids.get(d.id) ?? [];
    // Right below a page whose sub-pages are open is above the first of them.
    const to = where === "after" && kids.length > 0 ? (kids[0].id === moving.id ? null : dropAt(tree, moving, kids[0], "before")) : dropAt(tree, moving, d, where);
    if (!to) {
      if (over) setOver(null);
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (over?.id !== d.id || over.where !== where) setOver({ id: d.id, where, to });
  }
  const stop = () => {
    setDragging(null);
    setOver(null);
  };

  const row = (d: Doc) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => overRow(e, d),
    onDrop: (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      const moving = shown.find((x) => x.id === dragging);
      const to = over?.to;
      stop();
      if (moving && to) void move(moving, to);
    },
  });

  return (
    <div className="rounded-xl border border-slate-200 bg-surface p-3">
      <ul ref={box} aria-label="Pages" aria-busy={busy}>
        {tree.roots.map((d) => (
          <TreeRow
            key={d.id}
            d={d}
            tree={tree}
            depth={0}
            folded={folded}
            onToggle={(id) => setFolded((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]))}
            grip={
              canMove
                ? { busy, dragging, over, row, onStart: setDragging, onStop: stop, onMove: (p, to) => void move(p, to), onUnder: (p) => void moveUnder(p) }
                : undefined
            }
          />
        ))}
      </ul>
    </div>
  );
}

interface Grips {
  busy: boolean;
  dragging: number | null;
  over: Over | null;
  row: (d: Doc) => { onDragOver: (e: DragEvent<HTMLElement>) => void; onDrop: (e: DragEvent<HTMLElement>) => void };
  onStart: (id: number) => void;
  onStop: () => void;
  onMove: (d: Doc, to: MoveTo) => void;
  onUnder: (d: Doc) => void;
}

const LINE = "before:pointer-events-none before:absolute before:inset-x-0 before:h-0.5 before:rounded-full before:bg-compass-600 before:content-['']";
const MARK: Record<DropWhere, string> = {
  before: `${LINE} before:-top-px`,
  after: `${LINE} before:-bottom-px`,
  under: "rounded-md bg-compass-50 outline-2 -outline-offset-2 outline-compass-600",
};

function TreeRow({
  d,
  tree,
  depth,
  folded,
  onToggle,
  grip,
}: {
  d: Doc;
  tree: Tree<Doc>;
  depth: number;
  folded: number[];
  onToggle: (id: number) => void;
  grip?: Grips;
}) {
  // A button can't be dragged in every browser, so the row is, once the grip is held.
  const [held, setHeld] = useState(false);
  const kids = tree.kids.get(d.id) ?? [];
  const open = !folded.includes(d.id);
  const mark = grip?.over?.id === d.id ? MARK[grip.over.where] : "";
  return (
    <li>
      <div
        {...grip?.row(d)}
        draggable={held}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", d.title);
          grip?.onStart(d.id);
        }}
        onDragEnd={() => {
          setHeld(false);
          grip?.onStop();
        }}
        className={`group relative flex items-center ${mark} ${grip?.dragging === d.id ? "opacity-50" : ""}`.trim()}
        style={{ paddingLeft: `${depth * 1.25}rem` }}
      >
        {grip && <Grip d={d} tree={tree} grips={grip} onHold={setHeld} />}
        {kids.length > 0 ? (
          <button
            type="button"
            onClick={() => onToggle(d.id)}
            aria-expanded={open}
            data-tt={open ? "Collapse" : "Expand"}
            aria-label={`${open ? "Collapse" : "Expand"} ${d.title}`}
            className={iconButtonClass("quiet", "sm")}
          >
            <ChevronRight className={`transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden />
          </button>
        ) : (
          <span className="w-7 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <DocRowLink d={d} />
        </div>
      </div>
      {open && kids.length > 0 && (
        <ul>
          {kids.map((k) => (
            <TreeRow key={k.id} d={k} tree={tree} depth={depth + 1} folded={folded} onToggle={onToggle} grip={grip} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Grip({ d, tree, grips, onHold }: { d: Doc; tree: Tree<Doc>; grips: Grips; onHold: (on: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const up = stepBy(tree, d, -1);
  const down = stepBy(tree, d, 1);
  const act = (fn: () => void) => {
    setOpen(false);
    ref.current?.focus();
    fn();
  };
  return (
    <span className="relative shrink-0 print:hidden">
      <button
        ref={ref}
        type="button"
        data-grip={d.id}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Move ${d.title}`}
        data-tt={open ? undefined : "Drag to move, or click for the menu"}
        // Not `disabled`: that would drop the focus of the grip that asked. A move meanwhile is ignored.
        aria-disabled={grips.busy || undefined}
        onPointerDown={(e) => onHold(e.pointerType !== "touch")}
        onPointerUp={() => onHold(false)}
        onClick={() => setOpen((o) => !o)}
        className={`${iconButtonClass("quiet", "sm")} cursor-grab text-slate-400 group-hover:text-slate-500 focus-visible:text-slate-500 active:cursor-grabbing`}
      >
        <GripVertical aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} role="menu" label={`Move ${d.title}`} width="w-52">
        <MenuItem icon={<ArrowUp />} disabled={!up} onClick={() => act(() => up && grips.onMove(d, up))}>
          Move up
        </MenuItem>
        <MenuItem icon={<ArrowDown />} disabled={!down} onClick={() => act(() => down && grips.onMove(d, down))}>
          Move down
        </MenuItem>
        <MenuItem icon={<FolderInput />} onClick={() => act(() => grips.onUnder(d))}>
          Move under…
        </MenuItem>
        {d.parent_id !== null && (
          <MenuItem icon={<CornerLeftUp />} onClick={() => act(() => grips.onMove(d, { parent_id: null }))}>
            Move to the top level
          </MenuItem>
        )}
      </Popover>
    </span>
  );
}
