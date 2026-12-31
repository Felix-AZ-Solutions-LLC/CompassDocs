"use client";

// Find in this handbook (1.29.9), at the top of the reader's contents: the
// handbook's documents by their words (GET /api/handbooks/[id]/search, the
// reader's own list and nothing else), each with the places the words are. A
// place opens the document there with the words marked. While something is
// typed the results stand where the contents were; emptied (or Escape), the
// contents are back.
//
// The words travel in the address (?q=), so the results are still there on the
// document they opened and on Back.

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { SectionEmpty, TextInput } from "@/components/form";
import { LoadingRow, busyClass } from "@/components/Spinner";
import { FIND_MAX, placeHref, termMatcher, wordsToMark, type FoundDocument } from "@/lib/handbook-find";
import { kindNoun, type HandbookNounKind } from "@/lib/handbook-shared";
import { paneTop } from "@/lib/pane";

export function HandbookFind({ handbookId, noun, children }: { handbookId: number; noun: HandbookNounKind; /** The contents, while nothing is looked for. */ children: ReactNode }) {
  const asked = useSearchParams()?.get("q") ?? "";
  const [q, setQ] = useState(asked);
  const [docs, setDocs] = useState<FoundDocument[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Under lg the results would push the document they opened off the screen:
  // there they show from the first key, and go once one is followed.
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const words = q.trim();

  useEffect(() => {
    if (!words) {
      setDocs(null);
      setError("");
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/handbooks/${handbookId}/search?${new URLSearchParams({ q: words })}`, { signal: ctrl.signal });
        const body = (await res.json().catch(() => ({}))) as { documents?: FoundDocument[]; error?: string };
        if (res.ok) {
          setDocs(body.documents ?? []);
          setError("");
        } else setError(body.error || "Couldn't search this handbook.");
        setLoading(false);
      } catch {
        if (ctrl.signal.aborted) return;
        setError("Couldn't search this handbook.");
        setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [handbookId, words]);

  const followed = () => setShown(false);
  const said = !words || loading ? "" : error || (docs ? (docs.length ? `${docs.length} ${kindNoun(noun, docs.length)} found.` : "Nothing found.") : "");

  return (
    <>
      <div className="relative mb-2 px-1" role="search">
        <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <TextInput
          ref={box}
          type="search"
          value={q}
          maxLength={FIND_MAX}
          onChange={(e) => {
            setQ(e.target.value);
            setShown(true);
          }}
          onFocus={() => setShown(true)}
          onKeyDown={(e) => {
            if (e.key !== "Escape" || !q) return;
            e.stopPropagation();
            setQ("");
          }}
          placeholder="Find in this handbook…"
          aria-label="Find in this handbook"
          className="pl-9"
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      {!words ? (
        children
      ) : (
        <>
          {!shown && (
            <button type="button" onClick={() => setShown(true)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm font-medium text-slate-700 lg:hidden">
              Show what was found
            </button>
          )}
          <div className={`${shown ? "" : "hidden lg:block"} ${busyClass(loading && docs !== null)}`.trim()} aria-busy={loading}>
            {error ? (
              <p role="alert" className="px-2 py-3 text-sm text-red-600">
                {error}
              </p>
            ) : docs === null ? (
              <LoadingRow className="py-4">Searching…</LoadingRow>
            ) : docs.length === 0 ? (
              <SectionEmpty className="px-2 py-3">Nothing in this handbook has those words. Try fewer or other words.</SectionEmpty>
            ) : (
              <ol aria-label="Found in this handbook" className="space-y-2">
                {docs.map((d) => (
                  <li key={d.doc_id}>
                    <Link
                      href={placeHref(handbookId, d.doc_id, words, d.places[0] ?? null)}
                      onClick={followed}
                      className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      <span className="w-4 shrink-0 font-normal tabular-nums text-slate-500">{d.number}</span>
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        {d.title}
                        {d.also && <span className="block text-xs font-normal text-slate-500">Found by “{d.also}”</span>}
                      </span>
                    </Link>
                    {d.places.length > 0 && (
                      <ul>
                        {d.places.map((p, i) => (
                          <li key={i}>
                            <Link href={placeHref(handbookId, d.doc_id, words, p)} onClick={followed} className="block rounded-lg py-1 pr-2 pl-8 text-xs text-slate-600 [overflow-wrap:anywhere] hover:bg-slate-100">
                              {p.heading && <span className="block font-medium text-slate-700">{p.heading}</span>}
                              {p.parts.map((x, k) => (x.hit ? <mark key={k}>{x.text}</mark> : <span key={k}>{x.text}</span>))}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
    </>
  );
}

const MARK = "handbook-find";

/**
 * Marks what a result pointed at (?find=) in the document on screen and brings
 * the first of it into view, past the heading the address names. The CSS
 * Custom Highlight API paints it (::highlight in globals.css), so the
 * document's own elements stay as they were rendered; a browser without it
 * still lands on the place.
 */
export function useFoundWords(docId: number | null) {
  const raw = useSearchParams()?.get("find") ?? "";
  useEffect(() => {
    const article = document.querySelector("article.doc-read");
    const re = termMatcher(wordsToMark(raw));
    if (!article || !re || docId === null) return;
    const found: Range[] = [];
    const walk = document.createTreeWalker(article, 4 /* text */);
    for (let node = walk.nextNode(); node && found.length < 500; node = walk.nextNode()) {
      for (const m of (node.nodeValue ?? "").matchAll(new RegExp(re.source, re.flags))) {
        const r = document.createRange();
        r.setStart(node, m.index);
        r.setEnd(node, m.index + m[0].length);
        found.push(r);
      }
    }
    if (!found.length) return;
    const painted = typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined";
    if (painted) CSS.highlights.set(MARK, new Highlight(...found));
    // After the contents have given the headings their ids and gone to the one asked for.
    const frame = requestAnimationFrame(() => {
      const id = window.location.hash.slice(1);
      let heading: HTMLElement | null = null;
      try {
        heading = id ? document.getElementById(decodeURIComponent(id)) : null;
      } catch {
        /* not an id */
      }
      const after = heading && found.find((r) => heading.compareDocumentPosition(r.startContainer) & (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY));
      // The heading at the top, so the contents and the kept place name the
      // part that was chosen; further only when its words would be off screen.
      heading?.scrollIntoView({ behavior: "instant" });
      const words = after ?? found[0];
      const box = words.getBoundingClientRect?.();
      if (!heading || !box || box.top < paneTop() + 80 || box.bottom > window.innerHeight - 80) words.startContainer.parentElement?.scrollIntoView({ block: "center", behavior: "instant" });
    });
    return () => {
      cancelAnimationFrame(frame);
      if (painted) CSS.highlights.delete(MARK);
    };
  }, [docId, raw]);
}
