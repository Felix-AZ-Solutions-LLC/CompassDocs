import { requirePermission } from "@/lib/auth";
import { navCapabilities } from "@/lib/nav-capabilities";
import { PageContainer } from "@/components/PageWidth";
import { AnalyticsClient } from "@/components/AnalyticsClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Analytics" };

// Knowledge-base analytics dashboard (approvers + admins). All data loads
// client-side from /api/analytics so the filters stay snappy.

export default async function AnalyticsPage() {
  const user = await requirePermission("approver", "analytics.read");
  const { canAuthor } = await navCapabilities(user);
  return (
    <PageContainer>
      <AnalyticsClient canWrite={canAuthor} />
    </PageContainer>
  );
}
