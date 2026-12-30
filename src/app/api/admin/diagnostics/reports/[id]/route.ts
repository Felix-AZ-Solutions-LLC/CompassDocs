// GET → a diagnostics report (1.31.0) as the file it is sent as. ?view=1 answers it as plain JSON for the page.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { getReport, reportFilename } from "@/lib/diag/report";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "system.diagnostics_read");
  if (gate instanceof NextResponse) return gate;
  const report = await getReport((await params).id);
  if (!report) return NextResponse.json({ error: "That report isn't kept any more. Run a full check again." }, { status: 404 });
  const headers: Record<string, string> = { "Cache-Control": "private, no-store", "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" };
  if (!new URL(req.url).searchParams.has("view")) headers["Content-Disposition"] = `attachment; filename="${reportFilename(report)}"`;
  return new NextResponse(JSON.stringify(report, null, 2), { headers });
}
