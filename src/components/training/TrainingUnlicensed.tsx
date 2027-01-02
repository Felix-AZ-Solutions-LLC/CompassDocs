import { GraduationCap } from "lucide-react";
import { PageContainer } from "@/components/PageWidth";
import { LicenseGate } from "@/components/LicenseGate";
import { PageHeader } from "@/components/PageHeader";
import { getCurrentUser } from "@/lib/auth";
import { userHolds } from "@/lib/access";

/** Where Training would be, in a workspace whose license doesn't have it. */
export async function TrainingUnlicensed() {
  const user = await getCurrentUser();
  return <LicenseGate feature="Training" entitlement="training" canManage={!!user && (await userHolds(user, "workspace.settings_read", { legacyMin: "admin" }))} />;
}

/**
 * The same as a page of its own: /training, and every page inside it that
 * isn't under the program's header. It is the answer to every address, before
 * anything is looked up, so it never says whether a record is there.
 */
export function TrainingUnlicensedPage() {
  return (
    <PageContainer>
      <PageHeader icon={<GraduationCap />} title="Training" subtitle="Decks people work through, with a confirmation recorded at the end." className="mb-5" />
      <TrainingUnlicensed />
    </PageContainer>
  );
}
