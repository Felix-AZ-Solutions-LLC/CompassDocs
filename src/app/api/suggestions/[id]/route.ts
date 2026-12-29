import { NextResponse } from "next/server";
import { resolveSuggestion, suggestionSpaceId } from "@/lib/db";
import { apiGuard } from "@/lib/api-auth";
import { spaceScopeFor, userHolds } from "@/lib/access";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("approver", "suggestion.review");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const action = body?.action;
  if (action !== "accept" && action !== "dismiss") {
    return NextResponse.json({ error: "action must be 'accept' or 'dismiss'." }, { status: 400 });
  }

  // Tokens review F4: suggestion.review is a per-space permission. For a
  // suggestion on a document it is asked for that document's space (the
  // guard above admits a holder in any space); one that proposes a new
  // document has no space, and the guard's answer stands.
  const spaceId = await suggestionSpaceId(Number(id));
  if (spaceId !== null && !(await userHolds(user, "suggestion.review", { spaceId, legacyMin: "approver" }))) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const ok = await resolveSuggestion(
    Number(id),
    user.id,
    action === "accept" ? "accepted" : "dismissed",
    await spaceScopeFor(user)
  );
  if (!ok) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
