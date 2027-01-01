// /desk/settings/rules (1.44.0): every rule that acts on tickets by itself
// (lib/helpdesk/rules-page). Opens for who may change rules, and for a team
// lead to read the ones that touch their teams.

import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { DeskPageForbidden } from "@/components/helpdesk/desk/DeskGate";
import { RulesList } from "@/components/helpdesk/desk/rules/RulesList";
import { canOpenSettings } from "../../../desk-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rules" };

export default async function Page() {
  const user = await requireUser();
  if (!(await canOpenSettings(user, "rules"))) return <DeskPageForbidden what="Rules" />;
  return (
    <Suspense>
      <RulesList />
    </Suspense>
  );
}
