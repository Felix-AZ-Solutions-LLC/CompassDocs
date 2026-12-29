import { DoneList } from "@/components/todo/DoneList";
import { todoData } from "../data";

export const metadata = { title: "My to-dos · Done" };

export default async function DonePage() {
  const { todos } = await todoData();
  return <DoneList items={todos.done} kinds={todos.kinds} />;
}
