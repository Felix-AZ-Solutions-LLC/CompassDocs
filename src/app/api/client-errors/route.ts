// POST { message, stack?, path? } → 204: an error in someone's browser, kept
// for Diagnostics (1.31.0, components/ErrorReporter). Any signed-in person;
// who it was is not kept, and of the page only its kind (lib/diag/journal).

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { noteBrowserError } from "@/lib/diag/journal";
import { readJson } from "@/lib/helpdesk/access";
import { clientErrorRateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  if (clientErrorRateLimited(String(gate.id))) return new NextResponse(null, { status: 429 });
  const b = await readJson(req, 16 * 1024);
  if (!b || typeof b.message !== "string" || !b.message.trim()) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  noteBrowserError(b.message, typeof b.stack === "string" ? b.stack : "", typeof b.path === "string" ? b.path : "", req.headers.get("user-agent") ?? "");
  return new NextResponse(null, { status: 204 });
}
