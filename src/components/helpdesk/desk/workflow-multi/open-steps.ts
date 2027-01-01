"use client";

// Solving or closing a request with workflow steps still open (1.40.0): the
// desk asks first, names how many and which, and says what happens to them.
// The server does the same clean ending whoever solves it (engine
// cancelRun), so bulk changes, macros, the API and Claude ask nothing.

import { confirmDialog } from "@/components/Dialog";
import { openSteps } from "@/lib/helpdesk/workflow-steps-shared";
import type { HdStatus, HdWorkflowProgress } from "@/lib/helpdesk/types";

const LIVE = ["running", "waiting", "blocked"];

/** True: go on. Asks only when steps are open. */
export async function askOpenSteps(wf: HdWorkflowProgress | null | undefined, status: HdStatus | null | undefined): Promise<boolean> {
  if (!wf || (status !== "solved" && status !== "closed") || !LIVE.includes(wf.state)) return true;
  const { open, underWay, titles } = openSteps(wf.steps);
  if (!open) return true;
  const steps = open === 1 ? "1 step" : `${open} steps`;
  const more = titles.length - 3;
  const named = `${titles.slice(0, 3).join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
  const verb = status === "closed" ? "Close" : "Solve";
  const yes = await confirmDialog({
    title: `${verb} with ${steps} still open?`,
    body: `Not done yet in ${wf.workflow_title}: ${named}. The workflow stops here.${underWay ? ` ${underWay === 1 ? "The step under way is" : `The ${underWay} steps under way are`} closed, and whoever has ${underWay === 1 ? "it" : "them"} is told.` : ""}`,
    confirmLabel: `${verb} anyway`,
    cancelLabel: "Keep it open",
  });
  return yes === true;
}
