// 1.25.0: the desk's held replies (lib/mail-outbox deskHold). When the desk's
// Microsoft 365 connection refuses every reply (its sign-in, a 403, the
// connection removed), replies wait in the outbox instead of going another
// way, and the desk says so in a red banner.
//
//   GET  → { hold: DeskHold | null, can_fix }   any agent (the banner).
//        `can_fix`: the viewer may open Desk settings → Email (Fix).
//   POST → Retry all: the hold is lifted and every waiting reply goes now,
//        each once → { retried }. Any agent who may reply in public: it
//        sends nothing that was not already sent from the desk. Audited
//        (helpdesk.mail_retry_all).

import { NextResponse } from "next/server";
import { helpdeskGate, messagePostLimited, tooMany } from "@/lib/helpdesk/access";
import { HD_FORBIDDEN, hdCan } from "@/lib/helpdesk/roles";
import { actorFrom, ipFrom } from "@/lib/audit";
import { deskHold, retryAllDesk } from "@/lib/mail-outbox";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const [hold, fix, channels] = await Promise.all([deskHold(), hdCan(gate, "settings.manage"), hdCan(gate, "channels.manage")]);
  return NextResponse.json({ hold, can_fix: fix || channels });
}

export async function POST(req: Request) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  if (messagePostLimited(gate.id)) return tooMany();
  if (!(await hdCan(gate, "tickets.reply_public"))) return NextResponse.json({ error: HD_FORBIDDEN }, { status: 403 });
  const retried = await retryAllDesk({ actor: actorFrom(gate), ip: ipFrom(req) });
  return NextResponse.json({ ok: true, retried, hold: await deskHold() });
}
