"use client";

// Tabs in the installed desk app (1.29.8, STYLEGUIDE §Helpdesk: desk
// notifications and the desk app, "Open tickets"). A slim strip under the
// top bar: the desk itself, then a tab per ticket the agent opened with a
// Ctrl/⌘-click, a middle click or "Open in a new tab". Only in the app on a
// computer: a browser has tabs of its own, and so does the app where the
// browser gives it real ones (display-mode: tabbed).
//
// A tab is a link (./desk-tabs): one ticket is mounted at a time. Its reply
// is the ticket's kept draft; where it was scrolled is put back here.
// An app window without the browser's Back and Reload (installed before
// 1.29.8 and not updated yet, or Safari's) gets them at the strip's start.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, LifeBuoy, RotateCw, X } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { toast } from "@/components/Toasts";
import { DeskLink } from "../DeskLink";
import { appMode, readPlatform, type AppMode } from "../pwa/platform";
import { MAX_TABS, afterClose, readTabs, seen, tabsKey, ticketOf, withTab, writeTabs, type TicketTab } from "./desk-tabs";

const COMPUTERS = new Set(["windows", "macos", "linux", "chromeos"]);
const NONE: TicketTab[] = [];

// One list for the page: the strip, and "Open in a new tab" in a ticket's menu.
let owner = 0;
let list: TicketTab[] = NONE;
let on = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

function save(next: TicketTab[]) {
  if (next === list) return;
  list = next;
  writeTabs(owner, next);
  changed();
}

/** Open a ticket in a tab, behind the page on screen. */
export function openTicketTab(href: string, title = "", ref = ""): void {
  const next = withTab(list, href, title, ref);
  if (next === "full") toast("error", `You can keep ${MAX_TABS} tickets open. Close one first.`);
  else save(next);
}

/** Whether this window shows the strip (the ticket menu's "Open in a new tab" is offered only then). */
export const useTicketTabsOn = (): boolean => useSyncExternalStore(subscribe, () => on, () => false);

/** The ticket on screen has loaded: its tab, when it has one, knows its subject. */
export function useTicketTabTitle(n: number, title: string | undefined, ref = ""): void {
  useEffect(() => {
    if (title) save(list.map((t) => (t.n === n && (t.title !== title || (ref && t.ref !== ref)) ? { ...t, title, ...(ref ? { ref } : {}) } : t)));
  }, [n, title, ref]);
}

/** Where each open ticket was scrolled: the conversation's own scroll, or the page's on a narrow window. */
const places = new Map<number, [number, number]>();
const scrollers = (): (Element | null)[] => {
  const pane = document.querySelector('[data-testid="ticket-conversation-pane"]');
  return [pane, pane?.closest("article") ?? null];
};

export function TicketTabs({ userId }: { userId: number }) {
  const [mode, setMode] = useState<AppMode | null>(null);
  useEffect(() => {
    const m = appMode();
    if (m && COMPUTERS.has(readPlatform(false).os)) setMode(m);
  }, []);
  // "tabbed": the browser's own tabs do all this.
  return mode && mode !== "tabbed" ? <Strip userId={userId} buttons={mode !== "minimal-ui"} /> : null;
}

function Strip({ userId, buttons }: { userId: number; buttons: boolean }) {
  const router = useRouter();
  const pathname = usePathname() || "/desk";
  const query = useSearchParams().toString();
  const here = query ? `${pathname}?${query}` : pathname;
  const current = ticketOf(here);
  const tabs = useSyncExternalStore(subscribe, () => list, () => NONE);
  const active = current !== null && tabs.some((t) => t.n === current) ? current : null;
  const strip = useRef<HTMLUListElement>(null);

  useEffect(() => {
    owner = userId;
    list = readTabs(userId);
    on = true;
    changed();
    // Another window of the app opened or closed one.
    const sync = (e: StorageEvent) => {
      if (e.key !== tabsKey(userId) && e.key !== null) return;
      list = readTabs(userId);
      changed();
    };
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("storage", sync);
      on = false;
      list = NONE;
      changed();
    };
  }, [userId]);

  // The desk's own tab goes back to where the desk was; a ticket's tab to the list it was last seen from.
  const [home, setHome] = useState("/desk");
  useEffect(() => {
    if (active === null) setHome(here);
    else save(seen(list, here));
  }, [here, active]);

  // Where the ticket on screen is scrolled, kept as it scrolls and put back once it has loaded again.
  useEffect(() => {
    if (active === null) return;
    const place = places.get(active);
    let timer: ReturnType<typeof setInterval> | undefined;
    const done = () => {
      clearInterval(timer);
      timer = undefined;
    };
    if (place) {
      const until = Date.now() + 5_000;
      timer = setInterval(() => {
        const els = scrollers();
        if (Date.now() > until) return done();
        if (!els[0]) return;
        els.forEach((el, i) => el && (el.scrollTop = place[i]));
        // Not tall enough yet while pictures and messages are on their way.
        if (els.every((el, i) => !el || Math.abs(el.scrollTop - place[i]) < 2)) done();
      }, 100);
    }
    const keep = () => {
      const els = scrollers();
      if (!timer && els[0]) places.set(active, [els[0].scrollTop, els[1]?.scrollTop ?? 0]);
    };
    const events = ["wheel", "pointerdown", "keydown"] as const;
    const opts = { capture: true, passive: true };
    for (const e of events) window.addEventListener(e, done, opts);
    window.addEventListener("scroll", keep, opts);
    return () => {
      done();
      for (const e of events) window.removeEventListener(e, done, opts);
      window.removeEventListener("scroll", keep, opts);
    };
  }, [active]);

  const close = useCallback(
    (n: number, focusNext: boolean) => {
      const next = afterClose(list, n);
      places.delete(n);
      save(list.filter((t) => t.n !== n));
      if (n === active) router.push(next?.href ?? "/desk");
      if (focusNext) requestAnimationFrame(() => strip.current?.querySelector<HTMLElement>(next ? `[data-tab="${next.n}"]` : "[data-tab='0']")?.focus());
    },
    [active, router]
  );
  const closeRef = useRef(close);
  closeRef.current = close;

  // Ctrl/⌘-click, a middle click and a link that asks for a new tab: here instead of a browser window.
  const [said, setSaid] = useState("");
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.shiftKey || e.altKey || !(e.target instanceof Element)) return;
      const a = e.target.closest("a[href]");
      if (!(a instanceof HTMLAnchorElement) || a.origin !== location.origin) return;
      const wants = e.button === 1 || (e.button === 0 && (e.ctrlKey || e.metaKey || a.target === "_blank"));
      const href = a.pathname + a.search;
      const n = ticketOf(href);
      if (!wants || !n) return;
      e.preventDefault();
      e.stopPropagation();
      // On a tab itself: a middle click closes it, and there is nothing more to open.
      if (a.dataset.tab) return e.button === 1 ? closeRef.current(n, false) : undefined;
      openTicketTab(href, a.dataset.ticketName ?? "");
      setSaid(list.some((t) => t.n === n) ? `Ticket ${n} is open in a tab.` : "");
    };
    window.addEventListener("click", onClick, true);
    window.addEventListener("auxclick", onClick, true);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("auxclick", onClick, true);
    };
  }, []);

  useEffect(() => {
    strip.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, tabs.length]);

  const live = useMemo(() => <p role="status" className="sr-only">{said}</p>, [said]);
  if (!tabs.length && !buttons) return live;
  const tab = (isOn: boolean) =>
    `flex h-8 min-w-0 items-center gap-1.5 rounded-lg pl-2.5 text-xs transition ${isOn ? "bg-compass-50 font-semibold text-compass-700" : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-800"}`;
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b border-slate-200 bg-surface px-2 sm:px-4 print:hidden" data-testid="ticket-tabs">
      {live}
      {buttons && (
        <>
          <button type="button" onClick={() => window.history.back()} aria-label="Back" data-tt="Back" data-tt-pos="bottom" data-tt-align="start" className={iconButtonClass()}>
            <ArrowLeft aria-hidden />
          </button>
          <button type="button" onClick={() => window.location.reload()} aria-label="Refresh" data-tt="Refresh" data-tt-pos="bottom" className={iconButtonClass()}>
            <RotateCw aria-hidden />
          </button>
        </>
      )}
      {tabs.length > 0 && (
        <nav aria-label="Open tickets" className="min-w-0 flex-1">
          <ul ref={strip} className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none]">
            <li className="shrink-0">
              <DeskLink href={active === null ? here : home} data-tab="0" aria-current={active === null ? "page" : undefined} className={`${tab(active === null)} pr-2.5`}>
                <LifeBuoy className="h-3.5 w-3.5 shrink-0" aria-hidden />
                Desk
              </DeskLink>
            </li>
            {tabs.map((t) => (
              <li
                key={t.n}
                className={`${tab(t.n === active)} max-w-56 shrink-0 pr-0.5`}
              >
                <DeskLink
                  href={t.href}
                  data-tab={t.n}
                  aria-current={t.n === active ? "page" : undefined}
                  data-tt={t.title ? `#${t.ref ?? t.n} ${t.title}` : undefined}
                  data-tt-pos="bottom"
                  data-tt-wrap=""
                  onKeyDown={(e) => {
                    if (e.key !== "Delete") return;
                    e.preventDefault();
                    close(t.n, true);
                  }}
                  className="min-w-0 flex-1 truncate"
                >
                  <span className="tabular-nums">#{t.ref ?? t.n}</span> {t.title}
                </DeskLink>
                <button type="button" onClick={() => close(t.n, true)} aria-label={`Close #${t.ref ?? t.n}`} data-tt="Close" data-tt-pos="bottom" className={iconButtonClass("quiet", "sm", "scale-90")}>
                  <X aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
