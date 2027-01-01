// What the facts box of a policy or a procedure says (1.38.0,
// components/doc/DocFacts), for its page, its editor and the panel a linked
// document opens in. Nothing here decides who may read the document: the
// caller has. Server-only.

import "server-only";
import { documentOwnerName } from "./db";
import { featureEnabled } from "./ee";
import { formatDate } from "./format";
import type { Document } from "./types";

export interface DocFactsData {
  appliesTo: string;
  /** "" when nobody is named as its owner. */
  owner: string;
  /** The day, formatted for this reader; null when nobody has reviewed it. */
  lastReviewed: string | null;
  points: string[];
}

/** Null for a type without the box, and for a working copy: a merge carries the text, not these. */
export async function docFacts(doc: Document, settings: Parameters<typeof formatDate>[1]): Promise<DocFactsData | null> {
  if ((doc.type !== "policy" && doc.type !== "sop") || doc.branch_of !== null) return null;
  return {
    appliesTo: doc.applies_to ?? "",
    owner: (await featureEnabled("policy_ack")) ? ((await documentOwnerName(doc.id)) ?? "") : "",
    lastReviewed: doc.last_reviewed_at ? formatDate(doc.last_reviewed_at, settings) : null,
    points: doc.summary_points ?? [],
  };
}
