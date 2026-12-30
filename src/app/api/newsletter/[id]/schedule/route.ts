import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { mailOrigin } from "@/lib/workspace-origin";
import {
  getNewsletter,
  getNewsletterApproverIds,
  setNewsletterSchedule,
  addNewsletterComment,
} from "@/lib/db";
import { canSend } from "@/lib/newsletter-access";
import { newsletterDelivery } from "@/lib/newsletter-delivery";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import type { SessionUser } from "@/lib/types";
import { formatDateTime, settingsForUser } from "@/lib/format";
import { getAppSettings } from "@/lib/settings-store";

export const dynamic = "force-dynamic";

// Schedule (or unschedule, with at: null) the send of an approved newsletter.
// The in-app sweeper delivers it within a minute of the chosen time.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const n = await getNewsletter(Number(id));
  if (!n) return NextResponse.json({ error: "Newsletter not found." }, { status: 404 });
  const approverIds = await getNewsletterApproverIds(n.id);
  if (!canSend(user, n, approverIds)) {
    return NextResponse.json(
      { error: "Only an approver can schedule, and only once the newsletter is approved." },
      { status: 403 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (await newsletterDelivery(n.id)) return NextResponse.json({ error: "This newsletter is being sent already." }, { status: 409 });
  const actorName = user.name || user.username;

  if (body?.at === null) {
    const updated = await setNewsletterSchedule(n.id, null, "");
    if (!updated) return NextResponse.json({ error: "This newsletter has just been sent." }, { status: 409 });
    await addNewsletterComment({
      newsletter_id: n.id,
      user_id: user.id,
      author_name: actorName,
      body: "Canceled the scheduled send.",
      kind: "comment",
    });
    await audit({
      actor: actorFrom(user),
      action: "newsletter.unscheduled",
      targetType: "newsletter",
      targetId: n.id,
      targetLabel: n.subject,
      ip: ipFrom(req),
    });
    return NextResponse.json({ newsletter: updated });
  }

  const at = new Date(String(body?.at ?? ""));
  if (Number.isNaN(at.getTime())) {
    return NextResponse.json({ error: "Pick a valid date and time." }, { status: 400 });
  }
  if (at.getTime() < Date.now() + 60_000) {
    return NextResponse.json(
      { error: "Pick a time at least a minute in the future — or just press Send." },
      { status: 400 }
    );
  }
  if (at.getTime() > Date.now() + 365 * 24 * 3600_000) {
    return NextResponse.json({ error: "Schedules are limited to one year out." }, { status: 400 });
  }

  const updated = await setNewsletterSchedule(n.id, at.toISOString(), (await mailOrigin()));
  if (!updated) return NextResponse.json({ error: "This newsletter has just been sent." }, { status: 409 });
  await addNewsletterComment({
    newsletter_id: n.id,
    user_id: user.id,
    author_name: actorName,
    // The scheduler's zone (where they picked the time), named, since everyone on the newsletter reads the line.
    body: `Scheduled to send ${formatDateTime(at.toISOString(), settingsForUser(await getAppSettings(), user), { zone: true })}.`,
    kind: "scheduled",
  });
  await audit({
    actor: actorFrom(user),
    action: "newsletter.scheduled",
    targetType: "newsletter",
    targetId: n.id,
    targetLabel: n.subject,
    details: { at: at.toISOString() },
    ip: ipFrom(req),
  });
  return NextResponse.json({ newsletter: updated });
}
