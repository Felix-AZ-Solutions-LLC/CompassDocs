import { TrainingDecks } from "@/components/training/Decks";

export const metadata = { title: "Training · Decks" };

// The section's layout is the guard; the routes behind it check again.
export default function TrainingDecksPage() {
  return <TrainingDecks />;
}
