"use client";

// A search result opens the document at the words (1.36.0, STYLEGUIDE.md
// "Search opens at the words"). The address says what to look for after its #
// (lib/find-in-doc); the matches are marked, the first is brought into view,
// and a small control at the top right of the text says how many there are,
// with Previous, Next and Close. Nothing there word for word: the document
// opens at the top, and nothing says anything.

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { iconButtonClass } from "./Button";
import { matchersFor, termsInHash } from "@/lib/find-in-doc";
import { findWords, goToMatch, paintWords, unpaintWords, type FoundMatch } from "@/lib/found-words";
import { partsBeside } from "@/lib/reading-area";

export function FoundWords({ text: shown }: { /** Changes with the text on the page. */ text: string }) {
  const here = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<FoundMatch[]>([]);
  const [at, setAt] = useState(0);
  const looking = useRef("");
  // The router doesn't say that only the #part changed (another result of Ctrl K, the same document), but it renders.
  const params = useParams();

  const look = useCallback((): FoundMatch[] => {
    const text = here.current ? partsBeside(here.current) : [];
    for (const re of matchersFor(termsInHash(looking.current))) {
      const all = text.flatMap((t) => findWords(t, re));
      if (all.length) return all;
    }
    return [];
  }, []);

  /** The page without the words in its address. */
  const forget = () => {
    looking.current = "";
    if (termsInHash(window.location.hash).length) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  };

  useEffect(() => {
    const start = () => {
      const hash = window.location.hash;
      if (hash === looking.current) return;
      looking.current = hash;
      if (!termsInHash(hash).length) {
        // Gone to a heading meanwhile: the marks stay until they are closed.
        return;
      }
      const all = look();
      setFound(all);
      setAt(0);
      if (!all.length) {
        unpaintWords();
        forget();
        return;
      }
      paintWords(all, 0);
      goToMatch(all[0]);
    };
    // A frame later: the tabs are listening, and the router has put the page at its top.
    const frame = requestAnimationFrame(start);
    window.addEventListener("hashchange", start);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", start);
    };
  }, [params, look]);

  // Another text on screen: what was found in the old one is gone.
  useEffect(
    () => () => {
      looking.current = "";
      setFound([]);
      unpaintWords();
    },
    [shown]
  );

  function go(by: number) {
    let all = found;
    if (all.some((m) => !m.startContainer.isConnected)) {
      all = look();
      setFound(all);
    }
    if (!all.length) return close();
    const next = (at + by + all.length) % all.length;
    setAt(next);
    paintWords(all, next);
    goToMatch(all[next]);
  }

  function close() {
    unpaintWords();
    setFound([]);
    forget();
  }

  const n = found.length;
  const said = n === 0 ? "" : n === 1 ? "1 match" : `${at + 1} of ${n} matches`;
  return (
    <div ref={here} className="doc-found print:hidden" data-not-text>
      {/* Always there, so what it comes to say is heard. */}
      <span className="sr-only" aria-live="polite">
        {said}
      </span>
      {n > 0 && (
        <div
          role="group"
          aria-label="Found in this document"
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            close();
          }}
          className="doc-found-bar flex items-center gap-0.5 rounded-full border border-slate-200 bg-surface py-1 pl-4 pr-1 text-sm text-slate-700 shadow-float"
        >
          <span className="mr-1 whitespace-nowrap tabular-nums" aria-hidden>
            {said}
          </span>
          {n > 1 && (
            <>
              <button type="button" onClick={() => go(-1)} data-tt="Previous match" data-tt-pos="bottom" aria-label="Previous match" className={iconButtonClass("quiet", "sm", "rounded-full")}>
                <ChevronUp aria-hidden />
              </button>
              <button type="button" onClick={() => go(1)} data-tt="Next match" data-tt-pos="bottom" aria-label="Next match" className={iconButtonClass("quiet", "sm", "rounded-full")}>
                <ChevronDown aria-hidden />
              </button>
            </>
          )}
          <button type="button" onClick={close} data-tt="Close" data-tt-pos="bottom" aria-label="Close" className={iconButtonClass("quiet", "sm", "rounded-full")}>
            <X aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
