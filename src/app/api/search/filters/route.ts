import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { draftScopeFor, spaceScopeFor } from "@/lib/access";
import { searchFacets, suggestedTags } from "@/lib/db";
import { findScopeFor } from "@/lib/handbook-visibility";
import { searchRateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET (1.29.6): the types, tags and authors the search page's menus offer,
 * read off the documents this person finds: their spaces, drafts only where
 * they may read drafts, handbook-only documents only where they look after
 * the space. (The spaces come with the page.)
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (searchRateLimited(`filters:${user.id}`)) return NextResponse.json({ error: "Too many requests — slow down a moment." }, { status: 429 });
  const [scope, drafts, find] = await Promise.all([spaceScopeFor(user), draftScopeFor(user), findScopeFor(user)]);
  const [facets, tags] = await Promise.all([searchFacets(scope, drafts, find), suggestedTags(scope, drafts, find)]);
  return NextResponse.json({ ...facets, tags: tags.map((t) => t.tag) });
}
