import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { canAccessSection } from "@/lib/section-access";
import { featureEnabled } from "@/lib/ee";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { EnterpriseBadge } from "@/components/Chip";
import { TrainingSubNav } from "@/components/training/TrainingSubNav";
import { TrainingUnlicensed } from "@/components/training/TrainingUnlicensed";

export const dynamic = "force-dynamic";

// Running training (1.29.10): one header and one row of pages, the same
// shape as Compliance. For the Training section only; what a person has to
// take themselves is in My to-dos.

export default async function TrainingLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const licensed = await featureEnabled("training");
  if (!(await canAccessSection(user, "training"))) notFound();
  return (
    <PageContainer>
      <PageHeader
        icon={<GraduationCap />}
        title={
          <>
            Training <EnterpriseBadge />
          </>
        }
        subtitle="The decks people take, who has finished them and who is late."
        className="mb-5"
      />
      {licensed ? (
        <>
          <TrainingSubNav />
          {children}
        </>
      ) : (
        <TrainingUnlicensed />
      )}
    </PageContainer>
  );
}
