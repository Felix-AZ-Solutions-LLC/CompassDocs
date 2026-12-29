import { NextResponse } from "next/server";
import { answerQuestion, earlierTurns, type EarlierTurn } from "@/lib/ai";
import { recordSearch } from "@/lib/analytics";
import { draftScopeFor, spaceScopeFor } from "@/lib/access";
import { crossOriginRejection } from "@/lib/api-auth";
import { getCurrentUser } from "@/lib/auth";
import { aiRateLimited } from "@/lib/rate-limit";
import { findScopeFor } from "@/lib/handbook-visibility";
import { parseSearchQuery, type SearchFilters } from "@/lib/search-query";
import { readTextCapped } from "@/lib/body-reader";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** A question and the turns before it fit in a fraction of this. */
const BODY_MAX = 64 * 1024;

/**
 * POST { question, earlier?: [{ question, answer }] }: the AI's answer from
 * the documents this person can find. The question may carry the search
 * page's filters (`type:policy vacation days`); `earlier` is what a follow-up
 * came after, as the browser has it (lib/ai earlierTurns: clipped, never a
 * source). `asked` names the recorded question, for "Was this right?".
 */

export async function POST(req: Request) {
  const xo = await crossOriginRejection();
  if (xo) return xo;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (aiRateLimited(`ai-search:${user.id}`)) {
    return NextResponse.json({ error: "Too many requests — slow down a moment." }, { status: 429 });
  }

  let question = "";
  let filters: SearchFilters = {};
  let earlier: EarlierTurn[] = [];
  try {
    const text = await readTextCapped(req, BODY_MAX);
    if (text === null) return NextResponse.json({ error: "That question is too long." }, { status: 413 });
    const body = JSON.parse(text);
    ({ text: question, filters } = parseSearchQuery(String(body?.question ?? "")));
    earlier = earlierTurns(body?.earlier);
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!question) {
    return NextResponse.json({ error: "Question is required." }, { status: 400 });
  }

  // Drafts only from the spaces where the asker holds document.read_draft (input F6).
  const includeDrafts = await draftScopeFor(user);
  // Handbooks 1.18.0 (H6): handbook-only documents answer only where the asker still sees them.
  const find = await findScopeFor(user);
  const result = await answerQuestion(question, includeDrafts, await spaceScopeFor(user), find, { userId: user.id, feature: "ask", role: user.role }, { earlier, filters });
  const asked = await recordSearch(user.id, question, result.sources.length, "ask").catch(() => null);
  return NextResponse.json({ ...result, asked });
}
