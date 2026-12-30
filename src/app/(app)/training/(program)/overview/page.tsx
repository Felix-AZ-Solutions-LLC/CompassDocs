import { TrainingOverview } from "@/components/training/Overview";

export const metadata = { title: "Training · Overview" };

// The section's layout is the guard; the routes behind it check again.
export default function TrainingOverviewPage() {
  return <TrainingOverview />;
}
