import "server-only";
import { cache } from "react";
import { requireUser } from "@/lib/auth";
import { featureEnabled } from "@/lib/ee";
import { teamViewAccess } from "@/lib/team-access";
import { trainingTeamAccess } from "@/lib/training-team";
import { myTodos } from "@/lib/todo";

/** The signed-in person's list, once per request: the layout counts it and the page shows it. */
export const todoData = cache(async () => {
  const user = await requireUser();
  return { user, todos: await myTodos(user) };
});

/**
 * What My team holds for this person: each side by its own rule (policies by
 * lib/team-access, training by lib/training-team), and whether they lead a
 * group on that side, which is what "Remind everyone overdue" goes by.
 */
export const teamParts = cache(async () => {
  const user = await requireUser();
  const [policyOn, policy, training] = await Promise.all([featureEnabled("policy_ack"), teamViewAccess(user.id), trainingTeamAccess(user.id)]);
  return {
    policy: policyOn && policy.allowed,
    training: training.allowed,
    leads: { policy: policyOn && policy.allowed && policy.leads, training: training.leads },
  };
});
