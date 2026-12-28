"use client";

// The queue's ticket list: one link per ticket (priority dot, number,
// status chip; subject; requester and the due), the open ticket marked
// with the accent band and aria-current. Rows are real links, so a middle
// click opens a ticket in a new tab and j / k move real focus.
//
// 1.20.19: a live reload animates (./motion): new rows grow in and wear a
// fading highlight, rows that left collapse out (kept here as inert,
// aria-hidden ghosts for the length of it), moved rows glide to their place.
//
// 1.27.0: the rows come in groups (./groups), each under a heading that folds
// it; a row that needs a reply shows the reply's first two lines and how long
// it has waited, a calendar one its event.

import { Fragment, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { Inbox } from "lucide-react";
import { chipClass } from "@/components/Chip";
import { LoadingRow } from "@/components/Spinner";
import { SectionEmpty } from "@/components/form";
import type { HdQueueGroups, HdTicketListRow } from "@/lib/helpdesk/types";
import { VipChip } from "@/components/helpdesk/contacts/VipChip";
import { AutomatedChip } from "../intake/AutomatedChip";
import { OutsideCustomerChip } from "../OutsideCustomerChip";
import { ContactHoverCard } from "@/components/helpdesk/contacts/ContactHoverCard";
import { PRIORITY_DOT, compactDue, priorityLabel, slaInk, statusChip, ticketHref } from "../ui";
import { useAppSettings } from "@/components/SettingsProvider";
import { eventDay, wakeDay } from "@/lib/helpdesk/desk-calendar-park-shared";
import type { RowSelection } from "../merge/selection";
import { IncidentChip } from "../incidents/IncidentChip";
import { useDeskMailboxes } from "../mailboxes";
import { EventLine, GroupHead, QUEUE_GROUPS, ReplyPreview, groupClock, groupOf, type QueueGroup } from "./groups";
import { leftRows, prefersReducedMotion, withGhosts, type QueueMotion } from "./motion";
// 1.20.20: who is replying on each row (lib/helpdesk/reply-lock).
import { useQueueReplyLocks } from "../reply-lock/reply-lock";
import { ReplyLockBadge } from "../reply-lock/ReplyLock";

export function TicketList({
  rows,
  error,
  selected,
  qs,
  onRetry,
  title,
  emptyHint = "New tickets appear here as they arrive.",
  selection,
  motion,
  listKey = "",
  groups,
  folded,
  onFold,
}: {
  rows: HdTicketListRow[] | null;
  error: string;
  selected: number | null;
  qs: string;
  onRetry: () => void;
  title: string;
  /** 1.20.27: the empty list's second sentence, for the view ("Tickets assigned to you appear here."). */
  emptyHint?: string;
  /** Row checkboxes for the bulk bar (1.19.1, merge/selection); omitted without tickets.bulk or tickets.merge. */
  selection?: RowSelection;
  /** 1.20.19: the live update's motion (QueueLayout's), and the list it belongs to. */
  motion?: QueueMotion;
  listKey?: string;
  /** 1.27.0: each group's count, or null for a plain list; `rows` leaves the folded groups' out. */
  groups?: HdQueueGroups | null;
  folded?: ReadonlySet<QueueGroup>;
  onFold?: (g: QueueGroup) => void;
}) {
  // 1.20.2: the address a ticket came in on, beside its requester, while more than one is listed.
  const showAddress = useDeskMailboxes().length > 1;
  const ul = useRef<HTMLUListElement>(null);
  // Rows that just left, drawn until they have collapsed (only for an animated live reload).
  const [ghosts, setGhosts] = useState<{ row: HdTicketListRow; after: number | null }[]>([]);
  const [prevRows, setPrevRows] = useState(rows);
  if (rows !== prevRows) {
    setPrevRows(rows);
    const animated = !!motion && !!prevRows && !!rows && motion.pendingFor(listKey) && !prefersReducedMotion();
    const left = animated ? leftRows(prevRows!, rows!) : [];
    if (left.length || ghosts.length) setGhosts(left);
  }
  useLayoutEffect(() => {
    if (motion && ul.current) motion.play(ul.current, listKey, () => setGhosts([]));
    // Only a new list plays (the ghosts' own clean-up must not).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);
  const locks = useQueueReplyLocks((rows ?? []).map((r) => r.number));
  const { timezone: tz } = useAppSettings();
  if (error && !rows) {
    return (
      <div className="px-4 py-6 text-sm">
        <p className="text-red-600">{error}</p>
        <button type="button" onClick={onRetry} className="link mt-2 text-sm">
          Try again
        </button>
      </div>
    );
  }
  if (!rows) return <LoadingRow className="py-10" />;
  if (rows.length === 0 && !groups) {
    return (
      <div className="px-4 py-10 text-center">
        <Inbox className="mx-auto h-8 w-8 text-slate-400" aria-hidden />
        <SectionEmpty className="mt-3">Nothing in {title} right now. {emptyHint}</SectionEmpty>
      </div>
    );
  }
  const drawn = withGhosts(rows, ghosts);
  // A row on its way out stays under the heading of the row above it.
  let under: QueueGroup = groups ? QUEUE_GROUPS.find((g) => groups[g] > 0 && !folded?.has(g)) ?? "rest" : "rest";
  const section = drawn.map((t) => (t.leaving ? under : (under = groupOf(t))));
  return (
    <ul ref={ul} aria-label={`${title} tickets`}>
      {(groups ? QUEUE_GROUPS : (["rest"] as const)).map((g) => (
        <Fragment key={g}>
        {groups && groups[g] > 0 && <GroupHead group={g} count={groups[g]} folded={!!folded?.has(g)} onToggle={() => onFold?.(g)} />}
        {drawn.filter((_, i) => !groups || section[i] === g).map((t) => {
        const on = t.number === selected;
        const leaving = !!t.leaving;
        const chip = statusChip(t, true, { parked: true });
        // Agent L's calendars: "Paused for Christmas Day, resumes Mon 09:00".
        // 1.20.34: a parked ticket shows when it wakes and when its event is, in place of the (paused) due.
        const parked = t.parked_until && t.status === "on_hold" ? `Wakes ${wakeDay(t.parked_until, tz)}${t.parked_event ? ` · event ${eventDay(t.parked_event, tz)}` : ""}` : null;
        const clock = parked ?? t.clock_note ?? null;
        // In a group, how long they have waited or when setup must be ready; the due only once it is close or missed.
        const lead = parked ? null : groupClock(t, tz);
        const due = !lead || t.sla_state === "breached" || t.sla_state === "warn" ? compactDue(t.due_label) : "";
        // Agent O's contact cards: the requester is on the VIP list.
        const vip = t;
        return (
          <li
            key={t.id}
            className="relative border-b border-slate-100"
            data-number={t.number}
            data-leaving={leaving ? "" : undefined}
            aria-hidden={leaving || undefined}
            inert={leaving || undefined}
          >
            {selection && <RowCheck t={t} selection={selection} />}
            <Link
              data-row
              href={ticketHref(t.number, qs)}
              aria-current={on ? "page" : undefined}
              className={`relative block px-4 py-3 transition outline-offset-[-2px] ${selection ? "pl-11" : ""} ${
                on
                  ? "bg-compass-50 before:absolute before:inset-y-0 before:left-0 before:w-0.75 before:bg-compass-600"
                  : selection?.has(t.number)
                    ? "bg-compass-50/60 hover:bg-compass-50"
                    : "hover:bg-slate-50"
              }`}
            >
              <span className="flex items-center gap-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT[t.priority]}`} aria-hidden />
                <span className="sr-only">{priorityLabel(t.priority)}, </span>
                <span className="text-xs text-slate-500">#{t.number}</span>
                {t.parent_ticket_id && <span className="text-xs text-slate-500">· Task</span>}
                <IncidentChip chip={t.incident} />
                {locks.get(t.number) && <ReplyLockBadge lock={locks.get(t.number)!} className="ml-auto" />}
                <span className={chipClass(chip.tone, "sm", locks.get(t.number) ? "" : "ml-auto")}>{chip.label}</span>
              </span>
              <span className="mt-1 block truncate text-sm font-semibold text-slate-900">{t.subject}</span>
              {t.event && <EventLine event={t.event} tz={tz} />}
              {t.reply && <ReplyPreview text={t.reply.preview} />}
              <span className="mt-0.5 flex items-center justify-between gap-3 text-xs">
                <span className="flex min-w-0 items-center gap-1.5 truncate text-slate-500">
                  {vip.requester_vip && <VipChip inLink reason={vip.requester_vip_reason} />}
                  <AutomatedChip inLink ticket={t} />
                  <OutsideCustomerChip inLink ticket={t} />
                  <ContactHoverCard ticket={t.number} userId={t.requester_id} name={t.requester_name} inLink className="truncate">
                    {t.requester_name}
                  </ContactHoverCard>
                  {t.team_name && <span className="hidden sm:inline lg:hidden"> · {t.team_name}</span>}
                  {showAddress && t.mailbox_address && (
                    <span className="min-w-0 truncate" data-testid="ticket-address">
                      <span aria-hidden>· </span>
                      <span className="sr-only">, to </span>
                      {t.mailbox_address}
                    </span>
                  )}
                </span>
                {lead ? (
                  <span className="shrink-0">
                    <span className={lead.ink}>{lead.label}</span>
                    {due && <span className={slaInk(t.sla_state)}> · {due}</span>}
                  </span>
                ) : clock ? (
                  <span className="min-w-0 max-w-[55%] truncate text-slate-500" data-tt={clock} data-testid={parked ? "parked-row-when" : undefined}>
                    {clock}
                  </span>
                ) : (
                  due && (
                    <span className={`shrink-0 ${slaInk(t.sla_state)}`}>
                      <span className="sr-only">{t.due_label}</span>
                      <span aria-hidden>{due}</span>
                    </span>
                  )
                )}
              </span>
            </Link>
          </li>
        );
        })}
        </Fragment>
      ))}
    </ul>
  );
}

/** A row's checkbox, beside (not inside) its link: a click selects, shift-click selects the range. */
function RowCheck({ t, selection }: { t: HdTicketListRow; selection: RowSelection }) {
  return (
    <input
      type="checkbox"
      checked={selection.has(t.number)}
      onChange={() => {}}
      onClick={(e) => selection.toggle(t.number, e.shiftKey)}
      aria-label={`Select #${t.number} ${t.subject}`}
      className="absolute left-4 top-[2.15rem] z-10 h-4 w-4 cursor-pointer accent-compass-600 print:hidden"
    />
  );
}
