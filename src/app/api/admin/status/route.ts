import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { mailOrigin } from "@/lib/workspace-origin";
import { addStatusService, deleteStatusService, updateStatusService } from "@/lib/db";
import { refreshDueStatuses, STATUS_PROVIDERS } from "@/lib/status";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

/** What an administrator says about a service, added or edited: the same rules for both. */
function readService(body: any): { name: string; provider: string; source_url: string } | { error: string } {
  const name = String(body?.name ?? "").trim().slice(0, 80);
  const provider = String(body?.provider ?? "");
  const sourceUrl = String(body?.source_url ?? "").trim().slice(0, 300);
  if (!name) return { error: "A name is required." };
  if (!STATUS_PROVIDERS.includes(provider as any)) return { error: "Unknown provider." };
  if (["statuspage", "rss"].includes(provider) && !/^https:\/\/\S+$/.test(sourceUrl)) {
    return { error: "This provider needs an https:// status page or feed URL." };
  }
  return { name, provider, source_url: sourceUrl };
}

// Admin management of tracked services. Adding polls immediately so the row
// has real state by the time the admin looks at the board.
export async function POST(req: Request) {
  const gate = await apiGuard("admin", "status.service_manage");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const input = readService(body);
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });
  const { name, provider } = input;

  const service = await addStatusService(input);
  await audit({
    actor: actorFrom(user),
    action: "status.service_added",
    details: { name, provider },
    ip: ipFrom(req),
  });
  // First poll now (fire-and-forget — the row shows "unknown" until it lands).
  void refreshDueStatuses((await mailOrigin())).catch(() => {});
  return NextResponse.json({ service }, { status: 201 });
}

// Edit a service in place (1.29.2): { id, name, provider, source_url }. Its incidents stay with it.
export async function PATCH(req: Request) {
  const gate = await apiGuard("admin", "status.service_manage");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = body?.id;
  if (typeof id !== "number" || !Number.isInteger(id) || id < 1 || id > 2_147_483_647) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const input = readService(body);
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });
  const done = await updateStatusService(id, input);
  if (!done) return NextResponse.json({ error: "That service isn't tracked any more." }, { status: 404 });
  const changed = (["name", "provider", "source_url"] as const).filter((k) => done.before[k] !== done.service[k]);
  if (changed.length) {
    await audit({
      actor: actorFrom(user),
      action: "status.service_updated",
      details: { id, name: done.service.name, changed, ...(changed.includes("name") ? { was: done.before.name } : {}) },
      ip: ipFrom(req),
    });
  }
  // A new source is checked now (fire-and-forget, as when it is added).
  if (changed.some((k) => k !== "name")) void refreshDueStatuses(await mailOrigin()).catch(() => {});
  return NextResponse.json({ service: done.service });
}

export async function DELETE(req: Request) {
  const gate = await apiGuard("admin", "status.service_manage");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "id required." }, { status: 400 });
  }
  const ok = await deleteStatusService(id);
  if (!ok) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await audit({
    actor: actorFrom(user),
    action: "status.service_removed",
    details: { id },
    ip: ipFrom(req),
  });
  return NextResponse.json({ ok: true });
}
