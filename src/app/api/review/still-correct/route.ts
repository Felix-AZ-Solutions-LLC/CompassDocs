import { NextResponse } from "next/server";
import { canEditSpace, scopeAllows, spaceScopeFor, userHolds } from "@/lib/access";
import { apiGuard } from "@/lib/api-auth";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { getDocument } from "@/lib/db";
import { confirmStillCorrect, takeReviewBack, type ReviewedBefore } from "@/lib/reviews";
import { STILL_CORRECT_MAX } from "@/lib/review-shared";
import type { DocumentWithSpace, SessionUser } from "@/lib/types";
import { openUndo, sealUndo, UNDO_EXPIRED } from "@/lib/undo-token";

export const dynamic = "force-dynamic";

interface Skipped {
  id: number;
  title: string;
  reason: string;
}

const NOT_FOUND = "not found";

/** The rules POST /api/documents/[id]/review holds one document to; undefined when this person may say it is still correct. */
async function refusal(user: SessionUser, scope: Awaited<ReturnType<typeof spaceScopeFor>>, doc: DocumentWithSpace | undefined): Promise<string | undefined> {
  if (!doc || doc.branch_of !== null || !scopeAllows(scope, doc.space_id)) return NOT_FOUND;
  if (!(await canEditSpace(user, doc.space_id))) return "no edit access to its space";
  if (!(await userHolds(user, "document.review_manage", { spaceId: doc.space_id, legacyMin: "editor" }))) return "you don't look after reviews in its space";
  if (doc.status !== "published") return "not published";
  return undefined;
}

/**
 * "Still correct" for one or several documents due for review (1.29.13):
 * { items: [{ id, due }] }, where `due` is the date the person was shown. A
 * document whose date moved since (someone else just checked it, or edited
 * it) is skipped and reported, so two people or two presses count once.
 * Answers { done, skipped, undo }; { action: "undo", token } puts the review
 * dates back under the same rules.
 */
export async function POST(req: Request) {
  const gate = await apiGuard("editor", "document.review_manage");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const body = (await req.json().catch(() => null)) as { action?: unknown; token?: unknown; items?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const scope = await spaceScopeFor(user);
  const done: number[] = [];
  const skipped: Skipped[] = [];
  const skip = (id: number, doc: DocumentWithSpace | undefined, reason: string) => skipped.push({ id, title: doc && reason !== NOT_FOUND ? doc.title : `#${id}`, reason });

  if (body.action === "undo") {
    const before = openUndo<ReviewedBefore[]>(body.token, "reviewed", user.id);
    if (!before) return NextResponse.json({ error: UNDO_EXPIRED }, { status: 409 });
    for (const was of before) {
      const doc = await getDocument(was.id);
      const reason = (await refusal(user, scope, doc)) ?? ((await takeReviewBack(was)) ? undefined : "changed since");
      if (reason) {
        skip(was.id, doc, reason);
        continue;
      }
      done.push(was.id);
      await audit({ actor: actorFrom(user), action: "document.review_undone", targetType: "document", targetId: was.id, targetLabel: doc!.title, ip: ipFrom(req) });
    }
    if (done.length === 0) return NextResponse.json({ error: "Nothing was put back: the documents changed since.", skipped }, { status: 409 });
    return NextResponse.json({ done, skipped });
  }

  const items = new Map<number, string>();
  for (const it of Array.isArray(body.items) ? (body.items as { id?: unknown; due?: unknown }[]) : []) {
    const due = typeof it?.due === "string" ? new Date(it.due) : null;
    if (Number.isInteger(it?.id) && (it.id as number) > 0 && due && !Number.isNaN(due.getTime())) items.set(it.id as number, due.toISOString());
  }
  if (items.size === 0) return NextResponse.json({ error: "No documents selected." }, { status: 400 });
  if (items.size > STILL_CORRECT_MAX) return NextResponse.json({ error: `At most ${STILL_CORRECT_MAX} documents at once.` }, { status: 400 });

  const before: ReviewedBefore[] = [];
  for (const [id, due] of items) {
    const doc = await getDocument(id);
    const refused = await refusal(user, scope, doc);
    const was = refused ? null : await confirmStillCorrect(id, due, user.name || user.username);
    if (!was) {
      skip(id, doc, refused ?? "checked or edited already");
      continue;
    }
    before.push(was);
    done.push(id);
    await audit({ actor: actorFrom(user), action: "document.reviewed", targetType: "document", targetId: id, targetLabel: doc!.title, ip: ipFrom(req) });
  }
  return NextResponse.json({ done, skipped, undo: before.length ? sealUndo("reviewed", user.id, before) : undefined });
}
