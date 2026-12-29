import { TrainingSettings } from "@/components/training/Settings";

export const metadata = { title: "Training · Settings" };

// The section's layout is the guard; the routes behind it check again.
export default function TrainingSettingsPage() {
  return <TrainingSettings />;
}
