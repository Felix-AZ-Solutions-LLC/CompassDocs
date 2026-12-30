import { NextResponse } from "next/server";
import { apiGuard, apiSession, cloudRefusal, crossOriginRejection } from "@/lib/api-auth";
import { readTextCapped } from "@/lib/body-reader";
import { hideAttention, updateItem } from "@/lib/settings-home";
import { getUpdateStatus } from "@/lib/version";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/** ?check=update: the update check System makes, for the front page: the item to show, or null. */
export async function GET() {
  const cloud = cloudRefusal("updates");
  if (cloud) return cloud;
  // The page the item leads to, and the right System's own check asks for.
  for (const p of ["system.diagnostics_read", "system.version_read"] as const) {
    const gate = await apiGuard("admin", p);
    if (gate instanceof NextResponse) return gate;
  }
  const u = await getUpdateStatus();
  return NextResponse.json({ item: u.updateAvailable && u.latest ? updateItem(u.latest.tag) : null });
}

/** Hide an item a workspace can do without, for the person asking only, or show it again. */
export async function POST(req: Request) {
  const cross = await crossOriginRejection();
  if (cross) return cross;
  const user = await apiSession();
  if (user instanceof NextResponse) return user;
  const body = await readTextCapped(req, 2_000).then((t) => JSON.parse(t ?? "null")).catch(() => null);
  if (!(await hideAttention(user.id, body?.item, body?.hidden !== false))) return NextResponse.json({ error: "That can't be hidden." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
