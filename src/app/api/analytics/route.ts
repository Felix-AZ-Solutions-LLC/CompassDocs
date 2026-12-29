import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { scopeAllows } from "@/lib/access";
import { listSpaces, listSpaceCategories, listAuthors, suggestedTags } from "@/lib/db";
import { findScopeFor } from "@/lib/handbook-visibility";
import {
  overview,
  viewsOverTime,
  topDocuments,
  leastViewed,
  trendingDocuments,
  topSearches,
  wrongAnswers,
  zeroResultSearches,
  topReaders,
  authorStats,
  recentActivity,
  analyticsFilters,
} from "@/lib/analytics";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// The whole dashboard in one round trip. Approvers and admins only; results
// honor the caller's space scope on top of any explicit filters.

export async function GET(req: Request) {
  const gate = await apiGuard("approver", "analytics.read");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const f = await analyticsFilters(new URL(req.url).searchParams, user);
  const { days } = f;

  const [
    kpis,
    series,
    top,
    least,
    trending,
    searches,
    zeroSearches,
    wrong,
    readers,
    authors,
    activity,
    spaces,
    authorOptions,
    tagOptions,
  ] = await Promise.all([
    overview(f),
    viewsOverTime(f),
    topDocuments(f),
    leastViewed(f),
    trendingDocuments(f),
    topSearches(days),
    zeroResultSearches(days),
    wrongAnswers(days),
    topReaders(f),
    authorStats(f),
    recentActivity(f),
    listSpaces(f.scope),
    listAuthors(f.scope, f.drafts),
    findScopeFor(user).then((find) => suggestedTags(f.scope, f.drafts, find)),
  ]);

  const categories = f.spaceId && scopeAllows(f.scope, f.spaceId) ? await listSpaceCategories(f.spaceId) : [];

  return NextResponse.json({
    days,
    kpis,
    series,
    top,
    least,
    trending,
    searches,
    zeroSearches,
    wrongAnswers: wrong,
    readers,
    authors,
    activity,
    options: {
      spaces: spaces.map((s: any) => ({ id: s.id, name: s.name, icon: s.icon, slug: s.slug })),
      categories: categories.map((c: any) => ({ id: c.id, name: c.name })),
      authors: authorOptions,
      tags: tagOptions.map((t) => t.tag),
    },
  });
}
