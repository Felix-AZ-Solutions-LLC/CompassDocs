import { NextResponse } from "next/server";
import { sectionApiGuard } from "@/lib/api-auth";
import { announcementReach, groupIdsFrom, AnnouncementError } from "@/lib/announcements";

export const dynamic = "force-dynamic";

// GET ?audience=all | ?audience=groups&groups=1,2 → { people, emails }: how
// many people an announcement would show to, and how many of them its email
// would reach (active, with an address, and their settings allow it). For
// the announcements section.
export async function GET(req: Request) {
  const gate = await sectionApiGuard("announcements");
  if (gate instanceof NextResponse) return gate;
  const q = new URL(req.url).searchParams;
  try {
    const groups = q.get("audience") === "groups" ? groupIdsFrom((q.get("groups") ?? "").slice(0, 4000).split(",")) : null;
    return NextResponse.json(await announcementReach(groups ?? "all"));
  } catch (e) {
    if (e instanceof AnnouncementError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
