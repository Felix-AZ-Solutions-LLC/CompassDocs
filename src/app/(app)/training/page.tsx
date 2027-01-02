import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canAccessSection } from "@/lib/section-access";
import { featureEnabled } from "@/lib/ee";
import { TrainingUnlicensedPage } from "@/components/training/TrainingUnlicensed";
import { oldTrainingAddress, type SearchParams } from "@/lib/todo-redirects";

export const dynamic = "force-dynamic";
export const metadata = { title: "Training" };

// Training's old address, in every notification and email sent before
// 1.29.10 and the ones since: a person's own training is in My to-dos, and
// the program's tabs are pages of their own.

export default async function TrainingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  if (await featureEnabled("training")) redirect(oldTrainingAddress(await searchParams, await canAccessSection(user, "training")));
  return <TrainingUnlicensedPage />;
}
