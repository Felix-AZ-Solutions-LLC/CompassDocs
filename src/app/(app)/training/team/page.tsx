import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { trainingTeamAccess } from "@/lib/training-team";

export const dynamic = "force-dynamic";

// The address in the weekly summary: My team holds policies and training now (1.29.10).
export default async function TrainingTeamPage() {
  const user = await requireUser();
  if (!(await trainingTeamAccess(user.id)).allowed) notFound();
  redirect("/todo/team?kind=training");
}
