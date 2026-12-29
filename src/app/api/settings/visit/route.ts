import { NextResponse } from "next/server";
import { apiSession, crossOriginRejection } from "@/lib/api-auth";
import { readTextCapped } from "@/lib/body-reader";
import { noteVisit, settingsReach } from "@/lib/settings-home";

export const dynamic = "force-dynamic";

/** Note that someone opened a settings page (1.29.14): only one they may open, and only its address. */
export async function POST(req: Request) {
  const cross = await crossOriginRejection();
  if (cross) return cross;
  const user = await apiSession();
  if (user instanceof NextResponse) return user;
  const body = await readTextCapped(req, 2_000).then((t) => JSON.parse(t ?? "null")).catch(() => null);
  return NextResponse.json({ ok: await noteVisit(user, await settingsReach(user), body?.href) });
}
