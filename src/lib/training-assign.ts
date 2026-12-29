// What goes with an assignment (1.29.10): an own due date and a note. One
// parser for the deck's and the program's assign routes. Without a date each
// deck keeps its own number of days, as before.

import { endOfDayIn, daysLeft, parseYmd } from "./ack-due";
import { cleanNote, TRAINING_NOTE_MAX } from "./training-shared";

export interface AssignExtras {
  /** The chosen day's end in the workspace's zone; undefined to use the deck's own days. */
  dueAt: string | undefined;
  note: string;
}

/** The furthest day an assignment may be due. */
const MAX_DAYS_AHEAD = 365 * 2;

export function parseAssignExtras(
  body: { due_date?: unknown; note?: unknown },
  timeZone: string,
  now: Date = new Date()
): { ok: true; extras: AssignExtras } | { ok: false; error: string } {
  const note = cleanNote(body.note);
  if (note === null) return { ok: false, error: `Keep the note under ${TRAINING_NOTE_MAX} characters.` };
  if (body.due_date === undefined || body.due_date === null || body.due_date === "") {
    return { ok: true, extras: { dueAt: undefined, note } };
  }
  const due = typeof body.due_date === "string" && parseYmd(body.due_date) ? endOfDayIn(body.due_date, timeZone) : null;
  if (!due) return { ok: false, error: "Pick the due date from the calendar." };
  const left = daysLeft(due, now, timeZone);
  if (left < 0) return { ok: false, error: "That due date has passed. Pick today or later." };
  if (left > MAX_DAYS_AHEAD) return { ok: false, error: "Pick a due date within two years." };
  return { ok: true, extras: { dueAt: due.toISOString(), note } };
}

/** A deck's due date for a new assignment: the chosen one, else its own days from now, else none. */
export function assignmentDue(extras: AssignExtras, dueDays: number | null, now: Date = new Date()): string | null {
  if (extras.dueAt !== undefined) return extras.dueAt;
  return dueDays ? new Date(now.getTime() + dueDays * 86_400_000).toISOString() : null;
}
