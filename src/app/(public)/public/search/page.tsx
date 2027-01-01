import { PublicPage } from "@/components/PublicPage";
import Link from "next/link";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { searchDocuments, publicSpaceScope } from "@/lib/db";
import { recordSearch } from "@/lib/analytics";
import { searchRateLimited } from "@/lib/public-site";
import { safeSnippet } from "@/lib/snippet";
import { scopeIsEmpty } from "@/lib/space-scope";
import { FIND_ANONYMOUS } from "@/lib/handbook-visibility";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Search",
  // Search result pages are never worth indexing, even when the site is.
  robots: { index: false, follow: false },
};

export default async function PublicSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 200);

  let hits: Awaited<ReturnType<typeof searchDocuments>> = [];
  let limited = false;
  if (q) {
    const h = await headers();
    const ip = (h.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
    limited = searchRateLimited(ip);
    if (!limited) {
      const scope = await publicSpaceScope();
      // Handbooks 1.18.0 (H6): an anonymous reader never finds a handbook-only document.
      hits = scopeIsEmpty(scope) ? [] : await searchDocuments(q, 20, false, scope, undefined, undefined, FIND_ANONYMOUS);
      void recordSearch(null, q, hits.length, "public").catch(() => {});
    }
  }

  return (
    <PublicPage>
      <h1 className="text-2xl font-bold text-slate-900">Search</h1>
      {!q && <p className="mt-2 text-slate-500">Type something in the search box above.</p>}

      {limited && (
        <p className="notice-warn mt-6 rounded-lg border px-4 py-3 text-sm">
          Too many searches right now — please try again in a minute.
        </p>
      )}

      {q && !limited && (
        <>
          <p className="mt-1 text-slate-500">
            {hits.length} result{hits.length === 1 ? "" : "s"} for “{q}”
          </p>
          <ul className="mt-6 space-y-3">
            {hits.map((h) => (
              <li key={h.id} className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
                <Link
                  href={`/public/${h.space_slug}/${h.slug}`}
                  className="font-semibold text-compass-700 hover:underline"
                >
                  {h.title}
                </Link>
                <span className="ml-2 text-xs text-slate-500">{h.space_name}</span>
                {h.also && (
                  <p className="mt-1 text-sm text-slate-600">
                    “{h.also.word}” also means “{h.also.found}”
                  </p>
                )}
                <p
                  className="mt-1 text-sm text-slate-500 [&_mark]:bg-amber-100 [&_mark]:font-medium"
                  dangerouslySetInnerHTML={{ __html: safeSnippet(h.snippet) }}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </PublicPage>
  );
}
