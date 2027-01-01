// A search result opens the document at the words (1.36.0). Which words, and
// how they travel: after the "#" of the address, which a browser never sends,
// so no server log holds more of a search than the search itself did. Pure.

import { conceptsIn, isStopWord } from "./everyday-words";
import { FIND_MAX, termMatcher, wordsToMark } from "./handbook-find";
import { parseSearchQuery } from "./search-query";

/** What a result says about why it was found. */
export interface FoundBy {
  id: number;
  /** PostgreSQL's snippet, the words it matched in <mark>. */
  snippet?: string;
  /** Found by a word that means the same. */
  also?: { word: string; found: string };
}

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * What to look for on the page, the whole phrase first: then the words of it,
 * then what the index matched instead ("time off" for "vacation", "running"
 * for "run"). Empty when there is nothing to look for (filters only).
 */
export function termsFor(query: string, hit: Pick<FoundBy, "snippet" | "also"> = {}): string[] {
  // A word somebody searched without (-draft) is not one they look for.
  const text = parseSearchQuery(query)
    .text.replace(/(^|\s)-[\p{L}\p{N}]\S*/gu, " ")
    .replace(/["“”|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const typed = conceptsIn(text)
    .map((c) => c.typed)
    .filter((w) => !isStopWord(w));
  if (!typed.length) return [];
  const marked = [...(hit.snippet ?? "").matchAll(/<mark>([^<]{1,60})<\/mark>/g)].map((m) => m[1]);
  const out: string[] = [];
  const have = new Set<string>();
  const phrases: string[] = [];
  let size = 0;
  const add = (term: string, fromIndex = false) => {
    const t = term.replace(/\|/g, " ").replace(/\s+/g, " ").trim();
    const k = letters(t);
    if (!k || have.has(k) || size + t.length + 1 > FIND_MAX || out.length >= 12) return;
    // The index marks "time" of "time off": alone it would mark every "time".
    if (fromIndex && (isStopWord(k) || phrases.some((p) => p.split(" ").includes(k)))) return;
    have.add(k);
    if (k.includes(" ")) phrases.push(k);
    out.push(t);
    size += t.length + 1;
  };
  add(text);
  // The phrase as typed holds every word of the question; only the ones that go together are phrases below.
  phrases.length = 0;
  typed.forEach((w) => add(w));
  if (hit.also) add(hit.also.found);
  marked.forEach((w) => add(w, true));
  return out;
}

const KEY = "find=";

/** The address of a search result: the document, and after the # what to look for in it. */
export function foundHref(query: string, hit: FoundBy): string {
  const terms = termsFor(query, hit);
  return `/doc/${hit.id}${terms.length ? `#${KEY}${encodeURIComponent(terms.join("|"))}` : ""}`;
}

/** What an address asks the page to look for; empty for any other #part. */
export function termsInHash(hash: string): string[] {
  const raw = hash.replace(/^#/, "");
  if (!raw.startsWith(KEY)) return [];
  try {
    return wordsToMark(decodeURIComponent(raw.slice(KEY.length)));
  } catch {
    return [];
  }
}

/** What to look for, best first: the phrase as it was typed, then any of its words. */
export function matchersFor(terms: string[]): RegExp[] {
  const phrase = terms[0]?.includes(" ") ? termMatcher([terms[0]]) : null;
  const any = termMatcher(terms);
  return [phrase, any].filter((re): re is RegExp => re !== null);
}
