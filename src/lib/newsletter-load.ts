import "server-only";

// A newsletter for someone who asks for it (1.29.11), or null when they may
// not see it: the one place the page, its API, its files and its delivery
// read from, so none of them is wider than the others.

import { getNewsletter, getNewsletterApproverIds, newsletterIsFor, type Newsletter } from "./db";
import { canApprove, canView, isAuthor } from "./newsletter-access";
import type { SessionUser } from "./types";

export interface LoadedNewsletter {
  n: Newsletter;
  approverIds: number[];
  /** Works on this piece: its author, or an approver of it. The others only read it. */
  crew: boolean;
}

export async function newsletterFor(user: SessionUser, id: number, given?: Newsletter): Promise<LoadedNewsletter | null> {
  const n = given ?? (await getNewsletter(id));
  if (!n) return null;
  const approverIds = await getNewsletterApproverIds(n.id);
  const reads = n.status === "sent" && (await newsletterIsFor(n.id, user.id));
  if (!canView(user, n, approverIds, reads)) return null;
  return { n, approverIds, crew: isAuthor(user, n) || canApprove(user, approverIds) };
}

/** What a reader gets of it: the piece itself, not whom it was sent to or how. */
export function readerCopy(n: Newsletter): Newsletter {
  return { ...n, audience: "", sent_count: 0, mode: "all", group_ids: "", scheduled_origin: "", from_address: "", archive_space_id: null };
}
