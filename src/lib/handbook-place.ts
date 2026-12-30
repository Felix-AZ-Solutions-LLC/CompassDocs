import "server-only";

// Where a person stopped in a handbook (1.29.9), so the next visit can offer
// to go on from there, on any device. One place per person and handbook, the
// latest. It is theirs alone: no list, report, export, audit row or connector
// tool reads it, and it goes with the account, the handbook or the document.

import { pool, dbReady, publishedHandbookAdmits } from "./db";

export interface HandbookPlace {
  doc_id: number;
  /** The heading's id on the page (lib/heading-slug); '' for the top. */
  heading: string;
  at: string;
}

export const PLACE_HEADING_MAX = 120;

/**
 * Remember it: for a published handbook that opens this document to this
 * person (false otherwise, and nothing is kept). An editor looking through a
 * draft leaves no place behind.
 */
export async function keepHandbookPlace(userId: number, handbookId: number, docId: number, heading: string): Promise<boolean> {
  if (!(await publishedHandbookAdmits(userId, docId, handbookId))) return false;
  await pool().query(
    `INSERT INTO handbook_places (user_id, handbook_id, document_id, heading) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, handbook_id) DO UPDATE SET document_id = EXCLUDED.document_id, heading = EXCLUDED.heading, updated_at = now()`,
    [userId, handbookId, docId, heading.slice(0, PLACE_HEADING_MAX)]
  );
  return true;
}

/** Their own place in this handbook, or null. The caller drops one whose document it doesn't show. */
export async function handbookPlace(userId: number, handbookId: number): Promise<HandbookPlace | null> {
  await dbReady();
  const r = await pool().query<HandbookPlace>(
    "SELECT document_id AS doc_id, heading, updated_at AS at FROM handbook_places WHERE user_id = $1 AND handbook_id = $2",
    [userId, handbookId]
  );
  return r.rows[0] ?? null;
}

/**
 * Where "Continue" goes: the place they stopped, unless that document is
 * confirmed by now, which is finished; then the next one still to confirm,
 * else the one after it. Without a place, someone who has begun confirming
 * gets the next one to confirm. Null at the very beginning, where there is
 * nothing to continue. Pure.
 */
export function continueAt(
  items: { doc_id: number }[],
  states: ReadonlyMap<number, string>,
  place: Pick<HandbookPlace, "doc_id" | "heading"> | null
): { doc_id: number; heading: string } | null {
  const toConfirm = items.find((i) => states.has(i.doc_id) && states.get(i.doc_id) !== "confirmed");
  const at = place ? items.findIndex((i) => i.doc_id === place.doc_id) : -1;
  if (at >= 0) {
    if (states.get(place!.doc_id) !== "confirmed") {
      return at === 0 && !place!.heading ? null : { doc_id: place!.doc_id, heading: place!.heading };
    }
    const next = toConfirm ?? items[at + 1];
    return next ? { doc_id: next.doc_id, heading: "" } : null;
  }
  const begun = [...states.values()].includes("confirmed");
  return begun && toConfirm ? { doc_id: toConfirm.doc_id, heading: "" } : null;
}
