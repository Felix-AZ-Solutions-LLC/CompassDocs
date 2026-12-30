import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { reviewDetail } from "@/lib/review-queue";
import { parseReviewKey } from "@/lib/review-shared";

export const dynamic = "force-dynamic";

/**
 * GET /api/review/changes-12 (or suggestions-3, due-45): one thing in the
 * review queue with everything a decision needs. Which of the three kinds a
 * person may read, and where, lib/review-queue asks for each: 404 for
 * anything that isn't theirs, 409 with a sentence for one dealt with already.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ item: string }> }) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const key = parseReviewKey((await params).item);
  const detail = key && (await reviewDetail(gate, key.kind, key.id));
  if (!detail) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (typeof detail === "string") return NextResponse.json({ error: detail, decided: true }, { status: 409 });
  return NextResponse.json({ detail });
}
