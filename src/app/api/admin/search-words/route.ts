import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { WORDS_LIMITS } from "@/lib/everyday-words";
import { saveSearchWords, searchWordsText } from "@/lib/search-words";

export const dynamic = "force-dynamic";

/** GET, PUT { words } (1.29.6): the workspace's own everyday words, a group a line. The workspace settings' permissions. */
export async function GET() {
  const gate = await apiGuard("admin", "workspace.settings_read");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json({ words: await searchWordsText() });
}

export async function PUT(req: Request) {
  const gate = await apiGuard("admin", "workspace.settings_manage");
  if (gate instanceof NextResponse) return gate;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (typeof body?.words !== "string") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  if (body.words.length > WORDS_LIMITS.text) return NextResponse.json({ error: "That list is too long. Keep it to 200 lines." }, { status: 400 });
  const { text, groups } = await saveSearchWords(body.words);
  await audit({ actor: actorFrom(gate), action: "settings.search_words", details: { groups }, ip: ipFrom(req) });
  return NextResponse.json({ words: text, groups });
}
