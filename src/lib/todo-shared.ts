// My to-dos (1.29.10): the shapes and the order of the one list of policies,
// training and approvals. Pure, for the page, the pieces that offer the next
// one, and the tests.

export type TodoKind = "policy" | "training" | "approval";

export interface TodoItem {
  /** "policy:42", "training:7", "approval:3". */
  key: string;
  kind: TodoKind;
  title: string;
  /** What the second line says after the kind: "5 min", "slide 4 of 9", "for Ana Ruiz". */
  detail: string;
  href: string;
  action: "Read" | "Start" | "Continue" | "Decide";
  due_at: string | null;
  /** Whole days until it is due in the workspace's zone (0 today, negative when past); null without a date. */
  days_left: number | null;
  overdue: boolean;
  /** Why it is asked again ("Changed since you confirmed"); '' when it isn't. */
  again: string;
  /** What the person who assigned it wrote, and their name. */
  note: string;
  note_by: string;
  /** Policies: the set it belongs to, with the person's standing in it ("New starter onboarding · 3 of 8 done"). */
  set: { name: string; label: string; position: number } | null;
}

export interface DoneItem {
  key: string;
  kind: TodoKind;
  title: string;
  detail: string;
  href: string;
  done_at: string;
  /** "Confirmed", "Completed", "Waived", "Approved", "Declined". */
  outcome: string;
  certificate: string | null;
}

export const KIND_LABEL: Record<TodoKind, string> = { policy: "Policy", training: "Training", approval: "Approval" };

/** The page's kind filter, as the address says it. */
export const TODO_KINDS = ["policies", "training", "approvals"] as const;
export type TodoKindParam = (typeof TODO_KINDS)[number];
export const KIND_OF: Record<TodoKindParam, TodoKind> = { policies: "policy", training: "training", approvals: "approval" };

/** Late first, then due within three days, then the requests people are waiting on, then by date, then what has no date. */
function rank(i: TodoItem): number {
  if (i.overdue) return 0;
  if (i.days_left !== null && i.days_left <= 3) return 1;
  if (i.kind === "approval") return 2;
  return i.due_at ? 3 : 4;
}

export function byUrgency(a: TodoItem, b: TodoItem): number {
  return rank(a) - rank(b) || (a.due_at ? Date.parse(a.due_at) : Infinity) - (b.due_at ? Date.parse(b.due_at) : Infinity) || 0;
}

/** The due chip: "3 days late", "Today", "Tomorrow", "In 6 days"; null without a date. */
export function dueChipFor(i: Pick<TodoItem, "due_at" | "days_left" | "overdue">): { tone: "error" | "warn" | "neutral"; label: string } | null {
  if (!i.due_at || i.days_left === null) return null;
  const n = i.days_left;
  if (n < 0) {
    const late = `${-n} ${n === -1 ? "day" : "days"} late`;
    return { tone: i.overdue ? "error" : "warn", label: late };
  }
  if (i.overdue) return { tone: "error", label: "Late" };
  if (n === 0) return { tone: "error", label: "Today" };
  if (n === 1) return { tone: "warn", label: "Tomorrow" };
  return { tone: n <= 3 ? "warn" : "neutral", label: `${n} days` };
}

export interface NextUp {
  /** How many are left, whatever kind. */
  left: number;
  next: { kind: TodoKind; title: string; href: string } | null;
}

/** What to offer after finishing one: the next of the same kind, else whatever is first. */
export function nextUp(open: TodoItem[], after: { kind: TodoKind; key: string }): NextUp {
  const rest = open.filter((i) => i.key !== after.key);
  const next = rest.find((i) => i.kind === after.kind) ?? rest[0];
  return { left: rest.length, next: next ? { kind: next.kind, title: next.title, href: next.href } : null };
}
