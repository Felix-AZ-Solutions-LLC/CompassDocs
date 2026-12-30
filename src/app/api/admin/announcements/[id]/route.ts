import { NextResponse } from "next/server";
import { sectionApiGuard } from "@/lib/api-auth";
import { AnnouncementError, deleteAnnouncement, editAnnouncement, listAnnouncements, setAnnouncementArchived } from "@/lib/announcements";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const answer = async (id: number) => NextResponse.json({ ok: true, announcement: (await listAnnouncements([id]))[0] ?? null });

function refused(e: unknown) {
  if (e instanceof AnnouncementError) return NextResponse.json({ error: e.message, ...e.extra }, { status: e.status });
  throw e;
}

// { archived }: take it down for everyone (a scheduled one is canceled), or
// put it back. Anything else is an edit (lib/announcements editAnnouncement):
// title, body, level, audience and group_ids, expires_at, ended, and for a
// scheduled one publish_at, email and notify_webhooks. base_version is the
// version the edit started from: 409 { conflict, announcement } when someone
// changed it since. An edit never emails anyone.
export async function PATCH(req: Request, { params }: Params) {
  const gate = await sectionApiGuard("announcements");
  if (gate instanceof NextResponse) return gate;
  const id = Number((await params).id);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  if (body.archived !== undefined && typeof body.archived !== "boolean") return NextResponse.json({ error: "archived must be true or false." }, { status: 400 });
  try {
    if (typeof body.archived === "boolean") await setAnnouncementArchived(gate as SessionUser, id, body.archived, req);
    else await editAnnouncement(gate as SessionUser, id, body, req);
    return await answer(id);
  } catch (e) {
    return refused(e);
  }
}

export async function DELETE(req: Request, { params }: Params) {
  const gate = await sectionApiGuard("announcements");
  if (gate instanceof NextResponse) return gate;
  try {
    await deleteAnnouncement(gate as SessionUser, Number((await params).id), req);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return refused(e);
  }
}
