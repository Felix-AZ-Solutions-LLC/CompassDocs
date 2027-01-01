// /desk/settings/workflows: who can start workflows from the desk (1.41.0, lib/helpdesk/workflow-starters).
// Opens for a desk role holding workflows.manage or departments.manage (SETTINGS_CAP in desk-access).

import { requireUser } from "@/lib/auth";
import { DeskPageForbidden } from "@/components/helpdesk/desk/DeskGate";
import { WorkflowSettings } from "@/components/helpdesk/desk/settings/WorkflowStarters";
import { canOpenSettings } from "../../../desk-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Workflows" };

export default async function Page() {
  const user = await requireUser();
  if (!(await canOpenSettings(user, "workflows"))) return <DeskPageForbidden what="Workflows" />;
  return <WorkflowSettings />;
}
