// What a save may set on a document besides its text (the editor's Schedule,
// In short and Applies to), checked before anything is written. One place for
// the editor's save (PUT /api/documents/[id]) and the Claude connector
// (create_doc, update_doc), so neither can do what the other refuses.
// Server-only.

import "server-only";
import { parseAppliesTo, parseSummaryPoints } from "./handbooks";
import { policyFactsChanges, setPolicyFacts, type PolicyFactsPatch } from "./policy-facts";
import { setDocSchedule } from "./doc-schedule";

/** Why a save is refused, as the editor's save answers it. */
export interface DetailRefusal {
  error: string;
  status: 400 | 403;
  /** Which field it is about, where one is. */
  field?: "publish_at" | "archive_at";
}

export interface SchedulePatch {
  publishAt?: string | null;
  archiveAt?: string | null;
}

type Times = { publish_at?: string | Date | null; archive_at?: string | Date | null };

/** Two timestamps (ISO strings, Dates or null) name the same instant, or are both unset. */
function sameInstant(a: string | Date | null | undefined, b: string | Date | null | undefined): boolean {
  if (a == null || b == null) return a == null && b == null;
  return new Date(a).getTime() === new Date(b).getTime();
}

/**
 * Scheduled publish / auto-unpublish. Validated and authorized BEFORE any
 * write, so a bad date or missing right rejects the request while the
 * document is still untouched. Firing a schedule bypasses the review queue
 * by design, so setting one requires publish rights; clearing is always
 * allowed for anyone who can edit.
 */
export function readSchedule(body: any, canPublish: boolean): { patch: SchedulePatch; refusal?: undefined } | { refusal: DetailRefusal } {
  const patch: SchedulePatch = {};
  for (const [key, field] of [
    ["publish_at", "publishAt"],
    ["archive_at", "archiveAt"],
  ] as const) {
    if (body?.[key] === undefined) continue;
    if (body[key] === null || body[key] === "") {
      patch[field] = null;
      continue;
    }
    const when = new Date(String(body[key]));
    if (Number.isNaN(when.getTime())) {
      return { refusal: { error: `Invalid ${key.replace("_", " ")} date.`, status: 400, field: key } };
    }
    if (!canPublish) {
      return { refusal: { error: "Scheduling a publish or unpublish needs publish rights.", status: 403, field: key } };
    }
    patch[field] = when.toISOString();
  }
  return { patch };
}

/** Write the schedule; answers the fields that are now other than they were (empty = none), for the audit row. */
export async function applySchedule(docId: number, patch: SchedulePatch, before: Times): Promise<Record<string, string | null>> {
  if (Object.keys(patch).length > 0) await setDocSchedule(docId, patch);
  const changed: Record<string, string | null> = {};
  if (patch.publishAt !== undefined && !sameInstant(patch.publishAt, before.publish_at)) changed.publish_at = patch.publishAt;
  if (patch.archiveAt !== undefined && !sameInstant(patch.archiveAt, before.archive_at)) changed.archive_at = patch.archiveAt;
  return changed;
}

/**
 * Handbooks 1.18.0 (H6): the policy page's "In short" points and "Applies
 * to". Parsed and bounded here, before any write. They are reader-facing
 * text with no place on a change request, so on live content (published, or
 * a draft armed to publish on schedule) they need publish rights, like a
 * schedule, rather than being dropped from a queued edit. On a plain draft
 * they are written to the draft even when its publish is queued for review:
 * they go live only when an approver publishes it. A save that leaves them
 * as they are is never refused.
 */
export function readFacts(
  body: any,
  existing: { status: string; publish_at?: string | Date | null; summary_points?: string[] | null; applies_to?: string | null },
  canPublish: boolean
): { changes: PolicyFactsPatch; refusal?: undefined } | { refusal: DetailRefusal } {
  const patch: PolicyFactsPatch = {};
  if (body?.summary_points !== undefined) {
    const parsed = parseSummaryPoints(body.summary_points);
    if (!parsed.ok) return { refusal: { error: parsed.error, status: 400 } };
    patch.summary_points = parsed.value;
  }
  if (body?.applies_to !== undefined) {
    const parsed = parseAppliesTo(body.applies_to);
    if (!parsed.ok) return { refusal: { error: parsed.error, status: 400 } };
    patch.applies_to = parsed.value;
  }
  const changes = policyFactsChanges(
    { summary_points: existing.summary_points ?? [], applies_to: existing.applies_to ?? "" },
    patch
  );
  const live = existing.status === "published" || (existing.status === "draft" && existing.publish_at != null);
  if (Object.keys(changes).length > 0 && live && !canPublish) {
    return { refusal: { error: "Changing In short or Applies to on a published document needs publish rights.", status: 403 } };
  }
  return { changes };
}

/**
 * What a save that goes to review asked for and doesn't get, in words: a
 * change request carries the text, title, summary, tags, type and space only.
 * The editor sends these fields with every save, so only one that differs
 * from what is stored counts. Into another space the category and the parent
 * page stay behind by themselves, so their being empty is no news.
 */
export function notCarried(
  body: any,
  existing: Times & { category_id?: number | null; parent_id?: number | null; cover?: boolean },
  { moving = false, nested = true }: { moving?: boolean; nested?: boolean } = {}
): string[] {
  const differs = (key: "category_id" | "parent_id") =>
    (body?.[key] === null ? !moving : Number.isInteger(body?.[key])) && body[key] !== (existing[key] ?? null);
  const cleared = (key: "publish_at" | "archive_at") => (body?.[key] === null || body?.[key] === "") && existing[key] != null;
  return [
    differs("category_id") ? "the category" : "",
    nested && differs("parent_id") ? "the parent page" : "",
    typeof body?.cover === "boolean" && body.cover !== (existing.cover === true) ? "the cover" : "",
    cleared("publish_at") || cleared("archive_at") ? "the schedule" : "",
  ].filter(Boolean);
}

export { setPolicyFacts };
