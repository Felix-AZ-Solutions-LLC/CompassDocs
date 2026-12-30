import { PeopleMatrix } from "@/components/training/PeopleMatrix";

export const metadata = { title: "Training · People" };

// The section's layout is the guard; the routes behind it check again.
export default function TrainingPeoplePage() {
  return <PeopleMatrix />;
}
