// "Remind everyone overdue" (1.29.10), for policies and for training: who a
// person may remind in one go, what the reminder would do before it is sent
// (the count, and who is left out and why), and the sending.
//
// Who may, and whom:
//   team  the members of the groups the viewer leads. For policies only when
//         group leads may see policy standing (lib/team-access), and only
//         policies in spaces the viewer can read, the team page's own scope.
//   all   everyone, for whoever runs the program: compliance.program_manage
//         with the Compliance section, or the Training section.
// How often: the limits that hold for the automatic reminders and a lead's
// Remind (a policy's own days between reminders; training every 3 days). A
// paused policy reminder stays paused. The claim tests all of it again.

import {
  claimOverdueTrainingReminders,
  overduePolicyReminders,
  overdueTrainingReminders,
  userLeadGroups,
  type OverdueReminderRow,
} from "./db";
import { userHolds } from "./access";
import { canAccessSection } from "./section-access";
import { featureEnabled } from "./ee";
import { teamViewAccess } from "./team-access";
import { remindOverduePolicies, sweepDefaults, workspaceDueDefaults } from "./compliance";
import { sendTrainingReminders } from "./training";
import { TRAINING_REMIND_EVERY_DAYS } from "./training-shared";
import { audit, actorFrom } from "./audit";
import { daysSince } from "./team-digest";
import { mailOrigin } from "./workspace-origin";
import type { SessionUser } from "./types";

export type RemindKind = "policy" | "training";
export type RemindScope = "team" | "all";

/** The rows a viewer may reach, or why they may not. */
type Reach = { ok: true; groupIds: number[] | null; viewerId: number | null } | { ok: false; status: 402 | 403; error: string };

const UNLICENSED: Record<RemindKind, string> = {
  policy: "Read confirmations are not included in your license.",
  training: "Training is not included in your license.",
};

export async function remindReach(user: SessionUser, kind: RemindKind, scope: RemindScope): Promise<Reach> {
  if (!(await featureEnabled(kind === "policy" ? "policy_ack" : "training"))) return { ok: false, status: 402, error: UNLICENSED[kind] };
  if (scope === "all") {
    const runs =
      kind === "training"
        ? await canAccessSection(user, "training")
        : (await canAccessSection(user, "compliance")) && (await userHolds(user, "compliance.program_manage", { legacyMin: "admin" }));
    if (!runs) return { ok: false, status: 403, error: "Only someone who runs this program can remind everyone." };
    return { ok: true, groupIds: null, viewerId: null };
  }
  if (kind === "policy") {
    const access = await teamViewAccess(user.id);
    if (!access.allowed) return { ok: false, status: 403, error: access.reason };
    if (!access.leads) return { ok: false, status: 403, error: "You don't lead any groups." };
    return { ok: true, groupIds: access.groups.map((g) => g.id), viewerId: user.id };
  }
  const groups = await userLeadGroups(user.id);
  if (!groups.length) return { ok: false, status: 403, error: "You don't lead any groups." };
  return { ok: true, groupIds: groups.map((g) => g.id), viewerId: null };
}

/** Someone who is late and won't be reminded now. */
export interface LeftOut {
  name: string;
  title: string;
  /** "Reminded 2 days ago" / "Reminders are paused": plain, for the list. */
  why: string;
  /** When it can be sent again; null for today or not known. */
  again_at: string | null;
}

export interface RemindPreview {
  /** People who get a reminder now, by name, with what for. */
  people: { name: string; titles: string[] }[];
  /** How many overdue confirmations or trainings that is. */
  items: number;
  left_out: LeftOut[];
}

const DAY = 86_400_000;

/** Pure: the rows split as the claim would split them. */
export function splitReminders(rows: OverdueReminderRow[], now: number = Date.now()): RemindPreview {
  const people = new Map<number, { name: string; titles: string[] }>();
  const left: LeftOut[] = [];
  let items = 0;
  for (const r of rows) {
    if (r.paused_until && Date.parse(r.paused_until) > now) {
      left.push({ name: r.user_name, title: r.title, why: "Reminders are paused", again_at: r.paused_until });
      continue;
    }
    const last = r.reminded_at ? Date.parse(r.reminded_at) : null;
    if (last !== null && now - last <= r.every_days * DAY) {
      const days = daysSince(r.reminded_at!, now);
      left.push({
        name: r.user_name,
        title: r.title,
        why: days === 0 ? "Reminded today" : `Reminded ${days} ${days === 1 ? "day" : "days"} ago`,
        again_at: new Date(last + r.every_days * DAY).toISOString(),
      });
      continue;
    }
    items++;
    const p = people.get(r.user_id) ?? { name: r.user_name, titles: [] };
    p.titles.push(r.title);
    people.set(r.user_id, p);
  }
  return { people: [...people.values()], items, left_out: left };
}

export async function previewReminders(reach: Extract<Reach, { ok: true }>, kind: RemindKind): Promise<RemindPreview> {
  const rows =
    kind === "policy"
      ? await overduePolicyReminders(reach, sweepDefaults(await workspaceDueDefaults()))
      : await overdueTrainingReminders(reach.groupIds, TRAINING_REMIND_EVERY_DAYS);
  return splitReminders(rows);
}

/** Send them. Answers how many people and reminders it was; 0 when someone else was first. */
export async function sendReminders(
  user: SessionUser,
  reach: Extract<Reach, { ok: true }>,
  kind: RemindKind,
  scope: RemindScope,
  ip: string | null
): Promise<{ people: number; items: number }> {
  const by = scope === "team" ? "lead" : "manager";
  const name = user.name || user.username;
  if (kind === "policy") {
    const sent = await remindOverduePolicies(reach, { id: user.id, name }, { actor: actorFrom(user), ip, by }, await mailOrigin());
    return { people: new Set(sent.map((r) => r.user_id)).size, items: sent.length };
  }
  const rows = await claimOverdueTrainingReminders(reach.groupIds, TRAINING_REMIND_EVERY_DAYS);
  await sendTrainingReminders(rows, name);
  const decks = new Map<number, typeof rows>();
  for (const r of rows) decks.set(r.deck_id, [...(decks.get(r.deck_id) ?? []), r]);
  for (const of of decks.values()) {
    await audit({
      actor: actorFrom(user),
      action: "training.reminded",
      targetType: "document",
      targetId: of[0].document_id,
      targetLabel: of[0].title,
      details: { reminded: of.length, by, everyone_overdue: true, user_ids: of.map((r) => r.user_id).slice(0, 200) },
      ip,
    });
  }
  return { people: new Set(rows.map((r) => r.user_id)).size, items: rows.length };
}
