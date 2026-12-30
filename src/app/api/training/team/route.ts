import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { featureEnabled } from "@/lib/ee";
import { teamTrainingRows, leadTrainingRow, claimTrainingReminder } from "@/lib/db";
import { trainingTeamAccess, type TrainingTeamRow } from "@/lib/training-team";
import { canAccessSection } from "@/lib/section-access";
import { sendTrainingReminders } from "@/lib/training";
import { remindedAgoSentence, daysSince } from "@/lib/team-digest";
import { TRAINING_REMIND_EVERY_DAYS } from "@/lib/training-shared";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// The team-lead scoped view: training status for the members of the groups
// this user leads.
//
// Two routes in (0.94). Leading a group is still a grant in its own right —
// that is what leadership means, and the data stays scoped to those groups. But
// `training.team_read` now also opens it, which closes the last hole the audit
// found: this was the one check in the app with NO admin path at all, so an
// administrator could not see a team view even to debug it, and no role could
// be given the capability. The rule is lib/training-team's, one copy.
//
// POST { assignment_id } (1.29.10): one reminder, the training twin of POST
// /api/compliance/team. A lead reminds only members of groups they lead;
// someone who runs training may remind anyone. Never sooner than the sweep's
// own interval (429 "{Name} was reminded {n} days ago.").

const NOT_LICENSED = "Training is not included in your license.";
const NO_GROUPS = "You don't lead any groups.";

export async function GET() {
  // Authentication only at the guard: the decision below is either-or, and
  // annotating it would claim the guard grants it (shadow mode caught exactly
  // that shape in 0.92).
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  if (!(await featureEnabled("training"))) return NextResponse.json({ error: NOT_LICENSED }, { status: 402 });

  const access = await trainingTeamAccess(user.id);
  if (!access.allowed) return NextResponse.json({ error: NO_GROUPS }, { status: 403 });
  const [rows, runs] = await Promise.all([teamTrainingRows(access.groups.map((g) => g.id)), canAccessSection(user, "training")]);
  // Leading a group lists only led groups, so every row of a lead's is theirs to remind.
  const view: TrainingTeamRow[] = rows.map((r) => ({ ...r, may_remind: access.leads || runs }));
  return NextResponse.json({ groups: access.groups, rows: view }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  if (!(await featureEnabled("training"))) return NextResponse.json({ error: NOT_LICENSED }, { status: 402 });

  const body = (await req.json().catch(() => null)) as { assignment_id?: unknown } | null;
  const id = body?.assignment_id;
  if (!Number.isInteger(id) || (id as number) <= 0) {
    return NextResponse.json({ error: "Send the assignment_id of the row to remind." }, { status: 400 });
  }
  const [access, runs] = await Promise.all([trainingTeamAccess(user.id), canAccessSection(user, "training")]);
  if (!access.leads && !runs) return NextResponse.json({ error: NO_GROUPS }, { status: 403 });
  const row = await leadTrainingRow(id as number, user.id);
  // Someone else's person is answered as if the row weren't there.
  if (!row || (!row.leads && !runs)) return NextResponse.json({ error: "No such training assignment." }, { status: 404 });
  if (row.completed) {
    return NextResponse.json({ error: `${row.user_name} has already completed "${row.title}".` }, { status: 400 });
  }
  if (!(await claimTrainingReminder(row.assignment_id, TRAINING_REMIND_EVERY_DAYS))) {
    const days = row.reminded_at ? daysSince(row.reminded_at) : 0;
    return NextResponse.json({ error: remindedAgoSentence(row.user_name, days), days, remind_every_days: TRAINING_REMIND_EVERY_DAYS }, { status: 429 });
  }
  await sendTrainingReminders([row], user.name || user.username);
  await audit({
    actor: actorFrom(user),
    action: "training.reminded",
    targetType: "document",
    targetId: row.document_id,
    targetLabel: row.title,
    details: { reminded: 1, by: row.leads ? "lead" : "manager", user_id: row.user_id },
    ip: ipFrom(req),
  });
  return NextResponse.json({ ok: true, assignment_id: row.assignment_id, user_id: row.user_id });
}
