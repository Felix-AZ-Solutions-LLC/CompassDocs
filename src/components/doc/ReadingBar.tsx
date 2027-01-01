"use client";

// The small bar at the bottom of a document being read (1.37.0): Contents,
// Aa, and which section you are in. It sticks to the bottom of the page and
// takes its own room after the last line, so it never covers the end. With
// fewer than two headings there is nothing to go through, so there is no bar
// (Aa is above the sheet as well). Not printed.

import { useEffect, useRef, useState } from "react";
import { TableOfContents, X } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { useHeadings, type TocItem } from "@/components/DocToc";
import { Popover } from "@/components/Popover";
import { OVER_THE_BAR, ReadingOptions } from "./ReadingOptions";

const BUTTON = "read-bar-button";

export function ReadingBar({ title }: { title: string }) {
  const { items, active } = useHeadings(title);
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const at = Math.max(0, items.findIndex((i) => i.id === active));
  if (items.length < 2) return null;

  function close() {
    setOpen(false);
    btn.current?.focus();
  }
  return (
    <div className="read-bar" role="group" aria-label="Reading">
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={BUTTON}
      >
        <TableOfContents aria-hidden />
        Contents
      </button>
      <ReadingOptions className={BUTTON} up />
      <span className="read-bar-place">
        <span className="sr-only">Section </span>
        {at + 1} of {items.length}
      </span>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={btn}
        label="Contents"
        side="top"
        width="w-[min(22rem,calc(100vw-1.5rem))]"
        padding="p-0"
        className={`text-left ${OVER_THE_BAR}`}
      >
        <Contents items={items} active={active} onClose={close} onGo={() => setOpen(false)} />
      </Popover>
    </div>
  );
}

function Contents({ items, active, onClose, onGo }: { items: TocItem[]; active: string; onClose: () => void; onGo: () => void }) {
  const box = useRef<HTMLElement>(null);
  const top = Math.min(...items.map((i) => i.level));
  // Opens where the reader is: the keyboard on that line, and the line in sight.
  useEffect(() => {
    const here = box.current?.querySelector<HTMLElement>('[aria-current="location"]') ?? box.current?.querySelector("a");
    here?.focus({ preventScroll: true });
    here?.scrollIntoView?.({ block: "nearest" });
  }, []);

  /** The address and the scrolling are the link's own; the keyboard goes along. */
  function go(id: string) {
    onGo();
    requestAnimationFrame(() => {
      const heading = document.getElementById(id);
      if (!heading) return;
      if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    });
  }
  return (
    <div className="flex max-h-[min(28rem,calc(var(--pane-h,100vh)-9rem))] flex-col">
      <div className="flex items-center justify-between gap-2 py-2 pl-4 pr-2">
        <h2 className="text-sm font-semibold text-slate-900">On this page</h2>
        <button type="button" onClick={onClose} aria-label="Close" data-tt="Close" className={iconButtonClass("quiet", "sm", "pointer-coarse:h-11 pointer-coarse:w-11")}>
          <X aria-hidden />
        </button>
      </div>
      <nav ref={box} aria-label="Table of contents" className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-4">
        <ol className="border-l border-slate-200">
          {items.map((it) => {
            const current = it.id === active;
            return (
              <li key={it.id}>
                <a
                  href={`#${it.id}`}
                  onClick={() => go(it.id)}
                  aria-current={current ? "location" : undefined}
                  style={{ paddingLeft: `${0.75 + (it.level - top) * 0.875}rem` }}
                  className={`-ml-px flex items-center border-l-2 py-1.5 pr-2 text-sm leading-snug pointer-coarse:min-h-11 ${
                    current ? "border-compass-500 font-medium text-compass-700" : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
                  }`}
                >
                  <span className="min-w-0 break-words">{it.text}</span>
                </a>
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
