"use client";

// Type "/" to insert anything (1.29.4; STYLEGUIDE §The editor's tools): the
// Insert menu's own list, narrowed by what is typed. It opens only for a "/"
// that was just typed where a word could start (slash.ts), closes as soon as
// nothing matches, and Escape leaves the text as typed. The keyboard stays in
// the text all along; the choice is told to screen readers through
// aria-activedescendant.

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { findInsert, type InsertItem } from "./insert-items";
import { slashTrigger, type SlashTrigger } from "./slash";

const SHOWN = 40;

export function SlashMenu({ editor, items, onPick }: { editor: Editor; items: InsertItem[]; onPick: (item: InsertItem) => void }) {
  const [trigger, setTrigger] = useState<SlashTrigger | null>(null);
  const [sel, setSel] = useState(0);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  /** The "/" that Escape was pressed on: it stays text. */
  const dismissed = useRef<number | null>(null);
  const id = useId();

  const typed = trigger?.typed;
  const found = useMemo(() => (typed === undefined ? [] : findInsert(items, typed).slice(0, SHOWN)), [items, typed]);
  const open = trigger !== null && found.length > 0;

  useEffect(() => {
    const check = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      const t = editor.isFocused ? slashTrigger(editor.state) : null;
      if (!t) dismissed.current = null;
      setTrigger((was) => {
        // Moving the caret behind a "/" that was there already opens nothing.
        if (!t || dismissed.current === t.from || (!was && !transaction.docChanged)) return null;
        return was && was.from === t.from && was.typed === t.typed ? was : t;
      });
    };
    const close = () => setTrigger(null);
    editor.on("transaction", check);
    editor.on("blur", close);
    return () => {
      editor.off("transaction", check);
      editor.off("blur", close);
    };
  }, [editor]);
  useEffect(() => setSel(0), [typed]);

  const pick = useCallback(
    (item: InsertItem) => {
      if (!trigger) return;
      editor.chain().focus().deleteRange({ from: trigger.from, to: editor.state.selection.from }).run();
      setTrigger(null);
      onPick(item);
    },
    [editor, trigger, onPick]
  );

  // Under the "/", above it when there is no room below; it follows the text while the page scrolls.
  const from = trigger?.from;
  useLayoutEffect(() => {
    if (!open || from === undefined) return;
    const place = () => {
      const el = box.current;
      if (!el) return;
      const c = editor.view.coordsAtPos(Math.min(from, editor.state.doc.content.size));
      const { offsetWidth: w, offsetHeight: h } = el;
      const below = c.bottom + 6 + h <= window.innerHeight - 8;
      const above = c.top - 6 - h >= 8;
      setAt({ left: Math.max(8, Math.min(c.left, window.innerWidth - w - 8)), top: below || !above ? c.bottom + 6 : c.top - 6 - h });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [editor, open, from, found.length]);

  // On the capture phase, so the menu has the keys before the text does.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key === "ArrowDown") setSel((s) => (s + 1) % found.length);
      else if (e.key === "ArrowUp") setSel((s) => (s - 1 + found.length) % found.length);
      else if (e.key === "Enter" || e.key === "Tab") pick(found[Math.min(sel, found.length - 1)]);
      else if (e.key === "Escape") {
        dismissed.current = from ?? null;
        setTrigger(null);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, found, sel, pick, from]);

  // The text keeps the focus, so the text is what points at the list.
  const active = Math.min(sel, Math.max(0, found.length - 1));
  useEffect(() => {
    const el = editor.view.dom;
    if (!open) return;
    el.setAttribute("aria-controls", id);
    el.setAttribute("aria-activedescendant", `${id}-${active}`);
    box.current?.querySelector(`[data-n="${active}"]`)?.scrollIntoView({ block: "nearest" });
    return () => {
      el.removeAttribute("aria-controls");
      el.removeAttribute("aria-activedescendant");
    };
  }, [editor, open, active, id]);

  return (
    <>
      <span role="status" className="sr-only">
        {open ? `${found.length} to insert. Arrow keys to choose, Enter to insert.` : ""}
      </span>
      {open && (
        <div
          ref={box}
          data-testid="slash-menu"
          className="fixed z-40 w-72 max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg border border-slate-200 bg-surface shadow-float"
          style={{ left: at?.left ?? 0, top: at?.top ?? 0, visibility: at ? undefined : "hidden" }}
        >
          <ul id={id} role="listbox" aria-label="Insert" className="max-h-72 overflow-y-auto p-1">
            {found.map((i, n) => (
              <li
                key={i.key}
                id={`${id}-${n}`}
                role="option"
                aria-selected={n === active}
                data-n={n}
                // preventDefault keeps the text focused through the click.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(i);
                }}
                onMouseMove={() => setSel(n)}
                className={`flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm ${
                  n === active ? "bg-compass-50 text-compass-700" : "text-slate-700"
                }`}
              >
                <span className="shrink-0 text-slate-400" aria-hidden>
                  <i.Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1 truncate">{i.label}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-slate-100 px-3 py-1 text-2xs text-slate-500">↑↓ to choose · Enter to insert · Esc to keep the text</p>
        </div>
      )}
    </>
  );
}
