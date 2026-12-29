import type { ReactNode } from "react";
import { ListTodo } from "lucide-react";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { TodoSubNav } from "@/components/todo/TodoSubNav";
import { teamParts, todoData } from "./data";

export const dynamic = "force-dynamic";

// My to-dos (1.29.10): the policies a person is asked to confirm, their
// training and the requests that wait for their decision, as one list with
// To do and Done; My team for someone who follows a group. The program
// pages (Compliance, Training) are their own places.

export default async function TodoLayout({ children }: { children: ReactNode }) {
  const [{ todos }, team] = await Promise.all([todoData(), teamParts()]);
  return (
    <PageContainer>
      <PageHeader
        icon={<ListTodo />}
        title="My to-dos"
        subtitle="Policies to confirm, training to take and requests that need your decision."
        className="mb-5"
      />
      <TodoSubNav open={todos.open.length} done={todos.done.length} team={team.policy || team.training} />
      {children}
    </PageContainer>
  );
}
