import { canSeeDrafts } from "@/lib/access";
import { trailOf } from "@/lib/doc-tree";
import { findScopeFor } from "@/lib/handbook-visibility";
import { getAppSettings } from "@/lib/settings-store";
import type { SessionUser } from "@/lib/types";
import { PlaceSetter } from "./nav-place";

/** Tells the sidebar where this document is (nav-place). On a document's own page, its editor and its history. */
export async function NavPlace({
  user,
  doc,
}: {
  user: SessionUser;
  doc: { id: number; space_id: number; title: string; status: string; branch_of: number | null; parent_id: number | null; updated_at: string };
}) {
  const nested = doc.parent_id !== null && doc.branch_of === null && (await getAppSettings()).nested_pages_enabled;
  const trail = nested ? await trailOf(doc.id, doc.space_id, { includeDrafts: await canSeeDrafts(user, doc.space_id), find: await findScopeFor(user) }) : [];
  return <PlaceSetter spaceId={doc.space_id} docId={doc.id} title={doc.title} status={doc.status} trail={trail} stamp={doc.updated_at} />;
}
