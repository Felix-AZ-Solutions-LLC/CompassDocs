import { NextResponse } from "next/server";
import { rateAnswer } from "@/lib/analytics";
import { crossOriginRejection } from "@/lib/api-auth";
import { getCurrentUser } from "@/lib/auth";
import { searchRateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST { asked, helpful: true | false | null } (1.29.6): the asker says
 * whether the AI's answer was right. Only on a question of their own; the
 * answer is not sent and not kept. Any signed-in person, like asking.
 */
export async function POST(req: Request) {
  const xo = await crossOriginRejection();
  if (xo) return xo;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (searchRateLimited(`rate:${user.id}`)) return NextResponse.json({ error: "Too many requests — slow down a moment." }, { status: 429 });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const { asked, helpful } = body ?? {};
  if (!Number.isInteger(asked) || asked < 1 || asked > 2_147_483_647 || (helpful !== null && typeof helpful !== "boolean")) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!(await rateAnswer(user.id, asked, helpful))) return NextResponse.json({ error: "That question isn't there any more." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
