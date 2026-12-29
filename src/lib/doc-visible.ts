import "server-only";

// Whether a person comes across a document where it is listed (1.29.5): its
// space, its drafts and "Only in handbooks", as every listing filters in SQL,
// asked for one document. The routes that take a document's id from the
// browser use it, so an id says nothing about a document they can't see.

import { canSeeDrafts, scopeAllows, spaceScopeFor } from "./access";
import { findScopeAllows, findScopeFor, isEffectivelyHandbookOnly } from "./handbook-visibility";
import type { DocumentWithSpace, SessionUser } from "./types";

export async function docListedFor(user: SessionUser, doc: DocumentWithSpace): Promise<boolean> {
  if (!scopeAllows(await spaceScopeFor(user), doc.space_id)) return false;
  if (doc.status === "draft" && !(await canSeeDrafts(user, doc.space_id))) return false;
  return findScopeAllows(await findScopeFor(user), doc.space_id) || !(await isEffectivelyHandbookOnly(doc.id));
}
