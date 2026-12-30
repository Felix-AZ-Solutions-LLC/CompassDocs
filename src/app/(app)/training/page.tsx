import { redirect } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { canAccessSection } from "@/lib/section-access";
import { featureEnabled } from "@/lib/ee";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { TrainingUnlicensed } from "@/components/training/TrainingUnlicensed";
import { oldTrainingAddress, type SearchParams } from "@/lib/todo-redirects";

export const dynamic = "force-dynamic";
export const metadata = { title: "Training" };

// Training's old address, in every notification and email sent before
// 1.29.10 and the ones since: a person's own training is in My to-dos, and
// the program's tabs are pages of their own.

export default async function TrainingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  if (await featureEnabled("training")) redirect(oldTrainingAddress(await searchParams, await canAccessSection(user, "training")));
  return (
    <PageContainer>
      <PageHeader icon={<GraduationCap />} title="Training" subtitle="Decks people work through, with a confirmation recorded at the end." className="mb-5" />
      <TrainingUnlicensed />
    </PageContainer>
  );
}
