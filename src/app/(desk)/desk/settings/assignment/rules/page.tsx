// /desk/settings/assignment/rules: the assignment rules are on the Rules page
// with every other rule since 1.44.0. The old address checks the person's
// rights as it did and sends them there.

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { DeskPageForbidden } from "@/components/helpdesk/desk/DeskGate";
import { MOVED_SETTINGS } from "@/lib/helpdesk/integrations-hub-shared";
import { canOpenSettings } from "../../../../desk-access";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await requireUser();
  if (!(await canOpenSettings(user, "rules"))) return <DeskPageForbidden what="Rules" />;
  redirect(MOVED_SETTINGS["/desk/settings/assignment/rules"] ?? "/desk/settings/rules");
}
