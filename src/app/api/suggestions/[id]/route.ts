import { NextResponse } from "next/server";
import { getSuggestion, resolveSuggestion } from "@/lib/db";
import { apiGuard } from "@/lib/api-auth";
import { spaceScopeFor, userHolds } from "@/lib/access";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { tellSuggester } from "@/lib/review-notices";
import { REVIEW_NOTE_MAX, SUGGESTION_THANKS } from "@/lib/review-shared";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/suggestions/[id] takes { action: 'accept' | 'dismiss', reply? }.
 * The reply goes to whoever suggested the edit, by bell and email (1.29.13):
 * an accepted one without words says "Thanks, done.", a dismissed one without
 * a reply tells nobody.
 */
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

  const said = typeof body?.reply === "string" ? body.reply.trim() : "";
  if (said.length > REVIEW_NOTE_MAX) {
    return NextResponse.json({ error: `Keep the reply under ${REVIEW_NOTE_MAX} characters.` }, { status: 400 });
  }
  const reply = said || (action === "accept" ? SUGGESTION_THANKS : "");

  // Tokens review F4: suggestion.review is a per-space permission. For a
  // suggestion on a document it is asked for that document's space (the
  // guard above admits a holder in any space); one that proposes a new
  // document has no space, and the guard's answer stands.
  const suggestion = await getSuggestion(Number(id));
  if (!suggestion) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const spaceId = suggestion.space_id;
  if (spaceId !== null && !(await userHolds(user, "suggestion.review", { spaceId, legacyMin: "approver" }))) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const ok = await resolveSuggestion(
    suggestion.id,
    user.id,
    action === "accept" ? "accepted" : "dismissed",
    await spaceScopeFor(user),
    reply
  );
  if (!ok) return NextResponse.json({ error: "Not found, or answered already." }, { status: 404 });
  await audit({
    actor: actorFrom(user),
    action: action === "accept" ? "suggestion.accept" : "suggestion.dismiss",
    targetType: "suggestion",
    targetId: suggestion.id,
    targetLabel: suggestion.document_title ?? suggestion.proposed_title,
    details: { document_id: suggestion.document_id, replied: reply !== "" },
    ip: ipFrom(req),
  });
  void tellSuggester({ suggestion, reviewer: { id: user.id, name: user.name || user.username }, reply });
  return NextResponse.json({ ok: true });
}
