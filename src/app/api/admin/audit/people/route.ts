import { NextResponse } from "next/server";
import { auditPeople } from "@/lib/audit-search";
import { apiGuard } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

/** Who to filter the audit log by: names, and only of people who are in it. */
export async function GET(req: Request) {
  const gate = await apiGuard("admin", "audit.read");
  if (gate instanceof NextResponse) return gate;
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return NextResponse.json({ people: await auditPeople(q) });
}
