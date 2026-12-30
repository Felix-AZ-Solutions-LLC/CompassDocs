import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { getDocument } from "@/lib/db";
import { canSeeDrafts, spaceScopeFor, scopeAllows, userHolds } from "@/lib/access";
import { documentDetail } from "@/lib/analytics";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// Per-document drill-down for the analytics dashboard.

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("approver", "analytics.document_read");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const doc = await getDocument(Number(id));
  if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!scopeAllows(await spaceScopeFor(user), doc.space_id)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  // A draft's title and numbers are for the people who read drafts there (1.29.13).
  if (doc.status !== "published" && !(await canSeeDrafts(user, doc.space_id))) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  // Tokens review F4: analytics.document_read is a per-space permission. The
  // guard above runs before the document is known, so it admits a holder in
  // any space; now that the space is known, it is asked for this one.
  if (!(await userHolds(user, "analytics.document_read", { spaceId: doc.space_id, legacyMin: "approver" }))) {
    return NextResponse.json({ error: "You don't have permission for that." }, { status: 403 });
  }

  const url = new URL(req.url);
  const days = [7, 30, 90, 365].includes(Number(url.searchParams.get("days")))
    ? Number(url.searchParams.get("days"))
    : 30;
  const detail = await documentDetail(doc.id, days);
  return NextResponse.json({
    doc: {
      id: doc.id,
      title: doc.title,
      author: doc.author,
      space_name: doc.space_name,
      space_icon: doc.space_icon,
      status: doc.status,
    },
    ...detail,
  });
}
