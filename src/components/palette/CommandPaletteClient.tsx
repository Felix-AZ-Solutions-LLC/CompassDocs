"use client";

// The command palette: one overlay that floats in front of whatever page the
// user is on, searching documents, people, spaces, navigation, and actions —
// and the global hotkey layer that opens it.
//
// Two rules shape everything here:
//   1. A shortcut must never steal a keystroke meant for text (lib/hotkeys).
//   2. What the palette shows is a UX filter, never the permission boundary —
//      every destination and action re-checks server-side.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chipClass } from "@/components/Chip";
import { useNewDocumentHref } from "@/components/nav/new-document";
import { useRouter } from "next/navigation";
import { Search, CornerDownLeft, ArrowUp, ArrowDown, Link2, Printer, Sparkles, type LucideIcon } from "lucide-react";
import type { SearchHit } from "@/lib/types";
import {
  GROUP_LABEL,
  GROUP_ORDER,
  MODE_CHIP,
  MODE_GROUPS,
  MODE_LABEL,
  MODE_PLACEHOLDER,
  looseLast,
  type PaletteItem,
  type PaletteKind,
  type PaletteMode,
} from "@/lib/palette-types";
import { toggleSidePanel } from "@/components/nav/panel-toggle";
import { blockBareKey, blockModKey, CHORD_TIMEOUT_MS } from "@/lib/hotkeys";
import { overlayOpen } from "@/lib/overlay-stack";
import { useModalOverlay } from "@/components/overlay/useModalOverlay";
import { navChords, type CapKey } from "@/lib/nav-items";
import { frecencyScores, recordPick } from "@/lib/palette-recents";
import { applyThemePref, storeThemePref } from "@/components/ThemeToggle";
import { useFavorites } from "@/components/nav/Favorites";
import { announceSettingsJump } from "@/components/SettingsJumpHighlight";
import { copyText } from "@/components/CopyButton";
import { SectionEmpty } from "@/components/form";
import { toast } from "@/components/Toasts";
import { PaletteRow } from "./PaletteRow";
import { ShortcutSheet } from "./ShortcutSheet";
import { SINGLE_KEY_EVENT, readSingleKey } from "./single-key";
import { Kbd } from "./Kbd";
import {
  commandItems,
  docItems,
  fallbackItems,
  favoriteItems,
  handbookItems,
  linkItems,
  navItems,
  pageItems,
  personItems,
  recentItems,
  settingItems,
  spaceItems,
  type LinkLite,
  type PersonHit,
  type RecentDoc,
  type SpaceLite,
  type SourceContext,
} from "./sources";
import {
  currentPageCommands,
  onPageCommandsChange,
  onPaletteOpen,
  openPalette,
  type PageCommand,
} from "./palette-store";

const DEBOUNCE_MS = 120;
const MIN_REMOTE_CHARS = 2;
const MODE_CYCLE: PaletteMode[] = ["all", "commands", "people", "spaces", "help"];

/** What a screen reader hears: the matches, without the two rows that are always there. */
function found(groups: { kind: PaletteKind; items: PaletteItem[] }[]): string {
  const n = groups.reduce((sum, g) => sum + (g.kind === "fallback" ? 0 : g.items.length), 0);
  return n === 0 ? "No matches. You can search everything or ask." : `${n} result${n === 1 ? "" : "s"}`;
}

/** What any page can do, after the page's own (usePageCommands). */
const ANY_PAGE: PageCommand[] = [
  {
    id: "copy-link",
    label: "Copy link to this page",
    icon: Link2,
    keywords: "url address share",
    run: async () => {
      await copyText(window.location.href);
      toast("ok", "Link copied.");
    },
  },
  // Once the palette is off the page, or it would be what is printed.
  { id: "print", label: "Print or save as PDF", icon: Printer, keywords: "pdf paper", run: () => void setTimeout(() => window.print(), 50) },
];
const pageCommandsNow = (): PageCommand[] => [...currentPageCommands(), ...ANY_PAGE];

export function CommandPaletteClient({
  userId,
  caps,
  commandIds,
  spaces,
  handbooks = [],
  reachable = [],
  desk = null,
  companyName = "",
  singleKey: singleKeyPref = true,
}: {
  userId: number;
  caps: Record<string, boolean>;
  commandIds: string[];
  spaces: SpaceLite[];
  handbooks?: { id: number; title: string; draft: boolean }[];
  reachable?: string[];
  /** And of the desk's settings (1.29.14). */
  desk?: SourceContext["desk"];
  companyName?: string;
  singleKey?: boolean;
}) {
  const { list: favorites } = useFavorites();
  const router = useRouter();
  const newDocument = useNewDocumentHref(spaces);
  // Bare-key shortcuts on/off (Account → Preferences). The account value
  // seeds it; localStorage and the event keep every tab in step.
  const [singleKey, setSingleKey] = useState(singleKeyPref);
  useEffect(() => {
    setSingleKey(readSingleKey(singleKeyPref));
    const onChange = (e: Event) => setSingleKey(Boolean((e as CustomEvent<boolean>).detail));
    const onStorage = () => setSingleKey(readSingleKey(singleKeyPref));
    window.addEventListener(SINGLE_KEY_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SINGLE_KEY_EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [singleKeyPref]);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PaletteMode>("all");
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [docs, setDocs] = useState<SearchHit[]>([]);
  const [people, setPeople] = useState<PersonHit[]>([]);
  const [recents, setRecents] = useState<RecentDoc[]>([]);
  const [links, setLinks] = useState<LinkLite[]>([]);
  const [loading, setLoading] = useState(false);
  const [pageCmds, setPageCmds] = useState<PageCommand[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const chordRef = useRef<{ key: string; at: number } | null>(null);
  const bootstrapped = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  // Bumped on every keystroke so a slow response can never overwrite results
  // for a newer query — or move the user's selection out from under them.
  const seqRef = useRef(0);

  const reachableSet = useMemo(() => new Set(reachable), [reachable]);
  const commandIdSet = useMemo(() => new Set(commandIds), [commandIds]);
  const allowedNav = useCallback(
    (cap: CapKey | null) => (cap === null ? true : !!caps[cap]),
    [caps]
  );

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setMode("all");
    setCursor(0);
    setDocs([]);
    setPeople([]);
    abortRef.current?.abort();
  }, []);

  useModalOverlay(panelRef, { open, onClose: close });

  // --- data ---------------------------------------------------------------

  const loadBootstrap = useCallback(async () => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    try {
      const res = await fetch("/api/palette/bootstrap");
      if (!res.ok) return;
      const data = await res.json();
      setRecents(Array.isArray(data.recent_docs) ? data.recent_docs : []);
      setLinks(Array.isArray(data.links) ? data.links : []);
    } catch {
      // Recents are a nicety; the palette works fully without them.
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadBootstrap();
    setPageCmds(pageCommandsNow());
    return onPageCommandsChange(() => setPageCmds(pageCommandsNow()));
  }, [open, loadBootstrap]);

  // Remote sources: debounced, abortable, and ignored if superseded.
  useEffect(() => {
    if (!open || mode === "help") return;
    const q = query.trim();
    const wantDocs = mode === "all";
    const wantPeople = mode === "all" || mode === "people";
    if (q.length < MIN_REMOTE_CHARS) {
      setDocs([]);
      setPeople([]);
      setLoading(false);
      return;
    }
    const seq = ++seqRef.current;
    setLoading(true);
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      const qs = encodeURIComponent(q);
      const jobs: Promise<void>[] = [];
      if (wantDocs) {
        jobs.push(
          fetch(`/api/search?q=${qs}&limit=8`, { signal: ac.signal })
            .then((r) => (r.ok ? r.json() : { hits: [] }))
            .then((d) => {
              if (seq === seqRef.current) setDocs(d.hits ?? []);
            })
            .catch(() => {})
        );
      }
      if (wantPeople) {
        jobs.push(
          fetch(`/api/directory/search?q=${qs}&limit=8`, { signal: ac.signal })
            .then((r) => (r.ok ? r.json() : { people: [] }))
            .then((d) => {
              if (seq === seqRef.current) setPeople(d.people ?? []);
            })
            .catch(() => {})
        );
      }
      await Promise.all(jobs);
      if (seq === seqRef.current) setLoading(false);
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [open, query, mode]);

  // --- results ------------------------------------------------------------

  const groups = useMemo(() => {
    const frecency = frecencyScores(userId);
    const ctx: SourceContext = {
      query: query.trim(),
      allowedNav,
      commandIds: commandIdSet,
      spaces,
      recents,
      links,
      pageCommands: pageCmds,
      favorites,
      handbooks,
      reachable: reachableSet,
      desk,
      companyName,
      frecency: (id) => frecency.get(id) ?? 0,
    };
    const all: Record<PaletteKind, PaletteItem[]> = {
      page: pageItems(ctx),
      favorite: favoriteItems(ctx),
      handbook: handbookItems(ctx),
      setting: settingItems(ctx),
      fallback: [],
      recent: recentItems(ctx),
      command: commandItems(ctx),
      nav: navItems(ctx),
      doc: docItems(docs, query),
      person: personItems(people),
      space: spaceItems(ctx),
      link: linkItems(ctx),
    };
    const allowedKinds = MODE_GROUPS[mode];
    const found = looseLast(
      GROUP_ORDER.filter((k) => !allowedKinds || allowedKinds.includes(k))
        .map((kind) => ({ kind, items: all[kind] }))
        .filter((g) => g.items.length > 0),
      query
    );
    // Never a dead end: in "All" the way on is always the last thing offered; a mode offers it when it found nothing.
    const onward = mode === "all" || (mode !== "help" && found.length === 0) ? fallbackItems(ctx) : [];
    return onward.length ? [...found, { kind: "fallback" as const, items: onward }] : found;
  }, [query, allowedNav, commandIdSet, spaces, recents, links, pageCmds, favorites, handbooks, reachableSet, desk, companyName, docs, people, mode, userId]);
  const nothing = !loading && !!query.trim() && groups.every((g) => g.kind === "fallback");

  /** A page action brings its own icon; Ask has the sidebar's. */
  const iconOf = (item: PaletteItem): LucideIcon | undefined =>
    item.kind === "page" ? pageCmds.find((c) => `page:${c.id}` === item.id)?.icon : item.id === "fallback:ask" ? Sparkles : undefined;

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => {
    // A new result set always starts at the top; the cursor is never left
    // pointing past the end of a shorter list.
    setCursor((c) => (c >= flat.length ? 0 : c));
  }, [flat.length]);

  const activate = useCallback(
    (item: PaletteItem | undefined, newTab = false) => {
      if (!item) return;
      // Not the page's own actions or the way on: neither is a place to come back to.
      if (item.kind !== "page" && item.kind !== "fallback") recordPick(userId, item.id);
      // Close first so any toast the action raises isn't hidden behind us.
      close();
      const href = item.id === "command:doc.new" ? newDocument : item.href;
      if (href) {
        // A Links shortcut leaves the app: a new tab, as on the Links page.
        if (newTab || item.external) window.open(href, "_blank", "noopener,noreferrer");
        else {
          router.push(href);
          if (item.kind === "setting") announceSettingsJump(href);
        }
        return;
      }
      void item.run?.();
    },
    [close, newDocument, router, userId]
  );

  const runCommandById = useCallback(
    (id: string) => {
      if (id === "theme.toggle") {
        const dark = document.documentElement.getAttribute("data-theme") === "dark";
        const next = dark ? "light" : "dark";
        applyThemePref(next);
        storeThemePref(next);
        return true;
      }
      if (id === "panel.toggle") {
        toggleSidePanel();
        return true;
      }
      if (id === "help.shortcuts") {
        setMode("help");
        setQuery("");
        return true;
      }
      return false;
    },
    []
  );

  // --- global hotkeys -----------------------------------------------------

  useEffect(() => {
    const chords = navChords(allowedNav);

    function onKeyDown(e: KeyboardEvent) {
      // ⌘K works even while typing — it's the one escape hatch people expect.
      if (!blockModKey(e) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (open) return; // in-palette keys are handled on the panel
      if (!singleKey) return; // bare keys are off for this account (WCAG 2.1.4)
      if (blockBareKey(e, overlayOpen)) {
        chordRef.current = null;
        return;
      }

      // Second key of a `g` chord.
      const armed = chordRef.current;
      if (armed && Date.now() - armed.at < CHORD_TIMEOUT_MS) {
        chordRef.current = null;
        const target = chords.get(e.key);
        if (target) {
          e.preventDefault();
          router.push(target.href);
        }
        return;
      }
      chordRef.current = null;

      switch (e.key) {
        case "g":
          chordRef.current = { key: "g", at: Date.now() };
          return;
        case "/":
          e.preventDefault();
          openPalette("all");
          return;
        case "@":
          e.preventDefault();
          openPalette("people");
          return;
        case ">":
          e.preventDefault();
          openPalette("commands");
          return;
        case "#":
          e.preventDefault();
          openPalette("spaces");
          return;
        case "?":
          e.preventDefault();
          openPalette("help");
          return;
        case "[":
          e.preventDefault();
          toggleSidePanel();
          return;
        case "c":
          if (caps.canAuthor) {
            e.preventDefault();
            router.push(newDocument);
          }
          return;
        default: {
          const hit = currentPageCommands().find((p) => p.hotkey === e.key);
          if (hit) {
            e.preventDefault();
            void hit.run();
          }
        }
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, allowedNav, router, caps.canAuthor, newDocument, singleKey]);

  useEffect(
    () =>
      onPaletteOpen(({ mode: m, seed }) => {
        setMode(m);
        setQuery(seed);
        setCursor(0);
        setOpen(true);
      }),
    []
  );

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Keep the selected row in view without scrolling the page behind us.
  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector(`[data-index="${cursor}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [cursor, open]);

  if (!open) return null;

  const activeId = flat[cursor]?.id;

  function onPanelKeyDown(e: React.KeyboardEvent) {
    const move = (delta: number) => {
      e.preventDefault();
      if (!flat.length) return;
      setCursor((c) => (c + delta + flat.length) % flat.length);
    };
    switch (e.key) {
      case "ArrowDown":
        return move(1);
      case "ArrowUp":
        return move(-1);
      case "PageDown":
        e.preventDefault();
        return setCursor((c) => Math.min(flat.length - 1, c + 8));
      case "PageUp":
        e.preventDefault();
        return setCursor((c) => Math.max(0, c - 8));
      case "Home":
        e.preventDefault();
        return setCursor(0);
      case "End":
        e.preventDefault();
        return setCursor(Math.max(0, flat.length - 1));
      case "Enter": {
        e.preventDefault();
        const item = flat[cursor];
        if (item?.id.startsWith("command:")) {
          const id = item.id.slice("command:".length);
          if (runCommandById(id)) {
            recordPick(userId, item.id);
            if (id !== "help.shortcuts") close();
            return;
          }
        }
        return activate(item, e.metaKey || e.ctrlKey);
      }
      case "Escape":
        e.preventDefault();
        return close();
      case "Tab": {
        e.preventDefault();
        const i = MODE_CYCLE.indexOf(mode);
        const next = MODE_CYCLE[(i + (e.shiftKey ? -1 : 1) + MODE_CYCLE.length) % MODE_CYCLE.length];
        setMode(next);
        setCursor(0);
        return;
      }
      case "Backspace":
        if (!query && mode !== "all") {
          e.preventDefault();
          setMode("all");
        }
        return;
      default:
        return;
    }
  }

  function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value;
    // A leading mode prefix switches mode and is consumed, so the query stays
    // clean. `/` is deliberately not a prefix — people type it in paths.
    if (!query && v.length === 1) {
      const prefix: Record<string, PaletteMode> = {
        ">": "commands",
        "@": "people",
        "#": "spaces",
        "?": "help",
      };
      const m = prefix[v];
      if (m) {
        setMode(m);
        setQuery("");
        setCursor(0);
        return;
      }
    }
    setQuery(v);
    setCursor(0);
  }

  return (
    <div
      className="cmd-scrim fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh] print:hidden"
      onMouseDown={close}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onPanelKeyDown}
      >
        <div className="flex items-center gap-2 border-b border-slate-100 px-3">
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          {mode !== "all" && (
            <span className={chipClass("accent", "sm", "shrink-0")}>
              {MODE_LABEL[mode]}
            </span>
          )}
          <input
            ref={inputRef}
            value={query}
            onChange={onChange}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-listbox"
            aria-activedescendant={mode === "help" ? undefined : activeId}
            aria-autocomplete="list"
            aria-label={MODE_PLACEHOLDER[mode]}
            placeholder={MODE_PLACEHOLDER[mode]}
            spellCheck={false}
            autoComplete="off"
            className="cmd-input w-full bg-transparent py-3 text-sm text-slate-800 outline-hidden placeholder:text-slate-400"
          />
          {loading && <span className="shrink-0 text-xs text-slate-500">…</span>}
        </div>

        {/* Mode chips (1.9.2): the Tab cycle, clickable. Mouse-down is
            swallowed so the input keeps focus through the click, the same
            way a result row does. */}
        <div role="group" aria-label="Search in" className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-3 py-1.5">
          {MODE_CYCLE.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setMode(m);
                setCursor(0);
                inputRef.current?.focus();
              }}
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                mode === m ? "bg-compass-600 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-800"
              }`}
            >
              {MODE_CHIP[m]}
            </button>
          ))}
          {/* A polite count for readers; the visible list speaks for itself. */}
          <span role="status" aria-live="polite" className="sr-only">
            {mode === "help"
              ? ""
              : loading
                ? "Searching…"
                : query.trim()
                  ? found(groups)
                  : ""}
          </span>
        </div>

        <div
          ref={listRef}
          id="cmd-listbox"
          role={mode === "help" ? undefined : "listbox"}
          aria-label={mode === "help" ? undefined : "Results"}
          aria-busy={loading || undefined}
          className="max-h-[52vh] overflow-y-auto py-1"
        >
          {mode === "help" ? (
            <ShortcutSheet caps={caps} commandIds={commandIds} query={query} singleKey={singleKey} />
          ) : flat.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">Start typing to search.</p>
          ) : (
            <>
            {nothing && <SectionEmpty className="px-4 pb-1 pt-4 text-center">No matches.</SectionEmpty>}
            {groups.map((g) => (
              // A valid listbox: options grouped under labelled groups.
              <div key={g.kind} role="group" aria-labelledby={`cmd-group-${g.kind}`}>
                <p
                  id={`cmd-group-${g.kind}`}
                  className="px-3 pb-0.5 pt-2 text-2xs font-semibold uppercase tracking-wider text-slate-500"
                >
                  {GROUP_LABEL[g.kind]}
                </p>
                {g.items.map((item) => {
                  const index = flat.indexOf(item);
                  return (
                    <PaletteRow
                      key={item.id}
                      item={item}
                      icon={iconOf(item)}
                      index={index}
                      selected={index === cursor}
                      onHover={() => setCursor(index)}
                      onPick={() => {
                        if (item.id.startsWith("command:")) {
                          const id = item.id.slice("command:".length);
                          if (runCommandById(id)) {
                            recordPick(userId, item.id);
                            if (id !== "help.shortcuts") close();
                            return;
                          }
                        }
                        activate(item);
                      }}
                    />
                  );
                })}
              </div>
            ))}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-3 py-2 text-2xs text-slate-500">
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <ArrowUp className="h-3 w-3" aria-hidden />
              <ArrowDown className="h-3 w-3" aria-hidden />
              move
            </span>
            <span className="flex items-center gap-1">
              <CornerDownLeft className="h-3 w-3" aria-hidden /> open
            </span>
            <span className="hidden sm:inline">Tab switches mode</span>
          </span>
          <span className="flex items-center gap-1">
            <Kbd keys={["?"]} /> shortcuts
          </span>
        </div>
      </div>
    </div>
  );
}
