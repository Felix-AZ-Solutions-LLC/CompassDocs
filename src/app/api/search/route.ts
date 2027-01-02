import { NextResponse } from "next/server";
import { hybridSearch } from "@/lib/embeddings";
import { recordSearch } from "@/lib/analytics";
import { getCurrentUser } from "@/lib/auth";
import { draftScopeFor, spaceScopeFor, scopeAllows } from "@/lib/access";
import { searchRateLimited } from "@/lib/rate-limit";
import { metric } from "@/lib/metrics";
import { findScopeFor } from "@/lib/handbook-visibility";
import { searchFiles } from "@/lib/db";
import { ownWords } from "@/lib/search-words";
import { parseSearchQuery, SEARCH_QUERY_MAX } from "@/lib/search-query";

export const dynamic = "force-dynamic";

/** What a search lists when it doesn't say how many; asked for more than that, it lists as many files too. */
const FIRST_LIST = 25;
const FILES_MAX = 6;

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  // The one endpoint that can bill an uncached embeddings call per request.
  if (searchRateLimited(String(user.id))) {
    return NextResponse.json({ error: "Too many requests — slow down a moment." }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim().slice(0, SEARCH_QUERY_MAX) ?? "";
  // Clamped at BOTH ends: ?limit=-1 used to reach Postgres as LIMIT -1 and 500.
  // `total` (1.37.0, a space's own search; the search page's too): how many there are in all, documents and files, and the list may then be read to its end.
  const count = searchParams.get("total") === "1";
  const limit = Math.min(count ? 500 : 50, Math.max(1, Math.trunc(Number(searchParams.get("limit"))) || FIRST_LIST));
  const none = { hits: [], ...(count && { total: 0 }) };
  if (!q) return NextResponse.json(none);
  metric("search_requests");

  // Drafts only from the spaces where the searcher holds document.read_draft (input F6).
  const includeDrafts = await draftScopeFor(user);
  const scope = await spaceScopeFor(user);

  // Optional in-space search: the space must be within the user's scope.
  const spaceParam = Number(searchParams.get("space_id")) || undefined;
  if (spaceParam && !scopeAllows(scope, spaceParam)) {
    return NextResponse.json(none);
  }
  // Handbooks 1.18.0 (H6): handbook-only documents stay out of a reader's results.
  const find = await findScopeFor(user);
  // 1.29.6: `typed` while somebody is still typing: words only, never the paid semantic call. `files` adds files by name.
  const { text, filters } = parseSearchQuery(q);
  const [{ hits, total }, foundFiles] = await Promise.all([
    hybridSearch(q, limit, includeDrafts, scope, spaceParam, find, { wordsOnly: searchParams.get("typed") === "1", count }),
    searchParams.get("files") === "1" && text
      ? ownWords().then((own) => searchFiles(text, count && limit > FIRST_LIST ? limit : FILES_MAX, includeDrafts, scope, spaceParam, filters, find, own))
      : undefined,
  ]);
  const filesTotal = foundFiles?.[0]?.found ?? 0;
  const files = foundFiles?.map(({ found: _, ...f }) => f);
  // Nested pages: attach each hit's ancestor path so results show where a
  // sub-page lives (admin-gated).
  let withPaths: any[] = hits;
  const { getAppSettings } = await import("@/lib/settings-store");
  if ((await getAppSettings()).nested_pages_enabled && hits.length) {
    const { ancestorsOf } = await import("@/lib/doc-tree");
    withPaths = await Promise.all(
      hits.map(async (h: any) => ({
        ...h,
        path: (await ancestorsOf(h.id, { includeDrafts, find })).reverse().map((a) => a.title),
      }))
    );
  }
  // Fire-and-forget analytics (prefix bursts are collapsed server-side).
  void recordSearch(user.id, q, (total ?? hits.length) + filesTotal, "search").catch(() => {});
  return NextResponse.json({ hits: withPaths, ...(count && { total }), ...(files && { files, ...(count && { files_total: filesTotal }) }) });
}
