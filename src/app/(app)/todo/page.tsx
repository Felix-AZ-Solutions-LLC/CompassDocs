import { TodoList } from "@/components/todo/TodoList";
import { todoData } from "./data";

export const metadata = { title: "My to-dos" };

export default async function TodoPage() {
  const { todos } = await todoData();
  return <TodoList items={todos.open} kinds={todos.kinds} reviews={todos.reviews} done={todos.done.length} />;
}
