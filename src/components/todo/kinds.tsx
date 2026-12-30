"use client";

// What My to-dos, Done and My team share: the kind's icon, and the switch
// between policies, training and approvals (in the address, as ?kind=).

import { GraduationCap, ShieldCheck, Stamp, type LucideIcon } from "lucide-react";
import { Segmented } from "@/components/Segmented";
import { oneOf, useListParam } from "@/lib/use-list-state";
import { KIND_OF, TODO_KINDS, type TodoKind, type TodoKindParam } from "@/lib/todo-shared";

export const KIND_ICON: Record<TodoKind, LucideIcon> = { policy: ShieldCheck, training: GraduationCap, approval: Stamp };

const KIND_NAME: Record<TodoKindParam, string> = { policies: "Policies", training: "Training", approvals: "Approvals" };

type Choice = "all" | TodoKindParam;

/** The chosen kind, "all" when the person has only one or the address names one they don't have. */
export function useKind(kinds: TodoKind[]): { kind: TodoKind | null; choice: Choice; choose: (c: Choice) => void } {
  const [asked, choose] = useListParam<Choice>("kind", oneOf(["all", ...TODO_KINDS], "all"));
  const choice = asked !== "all" && kinds.length > 1 && kinds.includes(KIND_OF[asked]) ? asked : "all";
  return { kind: choice === "all" ? null : KIND_OF[choice], choice, choose };
}

export function KindSwitch({ kinds, choice, choose }: { kinds: TodoKind[]; choice: Choice; choose: (c: Choice) => void }) {
  if (kinds.length < 2) return null;
  const options = [
    { value: "all" as Choice, label: "All" },
    ...TODO_KINDS.filter((k) => kinds.includes(KIND_OF[k])).map((k) => ({ value: k as Choice, label: KIND_NAME[k] })),
  ];
  return <Segmented label="Show" size="sm" options={options} value={choice} onChange={choose} />;
}

/** The round icon at the start of a row, the same size for every kind. */
export function KindIcon({ kind }: { kind: TodoKind }) {
  const Icon = KIND_ICON[kind];
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-compass-50 text-compass-700" aria-hidden>
      <Icon className="h-4.5 w-4.5" />
    </span>
  );
}
