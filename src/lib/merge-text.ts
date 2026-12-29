// Two people changed the same document (1.29.4, "Two people, one page"). What
// each of them changed since the version they both started from, part by
// part, so the editor can show both and ask. Pure and client-safe; nothing
// here decides anything: a caller picks a side for every part and
// `assemble` puts exactly those words together.
//
//   const parts = textParts(base, mine, theirs);   // null: too different to show in parts
//   parts.filter((p) => p.kind !== "same")         // "mine", "theirs" or "both" changed it
//   assemble(parts, (p) => choice[p.key])          // the text
//
// A part is one or more chunks: a paragraph, a heading, a whole list, a whole
// code block or ::: container (never cut inside one). Every chunk keeps the
// white space after it, so choosing "mine" everywhere gives back my text byte
// for byte.

import { lcsPairs } from "./diff";

export type Side = "mine" | "theirs";

interface Chunk {
  text: string;
  /** The line break(s) between it and the next one, as written. */
  sep: string;
}

export interface TextPart {
  key: string;
  /** Who changed it: nobody (or both the same way), one of them, or both differently. */
  kind: "same" | Side | "both";
  mine: string;
  theirs: string;
  chunks: { mine: Chunk[]; theirs: Chunk[] };
}

/** More changed chunks than this on one side: shown as one whole text instead. */
const MAX_CHUNKS = 1500;

/** The text in chunks that put together are the text again, exactly. */
export function chunksOf(text: string): Chunk[] {
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const out: Chunk[] = [];
  let body = "";
  let blank = "";
  let fence = "";
  let depth = 0;
  const flush = () => {
    if (!body && !blank) return;
    const end = /(\r?\n)*$/.exec(body)?.[0] ?? "";
    out.push({ text: body.slice(0, body.length - end.length), sep: end + blank });
    body = "";
    blank = "";
  };
  for (const line of lines) {
    if (!fence && depth === 0 && !line.trim()) {
      blank += line;
      continue;
    }
    if (blank) flush();
    body += line;
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length).trim()) fence = "";
    } else if (mark) fence = mark;
    else if (/^:{3,}\s*\S/.test(line)) depth++;
    else if (/^:{3,}\s*$/.test(line) && depth > 0) depth--;
  }
  flush();
  return out;
}

const textOf = (chunks: readonly Chunk[]) => chunks.map((c, i) => c.text + (i < chunks.length - 1 ? c.sep : "")).join("");
const sameChunks = (a: readonly Chunk[], b: readonly Chunk[]) => a.length === b.length && a.every((c, i) => c.text === b[i].text);

/** Where each chunk of `a` is in `b`, or null when they are too different to say. */
function matches(a: Chunk[], b: Chunk[]): Map<number, number> | null {
  const out = new Map<number, number>();
  let start = 0;
  while (start < a.length && start < b.length && a[start].text === b[start].text) {
    out.set(start, start);
    start++;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1].text === b[endB - 1].text) out.set(--endA, --endB);
  if (endA - start > MAX_CHUNKS || endB - start > MAX_CHUNKS) return null;
  const mid = lcsPairs(
    a.slice(start, endA).map((c) => c.text),
    b.slice(start, endB).map((c) => c.text)
  );
  for (const [i, j] of mid) out.set(start + i, start + j);
  return out;
}

/** Both texts against the one they started from. */
export function textParts(base: string, mine: string, theirs: string): TextPart[] | null {
  const b = chunksOf(base);
  const m = chunksOf(mine);
  const t = chunksOf(theirs);
  const inMine = matches(b, m);
  const inTheirs = matches(b, t);
  if (!inMine || !inTheirs) return null;

  const parts: TextPart[] = [];
  const add = (kind: TextPart["kind"], mc: Chunk[], tc: Chunk[]) => {
    const last = parts[parts.length - 1];
    if (last && kind === "same" && last.kind === "same") {
      last.chunks.mine.push(...mc);
      last.chunks.theirs.push(...tc);
    } else parts.push({ key: `t${parts.length}`, kind, mine: "", theirs: "", chunks: { mine: [...mc], theirs: [...tc] } });
  };
  let bi = 0;
  let mi = 0;
  let ti = 0;
  const region = (bTo: number, mTo: number, tTo: number) => {
    const bc = b.slice(bi, bTo);
    const mc = m.slice(mi, mTo);
    const tc = t.slice(ti, tTo);
    if (!bc.length && !mc.length && !tc.length) return;
    const kind = sameChunks(mc, tc) ? "same" : sameChunks(mc, bc) ? "theirs" : sameChunks(tc, bc) ? "mine" : "both";
    add(kind, mc, tc);
  };
  for (let i = 0; i < b.length; i++) {
    const mAt = inMine.get(i);
    const tAt = inTheirs.get(i);
    if (mAt === undefined || tAt === undefined) continue;
    region(i, mAt, tAt);
    add("same", [m[mAt]], [t[tAt]]);
    bi = i + 1;
    mi = mAt + 1;
    ti = tAt + 1;
  }
  region(b.length, m.length, t.length);
  for (const p of parts) {
    p.mine = textOf(p.chunks.mine);
    p.theirs = textOf(p.chunks.theirs);
  }
  return parts;
}

/** The text these choices make. Unchanged parts are written as in mine. */
export function assemble(parts: readonly TextPart[], pick: (part: TextPart) => Side): string {
  const chunks = parts.flatMap((p) => p.chunks[p.kind === "same" ? "mine" : pick(p)]);
  return chunks
    .map((c, i) => {
      if (i === chunks.length - 1) return c.text + c.sep;
      // A chunk that ended its own text has no blank line after it yet.
      return c.text + (/\n[^\S\n]*\r?\n/.test(c.sep) || !c.text ? c.sep : "\n\n");
    })
    .join("");
}

/** Where a place in `before` is in `after` (the text was edited somewhere): used to keep a dropped file's place. */
export function mapOffset(before: string, after: string, at: number): number {
  if (before === after) return at;
  let start = 0;
  const max = Math.min(before.length, after.length);
  while (start < max && before[start] === after[start]) start++;
  if (at <= start) return at;
  let end = 0;
  while (end < max - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  if (at >= before.length - end) return after.length - (before.length - at);
  return after.length - end;
}
