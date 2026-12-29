"use client";

// The search page's filters as menus (1.29.6): Space, Type, Tag, Author and
// Updated. A choice writes the filter into the search box as somebody would
// type it (`type:sop`), so the box, the menus and the address are one search,
// and people learn the short form by using the long one. What a menu offers
// is what this person can find (/api/search/filters).

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { SectionEmpty, TextInput } from "@/components/form";
import { Popover } from "@/components/Popover";
import { Spinner } from "@/components/Spinner";
import { useFormatDate } from "@/components/SettingsProvider";
import { DOC_TYPES } from "@/lib/types";
import { parseSearchQuery, UPDATED_DAYS, withFilter, type SearchFilters } from "@/lib/search-query";

interface Option {
  value: string;
  label: string;
  emoji?: string;
}

/** From this many choices on there is a box to find one in; and this many are listed at once. */
const FIND_FROM = 9;
const LISTED = 50;

const UPDATED_LABEL: Record<string, string> = { week: "Past week", month: "Past month", quarter: "Past 3 months", year: "Past year" };
const UPDATED: Option[] = Object.keys(UPDATED_DAYS).map((value) => ({ value, label: UPDATED_LABEL[value] }));

function FilterMenu({
  name,
  value,
  shown,
  options,
  onOpen,
  onPick,
  children,
}: {
  /** "Type"; its filter in the box is the same word. */
  name: string;
  /** The filter as it stands, "" for none. */
  value: string;
  /** Its name for people, when that isn't the option's own. */
  shown?: string;
  /** null while they are fetched; "failed" when they couldn't be. */
  options: Option[] | null | "failed";
  onOpen?: () => void;
  onPick: (value: string | null) => void;
  /** Another way to choose, under the list. */
  children?: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = Array.isArray(options) ? options : [];
  const same = (v: string) => v.toLowerCase() === value.toLowerCase();
  const current = list.find((o) => same(o.value) || o.label.toLowerCase() === value.toLowerCase());
  const matches = useMemo(() => {
    const f = find.trim().toLowerCase();
    return f ? list.filter((o) => o.label.toLowerCase().includes(f)) : list;
  }, [list, find]);

  // Focus goes in when there is something to be on: the box, else the choice that stands, else the first.
  const ready = open && options !== null;
  useEffect(() => {
    if (!ready) return;
    const raf = requestAnimationFrame(() => (panel.current?.querySelector<HTMLElement>("input, [aria-pressed=true]") ?? panel.current?.querySelector<HTMLElement>("button"))?.focus());
    return () => cancelAnimationFrame(raf);
  }, [ready]);

  const close = () => {
    setOpen(false);
    setFind("");
    btn.current?.focus();
  };
  const show = () => {
    onOpen?.();
    setOpen(true);
  };
  function walk(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if (e.target instanceof HTMLInputElement && e.target.type === "date") return;
    const stops = [...(panel.current?.querySelectorAll<HTMLElement>("input:not([type=date]), button") ?? [])];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    const next = stops[(at + (e.key === "ArrowDown" ? 1 : -1) + stops.length) % stops.length];
    e.preventDefault();
    next?.focus();
  }

  return (
    <div className="relative inline-flex max-w-full items-center">
      <button
        ref={btn}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" || open) return;
          e.preventDefault();
          show();
        }}
        className={`inline-flex h-7 min-w-0 max-w-64 items-center gap-1.5 rounded-full border px-3 text-xs font-medium pointer-coarse:h-9 ${
          value ? "border-compass-200 bg-compass-50 text-compass-700 dark:border-compass-500/40" : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
        }`}
      >
        <span className="truncate">{value ? `${name}: ${shown ?? current?.label ?? value}` : name}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
      </button>
      {value && (
        <button type="button" onClick={() => onPick(null)} aria-label={`Remove ${name.toLowerCase()} filter`} data-tt="Remove" className={iconButtonClass("quiet", "sm", "ml-0.5 rounded-full!")}>
          <X aria-hidden />
        </button>
      )}
      <Popover open={open} onClose={() => { setOpen(false); setFind(""); }} triggerRef={btn} label={`Filter by ${name.toLowerCase()}`} width="w-64">
        <div ref={panel} onKeyDown={walk}>
          {options === null ? (
            <p className="flex items-center gap-2 px-2 py-1.5 text-sm text-slate-500">
              <Spinner size="sm" /> Loading…
            </p>
          ) : (
            <>
              {list.length >= FIND_FROM && (
                <TextInput value={find} onChange={(e) => setFind(e.target.value)} aria-label={`Find ${name === "Author" ? "an author" : `a ${name.toLowerCase()}`}`} placeholder="Find…" autoComplete="off" className="mb-1" />
              )}
              <ul className="max-h-64 overflow-y-auto">
                {matches.slice(0, LISTED).map((o) => (
                  <li key={o.value}>
                    <button
                      type="button"
                      aria-pressed={o === current}
                      onClick={() => {
                        onPick(o === current ? null : o.value);
                        close();
                      }}
                      className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                    >
                      {o.emoji && <span aria-hidden>{o.emoji}</span>}
                      <span className="min-w-0 flex-1 truncate">{o.label}</span>
                      {o === current && <Check className="h-4 w-4 shrink-0 text-compass-600" aria-hidden />}
                    </button>
                  </li>
                ))}
              </ul>
              {matches.length > LISTED && <p className="px-2 py-1 text-xs text-slate-500">Type to find the other {matches.length - LISTED}.</p>}
              {!matches.length && (
                <SectionEmpty className="px-2 py-1.5">{options === "failed" ? "Couldn't load these. Open the menu again." : find.trim() ? "Nothing matches." : "Nothing to pick yet."}</SectionEmpty>
              )}
              {children?.(close)}
            </>
          )}
        </div>
      </Popover>
    </div>
  );
}

export function FilterMenus({
  query,
  onChange,
  spaces,
}: {
  /** The search box, filters and all. */
  query: string;
  onChange: (query: string) => void;
  /** The spaces this person can open. */
  spaces: { slug: string; name: string; icon: string }[];
}) {
  const { filters } = parseSearchQuery(query);
  const fmt = useFormatDate();
  const [facets, setFacets] = useState<{ types: string[]; tags: string[]; authors: string[] } | null | "failed">(null);
  const asked = useRef(false);
  // Once, when the first menu that needs them opens.
  async function load() {
    if (asked.current) return;
    asked.current = true;
    if (facets === "failed") setFacets(null);
    try {
      const res = await fetch("/api/search/filters");
      if (!res.ok) throw new Error();
      setFacets(await res.json());
    } catch {
      asked.current = false;
      setFacets("failed");
    }
  }
  const from = (pick: (f: { types: string[]; tags: string[]; authors: string[] }) => Option[]) => (facets && facets !== "failed" ? pick(facets) : facets);
  const word = (v: string): Option => ({ value: v, label: v });
  const set = (key: keyof SearchFilters) => (value: string | null) => onChange(withFilter(query, key, value));
  const day = filters.updated && !UPDATED_LABEL[filters.updated] ? filters.updated : "";

  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
      <FilterMenu name="Space" value={filters.space ?? ""} options={spaces.map((s) => ({ value: s.slug, label: s.name, emoji: s.icon }))} onPick={set("space")} />
      <FilterMenu name="Type" value={filters.type ?? ""} shown={DOC_TYPES.find((t) => t.value === filters.type)?.label} options={from((f) => DOC_TYPES.filter((t) => f.types.includes(t.value)).map((t) => ({ value: t.value, label: t.label })))} onOpen={load} onPick={set("type")} />
      <FilterMenu name="Tag" value={filters.tag ?? ""} options={from((f) => f.tags.map(word))} onOpen={load} onPick={set("tag")} />
      <FilterMenu name="Author" value={filters.author ?? ""} options={from((f) => f.authors.map(word))} onOpen={load} onPick={set("author")} />
      <FilterMenu name="Updated" value={filters.updated ?? ""} shown={day ? `since ${fmt.day(day)}` : undefined} options={UPDATED} onPick={set("updated")}>
        {(close) => (
          <label className="mt-1 block border-t border-slate-100 px-2 pb-1 pt-2 text-xs font-medium text-slate-500">
            Since
            <TextInput
              type="date"
              defaultValue={day}
              onChange={(e) => e.target.value > "1990" && parseSearchQuery(`updated:${e.target.value}`).hasFilters && set("updated")(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                close();
              }}
              className="mt-1"
            />
          </label>
        )}
      </FilterMenu>
      {/* Typed only: a draft's status has no menu. */}
      {filters.status && (
        <span className="inline-flex h-7 items-center rounded-full border border-compass-200 bg-compass-50 pl-3 text-xs font-medium text-compass-700 dark:border-compass-500/40">
          Status: {filters.status}
          <button type="button" onClick={() => set("status")(null)} aria-label="Remove status filter" data-tt="Remove" className={iconButtonClass("quiet", "sm", "rounded-full!")}>
            <X aria-hidden />
          </button>
        </span>
      )}
    </div>
  );
}
