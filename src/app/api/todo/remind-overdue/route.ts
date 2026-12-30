import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { ipFrom } from "@/lib/audit";
import { previewReminders, remindReach, sendReminders, type RemindKind, type RemindScope } from "@/lib/remind-overdue";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// Remind everyone overdue (1.29.10). Who may, and whom, is lib/remind-overdue:
// a lead their own people (scope=team), whoever runs the program everyone
// (scope=all).
//
// GET  ?kind=policy|training&scope=team|all → what it would do: the people,
//      and who is left out with the reason. Sends nothing.
// POST { kind, scope } → claims and sends. The claim tests the interval
//      again, so a second click (or a second lead) reminds nobody twice.

function asked(kind: unknown, scope: unknown): { kind: RemindKind; scope: RemindScope } | null {
  if (kind !== "policy" && kind !== "training") return null;
  if (scope !== "team" && scope !== "all") return null;
  return { kind, scope };
}
const BAD = "Say which: kind policy or training, scope team or all.";

export async function GET(req: Request) {
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const url = new URL(req.url);
  const want = asked(url.searchParams.get("kind"), url.searchParams.get("scope"));
  if (!want) return NextResponse.json({ error: BAD }, { status: 400 });
  const reach = await remindReach(user, want.kind, want.scope);
  if (!reach.ok) return NextResponse.json({ error: reach.error }, { status: reach.status });
  return NextResponse.json(await previewReminders(reach, want.kind), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const body = (await req.json().catch(() => null)) as { kind?: unknown; scope?: unknown } | null;
  const want = asked(body?.kind, body?.scope);
  if (!want) return NextResponse.json({ error: BAD }, { status: 400 });
  const reach = await remindReach(user, want.kind, want.scope);
  if (!reach.ok) return NextResponse.json({ error: reach.error }, { status: reach.status });
  const sent = await sendReminders(user, reach, want.kind, want.scope, ipFrom(req));
  return NextResponse.json({ ok: true, ...sent });
}
