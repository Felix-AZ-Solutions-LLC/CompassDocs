// The document somebody may link from or to: one they can read, never a
// working copy. What the relations route and the Claude connector's link_docs
// both ask before they touch a link. Server-only.

import "server-only";
import { canSeeDrafts, scopeAllows, spaceScopeFor } from "./access";
import { getDocument } from "./db";
import type { Role } from "./types";

export async function visibleDoc(user: { id: number; role: Role }, id: number) {
  const doc = await getDocument(id);
  if (!doc || doc.branch_of !== null) return null;
  if (!scopeAllows(await spaceScopeFor(user), doc.space_id)) return null;
  if (doc.status === "draft" && !(await canSeeDrafts(user, doc.space_id))) return null;
  return doc;
}
