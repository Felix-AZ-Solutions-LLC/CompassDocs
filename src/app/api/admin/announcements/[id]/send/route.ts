import { NextResponse } from "next/server";
import { sectionApiGuard } from "@/lib/api-auth";
import { AnnouncementError, postScheduledNow, retryFailedEmails } from "@/lib/announcements";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// For the announcements section.
//   POST { action: "post", email_people }  a scheduled one goes live now, asked
//     about as a new one is: 409 { ask, people } when the number moved
//   POST { action: "retry" }  the emails that couldn't be sent, again
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await sectionApiGuard("announcements");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const id = Number((await params).id);
  const body = await req.json().catch(() => null);
  try {
    if (body?.action === "post") return NextResponse.json(await postScheduledNow(user, id, body.email_people, req));
    if (body?.action === "retry") return NextResponse.json({ emailed: await retryFailedEmails(user, id, req) });
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (e) {
    if (e instanceof AnnouncementError) return NextResponse.json({ error: e.message, ...e.extra }, { status: e.status });
    throw e;
  }
}
