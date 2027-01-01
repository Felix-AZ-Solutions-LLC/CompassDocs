// /desk/workflows with none open: the ready-made workflows, beside the rail.

import { WorkflowsHome } from "@/components/helpdesk/desk/workflows/WorkflowsHome";

export const metadata = { title: "Workflows" };

export default function WorkflowsPage() {
  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <WorkflowsHome />
    </div>
  );
}
