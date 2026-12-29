import { NextResponse } from "next/server";
import { getDocument } from "@/lib/db";
import { apiGuard } from "@/lib/api-auth";
import { canEditSpace, userHolds } from "@/lib/access";
import { getAppSettings } from "@/lib/settings-store";
import { moveSibling, placePage, unplacePage, type PlaceAt, type PlacedBefore } from "@/lib/doc-tree";
import { docListedFor } from "@/lib/doc-visible";
import { openUndo, sealUndo, UNDO_EXPIRED } from "@/lib/undo-token";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// Where a page sits among its space's pages (nested pages must be on). A page
// takes its sub-pages with it, and all of them are in one space, so editing
// rights in that space (and document.move there) cover every page moved.
//
//   { dir: -1 | 1 }                      past the previous or next page
//   { parent_id, before | after }        beside that page, under parent_id (null: the top)
//   { parent_id }                        under it, last
//   { undo }                             back where the token says it was (1.29.5)
//
// The page named by parent_id, before or after must be one this person can
// see; one they can't is answered as a page that isn't there.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "document.move");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  if (!(await getAppSettings()).nested_pages_enabled) {
    return NextResponse.json({ error: "Nested pages are disabled." }, { status: 400 });
  }
  const { id } = await params;
  const doc = await getDocument(Number(id));
  // Scope before canEditSpace (which is visibility-blind), otherwise an editor
  // could reorder pages in a private space outside their scope.
  if (!doc || !(await docListedFor(user, doc))) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if (!(await canEditSpace(user, doc.space_id)) || !(await userHolds(user, "document.move", { spaceId: doc.space_id }))) {
    return NextResponse.json({ error: "You don't have edit access to this space." }, { status: 403 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const log = (action: "document.reorder" | "document.change_undone", details: Record<string, unknown>) =>
    audit({ actor: actorFrom(user), action, targetType: "document", targetId: doc.id, targetLabel: doc.title, details, ip: ipFrom(req) });

  if (body?.undo !== undefined) {
    const was = openUndo<PlacedBefore>(body.undo, "page.place", user.id);
    if (!was || was.id !== doc.id) return NextResponse.json({ error: UNDO_EXPIRED }, { status: 409 });
    const done = await unplacePage(doc.space_id, was);
    if ("error" in done) return NextResponse.json({ error: done.error }, { status: 409 });
    await log("document.change_undone", { change: "place" });
    return NextResponse.json({ ok: true });
  }

  if (body?.dir === -1 || body?.dir === 1) {
    return NextResponse.json({ ok: await moveSibling(doc.id, body.dir) });
  }

  const at = placeFrom(body);
  if (!at) return NextResponse.json({ error: "Say where the page goes: dir (-1 or 1), or parent_id with before or after." }, { status: 400 });
  for (const named of [at.parent, at.before, at.after]) {
    if (named === null || named === undefined) continue;
    const other = await getDocument(named);
    if (!other || other.space_id !== doc.space_id || !(await docListedFor(user, other))) {
      return NextResponse.json({ error: "That page isn't in this space any more. Nothing was moved." }, { status: 409 });
    }
  }
  const done = await placePage(doc.id, doc.space_id, at);
  if ("error" in done) return NextResponse.json({ error: done.error }, { status: 409 });
  if (!done.before) return NextResponse.json({ ok: true, moved: false });
  await log("document.reorder", { from_parent: done.before.parent, to_parent: at.parent });
  const undo = sealUndo("page.place", user.id, done.before);
  return NextResponse.json({ ok: true, moved: true, ...(undo ? { undo } : {}) });
}

const pageId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 2_147_483_647;

/** The place a body names, or null when it doesn't name one. */
function placeFrom(body: any): PlaceAt | null {
  if (!body || typeof body !== "object" || !("parent_id" in body)) return null;
  const { parent_id: parent, before, after } = body;
  if (parent !== null && !pageId(parent)) return null;
  if (before !== undefined && (after !== undefined || !pageId(before))) return null;
  if (after !== undefined && !pageId(after)) return null;
  return { parent, ...(before !== undefined ? { before } : {}), ...(after !== undefined ? { after } : {}) };
}
