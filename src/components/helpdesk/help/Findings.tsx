"use client";

// What a "search finds everything" box shows (1.29.7, the approved mock-up):
// one card right under the box, not a floating panel, with the matching
// request forms first (**Request**), then the pages (**Guides** or
// **Articles**), then **Send a request about "…"** under a hairline. Get help
// (KbSearch) and the customer portal's Help Center (HelpSearch) share it; what
// goes in is each one's own search, under its own rights.
//
// The ARIA combobox pattern: focus stays in the box, the arrows move the
// active option (aria-activedescendant), Enter opens it, Escape closes the
// card. Each option is a real link, so a middle click still opens a tab.

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Send, type LucideIcon } from "lucide-react";
import { EYEBROW_TEXT } from "@/components/Heading";

export interface FoundItem {
  key: string;
  kind: "form" | "page" | "send";
  title: string;
  /** "Usually 3 days", "IT handbook · 2 min read". */
  meta?: string;
  icon: LucideIcon;
  href: string;
}

/** The last row: what was typed, as a request of its own. */
export function sendItem(q: string, href: string): FoundItem {
  return { key: "send", kind: "send", title: `Send a request about “${q}”`, icon: Send, href };
}

/** Which option the arrows are on, and the box's keys. `count` options are showing while `show`. */
export function useActiveOption({ show, count, open, close, pick, first = false }: { show: boolean; count: number; open: () => void; close: () => void; pick: (i: number) => void; /** Enter opens the first option unless another is chosen. */ first?: boolean }) {
  const [chosen, setActive] = useState(-1);
  const active = !show || count === 0 ? -1 : chosen >= 0 && chosen < count ? chosen : first ? 0 : -1;
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      if (!show) return;
      e.preventDefault();
      setActive(-1);
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!show) return open();
      if (!count) return;
      e.preventDefault();
      setActive(e.key === "ArrowDown" ? (active + 1) % count : active <= 0 ? count - 1 : active - 1);
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      pick(active);
    }
  }
  return { active, setActive, onKeyDown };
}

const GROUP = { form: "Request", send: "Send a request" } as const;

export function Findings({
  id,
  label,
  items,
  active,
  pages = "Guides",
  onActive,
  onPick,
}: {
  /** The listbox's id (aria-controls of the box); options are `${id}-0`… */
  id: string;
  label: string;
  items: FoundItem[];
  active: number;
  /** What the pages are called here. */
  pages?: string;
  onActive: (i: number) => void;
  /** A plain click or Enter; the link itself navigates. */
  onPick: (item: FoundItem) => void;
}) {
  const groups = (["form", "page", "send"] as const).map((kind) => ({ kind, rows: items.map((item, i) => ({ item, i })).filter((r) => r.item.kind === kind) })).filter((g) => g.rows.length);
  return (
    // mousedown is held back so a click never takes the focus out of the box (which closes the card).
    <div id={id} role="listbox" aria-label={label} className={items.length ? "p-1.5" : "hidden"} onMouseDown={(e) => e.preventDefault()}>
      {groups.map((g, n) => (
        <div key={g.kind} role="group" aria-label={g.kind === "page" ? pages : GROUP[g.kind]} className={n > 0 && g.kind === "send" ? "mt-1.5 border-t border-slate-100 pt-1.5" : ""}>
          {g.kind !== "send" && (
            <p className={`${EYEBROW_TEXT} px-2.5 pb-1 pt-1.5`} aria-hidden>
              {g.kind === "page" ? pages : GROUP.form}
            </p>
          )}
          {g.rows.map(({ item, i }) => {
            const on = i === active;
            const Icon = item.icon;
            return (
              <Link
                key={item.key}
                id={`${id}-${i}`}
                href={item.href}
                role="option"
                aria-selected={on}
                tabIndex={-1}
                data-kind={item.kind}
                onClick={() => onPick(item)}
                onMouseMove={() => on || onActive(i)}
                className={`flex min-h-11 items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm ${on ? "bg-compass-50" : "hover:bg-slate-50"}`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${item.kind === "page" ? "text-slate-500" : "text-compass-600"}`} aria-hidden />
                <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
                  <span className={`block min-w-0 truncate text-slate-900 sm:flex-1 ${item.kind === "page" ? "" : "font-semibold"}`}>{item.title}</span>
                  {item.meta && <span className="block min-w-0 truncate text-xs text-slate-500 sm:max-w-[45%] sm:shrink-0">{item.meta}</span>}
                </span>
                {item.kind === "form" && <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}
