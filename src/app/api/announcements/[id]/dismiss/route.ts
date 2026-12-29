import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { dismissAnnouncement, undismissAnnouncement } from "@/lib/db";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// Personal dismiss: hides the announcement from this user's dashboard only. It stays in News.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("viewer", "announcement.dismiss");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  if (!(await dismissAnnouncement(Number(id), user.id))) return NextResponse.json({ error: "Announcement not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

// The notice's Undo (1.29.0).
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("viewer", "announcement.dismiss");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  await undismissAnnouncement(Number(id), user.id);
  return NextResponse.json({ ok: true });
}
