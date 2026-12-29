"use client";

// The tabs of My to-dos. A client component because icon components can't
// cross from the server layout into the shared SubNav.

import { CircleCheck, ListTodo, UsersRound } from "lucide-react";
import { SubNav, type SubNavItem } from "@/components/SubNav";

export function TodoSubNav({ open, done, team }: { open: number; done: number; team: boolean }) {
  const items: SubNavItem[] = [
    { href: "/todo", label: "To do", icon: ListTodo, count: open },
    { href: "/todo/done", label: "Done", icon: CircleCheck, count: done },
  ];
  if (team) items.push({ href: "/todo/team", label: "My team", icon: UsersRound });
  return <SubNav label="My to-dos" items={items} root="/todo" className="print:hidden" />;
}
