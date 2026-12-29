import { TrainingEvidence } from "@/components/training/Evidence";

export const metadata = { title: "Training · Evidence" };

// The section's layout is the guard; the routes behind it check again.
export default function TrainingEvidencePage() {
  return <TrainingEvidence />;
}
