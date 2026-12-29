// Filtering a space's documents in one click (1.29.5): what each chip keeps
// and what it counts. Pure, so the page and its tests agree.

import type { DocType } from "./types";

export const SHOW = ["", "drafts", "mine", "overdue"] as const;
export type Show = (typeof SHOW)[number];
export const TYPES = ["sop", "technical", "policy", "knowledge"] as const satisfies readonly DocType[];
export type TypeFilter = "" | (typeof TYPES)[number];

interface Filterable {
  type: DocType;
  status: string;
  author: string;
  review_due_at?: string | null;
}

/** Published, and past its review date (as the document's card says it). */
export function reviewOverdue(d: Pick<Filterable, "status" | "review_due_at">, now = Date.now()): boolean {
  return d.status === "published" && !!d.review_due_at && new Date(d.review_due_at).getTime() <= now;
}

/** `me`: the names this person's documents carry (My drafts goes by the same ones). */
export function keeps(d: Filterable, show: Show, type: TypeFilter, me: string[]): boolean {
  if (type && d.type !== type) return false;
  if (show === "drafts") return d.status === "draft";
  if (show === "overdue") return reviewOverdue(d);
  if (show === "mine") return me.some((n) => n.toLowerCase() === d.author.toLowerCase());
  return true;
}

export interface FilterCounts {
  show: Record<Show, number>;
  type: Record<(typeof TYPES)[number], number>;
}

/** What each chip would leave, with the other choice as it is. */
export function filterCounts(docs: Filterable[], show: Show, type: TypeFilter, me: string[]): FilterCounts {
  const n = (s: Show, t: TypeFilter) => docs.filter((d) => keeps(d, s, t, me)).length;
  return {
    show: Object.fromEntries(SHOW.map((s) => [s, n(s, type)])) as FilterCounts["show"],
    type: Object.fromEntries(TYPES.map((t) => [t, n(show, t)])) as FilterCounts["type"],
  };
}
