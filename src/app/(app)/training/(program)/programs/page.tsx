import { TrainingPrograms } from "@/components/training/Programs";

export const metadata = { title: "Training · Programs" };

// The section's layout is the guard; the routes behind it check again.
export default function TrainingProgramsPage() {
  return <TrainingPrograms />;
}
