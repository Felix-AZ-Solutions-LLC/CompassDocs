"use client";

// The queue's groups (1.27.0, lib/helpdesk/queue-groups): Needs a reply,
// Calendar events and Everything else, each under a heading with its count
// that folds it. The headings show only while one of the first two holds a
// ticket: a list of new tickets alone stays the plain list it was. What is
// folded is remembered in this browser.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarDays, ChevronDown, List, Reply } from "lucide-react";
import type { HdQueueGroups, HdTicketListRow } from "@/lib/helpdesk/types";
import { eventDay } from "@/lib/helpdesk/desk-calendar-park-shared";
import { readyByLabel, timeLabel } from "@/lib/helpdesk/desk-calendar-shared";
import { LiveCount } from "../LiveCount";

export type QueueGroup = keyof HdQueueGroups;
export const QUEUE_GROUPS: readonly QueueGroup[] = ["reply", "event", "rest"];
export const groupOf = (r: Pick<HdTicketListRow, "group">): QueueGroup => r.group ?? "rest";

const HEAD = {
  reply: { label: "Needs a reply", icon: Reply, bar: "bg-compass-50 text-compass-700 hover:bg-compass-100", count: "bg-compass-600 text-white" },
  event: {
    label: "Calendar events",
    icon: CalendarDays,
    bar: "bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-violet-500/10 dark:text-violet-300 dark:hover:bg-violet-500/20",
    count: "bg-violet-600 text-white",
  },
  rest: { label: "Everything else", icon: List, bar: "bg-slate-50 text-slate-600 hover:bg-slate-100", count: "bg-slate-200 text-slate-700" },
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
    <li className="border-b border-slate-200" data-group={group}>
      <h3>
        <button
          type="button"
          aria-expanded={!folded}
          onClick={onToggle}
          className={`flex h-9 w-full items-center gap-2 px-4 text-left text-xs font-semibold outline-offset-[-2px] transition pointer-coarse:h-11 ${h.bar}`}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{h.label}</span>
          <span className={`min-w-5 rounded-full px-1.5 text-center text-2xs leading-5 tabular-nums ${h.count}`}>
            <LiveCount value={count} />
            <span className="sr-only"> tickets</span>
          </span>
          <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform motion-reduce:transition-none ${folded ? "-rotate-90" : ""}`} aria-hidden />
        </button>
      </h3>
    </li>
  );
}

/** The reply's first two lines, on its row. */
export function ReplyPreview({ text }: { text: string }) {
  if (!text) return null;
  return (
    <span className="mb-1 mt-1.5 flex gap-2 rounded-lg bg-compass-50 px-2.5 py-1.5 text-xs text-slate-700" data-testid="reply-preview">
      <Reply className="mt-0.5 h-3.5 w-3.5 shrink-0 text-compass-600" aria-hidden />
      <span className="sr-only">Reply: </span>
      <span className="line-clamp-2 min-w-0 break-words">{text}</span>
    </span>
  );
}

/** "Sun 15 Mar, 10:00 · Room 4", or that it was canceled. */
export function EventLine({ event: e, tz }: { event: NonNullable<HdTicketListRow["event"]>; tz: string }): ReactNode {
  const when = e.all_day ? eventDay(e, tz) : `${eventDay(e, tz)}, ${timeLabel(e.starts_at, tz)}`;
  return (
    <span
      className={`mt-0.5 flex min-w-0 items-center gap-1.5 text-xs font-medium ${e.canceled ? "ink-warn" : "text-violet-700 dark:text-violet-300"}`}
      data-testid="event-line"
    >
      <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{e.canceled ? `Canceled · was ${when}` : `${when}${e.place ? ` · ${e.place}` : ""}`}</span>
    </span>
  );
}

/** "Waiting 52m" on a reply; "Ready by 08:30" on an event. */
export function groupClock(r: HdTicketListRow, tz: string, now = Date.now()): { label: string; ink: string } | null {
  if (r.reply) {
    const min = Math.max(0, Math.floor((now - Date.parse(r.reply.since)) / 60_000));
    const h = Math.floor(min / 60);
    const label = min < 1 ? "Just replied" : min < 60 ? `Waiting ${min}m` : h < 48 ? `Waiting ${h}h` : `Waiting ${Math.floor(h / 24)} days`;
    return { label, ink: min >= 60 ? "font-medium ink-warn" : "font-medium text-compass-700" };
  }
  if (r.group === "event" && r.event && !r.event.canceled && !r.event.all_day) return { label: `Ready by ${readyByLabel(r.event, tz)}`, ink: "text-slate-500" };
  return null;
}
