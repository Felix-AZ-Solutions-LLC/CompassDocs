import { NextResponse } from "next/server";
import { analyticsFilters, pagesForCsv, searchesForCsv } from "@/lib/analytics";
import { apiGuard } from "@/lib/api-auth";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { csvCell } from "@/lib/csv";
import type { SessionUser } from "@/lib/types";
import { mailOrigin } from "@/lib/workspace-origin";

export const dynamic = "force-dynamic";

const day = (at: string) => new Date(at).toISOString().slice(0, 10);

/**
 * GET /api/analytics/csv?what=pages|searches (1.29.13), with the page's own
 * filters: the same permission, and the same documents, as the dashboard.
 * Every cell goes through csvCell; every download is in the audit log.
 */
export async function GET(req: Request) {
  const gate = await apiGuard("approver", "analytics.read");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const params = new URL(req.url).searchParams;
  const what = params.get("what");
  if (what !== "pages" && what !== "searches") return NextResponse.json({ error: "what must be pages or searches." }, { status: 400 });
  const f = await analyticsFilters(params, user);

  let rows: unknown[][];
  if (what === "pages") {
    const origin = await mailOrigin();
    rows = [
      ["Document", "Space", "Author", "Status", "Last updated", "Views", "People", "Public site views", "Average time (seconds)", "Downloads", "Link"],
      ...(await pagesForCsv(f)).map((d) => [d.title, d.space_name, d.author, d.status === "published" ? "Published" : "Draft", day(d.updated), d.views, d.people, d.public_views, d.avg_seconds, d.downloads, `${origin}/doc/${d.id}`]),
    ];
  } else {
    rows = [
      ["Search", "Times", "Times nothing was found", "Average results", "Answers marked as not right", "Last searched"],
      ...(await searchesForCsv(f.days)).map((s) => [s.query, s.count, s.zero_hits, s.avg_results, s.not_right, day(s.last)]),
    ];
  }
  await audit({
    actor: actorFrom(user),
    action: "analytics.export",
    targetType: "analytics",
    targetLabel: what === "pages" ? "Pages" : "Searches",
    details: { what, days: f.days, rows: rows.length - 1, space: f.spaceId, category: f.categoryId, author: f.author, tag: f.tag },
    ip: ipFrom(req),
  });
  // The byte order mark tells Excel the file is UTF-8.
  return new Response(`\ufeff${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="analytics-${what}-${f.days}-days.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
