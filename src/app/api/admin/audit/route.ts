import { NextResponse } from "next/server";
import { listAuditLog, auditCategories } from "@/lib/audit";
import { auditQueryOf, readAuditFilters } from "@/lib/audit-filters";
import { apiGuard } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const gate = await apiGuard("admin", "audit.read");
  if (gate instanceof NextResponse) return gate;

  const url = new URL(req.url);
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 50));
  const page = Math.max(0, Number(url.searchParams.get("page")) || 0);

  const [{ rows, total }, categories] = await Promise.all([
    listAuditLog({ ...auditQueryOf(readAuditFilters(url.searchParams)), limit, offset: page * limit }),
    auditCategories(),
  ]);

  return NextResponse.json({ rows, total, page, limit, categories });
}
