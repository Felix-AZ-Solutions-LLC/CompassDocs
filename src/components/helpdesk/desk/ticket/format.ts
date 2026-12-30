// The reply box's formatting buttons (1.29.8): what each does to the text and
// the selection. Markdown underneath, as everything written on the desk is.
// Pure, so the tests can run it.

export interface Edit {
  text: string;
  start: number;
  end: number;
}

/** Bold ("**") or italic ("_") around the selection, or off again; with nothing selected the caret sits between the marks. */
export function toggleMark({ text, start, end }: Edit, mark: "**" | "_"): Edit {
  const n = mark.length;
  // The spaces at the ends of a double-clicked word stay outside.
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  const inner = text.slice(start, end);
  if (text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) {
    return { text: text.slice(0, start - n) + inner + text.slice(end + n), start: start - n, end: end - n };
  }
  if (inner.length > 2 * n && inner.startsWith(mark) && inner.endsWith(mark)) {
    return { text: text.slice(0, start) + inner.slice(n, -n) + text.slice(end), start, end: end - 2 * n };
  }
  // A mark never spans lines: each line gets its own.
  const wrapped = inner.includes("\n")
    ? inner
        .split("\n")
        .map((l) => (l.trim() ? l.replace(/^(\s*(?:[-*] |\d+\. )?)(.*?)(\s*)$/, `$1${mark}$2${mark}$3`) : l))
        .join("\n")
    : `${mark}${inner}${mark}`;
  const next = text.slice(0, start) + wrapped + text.slice(end);
  return inner.includes("\n") ? { text: next, start, end: start + wrapped.length } : { text: next, start: start + n, end: end + n };
}

/** "- " in front of every line the selection touches, or off when they all have it. */
export function toggleList({ text, start, end }: Edit): Edit {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const stop = text.indexOf("\n", Math.max(start, end - 1));
  const to = stop < 0 ? text.length : stop;
  const lines = text.slice(from, to).split("\n");
  const has = (l: string) => /^\s*[-*] /.test(l);
  const off = lines.some((l) => l.trim()) && lines.every((l) => !l.trim() || has(l));
  const next = lines.map((l) => (off ? l.replace(/^(\s*)[-*] /, "$1") : has(l) || (!l.trim() && lines.length > 1) ? l : `- ${l}`)).join("\n");
  // A list needs a blank line above it, or it runs on from the paragraph.
  const above = text.slice(0, from);
  const gap = !off && above.trim() && !above.endsWith("\n\n") && !/(^|\n)\s*[-*] [^\n]*\n$/.test(above) ? "\n" : "";
  const at = from + gap.length;
  return { text: above + gap + next + text.slice(to), start: start === end ? at + next.length : at, end: at + next.length };
}

/** A typed address as one a link can carry: https:// added, mailto: for an email address; null when it is neither. */
export function linkAddress(raw: string): string | null {
  const v = raw.trim();
  if (!v || /[\s<>"()]/.test(v)) return null;
  if (/^(https?:\/\/|mailto:)\S+$/i.test(v)) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[\w.-]+:\d+(\/|$)/.test(v)) return null;
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(v)) return `mailto:${v}`;
  return /^[\w-]+(\.[\w-]+)+([:/?#]\S*)?$/.test(v) ? `https://${v}` : null;
}

export function insertLink({ text, start, end }: Edit, url: string, label: string): Edit {
  const name = label.trim().replace(/[[\]\s]+/g, " ").trim() || url.replace(/^mailto:/i, "");
  const link = `[${name}](${url})`;
  return { text: text.slice(0, start) + link + text.slice(end), start: start + link.length, end: start + link.length };
}
