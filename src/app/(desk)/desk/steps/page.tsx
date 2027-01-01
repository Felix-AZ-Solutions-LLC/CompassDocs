// /desk/steps: "My steps" (1.43.0), every open step of a request and checklist
// item that is the agent's, and the ones in their teams nobody has. The data
// loads from /api/helpdesk/my-steps.

import { MySteps } from "@/components/helpdesk/desk/my-steps/MySteps";

export const dynamic = "force-dynamic";
export const metadata = { title: "My steps" };

export default function MyStepsPage() {
  return <MySteps />;
}
