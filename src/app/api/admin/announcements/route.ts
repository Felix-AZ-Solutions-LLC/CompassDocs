import { NextResponse } from "next/server";
import { sectionApiGuard } from "@/lib/api-auth";
import { AnnouncementError, listAnnouncements, postAnnouncement } from "@/lib/announcements";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// The announcements section (admins and the people given it).
//   GET  → { announcements: AnnouncementRow[] }: what waits, is live and is past
//   POST { title, body, level, audience: "all" | "groups", group_ids, expires_days,
//          publish_at?, email, email_people, notify_webhooks, key } → { announcement, emailed }
// To post with email now, email_people is the number the writer said yes to
// (GET ./reach): when it isn't the number that would go, 409 { ask, people }
// and nothing is posted. The same key twice is one announcement.

export async function GET() {
  const gate = await sectionApiGuard("announcements");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json({ announcements: await listAnnouncements() });
}

export async function POST(req: Request) {
  const gate = await sectionApiGuard("announcements");
  if (gate instanceof NextResponse) return gate;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  // A tab left open from before 1.29.11 asks in its own words. It never asked how many people it emails: don't guess.
  if (typeof body.email_mode === "string") {
    return NextResponse.json({ error: "CompassDocs was updated since you opened this page. Copy your text, reload the page and post it there. Nothing was posted." }, { status: 409 });
  }
  try {
    const r = await postAnnouncement(gate as SessionUser, body, req);
    return NextResponse.json(r, { status: r.already ? 200 : 201 });
  } catch (e) {
    if (e instanceof AnnouncementError) return NextResponse.json({ error: e.message, ...e.extra }, { status: e.status });
    throw e;
  }
}
