// Popular this week (1.17.0): the five most-read documents of the last seven
// days among those the person can read, ranked, with their space and view
// count; handbook-only documents are left out for readers (Handbooks 1.18.0,
// H6). Left out when nothing was read this week. Server component;
// fetches its own data.

import Link from "next/link";
import { DashboardTile } from "./DashboardTile";
import { listPopularThisWeek } from "@/lib/dashboard-data";
import type { DraftScope, SpaceScope } from "@/lib/space-scope";
import type { FindScope } from "@/lib/handbook-visibility";

export async function PopularTile({
  scope,
  includeDrafts,
  find,
}: {
  scope: SpaceScope;
  includeDrafts: DraftScope;
  /** Handbooks 1.18.0 (H6): the viewer's FindScope (findScopeFor). */
  find: FindScope | Promise<FindScope>;
}) {
  const docs = await listPopularThisWeek(scope, includeDrafts, 5, await find);
  if (docs.length === 0) return null;

  return (
    <DashboardTile
      id="popular"
      title="Popular this week"
      actions={<span className="hidden text-slate-500 @md:inline">Most read in your spaces</span>}
      flush
      // The last row's hover band follows the rounded corners.
      className="overflow-hidden"
    >
      <ol className="pb-1">
        {docs.map((d, i) => (
          <li key={d.id} className="border-t border-slate-100 first:border-t-0">
            <Link
              href={`/doc/${d.id}`}
              className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50/70"
            >
              <span className="w-5 shrink-0 text-center text-sm font-bold tabular-nums text-slate-500" aria-hidden>
                {i + 1}
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5">
                <span className="max-w-full truncate text-sm font-semibold text-slate-900 group-hover:text-compass-700">
                  {d.title}
                </span>
                <span className="truncate text-xs text-slate-500">
                  <span aria-hidden>{d.space_icon}</span> {d.space_name}
                </span>
              </span>
              <span className="shrink-0 whitespace-nowrap text-xs text-slate-500">
                {d.views} {d.views === 1 ? "view" : "views"}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </DashboardTile>
  );
}
