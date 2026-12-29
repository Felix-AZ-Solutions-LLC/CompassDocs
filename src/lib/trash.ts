import "server-only";

// The Trash, for one person (1.29.5): what they see, restore and delete for
// good. One document or many, from the page or the API, goes through here, so
// the rights and the audit rows are the same.
//
//   see      the space is one they can see; a trashed draft only where they
//            may read drafts (lib/db listTrashedDocuments)
//   preview  as reading a draft in that space, a published document included:
//            deleting it took it away from everyone else
//   restore  document.restore and edit rights, in its space
//   purge    document.purge, in a space they can see

import { canEditSpace, canSeeDrafts, draftScopeFor, scopeAllows, spaceScopeFor, userHolds } from "./access";
import { actorFrom, audit } from "./audit";
import { getTrashedDocument, purgeDocument, restoreDocument } from "./db";
import type { SessionUser } from "./types";

export const NOT_IN_TRASH = "Not found in Trash.";

export async function trashSeenBy(user: SessionUser) {
  return { scope: await spaceScopeFor(user), drafts: await draftScopeFor(user) };
}

export const mayRestore = async (user: SessionUser, spaceId: number): Promise<boolean> =>
  (await canEditSpace(user, spaceId)) && (await userHolds(user, "document.restore", { spaceId, legacyMin: "editor" }));

export const mayPurge = (user: SessionUser): Promise<boolean> => userHolds(user, "document.purge", { legacyMin: "admin" });

/** Reading a trashed document: the preview, and the pictures in it. */
export const mayPreview = async (user: SessionUser, spaceId: number): Promise<boolean> =>
  scopeAllows(await spaceScopeFor(user), spaceId) &&
  (await canSeeDrafts(user, spaceId)) &&
  (await userHolds(user, "document.restore", { spaceId, legacyMin: "editor" }));

export type TrashAnswer = { ok: true; title: string } | { ok: false; status: 403 | 404; error: string };
const gone: TrashAnswer = { ok: false, status: 404, error: NOT_IN_TRASH };

/** Back to its space. */
export async function restoreFromTrash(user: SessionUser, id: number, ip: string | null | undefined): Promise<TrashAnswer> {
  const doc = await getTrashedDocument(id);
  // canEditSpace is visibility-blind (see access.ts), so the scope first:
  // otherwise an editor could restore into a private space they cannot see.
  if (!doc || !scopeAllows(await spaceScopeFor(user), doc.space_id)) return gone;
  if (!(await mayRestore(user, doc.space_id))) return { ok: false, status: 403, error: "You don't have edit access to this space." };
  if (!(await restoreDocument(id))) return gone;
  await audit({ actor: actorFrom(user), action: "document.restore", targetType: "document", targetId: id, targetLabel: doc.title, ip });
  return { ok: true, title: doc.title };
}

/** For good. Until 1.29.5 this left no trace in the audit log. `files: false`: lib/db purgeDocument. */
export async function purgeFromTrash(user: SessionUser, id: number, ip: string | null | undefined, opts: { files?: boolean } = {}): Promise<TrashAnswer> {
  const doc = await getTrashedDocument(id);
  if (!doc || !scopeAllows(await spaceScopeFor(user), doc.space_id)) return gone;
  if (!(await mayPurge(user))) return { ok: false, status: 403, error: "You don't have permission to delete documents permanently." };
  if (!(await purgeDocument(id, opts))) return gone;
  await audit({
    actor: actorFrom(user),
    action: "document.purge",
    targetType: "document",
    targetId: id,
    targetLabel: doc.title,
    details: {
      space: doc.space_name,
      status: doc.status,
      trashed_at: doc.deleted_at,
      ...(doc.trashed_by ? { trashed_by: doc.trashed_by } : {}),
      ...(doc.ack_count ? { confirmations: doc.ack_count } : {}),
    },
    ip,
  });
  return { ok: true, title: doc.title };
}
