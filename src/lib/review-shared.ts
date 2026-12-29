// The review queue's rows and details (1.29.13), as the server hands them to
// the page. Pure: the page and the routes read the same shapes and limits.

import { diffBlocks } from "./diff";

/** What waits in the queue: changes to approve, suggestions to answer, documents to check again. */
export const REVIEW_KINDS = ["changes", "suggestions", "due"] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];

/** The most a reviewer writes with a decision: the bell keeps this much, so nothing is cut on the way. */
export const REVIEW_NOTE_MAX = 1000;
/** Sent to whoever suggested an edit when the reviewer writes nothing of their own. */
export const SUGGESTION_THANKS = "Thanks, done.";
/** How many documents "Still correct" takes at once. */
export const STILL_CORRECT_MAX = 200;

/** One thing in the queue, in the address and in the API: "changes-12". */
export type ReviewKey = `${ReviewKind}-${number}`;

export function parseReviewKey(raw: string | null | undefined): { kind: ReviewKind; id: number } | null {
  const m = /^(changes|suggestions|due)-([1-9]\d{0,9})$/.exec(raw ?? "");
  const id = m ? Number(m[2]) : 0;
  return m && id <= 2_147_483_647 ? { kind: m[1] as ReviewKind, id } : null;
}

export interface ReviewRow {
  key: ReviewKey;
  kind: ReviewKind;
  id: number;
  title: string;
  /** Who sent it; for a document due, who checked it last ("" when nobody has). */
  by: string;
  /** When it was sent, or came due. */
  at: string;
  /** "📘 Finance"; "" for a suggestion about no document. */
  space: string;
  /** What there is to look at: "2 changes", "Details only", "To publish"; "" for a document due. */
  what: string;
  /** This person may decide it (a document due: may say it is still correct). */
  can: boolean;
}

export interface ReviewPart {
  rows: ReviewRow[];
  /** Everything of this kind that matches, not only these rows. */
  total: number;
}

export type ReviewQueue = Record<ReviewKind, ReviewPart>;

/** A line about what changes beside the text: "Tags", from, to. */
export interface MetaChange {
  label: string;
  from: string;
  to: string;
}

export interface ChangeDetail {
  kind: "changes";
  id: number;
  document_id: number;
  document_title: string;
  title: string;
  content: string;
  author_name: string;
  /** This person sent it themselves. */
  own: boolean;
  created_at: string;
  note: string;
  /** A draft going live, rather than an edit to something published. */
  publish: boolean;
  target_status: string;
  ack_policy: "keep" | "reset" | "auto";
  ack_reason: string;
  space: string;
  /** The space it also moves to; null when it stays. */
  moves_to: string | null;
  /** Approved, anyone on the internet can read it. */
  goes_public: boolean;
  live: { title: string; content: string; status: string };
  meta: MetaChange[];
  /** The live text was edited after this was sent: approving puts the older wording back. */
  edited_since: { by: string; at: string } | null;
  ack: { current: number; eligible: number; rev: number | null; baseline: { title: string; content: string } | null } | null;
  keep_reason_required: boolean;
  can: boolean;
  /** Why they can't decide it, when they can't. */
  why_not: string;
  /** Sent back with the decision (lib/review-seen). */
  seen: string;
}

export interface SuggestionDetail {
  kind: "suggestions";
  id: number;
  body: string;
  proposed_title: string;
  author_name: string;
  own: boolean;
  /** Whoever sent it can be told: an active account that isn't this person. */
  tells: boolean;
  created_at: string;
  document: { id: number; title: string; space: string; can_edit: boolean } | null;
}

export interface DueDetail {
  kind: "due";
  id: number;
  title: string;
  content: string;
  space: string;
  due_at: string;
  interval_days: number;
  last_reviewed_at: string | null;
  last_reviewed_by: string;
  updated_at: string;
  can: boolean;
  can_edit: boolean;
}

export type ReviewDetail = ChangeDetail | SuggestionDetail | DueDetail;

/** "2 changes": how much there is to read. */
export const placesLabel = (n: number) => `${n} change${n === 1 ? "" : "s"}`;

/** Past this much text the list doesn't count: the page itself still shows the whole change. */
const COUNT_MAX = 200_000;

/**
 * How many places a change touches, as the diff shows them: a rewritten
 * paragraph is one, and so is one that was added or taken out. Null when the
 * texts are too long to compare for a list.
 */
export function changedPlaces(oldText: string, newText: string): number | null {
  if (oldText.length + newText.length > COUNT_MAX) return null;
  let n = 0;
  let del = 0;
  let add = 0;
  for (const b of [...diffBlocks(oldText, newText), { type: "same" as const, text: "" }]) {
    if (b.type === "del") del++;
    else if (b.type === "add") add++;
    else {
      n += Math.max(del, add);
      del = add = 0;
    }
  }
  return n;
}
