// "Suggest a correction" (1.29.12): what the profile and the server both know. Which details can be named, where each
// comes from, and what may be sent. Pure module.

import type { DirectoryField, DirectoryPerson } from "./directory";
import { cellValue, rawValue } from "./directory-display";

/** The contact columns that aren't rows of the registry, with the words the profile uses. */
const CONTACT = [
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "mobile", label: "Mobile" },
];
/** Columns of the person's row: on a synced person they are the provider's (lib/directory syncs write them). */
const COLUMNS = new Set(["name", "title", "department", "office", ...CONTACT.map((c) => c.key)]);

export const MAX_SUGGESTED = 200;
export const MAX_NOTE = 500;
export const MAX_ANSWER = 300;

export const SOURCE_NAME: Record<string, string> = { graph: "Microsoft 365", google: "Google Workspace" };

export interface CorrectableField {
  /** The registry's key, a contact column, or "" for something else. */
  key: string;
  label: string;
  /** As the profile shows it. */
  value: string;
  /** As it is stored: what a correction replaces. */
  raw: string;
  type: "text" | "email" | "tel" | "date";
  /** The values other people have, when the field has a list. */
  options?: { value: string; label: string }[];
  /** "Microsoft 365" or "Google Workspace" when a sync writes it: corrected there, or the next sync undoes it. */
  from?: string;
  /** Links to other people ("Reports to"): chosen in the editor, so never accepted in one click. */
  people?: boolean;
}

/** Where a value comes from, when that isn't CompassDocs. */
export function syncedFrom(person: Pick<DirectoryPerson, "source" | "synced" | "manual">, key: string): string | undefined {
  const from = SOURCE_NAME[person.source];
  if (!from) return undefined;
  if (COLUMNS.has(key)) return from;
  return person.synced?.[key] && person.manual?.[key] === undefined ? from : undefined;
}

/**
 * The details somebody can say are wrong. `person` and `fields` are the viewer's own (lib/directory-viewer), and
 * `hidden` the keys kept from them: one of those is never offered, so asking about it answers like no such detail.
 */
export function correctableFields(person: DirectoryPerson, fields: DirectoryField[], hidden: ReadonlySet<string>): CorrectableField[] {
  const one = (key: string, label: string, type: CorrectableField["type"]): CorrectableField => {
    const f = fields.find((x) => x.key === key);
    const options = f?.options.filter((o) => !o.hidden).map((o) => ({ value: o.value, label: o.label || o.value }));
    return {
      key,
      label,
      value: cellValue(person, key, fields),
      raw: rawValue(person, key),
      type,
      ...(options?.length ? { options } : {}),
      ...(syncedFrom(person, key) ? { from: syncedFrom(person, key) } : {}),
      ...(f?.kind === "people" ? { people: true } : {}),
    };
  };
  const label = (key: string, fallback: string) => fields.find((f) => f.key === key)?.label ?? fallback;
  return [
    one("name", "Name", "text"),
    one("title", label("title", "Title"), "text"),
    one("department", label("department", "Department"), "text"),
    ...CONTACT.map((c) => one(c.key, c.label, c.key === "email" ? "email" : "tel")),
    one("office", label("office", "Office"), "text"),
    ...fields.filter((f) => !COLUMNS.has(f.key)).map((f) => one(f.key, f.label, f.kind === "date" ? "date" : f.display === "phone" ? "tel" : "text")),
  ].filter((f) => !hidden.has(f.key));
}

/** What to say about a suggestion before it is sent, or nothing when it can go. The server asks the same. */
export function suggestionProblem(field: CorrectableField | undefined, suggested: string, note: string): string | undefined {
  if (!field) return note.trim() ? undefined : "Say what is wrong.";
  const v = suggested.trim();
  if (!v) return note.trim() ? undefined : "Write what it should say, or explain in the note.";
  if (v === field.raw.trim() || v === field.value.trim()) return "That is what it says now.";
  if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "Write a full email address.";
  if (field.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Choose a date.";
  return undefined;
}

/** What an editor can do with one: put it in with a click, correct it at the source, or open the editor. */
export type CorrectionHow = "accept" | "source" | "edit";

export interface Correction {
  id: number;
  person_id: number;
  person_name: string;
  /** "" for something else. */
  field: string;
  label: string;
  /** What the profile says now, as shown, and as stored (sent back with Accept, so nobody accepts over a newer change). */
  now: string;
  now_raw: string;
  /** What it said when this was sent, when that is no longer what it says. */
  was?: string;
  suggested: string;
  note: string;
  by: string;
  at: string;
  how: CorrectionHow;
  /** For "source": which one. */
  from?: string;
}

export type CorrectionAnswer = "accept" | "done" | "decline";
