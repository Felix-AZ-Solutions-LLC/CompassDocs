import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { userHolds } from "@/lib/access";
import { featureEnabled } from "@/lib/ee";
import { LicenseGate } from "@/components/LicenseGate";
import { teamViewAllowed } from "../portal-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compliance · Team" };

// The address in the weekly summary (F4, 1.14.0): My team holds policies and
// training now (1.29.10). The guard is the route's rule (teamViewAllowed);
// anyone else gets the shell's not-found page.

export default async function ComplianceTeamPage() {
  const user = await requireUser();
  if (!(await teamViewAllowed(user.id))) notFound();
  if (!(await featureEnabled("policy_ack"))) {
    return (
      <LicenseGate
        feature="Your team's policies"
        entitlement="policy_ack"
        canManage={await userHolds(user, "workspace.settings_read", { legacyMin: "admin" })}
      />
    );
  }
  redirect("/todo/team?kind=policies");
}
