"use client";

// The queue's groups (1.27.0, lib/helpdesk/queue-groups): Needs a reply,
// Calendar events and Everything else, each under a heading with its count
// that folds it. The headings show only while one of the first two holds a
// ticket: a list of new tickets alone stays the plain list it was. What is
// folded is remembered in this browser. 1.28.0: what a card says about its
// time and its event (cardTime, EventLine).

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarDays, ChevronDown, List, Reply } from "lucide-react";
import type { HdQueueGroups, HdTicketListRow } from "@/lib/helpdesk/types";
import { isNightlyNote } from "@/lib/helpdesk/calendars-shared";
import { eventDay } from "@/lib/helpdesk/desk-calendar-park-shared";
import { dayOf, readyByLabel, timeLabel } from "@/lib/helpdesk/desk-calendar-shared";
import { LiveCount } from "../LiveCount";
import { dueInk, dueWords } from "../ui";

export type QueueGroup = keyof HdQueueGroups;
export const QUEUE_GROUPS: readonly QueueGroup[] = ["reply", "event", "rest"];
export const groupOf = (r: Pick<HdTicketListRow, "group">): QueueGroup => r.group ?? "rest";

const HEAD = {
  reply: { label: "Needs a reply", icon: Reply, ink: "text-compass-700", count: "bg-compass-600 text-white" },
  event: { label: "Calendar events", icon: CalendarDays, ink: "text-violet-700 dark:text-violet-300", count: "bg-violet-600 text-white" },
  rest: { label: "Everything else", icon: List, ink: "text-slate-600", count: "bg-slate-200 text-slate-700" },
} as const;

const KEY = "compass:queue-folded";

/** The groups folded in this browser, and the rows left on screen. */
export function useQueueGroups(rows: HdTicketListRow[] | null, groups: HdQueueGroups | null) {
  const [folded, setFolded] = useState<ReadonlySet<QueueGroup>>(() => new Set());
  useEffect(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      if (Array.isArray(v)) setFolded(new Set(QUEUE_GROUPS.filter((g) => v.includes(g))));
    } catch {
      /* no storage: every group starts open */
    }
  }, []);
  const toggle = useCallback((g: QueueGroup) => {
    setFolded((prev) => {
      const next = new Set(prev);
      if (!next.delete(g)) next.add(g);
      try {
        localStorage.setItem(KEY, JSON.stringify([...next]));
      } catch {
        /* kept for this page */
      }
      return next;
    });
  }, []);
  const shown = groups && groups.reply + groups.event > 0 ? groups : null;
  // Folded rows are not on screen: j / k, the checkboxes and "select all" leave them out.
  const visible = useMemo(() => (rows && shown && folded.size ? rows.filter((r) => !folded.has(groupOf(r))) : rows), [rows, shown, folded]);
  return { groups: shown, folded, toggle, visible };
}

export function GroupHead({ group, count, folded, onToggle }: { group: QueueGroup; count: number; folded: boolean; onToggle: () => void }) {
  const h = HEAD[group];
  const Icon = h.icon;
  return (
    <li className="px-3" data-group={group}>
      <h3>
        <button
          type="button"
          aria-expanded={!folded}
          onClick={onToggle}
          className={`flex h-11 w-full items-center gap-2 rounded-lg px-1 text-left text-sm font-semibold outline-offset-[-2px] transition hover:opacity-80 ${h.ink}`}
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 truncate">{h.label}</span>
          <span className={`min-w-5 rounded-full px-1.5 text-center text-2xs leading-5 tabular-nums ${h.count}`}>
            <LiveCount value={count} />
            <span className="sr-only"> tickets</span>
          </span>
          <ChevronDown className={`ml-auto h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none ${folded ? "-rotate-90" : ""}`} aria-hidden />
        </button>
      </h3>
    </li>
  );
}

/** The reply's first two lines, on its card. Someone answering it already: a quieter box, the bar under it speaks. */
export function ReplyPreview({ text, quiet }: { text: string; quiet?: boolean }) {
  if (!text) return null;
  return (
    <span className={`mt-2 block rounded-lg px-3 py-2 text-xs text-slate-700 ${quiet ? "bg-slate-100" : "bg-compass-50"}`} data-testid="reply-preview">
      <span className="sr-only">Reply: </span>
      <span className="line-clamp-2 break-words">{text}</span>
    </span>
  );
}

type RowEvent = NonNullable<HdTicketListRow["event"]>;

/** Whether the event has started (a timed one) or its first day is over. */
export function eventPast(e: RowEvent, tz: string, now = Date.now()): boolean {
  return e.all_day && e.start_date ? e.start_date < dayOf(now, tz) : Date.parse(e.starts_at) < now;
}

/**
 * The card's one time, top right (1.28.0): how long they have waited, the due
 * once it is close or missed, the event's day, else the due. `event`: the day
 * is shown here, so the event's own line leaves it out.
 */
export function cardTime(t: HdTicketListRow, tz: string, now = Date.now()): { label: string; ink: string; event?: true } | null {
  if (t.reply) {
    const min = Math.max(0, Math.floor((now - Date.parse(t.reply.since)) / 60_000));
    const h = Math.floor(min / 60);
    const label = min < 1 ? "Just replied" : min < 60 ? `Waiting ${min}m` : h < 48 ? `Waiting ${h}h` : `Waiting ${Math.floor(h / 24)} days`;
    return { label, ink: min >= 60 ? "font-semibold ink-warn" : "font-semibold text-slate-700" };
  }
  if (t.parked_until && t.status === "on_hold") return null; // its own line says when it wakes
  const due = dueWords(t);
  const pressing = t.due_state === "breached" || t.due_state === "warn";
  if (due && pressing) return { label: due, ink: dueInk(t.due_state) };
  if (t.group === "event" && t.event && !t.event.canceled && !eventPast(t.event, tz, now)) {
    return { label: eventDay(t.event, tz, now), ink: "font-semibold text-violet-700 dark:text-violet-300", event: true };
  }
  if (!due || cardNote(t)) return null; // the note says why the clock is stopped
  return { label: due, ink: dueInk(t.due_state) };
}

/** Why the clock is stopped, when it isn't just the evening ("Paused for Christmas Day, resumes Mon 09:00"). */
export function cardNote(t: Pick<HdTicketListRow, "clock_note">): string | null {
  return t.clock_note && !isNightlyNote(t.clock_note) ? t.clock_note : null;
}

/** "Fri 8 Jan, 10:00 · Room 4" and "Ready by 08:30"; without the day when the card's time is the day. */
export function EventLine({ event: e, tz, hour12, dayShown }: { event: RowEvent; tz: string; hour12?: boolean; dayShown?: boolean }): ReactNode {
  const past = eventPast(e, tz);
  const time = e.all_day ? "" : timeLabel(e.starts_at, tz, hour12);
  const day = dayShown ? "" : eventDay(e, tz);
  const when = [day, time].filter(Boolean).join(", ");
  const text = e.canceled ? `Canceled · was ${when}` : [past ? `Was ${when}` : when, e.place].filter(Boolean).join(" · ");
  if (!text) return null;
  return (
    <span className={`mt-1 flex min-w-0 items-center gap-1.5 text-xs font-medium ${e.canceled ? "ink-warn" : "text-violet-700 dark:text-violet-300"}`} data-testid="event-line">
      <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{text}</span>
      {!e.canceled && !e.all_day && !past && <span className="ml-auto shrink-0 font-normal text-slate-500">Ready by {readyByLabel(e, tz, hour12)}</span>}
    </span>
  );
}
