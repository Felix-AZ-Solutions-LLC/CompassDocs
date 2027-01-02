"use client";

// The queue's ticket list. 1.28.0: each ticket is a card, and one link: its
// number, what is unusual about it and its one time; the subject; who asked
// and who has it (a face on a card is always an agent); then its event, the
// newest reply and, while someone answers it, who. Color means act: a missed
// or close due, a long wait. The open ticket has the accent edge and
// aria-current. Real links, so a middle click opens a ticket in a new tab and
// j / k move real focus.
//
// 1.20.19: a live reload animates (./motion): new rows grow in and wear a
// fading highlight, rows that left collapse out (kept here as inert,
// aria-hidden ghosts for the length of it), moved rows glide to their place.
//
// 1.27.0: the rows come in groups (./groups), each under a heading that folds
// it; a row that needs a reply shows the reply's first two lines and how long
// it has waited, a calendar one its event.
//
// 1.41.0: a request in a workflow is one card with how far it is, and its open
// steps under it (./CardSteps): the card is then a box that holds the link and
// the steps, each step its own link. Someone who has a step and not the request
// gets the same card, opening the request read-only.

import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, Inbox, ListChecks } from "lucide-react";
import { chipClass } from "@/components/Chip";
import { LoadingRow } from "@/components/Spinner";
import { SectionEmpty } from "@/components/form";
import { UserAvatar } from "@/components/UserAvatar";
import type { HdChecklistProgress } from "@/lib/helpdesk/checklists-shared";
import { HD_PRIORITY_LABEL, HD_STATUS_LABEL, type HdQueueGroups, type HdTicketListRow } from "@/lib/helpdesk/types";
import { VipChip } from "@/components/helpdesk/contacts/VipChip";
import { stepPlaceLabel } from "@/lib/helpdesk/workflow-steps-shared";
import { DeskLink } from "../DeskLink";
import { AutomatedChip } from "../intake/AutomatedChip";
import { OutsideCustomerChip } from "../OutsideCustomerChip";
import { ContactHoverCard } from "@/components/helpdesk/contacts/ContactHoverCard";
import { priorityLabel, statusChip, ticketHref } from "../ui";
import { useAppSettings } from "@/components/SettingsProvider";
import { eventDay, wakeDay } from "@/lib/helpdesk/desk-calendar-park-shared";
import type { RowSelection } from "../merge/selection";
import { IncidentChip } from "../incidents/IncidentChip";
import { useDeskMailboxes } from "../mailboxes";
import { EventLine, GroupHead, QUEUE_GROUPS, ReplyPreview, cardNote, cardTime, groupOf, type QueueGroup } from "./groups";
import { useAgentFaces } from "./faces";
import { CardSteps, StepsProgress, stepsTabHref } from "./CardSteps";
import { rowKey } from "./queue-steps";
import { requestViewHref } from "../workflow-multi/RequestPanels";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";
import { leftRows, prefersReducedMotion, withGhosts, type QueueMotion } from "./motion";
// 1.20.20: who is replying on each row (lib/helpdesk/reply-lock).
import { useQueueReplyLocks } from "../reply-lock/reply-lock";
import { ReplyLockCardBar } from "../reply-lock/ReplyLock";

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
  showAssignee = true,
  stepsOpen = () => false,
  onSteps = () => {},
  onChanged = () => {},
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
  /** 1.28.0: who has each ticket. Off where the view already says it (My open, Unassigned). */
  showAssignee?: boolean;
  /** 1.41.0 (./queue-steps): whether a card's steps are unfolded, a click on their line, and after one was finished. */
  stepsOpen?: (t: HdTicketListRow) => boolean;
  onSteps?: (t: HdTicketListRow) => void;
  onChanged?: () => void;
}) {
  // The desk's usual help address; null until known, or while there is only one (then no card names it).
  const boxes = useDeskMailboxes();
  const usual = boxes.length > 1 ? (boxes.find((b) => b.is_default)?.id ?? 0) : null;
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
  const face = useAgentFaces((rows ?? []).flatMap((r) => [...(showAssignee ? [r.assignee_id] : []), ...(r.steps?.items.map((s) => s.assignee_id) ?? [])]));
  const { timezone: tz, time_format } = useAppSettings();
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
    <ul ref={ul} aria-label={`${title} tickets`} className={groups ? "pt-1" : "pt-3"}>
      {(groups ? QUEUE_GROUPS : (["rest"] as const)).map((g) => (
        <Fragment key={g}>
        {groups && groups[g] > 0 && <GroupHead group={g} count={groups[g]} folded={!!folded?.has(g)} onToggle={() => onFold?.(g)} />}
        {drawn.filter((_, i) => !groups || section[i] === g).map((t) => {
        const on = !t.line_step && (t.number === selected || (!!t.steps && t.steps.items.some((s) => s.ticket_number !== null && s.ticket_number === selected)));
        const canPick = !!selection && !t.steps_only && !t.line_step;
        const leaving = !!t.leaving;
        const picked = !!selection?.has(t.number);
        const chip = statusChip(t, true, { parked: true });
        const lock = locks.get(t.number);
        const time = cardTime(t, tz);
        // One line under the person for what no single time can say: "Wakes Tue 3 Mar · event Sun 15 Mar", or why the clock is stopped.
        const parked = t.parked_until && t.status === "on_hold" ? `${t.park_reason === "until" ? "Back" : "Wakes"} ${wakeDay(t.parked_until, tz)}${t.parked_event && t.park_reason !== "until" ? ` · event ${eventDay(t.parked_event, tz)}` : ""}` : null;
        const note = parked ?? cardNote(t);
        const look = `rounded-xl border shadow-xs transition ${
          on ? "border-compass-600 bg-surface ring-1 ring-compass-600" : picked ? "border-compass-600 bg-compass-50" : "border-slate-200 bg-surface hover:border-slate-300 hover:shadow-sm"
        }`;
        const holdsSteps = !!t.steps?.items.length;
        const card = (
            <DeskLink
              data-row
              data-ticket-name={t.subject}
              href={
                t.steps_only
                  ? requestViewHref(t.number, t.line_step ? undefined : t.steps?.items.find((s) => s.ticket_number !== null)?.ticket_number ?? undefined)
                  : t.line_step
                    ? stepsTabHref(t.number, qs)
                    : ticketHref(t.number, qs)
              }
              aria-current={on && t.number === selected ? "page" : undefined}
              className={`block ${holdsSteps ? "rounded-t-xl outline-offset-[-2px]" : look}`}
            >
              <span className="block px-3.5 py-3">
                <span className={`flex min-h-5 items-center gap-2 text-xs text-slate-500 ${canPick ? "pl-6.5" : ""}`}>
                  <span className="shrink-0">{ticketRef(t)}</span>
                  {t.priority === "urgent" || t.priority === "high" ? (
                    <span className={`shrink-0 font-semibold ${t.priority === "urgent" ? "text-red-600" : "ink-warn"}`}>
                      {HD_PRIORITY_LABEL[t.priority]}
                      <span className="sr-only"> priority</span>
                    </span>
                  ) : (
                    <span className="sr-only">, {priorityLabel(t.priority)}</span>
                  )}
                  {chip.label === HD_STATUS_LABEL.open ? <span className="sr-only">, Open</span> : <span className={chipClass(chip.tone, "sm")}>{chip.label}</span>}
                  {/* They wait for an answer and a deadline is missed too: the card's one time is the wait. */}
                  {t.reply && t.due_state === "breached" && (
                    <span className={chipClass("error", "sm")}>
                      Overdue<span className="sr-only">, {t.due_label}</span>
                    </span>
                  )}
                  {time && (
                    <span className={`ml-auto inline-flex min-w-0 items-center gap-1 ${time.ink}`} data-testid="card-time">
                      {time.event && <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                      <span className="truncate">{time.label}</span>
                    </span>
                  )}
                </span>
                <span className="mt-1 line-clamp-2 break-words text-base font-semibold leading-snug text-slate-900">{t.subject}</span>
                {t.steps && <StepsProgress done={t.steps.done} of={t.steps.of} />}
                <span className="mt-1 flex min-h-5 items-start gap-2 text-xs leading-5 text-slate-600">
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1">
                    <ContactHoverCard ticket={t.number} userId={t.requester_id} name={t.requester_name} inLink className="max-w-full truncate">
                      {t.requester_name}
                    </ContactHoverCard>
                    {t.requester_vip && <VipChip inLink reason={t.requester_vip_reason} />}
                    <AutomatedChip inLink ticket={t} />
                    <OutsideCustomerChip inLink ticket={t} />
                    <IncidentChip chip={t.incident} />
                    {t.step ? (
                      <span className={chipClass("neutral", "sm", "max-w-full")} data-testid="step-place">
                        <span className="min-w-0 truncate">{t.step_ref ? `Step ${t.step.n} of ${t.step.of}` : stepPlaceLabel(t.step)}</span>
                      </span>
                    ) : (
                      t.parent_ticket_id && <span className={chipClass("neutral", "sm")}>Step</span>
                    )}
                    {t.checklist && <ChecklistChip p={t.checklist} />}
                    {t.team_name && <span className="hidden text-slate-500 sm:inline lg:hidden">{t.team_name}</span>}
                    {/* 1.20.2: the address it came in on; since 1.28.0 only when that isn't the desk's usual one. */}
                    {t.mailbox_address && usual !== null && t.mailbox_id !== usual && (
                      <span className={chipClass("neutral", "sm", "max-w-full")} data-testid="ticket-address">
                        <span className="sr-only">, to </span>
                        <span className="min-w-0 truncate" aria-hidden={!!t.mailbox_name}>{t.mailbox_name || t.mailbox_address}</span>
                        {t.mailbox_name && <span className="sr-only">{t.mailbox_address}</span>}
                      </span>
                    )}
                  </span>
                  {showAssignee && !lock && !t.steps_only && (
                    t.assignee_id === null ? (
                      <span className="shrink-0 text-slate-500">Unassigned</span>
                    ) : (
                      <span className="relative shrink-0" data-tt={`Assigned to ${t.assignee_name ?? "an agent"}`} data-testid="card-assignee">
                        <UserAvatar name={t.assignee_name ?? "?"} avatar={face(t.assignee_id)} size="2xs" />
                        <span className="sr-only">, assigned to {t.assignee_name ?? "an agent"}</span>
                      </span>
                    )
                  )}
                </span>
                {t.event && <EventLine event={t.event} tz={tz} hour12={time_format === "12h"} dayShown={!!time?.event} />}
                {note && (
                  <span className="mt-1 block text-xs text-slate-500" data-testid={parked ? "parked-row-when" : undefined}>
                    {note}
                  </span>
                )}
                {t.reply && <ReplyPreview text={t.reply.preview} quiet={!!lock} />}
              </span>
              {lock && <ReplyLockCardBar lock={lock} />}
            </DeskLink>
        );
        return (
          <li
            key={t.id}
            className="relative px-3 pb-2.5"
            data-number={rowKey(t)}
            data-leaving={leaving ? "" : undefined}
            aria-hidden={leaving || undefined}
            inert={leaving || undefined}
          >
            {canPick && <RowCheck t={t} selection={selection} />}
            {holdsSteps ? (
              <div data-card className={look}>
                {card}
                <CardSteps
                  t={t}
                  open={stepsOpen(t)}
                  onToggle={() => onSteps(t)}
                  qs={qs}
                  selected={selected}
                  selection={selection}
                  face={face}
                  tz={tz}
                  showAssignee={showAssignee || !t.steps!.reason}
                  onChanged={onChanged}
                />
              </div>
            ) : (
              card
            )}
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
      aria-label={`Select ${ticketRef(t)} ${t.subject}`}
      className="absolute left-6.5 top-[0.9375rem] z-10 h-4 w-4 cursor-pointer accent-compass-600 print:hidden"
    />
  );
}

/** 1.43.0: how far the ticket's checklists are ("12/40"), red while an item on them is late. */
function ChecklistChip({ p }: { p: HdChecklistProgress }) {
  return (
    <span className={chipClass(p.late ? "error" : p.done === p.of ? "ok" : "neutral", "sm", "tabular-nums")} data-testid="card-checklist">
      <ListChecks className="h-3 w-3 shrink-0" aria-hidden />
      <span aria-hidden>
        {p.done}/{p.of}
      </span>
      <span className="sr-only">
        , checklists {p.done} of {p.of} done{p.late ? `, ${p.late} late` : ""}
      </span>
    </span>
  );
}
