// Who may open the team view of training, in one place (the route, My team
// and the To do section's tabs): leading a group opens the led groups, and
// training.team_read opens every group for someone who leads none.

import { userLeadGroups, listGroups } from "@/lib/db";
import type { TeamTrainingRow } from "@/lib/db";
import { admits, grantsFor } from "@/lib/authz";
import { featureEnabled } from "@/lib/ee";

export interface TrainingTeamAccess {
  allowed: boolean;
  /** Leads at least one group (group_leads). */
  leads: boolean;
  groups: { id: number; name: string }[];
}

export async function trainingTeamAccess(userId: number): Promise<TrainingTeamAccess> {
  if (!(await featureEnabled("training"))) return { allowed: false, leads: false, groups: [] };
  const [groups, grants] = await Promise.all([userLeadGroups(userId), grantsFor(userId)]);
  if (groups.length) return { allowed: true, leads: true, groups };
  if (!admits(grants, "training.team_read")) return { allowed: false, leads: false, groups: [] };
  return { allowed: true, leads: false, groups: (await listGroups()).map((g) => ({ id: g.id, name: g.name })) };
}

/** A row with whether this viewer may remind it (the POST's own rule: they lead one of the person's groups, or run training). */
export type TrainingTeamRow = TeamTrainingRow & { may_remind: boolean };
