// The request forms a search finds (1.29.7), for Get help and the customer
// portal alike. Pure: the caller hands in only the forms this person may
// use, and only staff searches hand in the workspace's own words (`own`,
// lib/search-words). The portal never does: a customer whose "bat phone"
// found the on-call form would learn what the workspace calls it.

import { conceptsIn, isStopWord, spaced } from "../everyday-words";
import { cleanHelpQuery, queryWords } from "./help-centre-shared";

/** One thing the person asked for: what they typed (each word as a prefix), and what else means the same. */
export interface AskedFor {
  /** The typed words, lower-case. More than one: a phrase the everyday words know ("time off"). */
  words: string[];
  also: string[];
}

/**
 * What a search box's words ask for: phrases the lists know stay whole,
 * small words ("I need a …") go when something else is left to look for.
 */
export function askedFor(q: string, own: readonly (readonly string[])[] = []): AskedFor[] {
  const clean = cleanHelpQuery(q);
  const out: AskedFor[] = [];
  let inside: string[] = [];
  for (const c of conceptsIn(clean, own)) {
    const words = queryWords(c.typed);
    if (!words.length) continue;
    if (words.length === 1 && inside.includes(words[0])) continue;
    // A phrase's own words follow it in the list: the phrase stands for them.
    if (words.length > 1 && c.also.length) inside = words;
    out.push({ words, also: c.also });
    if (out.length === 8) break;
  }
  if (out.length) return out;
  return queryWords(clean).map((w) => ({ words: [w], also: [] }));
}

/** How a request starts, not what it is for: left out when something else is left to look for. */
const POLITE = new Set(["need", "want", "help", "please", "get", "something"]);
const IN_MANY = new Set([...POLITE, "new", "request"]);

/**
 * The forms a search finds, best first, in the given order otherwise: every
 * word in the title, then in the title and description ("pass" finds
 * "Password reset"); then with words that mean the same ("computer" finds
 * "New laptop"). When no form has them all ("my laptop screen is cracked"),
 * the forms whose title has one of them.
 */
export function matchRequestTypes<T extends { id: number; title: string; description: string }>(
  types: readonly T[],
  q: string,
  limit: number,
  own: readonly (readonly string[])[] = []
): T[] {
  if (cleanHelpQuery(q).length < 2 || limit <= 0) return [];
  const all = askedFor(q, own);
  const asked = all.some((a) => !polite(a, POLITE)) ? all.filter((a) => !polite(a, POLITE)) : all;
  if (!asked.length) return [];
  const read = types.map((t) => ({ t, title: wordsOf(t.title), all: wordsOf(`${t.title} ${t.description}`) }));
  const ranked = read.flatMap(({ t, title, all }) => {
    if (asked.every((a) => hasTyped(title, a))) return [{ t, rank: 0 }];
    if (asked.every((a) => hasTyped(all, a))) return [{ t, rank: 1 }];
    if (asked.every((a) => hasTyped(title, a) || hasAlso(title, a))) return [{ t, rank: 2 }];
    if (asked.every((a) => hasTyped(all, a) || hasAlso(all, a))) return [{ t, rank: 3 }];
    return [];
  });
  if (!ranked.length && asked.length > 1) {
    const named = (title: string[], a: AskedFor) => hasWhole(title, a.words) || hasAlso(title, a);
    // A word every form is called by says nothing about which one, and nor do these.
    const telling = asked.filter((a) => (a.words.length > 1 || a.words[0].length > 2) && !polite(a, IN_MANY) && !(read.length > 1 && read.every((r) => named(r.title, a))));
    for (const { t, title } of read) {
      const n = telling.filter((a) => named(title, a)).length;
      if (n) ranked.push({ t, rank: 100 - n });
    }
  }
  return ranked
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map((r) => r.t);
}

const polite = (a: AskedFor, words: Set<string>) => a.words.length === 1 && words.has(a.words[0]);

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Every typed word starts a word of the text. */
const hasTyped = (text: string[], a: AskedFor) => a.words.every((w) => text.some((m) => m.startsWith(w)));

/** One of the words that mean the same is there, whole: "app" is software, "approval" is not. */
const hasAlso = (text: string[], a: AskedFor) => a.also.some((term) => hasWhole(text, wordsOf(spaced(term))));

/** The words in a row, whole or as a plural. */
function hasWhole(text: string[], words: string[]): boolean {
  if (!words.length || (words.length === 1 && isStopWord(words[0]))) return false;
  for (let i = 0; i + words.length <= text.length; i++) if (words.every((w, n) => sameWord(text[i + n], w))) return true;
  return false;
}

const singular = (w: string) => (w.length > 3 ? w.replace(/ies$/, "y").replace(/([^s])s$/, "$1") : w);
const sameWord = (a: string, b: string) => a === b || singular(a) === singular(b);
