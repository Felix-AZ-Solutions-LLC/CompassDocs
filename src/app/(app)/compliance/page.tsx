import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { userHolds } from "@/lib/access";
import { featureEnabled } from "@/lib/ee";
import { LicenseGate } from "@/components/LicenseGate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compliance" };

// My policies' old address (B4, 1.12.0), in the reminders people have: what
// they are asked to confirm is in My to-dos since 1.29.10. Without the
// license the gate stays here.

export default async function MyPoliciesPage() {
  const user = await requireUser();
  if (await featureEnabled("policy_ack")) redirect("/todo?kind=policies");
  // The gate's "Open License" button appears when the viewer can open
  // that page, resolved the same way as on the portal (STYLEGUIDE §Notices).
  return (
    <LicenseGate
      feature="Read confirmation"
      entitlement="policy_ack"
      canManage={await userHolds(user, "workspace.settings_read", { legacyMin: "admin" })}
    />
  );
}
