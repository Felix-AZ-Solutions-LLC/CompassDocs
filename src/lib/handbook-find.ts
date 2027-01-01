// Find in a handbook (1.29.9): the places in one document's text where the
// words are, and what the reader's page marks when it opens there. Pure, for
// the server (lib/handbook-search) and the browser (the reader's marks), so
// both look for the same words. Which documents match is the database's
// answer; this only says where in them, so a word it can't place costs a jump
// to the top of the document, never a result.

import { isStopWord, spaced, type Concept } from "./everyday-words";
import { headingIds } from "./heading-slug";
import { sameTitle } from "./drop-title";
import { plainSnippet } from "./snippet";
import { withoutPageBreaks } from "./page-breaks";

/** What the search box takes. */
export const FIND_MAX = 200;
/** Places shown per document. */
export const PLACES_PER_DOC = 3;
const SNIPPET = 150;

export interface FoundPlace {
  /** The heading above it, as text; '' before the first one. */
  heading: string;
  /** That heading's id on the page; '' for the top. */
  anchor: string;
  /** The words around it, the found ones marked. */
  parts: { text: string; hit: boolean }[];
  /** The words as they stand there: what the page marks. */
  words: string[];
}

export interface FoundDocument {
  doc_id: number;
  /** Its number and section in the handbook, as the contents say them. */
  number: number;
  title: string;
  section: string;
  /** Found by a word that means the same as the one typed: "time off" for "vacation". */
  also: string | null;
  places: FoundPlace[];
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One word and its everyday endings: "expense" finds "expenses", "report" finds "reporting". */
function wordPattern(w: string): string {
  if (w.length <= 3 || !/^\p{L}+$/u.test(w)) return `${esc(w)}(?:'?s)?`;
  const base = w.replace(/(?:ies|ing|ed|es|s|e|y)$/u, "");
  return `${esc(base.length >= 3 ? base : w)}\\p{L}{0,4}`;
}

/** A term, its words with anything but letters between them ("wi-fi", "time off"). */
export function termPattern(term: string): string {
  return spaced(term.toLowerCase()).split(" ").filter(Boolean).map(wordPattern).join("[^\\p{L}\\p{N}]{1,3}");
}

/** Finds any of the terms, as whole words; null when there is nothing to look for. */
export function termMatcher(terms: string[]): RegExp | null {
  const alts = [...new Set(terms.map(termPattern))].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!alts.length) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join("|")})(?![\\p{L}\\p{N}])`, "giu");
}

interface Block {
  text: string;
  heading: string;
  anchor: string;
}

/** The text in reading pieces (a paragraph, a list item, a table row, a heading), each under its heading. */
function blocksOf(markdown: string, title: string): Block[] {
  const out: Block[] = [];
  const idFor = headingIds();
  let heading = "";
  let anchor = "";
  let fence = "";
  let first = true;
  let buf: string[] = [];
  const flush = () => {
    const text = plainSnippet(buf.join(" ").slice(0, 2000));
    if (text) out.push({ text, heading, anchor });
    buf = [];
  };
  // A page break with a name is a heading there, as it is on the page.
  for (const line of withoutPageBreaks(markdown).split(/\r?\n/)) {
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && (!fence || (mark[0] === fence[0] && mark.length >= fence.length))) {
      flush();
      fence = fence ? "" : mark;
      first = false;
      continue;
    }
    if (fence) {
      buf.push(line);
      continue;
    }
    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      flush();
      const text = plainSnippet(h[2]);
      // The page shows the title once, above the text (lib/drop-title).
      if (!(first && h[1].length === 1 && sameTitle(text, title)) && text) {
        heading = text;
        anchor = idFor(text);
        out.push({ text, heading, anchor });
      }
      first = false;
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    first = false;
    if (/^\s*(?:[-*+]|\d+[.)])\s|^\s*\|/.test(line)) flush();
    buf.push(line);
  }
  flush();
  return out;
}

/** About SNIPPET characters around the first of the words, cut between words. */
function around(text: string, re: RegExp): { parts: FoundPlace["parts"]; words: string[] } {
  re.lastIndex = 0;
  const at = re.exec(text)?.index ?? 0;
  let from = Math.max(0, at - 50);
  let to = Math.min(text.length, from + SNIPPET);
  if (from > 0) from = Math.min(at, text.indexOf(" ", from) + 1 || at);
  if (to < text.length) to = Math.max(text.lastIndexOf(" ", to), at + 1);
  const cut = text.slice(from, to);
  const parts: FoundPlace["parts"] = [];
  const words = new Set<string>();
  let last = 0;
  // matchAll starts where the last exec left off.
  re.lastIndex = 0;
  for (const m of cut.matchAll(re)) {
    if (m.index > last) parts.push({ text: cut.slice(last, m.index), hit: false });
    parts.push({ text: m[0], hit: true });
    words.add(m[0].toLowerCase());
    last = m.index + m[0].length;
  }
  if (last < cut.length) parts.push({ text: cut.slice(last), hit: false });
  if (from > 0) parts.unshift({ text: "… ", hit: false });
  if (to < text.length) parts.push({ text: " …", hit: false });
  return { parts, words: [...words] };
}

/**
 * The best places in one document, in reading order: the pieces with the most
 * of what was asked, a typed word before one that means the same.
 */
export function placesIn(markdown: string, title: string, concepts: Concept[], max = PLACES_PER_DOC): FoundPlace[] {
  const wanted = concepts
    .filter((c) => !isStopWord(c.typed))
    .map((c) => ({ typed: termMatcher([c.typed]), also: termMatcher(c.also) }));
  const any = termMatcher(concepts.filter((c) => !isStopWord(c.typed)).flatMap((c) => [c.typed, ...c.also]));
  if (!any || !wanted.length) return [];
  const has = (re: RegExp | null, text: string) => {
    if (!re) return false;
    re.lastIndex = 0;
    return re.test(text);
  };
  const scored = blocksOf(markdown, title).flatMap((b, i) => {
    const score = wanted.reduce((n, w) => n + (has(w.typed, b.text) ? 1 : has(w.also, b.text) ? 0.35 : 0), 0);
    return score > 0 ? [{ b, i, score }] : [];
  });
  const best = Math.max(0, ...scored.map((s) => s.score));
  return scored
    .filter((s) => s.score >= best / 2)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    // One place per heading: two hits in one paragraph's section are one jump.
    .filter((s, n, all) => all.findIndex((x) => x.b.anchor === s.b.anchor) === n)
    .slice(0, max)
    .sort((a, b) => a.i - b.i)
    .map(({ b }) => ({ heading: b.heading, anchor: b.anchor, ...around(b.text, any) }));
}

/** The words a link asks the page to mark (`?find=time off|vacation`), bounded: they come from an address. */
export function wordsToMark(raw: string | null | undefined): string[] {
  return (raw ?? "")
    .slice(0, FIND_MAX)
    .split("|")
    .map((w) => w.trim())
    .filter(Boolean)
    .slice(0, 12);
}

/** The address of a place: the policy's page, the box's words, what to mark, the heading. */
export function placeHref(handbookId: number, docId: number, q: string, place: FoundPlace | null): string {
  const params = new URLSearchParams({ q });
  if (place?.words.length) params.set("find", place.words.slice(0, 12).join("|").slice(0, FIND_MAX));
  return `/handbooks/${handbookId}/${docId}?${params}${place?.anchor ? `#${encodeURIComponent(place.anchor)}` : ""}`;
}
