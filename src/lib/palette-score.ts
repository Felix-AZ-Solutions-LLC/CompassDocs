// Forgiving matching for the command palette. Pure and dependency-free so it
// can be unit-tested and run on every keystroke without allocating much.
//
// Tiers, best first: exact, prefix, the start of a word, inside a word, then
// what typing does to a name: its words in another order, without the space,
// by their first letters, or with a slip of the fingers. Letters that merely
// occur in that order somewhere in a name are no match.
// A match always returns the ranges it consumed so the row can highlight them.

export interface FuzzyMatch {
  score: number;
  ranges: [number, number][];
}

/** Anything below this is not worth showing. */
export const SCORE_FLOOR = 40;

const SEPARATOR = /[\s\-_/.,&()“”"]/;

interface Word {
  at: number;
  text: string;
}

function wordsOf(s: string): Word[] {
  const out: Word[] = [];
  for (let i = 0; i < s.length; i++) {
    if (SEPARATOR.test(s[i])) continue;
    if (i === 0 || SEPARATOR.test(s[i - 1])) out.push({ at: i, text: s[i] });
    else out[out.length - 1].text += s[i];
  }
  return out;
}

/** Letters added, left out, swapped or wrong between two short words (counted no further than it matters). */
function slips(a: string, b: string): number {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = last;
    last = row;
  }
  return last[b.length];
}

/**
 * How much of `word` was meant by `typed`, typed with a slip: 0 when it
 * wasn't. One slip from four letters on, two from eight; both begin alike and
 * end alike, so "desk" is not the beginning of "description".
 */
function mistyped(typed: string, word: string): number {
  const max = typed.length >= 8 ? 2 : typed.length >= 4 ? 1 : 0;
  if (!max || (typed[0] !== word[0] && typed[0] !== word[1])) return 0;
  const end = typed.slice(-2);
  let best = 0;
  let least = max + 1;
  // A letter too many is a slip in a longer word; in four letters it is another word ("team", "template").
  for (let n = typed.length > 4 ? typed.length - max : 4; n <= Math.min(word.length, typed.length + max); n++) {
    if (word[n - 1] !== end[1] && word.slice(n - 2, n) !== end[1] + end[0]) continue;
    const k = slips(typed, word.slice(0, n));
    if (k < least) [least, best] = [k, n];
  }
  return best;
}

/**
 * Score `query` against `target`. Returns null when there is no match at all.
 * Shorter targets win ties, so "Links" beats "Quick links launchpad" for "li".
 */
export function fuzzy(query: string, target: string): FuzzyMatch | null {
  const q = query.trim().toLowerCase();
  if (!q) return { score: 50, ranges: [] };
  const t = target.toLowerCase();
  if (!t) return null;

  const lengthBonus = Math.max(0, 20 - target.length / 4);

  if (t === q) return { score: 1000 + lengthBonus, ranges: [[0, target.length]] };

  if (t.startsWith(q)) return { score: 800 + lengthBonus, ranges: [[0, q.length]] };

  const words = wordsOf(t);
  for (const w of words) {
    if (w.at > 0 && t.startsWith(q, w.at)) {
      return { score: 650 + lengthBonus - w.at / 8, ranges: [[w.at, w.at + q.length]] };
    }
  }

  // One or two letters are inside nearly every name.
  const at = q.length > 2 ? t.indexOf(q) : -1;
  if (at >= 0) return { score: 500 + lengthBonus - at / 8, ranges: [[at, at + q.length]] };

  const typed = wordsOf(q);
  if (typed.length > 1) {
    // Every word of it, in whatever order: "document new".
    const ranges: [number, number][] = [];
    let slipped = false;
    for (const { text } of typed) {
      let w = words.find((w) => w.text.startsWith(text) && !ranges.some(([a]) => a === w.at));
      let n = text.length;
      if (!w) {
        w = words.find((w) => (n = mistyped(text, w.text)) > 0);
        slipped = true;
      }
      if (!w) return null;
      ranges.push([w.at, w.at + n]);
    }
    ranges.sort((a, b) => a[0] - b[0]);
    return { score: (slipped ? 200 : 450) + lengthBonus, ranges };
  }

  // Without its spaces ("signin", "wifi"), from the start of a word.
  for (let i = 0; i < words.length - 1; i++) {
    let rest = q;
    const ranges: [number, number][] = [];
    for (let k = i; k < words.length && rest; k++) {
      const { at, text } = words[k];
      if (!rest.startsWith(text) && !text.startsWith(rest)) break;
      const n = Math.min(text.length, rest.length);
      ranges.push([at, at + n]);
      rest = rest.slice(n);
    }
    if (!rest) return { score: 400 + lengthBonus, ranges };
  }
  // The first letters of words that stand together ("nd").
  const first = words.map((w) => w.text[0]).join("").indexOf(q);
  if (q.length > 1 && first >= 0) {
    return { score: 300 + lengthBonus, ranges: words.slice(first, first + q.length).map((w) => [w.at, w.at + 1]) };
  }
  for (const w of words) {
    const n = mistyped(q, w.text);
    if (n) return { score: 200 + lengthBonus, ranges: [[w.at, w.at + n]] };
  }
  return null;
}

export interface WeightedField {
  text: string;
  weight: number;
  /** Only the primary field's ranges are used for highlighting. */
  primary?: boolean;
}

/** A field nobody sees is matched from the start of its words or not at all: "port" is not in "reports" there. */
const WORD_START = 600;

/**
 * Best score across several fields (label, keywords, subtitle…). Ranges come
 * from the primary field only — highlighting a keyword the user can't see
 * would be confusing.
 */
export function bestScore(query: string, fields: WeightedField[]): FuzzyMatch | null {
  let best: FuzzyMatch | null = null;
  let primaryRanges: [number, number][] = [];
  for (const f of fields) {
    const m = fuzzy(query, f.text);
    if (!m || (query.trim() && !f.primary && m.score < WORD_START)) continue;
    const scaled = m.score * f.weight;
    if (f.primary) primaryRanges = m.ranges;
    if (!best || scaled > best.score) best = { score: scaled, ranges: m.ranges };
  }
  if (!best) return null;
  return { score: best.score, ranges: primaryRanges.length ? primaryRanges : best.ranges };
}
