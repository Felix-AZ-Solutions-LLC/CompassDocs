// The full check (1.31.0, lib/diag):
//
//   GET                 → { reports }: the last ten
//   POST { browser? }   → 201 { report }: run every check now, count the
//                         workspace, and keep it as a report. `browser` is
//                         what the page found out about the browser.
//
// system.diagnostics_read. A run reads only; what it writes is the report.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { listReports, makeReport, readBrowser } from "@/lib/diag/report";
import { readJson } from "@/lib/helpdesk/access";
import { diagnosticsRunRateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const PRIVATE = { headers: { "Cache-Control": "private, no-store" } };

export async function GET() {
  const gate = await apiGuard("admin", "system.diagnostics_read");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json({ reports: await listReports() }, PRIVATE);
}

export async function POST(req: Request) {
  const gate = await apiGuard("admin", "system.diagnostics_read");
  if (gate instanceof NextResponse) return gate;
  if (diagnosticsRunRateLimited(String(gate.id))) return NextResponse.json({ error: "That's ten full checks in ten minutes. Try again in a few minutes." }, { status: 429 });
  const body = await readJson(req, 32 * 1024);
  const report = await makeReport(req, gate, readBrowser(body?.browser));
  await audit({ actor: actorFrom(gate), action: "diagnostics.run", details: { report: report.id, ...report.summary }, ip: ipFrom(req) });
  return NextResponse.json({ report }, { status: 201, ...PRIVATE });
}
