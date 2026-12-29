import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { mailOrigin } from "@/lib/workspace-origin";
import { getNewsletter, getNewsletterApproverIds, getUserById, type Newsletter } from "@/lib/db";
import { canSend, canComment } from "@/lib/newsletter-access";
import { sendNewsletter } from "@/lib/newsletter";
import { newsletterInput, newsletterReach, queueNewsletterSend } from "@/lib/newsletter-delivery-start";
import { newsletterDelivery } from "@/lib/newsletter-delivery";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function load(params: Params["params"]): Promise<{ n: Newsletter; approverIds: number[] } | null> {
  const n = await getNewsletter(Number((await params).id));
  return n ? { n, approverIds: await getNewsletterApproverIds(n.id) } : null;
}

const NOT_FOUND = { error: "Newsletter not found." };

function notSendable(n: Newsletter) {
  return n.status === "sent"
    ? NextResponse.json({ error: "This newsletter has already been sent." }, { status: 409 })
    : NextResponse.json({ error: "Only an approver can send, and only once the newsletter is approved." }, { status: 403 });
}

// GET → { people }: how many people Send would email now (1.29.11). For
// whoever may send it; the audience and everyone's notification settings are
// counted as the send counts them.
export async function GET(_req: Request, { params }: Params) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const got = await load(params);
  if (!got) return NextResponse.json(NOT_FOUND, { status: 404 });
  if (!canSend(user, got.n, got.approverIds)) return notSendable(got.n);
  return NextResponse.json({ people: await newsletterReach(got.n) });
}

// The real send (approved newsletters, in-scope approvers/admins only) or a
// test send to the caller's own inbox (anyone participating, any unsent state).
//   { test: true }
//   { people, base_updated_at }: the number the sender said yes to and the
//     updated_at they had in front of them. When the number moved since:
//     409 { people } and nothing is sent, so the page asks again.
export async function POST(req: Request, { params }: Params) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const got = await load(params);
  if (!got) return NextResponse.json(NOT_FOUND, { status: 404 });
  const { n, approverIds } = got;

  let body: any = {};
  try {
    body = await req.json();
  } catch {}

  if (body?.test === true) {
    if (n.status === "sent" || !canComment(user, n, approverIds)) {
      return NextResponse.json({ error: "You can't test-send this newsletter." }, { status: 403 });
    }
    if (!n.subject.trim() || !n.body.trim()) return NextResponse.json({ error: "The newsletter needs a subject and content." }, { status: 400 });
    const me = await getUserById(user.id);
    if (!me?.email) return NextResponse.json({ error: "Your account has no email address." }, { status: 400 });
    const r = await sendNewsletter({ ...(await newsletterInput(n, await mailOrigin())), to: { emails: [me.email] } });
    if (r.error) return NextResponse.json({ error: r.error }, { status: 422 });
    return NextResponse.json({ test: true, sent: r.sent });
  }

  if (!canSend(user, n, approverIds)) return notSendable(n);
  let base: string | null = null;
  if (typeof body?.base_updated_at === "string" && body.base_updated_at) {
    const at = new Date(body.base_updated_at);
    if (Number.isNaN(at.getTime())) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    base = at.toISOString();
  }
  const sent = await queueNewsletterSend(n, await mailOrigin(), { id: user.id, name: user.name || user.username }, { saidYesTo: body?.people, baseUpdatedAt: base });
  if ("error" in sent) return NextResponse.json({ error: sent.error, ...(sent.people !== undefined ? { people: sent.people } : {}) }, { status: sent.status });
  await audit({
    actor: actorFrom(user),
    action: "newsletter.send_started",
    targetType: "newsletter",
    targetId: n.id,
    targetLabel: n.subject,
    details: { audience: sent.audience, recipients: sent.delivery.total },
    ip: ipFrom(req),
  });
  return NextResponse.json({ newsletter: await getNewsletter(n.id), queued: sent.delivery.total, delivery: await newsletterDelivery(n.id) });
}
