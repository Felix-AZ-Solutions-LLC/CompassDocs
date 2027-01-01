// /desk/settings/rules/<key> (1.44.0): one rule: "a12" an automation, "r3"
// an assignment rule, "new" one not saved yet. What the person may see of it
// is the API's answer (lib/helpdesk/rules-page): a rule they can't open reads
// as one that isn't there.

import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { DeskPageForbidden } from "@/components/helpdesk/desk/DeskGate";
import { RuleEditor } from "@/components/helpdesk/desk/rules/RuleEditor";
import { parseRuleKey } from "@/lib/helpdesk/rules-page-shared";
import { canOpenSettings } from "../../../../desk-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rule" };

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const user = await requireUser();
  if (!(await canOpenSettings(user, "rules"))) return <DeskPageForbidden what="Rules" />;
  const { key } = await params;
  if (key !== "new" && !parseRuleKey(key)) notFound();
  // (Another rule is another page: nothing of the last one stays, and a rule just saved is read again.)
  return <RuleEditor key={key} ruleKey={key} />;
}
