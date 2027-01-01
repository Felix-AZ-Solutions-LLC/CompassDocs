// Helpdesk 1.43.0: "My steps" (/desk/steps), the shapes the desk reads. A
// step of a request and an item of a checklist look alike there. Pure: safe
// in client components. The read is lib/helpdesk/checklist-items myWork.

export interface HdMyEntry {
  kind: "step" | "item";
  /** hd_workflow_steps.id, or hd_ticket_checklist_items.id. */
  id: number;
  title: string;
  /** "1003-4", "1014". */
  ref: string;
  number: number;
  subject: string;
  /** An item's checklist and section: "New starter, Laptop". */
  list: string;
  team_id: number | null;
  team_name: string | null;
  due_at: string | null;
  /** An item's due day, YYYY-MM-DD in its calendar. */
  due_date?: string | null;
  late: boolean;
  required: boolean;
  note: string;
  /** A step's own checklist. */
  progress: { done: number; of: number } | null;
  /** Where it opens; null when only the item is theirs. */
  href: string | null;
  request_number: number | null;
}

export interface HdMyWork {
  /** Given to the viewer. */
  mine: HdMyEntry[];
  /** Nobody's yet, in the viewer's teams. */
  team: HdMyEntry[];
  /** There is more than the page holds. */
  more: boolean;
}
