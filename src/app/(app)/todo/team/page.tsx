import { notFound } from "next/navigation";
import { TeamTodos } from "@/components/todo/TeamTodos";
import { teamParts } from "../data";

export const metadata = { title: "My to-dos · My team" };

// Who may open it, and what it holds, is each side's own rule (teamParts);
// the two routes behind it check it again.
export default async function TeamPage() {
  const parts = await teamParts();
  if (!parts.policy && !parts.training) notFound();
  return <TeamTodos policy={parts.policy} training={parts.training} leads={parts.leads} />;
}
