import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { getSpaceById } from "@/lib/db";
import { canSeeDrafts, spaceScopeFor, scopeAllows } from "@/lib/access";
import { getAppSettings } from "@/lib/settings-store";
import { pagesUnder } from "@/lib/doc-tree";
import { findScopeFor } from "@/lib/handbook-visibility";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

const pageId = (raw: string | null) => (raw && /^[1-9]\d{0,9}$/.test(raw) && Number(raw) <= 2_147_483_647 ? Number(raw) : null);

// One level of a space's pages, for the sidebar's tree (1.29.2):
//
//   GET ?parent=&also= → { pages: { id, title, status, children }[], more }
//
// `parent` is the page whose sub-pages to list (the top when absent), `also`
// a page to include even past the limit (the one being read). At most
// PAGES_PER_LEVEL rows. Viewer-safe: the space is scope-checked, drafts are
// included only for someone who may read drafts in THIS space, and
// (Handbooks 1.18.0) handbook-only pages are left out for anyone who does
// not look after the space, as the space page leaves them out.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("viewer", "space.tree_read");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const id = pageId((await params).id);
  const space = id ? await getSpaceById(id) : undefined;
  if (!space || !scopeAllows(await spaceScopeFor(user), space.id)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const sp = new URL(req.url).searchParams;
  if (sp.get("parent") && !pageId(sp.get("parent"))) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const level = await pagesUnder(space.id, pageId(sp.get("parent")), {
    includeDrafts: await canSeeDrafts(user, space.id),
    find: await findScopeFor(user),
    nested: (await getAppSettings()).nested_pages_enabled,
    also: pageId(sp.get("also")),
  });
  return NextResponse.json(level, { headers: { "Cache-Control": "private, no-store" } });
}
