import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { draftScopeFor, spaceScopeFor } from "@/lib/access";
import { listRecentlyViewedBy, listLinksVisibleTo } from "@/lib/db";
import { shareLinksEnabled } from "@/lib/shares";
import { findScopeFor } from "@/lib/handbook-visibility";

export const dynamic = "force-dynamic";

/**
 * The small payload the command palette needs the first time it opens: what
 * this user was last reading, plus the cheap workspace flags the rows depend
 * on. One idle fetch per session beats paying these queries as props on every
 * navigation.
 *
 * Everything here is re-scoped per request — listRecentlyViewedBy is already
 * space-scope and draft aware — so the response is per-user and never shared.
 * Capabilities are NOT here: they arrive as server props, so the palette's
 * gated rows are correct on first paint with no optimistic default.
 */
export async function GET(req: Request) {
  const gate = await apiGuard("viewer", "ui.command_palette");
  if (gate instanceof NextResponse) return gate;

  const { searchParams } = new URL(req.url);
  const limit = Math.min(12, Math.max(1, Number(searchParams.get("limit")) || 8));

  // Handbooks 1.18.0 (H6): `find` keeps handbook-only documents out of a reader's recents.
  const [scope, drafts, find] = await Promise.all([spaceScopeFor(gate), draftScopeFor(gate), findScopeFor(gate)]);
  const [docs, shareLinks, quickLinks] = await Promise.all([
    listRecentlyViewedBy(gate.id, scope, drafts, limit, find),
    shareLinksEnabled(),
    // The Links launchpad, filtered to this user's groups, so the palette
    // can find a configured tool by name (1.9.2).
    listLinksVisibleTo(gate.role === "admin" ? "all" : gate.id),
  ]);
  const links = quickLinks.map((l) => ({ id: l.id, title: l.title, url: l.url, description: l.description }));

  const recent_docs = docs.map((d) => ({
    id: d.id,
    title: d.title,
    type: d.type,
    status: d.status,
    space_name: d.space_name,
    space_slug: d.space_slug,
    space_icon: d.space_icon,
    updated_at: d.updated_at,
  }));

  return NextResponse.json(
    { recent_docs, links, share_links_enabled: shareLinks },
    { headers: { "Cache-Control": "private, max-age=30" } }
  );
}
