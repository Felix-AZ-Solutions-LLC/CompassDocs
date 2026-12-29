// "The version decided about is the one that was shown" (1.29.13). A change
// request's own words never change once it is sent, but the document it would
// change does: someone with publish rights edits it, or moves it, while an
// approver reads. The review page gets this mark with what it draws and sends
// it back with the decision; the database compares it on the locked rows
// (lib/db approveChangeRequest, rejectChangeRequest), so a decision never
// lands on something its maker has not seen.

import { createHash } from "node:crypto";

/** The columns the page draws, as the two tables hold them. */
export interface SeenRow {
  title: string;
  content: string;
  summary: string;
  tags: string;
  type: string;
  space_id: number | null;
}

export const LIVE_COLUMNS = "title, content, status, summary, tags, type, space_id";

export function reviewSeen(cr: SeenRow & { id: number; target_status: string }, live: SeenRow & { status: string }): string {
  const row = (r: SeenRow) => [r.title, r.content, r.summary, r.tags, r.type, r.space_id ?? null];
  return createHash("sha256")
    .update(JSON.stringify([cr.id, cr.target_status, ...row(cr), live.status, ...row(live)]))
    .digest("base64url");
}

/** The document is no longer what the decision was made about. Nothing was written. */
export class ReviewChangedError extends Error {
  constructor() {
    super("The document changed while you were reading. Look at the change again, then decide.");
    this.name = "ReviewChangedError";
  }
}
