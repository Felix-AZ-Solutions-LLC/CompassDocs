// Suggesting tags while they are typed (1.29.4). Tags are free text kept as
// "deploy, ci-cd, release", so "deploy" and "deploys" both came to exist.
// Pure: the field (components/TagInput) and the tests share it.

export interface KnownTag {
  tag: string;
  count: number;
}

const fold = (s: string) => s.trim().toLowerCase();
/** The same word in another coat: capitals, spaces, dashes, a plural. */
const stem = (s: string) => fold(s).replace(/[\s_-]+/g, "").replace(/(ies)$/, "y").replace(/([^s])s$/, "$1");

/** The tag being typed at the caret, and where it starts and ends in the field. */
export function tagAt(value: string, caret: number): { text: string; from: number; to: number } {
  const from = value.lastIndexOf(",", caret - 1) + 1;
  const next = value.indexOf(",", caret);
  const to = next < 0 ? value.length : next;
  return { text: value.slice(from, to).trim(), from, to };
}

export const tagList = (value: string): string[] => value.split(",").map((t) => t.trim()).filter(Boolean);

/**
 * Known tags for what is being typed: those that start with it, then the
 * same word written another way, then those that hold it; the most used
 * first in each. Tags already in the field are left out, but for the one
 * under the caret.
 */
export function suggestTags(known: readonly KnownTag[], value: string, caret: number, max = 8): KnownTag[] {
  const at = tagAt(value, caret);
  const typed = fold(at.text);
  const used = new Set([...tagList(value.slice(0, at.from)), ...tagList(value.slice(at.to))].map(fold));
  const rank = (t: string): number => {
    const k = fold(t);
    if (!typed) return 1;
    if (k.startsWith(typed)) return 1;
    if (stem(k) === stem(typed)) return 2;
    if (k.split(/[\s_-]+/).some((w) => w.startsWith(typed))) return 3;
    if (typed.length > 1 && k.includes(typed)) return 4;
    // "deploys" typed, "deploy" known.
    if (k.length > 2 && typed.startsWith(k)) return 5;
    return 0;
  };
  return known
    .map((t) => ({ t, r: used.has(fold(t.tag)) || fold(t.tag) === typed ? 0 : rank(t.tag) }))
    .filter((x) => x.r > 0)
    .sort((a, b) => a.r - b.r || b.t.count - a.t.count || a.t.tag.localeCompare(b.t.tag))
    .slice(0, max)
    .map((x) => x.t);
}

/** Put a tag where the caret is; the caret goes after it, ready for the next. */
export function placeTag(value: string, caret: number, tag: string): { value: string; caret: number } {
  const { from, to } = tagAt(value, caret);
  const before = value.slice(0, from).trimEnd();
  const after = value.slice(to).replace(/^,\s*/, "").trim();
  const head = `${before ? `${before} ` : ""}${tag}, `;
  return { value: head + after, caret: head.length };
}

/** The tags in the field that nobody uses yet (as far as this person can see). */
export function newTags(known: readonly KnownTag[], value: string): string[] {
  const have = new Set(known.map((t) => fold(t.tag)));
  return tagList(value).filter((t, i, all) => !have.has(fold(t)) && all.findIndex((x) => fold(x) === fold(t)) === i);
}
