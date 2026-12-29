// GET /api/helpdesk/agent-faces?ids=4,9,…  → { faces: { [userId]: url } }
// Helpdesk 1.28.0: the pictures of the agents who have the queue's tickets, for its cards. Asked for
// once per agent and page load (components/helpdesk/desk/queue/faces), never with each refresh of the
// list: an account picture is a data: URL. No entry = initials. At most 100 ids, 60 calls a minute.

import { NextResponse } from "next/server";
import { hdRateLimited, helpdeskGate, tooMany } from "@/lib/helpdesk/access";
import { agentFaces } from "@/lib/helpdesk/reply-lock";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  if (hdRateLimited(`hd-agent-faces:${gate.id}`, 60, 60_000)) return tooMany();
  const raw = new URL(req.url).searchParams.get("ids") ?? "";
  const ids = [...new Set(raw.split(",").map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0 && n <= 2_147_483_647))].slice(0, 100);
  return NextResponse.json({ faces: await agentFaces(gate, ids) });
}
