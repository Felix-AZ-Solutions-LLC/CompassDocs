"use client";

// The Get help search (1.19.0; "Search finds everything" since 1.29.7, the
// approved mock-up): one box that finds the request form as well as the
// guide. The card under it has the matching forms, then the guides, then
// Send a request about the words. Everything comes from
// /api/helpdesk/suggest: only forms this person may send, and guides from
// their own spaces (their handbook-only find scope included), with the
// everyday words of 1.29.6. Enter opens the first row, which is why the
// first one is lit.

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Search } from "lucide-react";
import { SectionEmpty, TextInput } from "@/components/form";
import { Spinner } from "@/components/Spinner";
import type { HdFoundForm, HdSuggestedArticle } from "@/lib/helpdesk/types";
import { Findings, sendItem, useActiveOption, type FoundItem } from "./Findings";
import { fetchJson, requestTypeIcon } from "./shared";

const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;

interface Found {
  for: string;
  forms: HdFoundForm[];
  articles: HdSuggestedArticle[];
}

export function KbSearch({ className = "" }: { className?: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const query = q.trim();

  useEffect(() => {
    if (query.length < MIN_QUERY) {
      setFound(null);
      setError("");
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      const res = await fetchJson<{ request_types?: HdFoundForm[]; articles?: HdSuggestedArticle[] }>(
        `/api/helpdesk/suggest?forms=1&q=${encodeURIComponent(query)}`,
        { signal: ctl.signal },
        "Couldn't search just now. You can still send a request."
      );
      if (ctl.signal.aborted) return;
      setError(res.ok ? "" : res.error);
      setFound({ for: query, forms: res.ok ? (res.data.request_types ?? []) : [], articles: res.ok ? (res.data.articles ?? []) : [] });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [query]);

  const show = open && query.length >= MIN_QUERY;
  // The last answer stays up while the next one is on its way, so the card doesn't blink at every letter.
  const items: FoundItem[] = show
    ? [
        ...(found?.forms ?? []).map((f) => ({ key: `f${f.id}`, kind: "form" as const, title: f.title, meta: f.eta_label, icon: requestTypeIcon(f.icon), href: `/help/new/${encodeURIComponent(f.slug)}` })),
        ...(found?.articles ?? []).map((a) => ({
          key: `a${a.doc_id}`,
          kind: "page" as const,
          title: a.title,
          meta: [a.space_name, a.read_minutes ? `${a.read_minutes} min read` : ""].filter(Boolean).join(" · "),
          icon: FileText,
          href: a.url || `/doc/${a.doc_id}`,
        })),
        sendItem(query, `/help/new?subject=${encodeURIComponent(query)}`),
      ]
    : [];
  const { active, setActive, onKeyDown } = useActiveOption({
    show,
    // Not before the first answer: Enter would send a request for something a guide is about to answer.
    count: found ? items.length : 0,
    open: () => setOpen(true),
    close: () => setOpen(false),
    pick: (i) => {
      // Still the answer to fewer letters: Enter waits for this one's.
      if (found?.for !== query) return;
      setOpen(false);
      router.push(items[i].href);
    },
    first: true,
  });
  const hits = items.length - 1;

  return (
    <div
      ref={box}
      role="search"
      className={`max-w-2xl print:hidden ${className}`.trim()}
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" aria-hidden />
        <TextInput
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          maxLength={200}
          placeholder="Describe what you need…"
          aria-label="Describe what you need"
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-expanded={show}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          enterKeyHint="go"
          className="h-11 pl-11 pr-3 text-base sm:text-sm"
        />
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {show && found?.for === query ? (error ? error : hits === 0 ? "No form or guide matches." : `${hits} ${hits === 1 ? "match" : "matches"}. Use the arrow keys to choose.`) : ""}
      </p>
      <div className={show ? "mt-2 overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs" : "hidden"} data-testid="help-findings">
        {show && !found && (
          <div className="flex items-center gap-2 px-4 pt-3 text-sm text-slate-500">
            <Spinner size="sm" /> Searching…
          </div>
        )}
        {show && found && hits === 0 && <SectionEmpty className="px-4 pt-3">{error || "No form or guide matches those words yet."}</SectionEmpty>}
        <Findings id={listId} label="What we found" items={items} active={active} onActive={setActive} onPick={() => setOpen(false)} />
      </div>
    </div>
  );
}
