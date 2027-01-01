// /desk/settings/automations: the automations are on the Rules page with
// every other rule since 1.44.0. The old address checks the person's rights
// as it did and sends them there; ?id=<rule> (the links Claude handed out)
// opens that rule.

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { DeskPageForbidden } from "@/components/helpdesk/desk/DeskGate";
import { MOVED_SETTINGS } from "@/lib/helpdesk/integrations-hub-shared";
import { ruleHref } from "@/lib/helpdesk/rules-page-shared";
import { canOpenSettings } from "../../../desk-access";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  const user = await requireUser();
  if (!(await canOpenSettings(user, "rules"))) return <DeskPageForbidden what="Rules" />;
  const { id } = await searchParams;
  if (typeof id === "string" && /^[1-9]\d{0,8}$/.test(id)) redirect(ruleHref(`a${id}`));
  redirect(MOVED_SETTINGS["/desk/settings/automations"] ?? "/desk/settings/rules");
}
