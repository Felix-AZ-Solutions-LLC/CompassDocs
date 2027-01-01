// Two people changed the same document (1.29.4, "Two people, one page"): the
// whole of it, the text part by part (lib/merge-text) and the fields beside
// it. Pure: it says what differs and puts together what was chosen; it never
// chooses.

import { assemble, textParts, type Side, type TextPart } from "@/lib/merge-text";

/** The fields two people can both have changed, as the editor holds them. */
export interface ClashFields {
  title: string;
  content: string;
  summary: string;
  tags: string;
  type: string;
  space_id: number | undefined;
  category_id: number | null;
  parent_id: number | null;
  publish_at: string;
  archive_at: string;
  points: string[];
  applies_to: string;
  /** 1.38.0. */
  cover: boolean;
}

export interface ClashPart {
  key: string;
  label: string;
  /** Who changed it since the version both started from. */
  kind: Side | "both";
  mine: string;
  theirs: string;
  /** Shown as formatted text rather than as a value. */
  text: boolean;
}

export interface Clash {
  parts: ClashPart[];
  /** The text, in parts; null when it can only be chosen as a whole. */
  text: TextPart[] | null;
  mine: ClashFields;
  theirs: ClashFields;
}

export interface ClashNames {
  type: (value: string) => string;
  space: (id: number | undefined) => string;
  category: (id: number | null) => string;
  /** A schedule's date and time as people read it. */
  when: (local: string) => string;
}

type FieldGroup = { key: string; label: string; of: (keyof ClashFields)[]; show: (f: ClashFields, n: ClashNames) => string };

const GROUPS: FieldGroup[] = [
  { key: "title", label: "Title", of: ["title"], show: (f) => f.title },
  {
    key: "place",
    label: "Place",
    of: ["space_id", "category_id", "parent_id"],
    show: (f, n) => [n.space(f.space_id), n.category(f.category_id), f.parent_id === null ? "" : "under another page"].filter(Boolean).join(", "),
  },
  { key: "type", label: "Type", of: ["type"], show: (f, n) => n.type(f.type) },
  { key: "summary", label: "Summary", of: ["summary"], show: (f) => f.summary },
  { key: "tags", label: "Tags", of: ["tags"], show: (f) => f.tags },
  {
    key: "schedule",
    label: "Schedule",
    of: ["publish_at", "archive_at"],
    show: (f, n) => [f.publish_at && `Publishes ${n.when(f.publish_at)}`, f.archive_at && `Unpublishes ${n.when(f.archive_at)}`].filter(Boolean).join(", "),
  },
  { key: "points", label: "In short", of: ["points"], show: (f) => f.points.map((p, i) => `${i + 1}. ${p}`).join("\n") },
  { key: "applies_to", label: "Applies to", of: ["applies_to"], show: (f) => f.applies_to },
  { key: "cover", label: "Cover", of: ["cover"], show: (f) => (f.cover ? "On" : "Off") },
];

/** The same value, however it is spaced. */
function valueOf(f: ClashFields, k: keyof ClashFields): string {
  const v = f[k];
  if (k === "tags") return String(v).split(",").map((t) => t.trim()).filter(Boolean).join(",");
  if (k === "points") return JSON.stringify((v as string[]).map((p) => p.trim()).filter(Boolean));
  return typeof v === "string" && k !== "content" ? v.trim() : String(v ?? "");
}

/**
 * What differs between mine and theirs, against the version both started
 * from. `normal` makes texts comparable where the rich editor wrote mine
 * (asEditorWrites); the untouched originals stay in `mine` and `theirs`.
 */
export function clashOf(base: ClashFields, mine: ClashFields, theirs: ClashFields, names: ClashNames, normal: (markdown: string) => string = (s) => s): Clash {
  const parts: ClashPart[] = [];
  for (const g of GROUPS) {
    const changed = (a: ClashFields, b: ClashFields) => g.of.some((k) => valueOf(a, k) !== valueOf(b, k));
    if (!changed(mine, theirs)) continue;
    parts.push({
      key: g.key,
      label: g.label,
      kind: !changed(mine, base) ? "theirs" : !changed(theirs, base) ? "mine" : "both",
      mine: g.show(mine, names),
      theirs: g.show(theirs, names),
      text: false,
    });
  }
  const [b, m, t] = [normal(base.content), normal(mine.content), normal(theirs.content)];
  const text = textParts(b, m, t);
  if (text) {
    const differ = text.filter((p) => p.kind !== "same");
    differ.forEach((p, i) =>
      parts.push({
        key: p.key,
        label: differ.length > 1 ? `Text, change ${i + 1} of ${differ.length}` : "Text",
        kind: p.kind as ClashPart["kind"],
        mine: p.mine,
        theirs: p.theirs,
        text: true,
      })
    );
  } else if (m !== t) {
    parts.push({ key: "content", label: "Text", kind: m === b ? "theirs" : t === b ? "mine" : "both", mine: mine.content, theirs: theirs.content, text: true });
  }
  return { parts, text, mine, theirs };
}

/** What only one of the two changed is theirs to keep; what both changed waits for an answer. */
export function firstChoices(clash: Clash): Record<string, Side | undefined> {
  return Object.fromEntries(clash.parts.map((p) => [p.key, p.kind === "both" ? undefined : p.kind]));
}

export const allOf = (clash: Clash, side: Side): Record<string, Side> => Object.fromEntries(clash.parts.map((p) => [p.key, side]));

/** The document these choices make, and whether something of mine is not in it. */
export function resolveClash(clash: Clash, choice: Record<string, Side | undefined>): { fields: ClashFields; mineLoses: boolean } {
  const { parts, text, mine, theirs } = clash;
  const fields: ClashFields = { ...mine };
  for (const g of GROUPS) {
    if (!parts.some((p) => p.key === g.key) || choice[g.key] !== "theirs") continue;
    for (const k of g.of) Object.assign(fields, { [k]: theirs[k] });
  }
  const written = parts.filter((p) => p.text);
  // One side everywhere: its own words, byte for byte.
  if (written.length && written.every((p) => choice[p.key] === "theirs")) fields.content = theirs.content;
  else if (text && written.some((p) => choice[p.key] === "theirs")) fields.content = assemble(text, (p) => choice[p.key] ?? "mine");
  return { fields, mineLoses: parts.some((p) => p.kind !== "theirs" && choice[p.key] === "theirs") };
}
