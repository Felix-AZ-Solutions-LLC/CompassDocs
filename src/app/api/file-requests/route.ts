// GET /api/file-requests   the files the Claude connector is waiting for from
//   the signed-in person → { file_requests: WaitingFile[] }. The tray asks
//   when a tab comes back into view and while something is waiting; the same
//   list rides on GET /api/notifications for the bells' own minute (1.29.1).

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { waitingFilesFor } from "@/lib/file-requests";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json({ file_requests: await waitingFilesFor(gate.id) }, { headers: { "Cache-Control": "no-store" } });
}
