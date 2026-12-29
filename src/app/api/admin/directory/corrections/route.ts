// The suggested corrections waiting for an answer (1.29.12). For whoever may edit the directory, as its people API.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { openCorrections } from "@/lib/directory-corrections";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await apiGuard("admin", "directory.person_manage");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json({ corrections: await openCorrections() }, { headers: { "Cache-Control": "private, no-store" } });
}
