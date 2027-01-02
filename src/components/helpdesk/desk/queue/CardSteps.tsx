"use client";

// 1.41.0: the open steps of a request, on its card in the queue (STYLEGUIDE
// §Queue cards, "Steps on a request's card"). A line under the card that
// unfolds them, then a row each: a circle that finishes a step that is a line
// in the request, or the ticket icon of one that has its own; its name, which
// opens it; the day it is due and who has it. Ticking counts at once and can be
// undone. A step that asks for something first (a hand-off field, a required
// checklist item) opens with it instead.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Ticket } from "lucide-react";
import { chipClass } from "@/components/Chip";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { UserAvatar } from "@/components/UserAvatar";
import { monthDay } from "@/lib/helpdesk/business-waits-shared";
import { dayOf } from "@/lib/helpdesk/desk-calendar-shared";
import type { HdOpenStep } from "@/lib/helpdesk/run-steps-shared";
import type { HdTicketListRow } from "@/lib/helpdesk/types";
import { DeskLink } from "../DeskLink";
import { ApiError, sendJson } from "../api";
import { requestViewHref } from "../workflow-multi/RequestPanels";
import type { RowSelection } from "../merge/selection";
import { ticketHref } from "../ui";
import { stepsTitle } from "./queue-steps";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";

/** The Steps tab of a request, in the list the agent is in. */
export const stepsTabHref = (request: number, qs = "") => `/desk/tickets/${request}${qs ? `${qs}&` : "?"}tab=steps`;

/** Where a step opens: its own ticket, or the request it is a line of (read-only for a team that has only the step). */
const stepHref = (t: HdTicketListRow, s: HdOpenStep, qs: string) =>
  s.ticket_number !== null ? ticketHref(s.ticket_number, qs) : t.steps_only ? requestViewHref(t.number) : stepsTabHref(t.number, qs);

/** How far the request is: a bar and "3 of 16". */
export function StepsProgress({ done, of }: { done: number; of: number }) {
  return (
    <span className="mt-2 flex items-center gap-2.5" data-testid="card-progress">
      <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100" aria-hidden>
        <span className="block h-full rounded-full bg-compass-600 transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${of ? Math.round((done / of) * 100) : 0}%` }} />
      </span>
      <span className="shrink-0 text-xs tabular-nums text-slate-500">
        <span className="sr-only">, </span>
        {done} of {of}
        <span className="sr-only"> steps done</span>
      </span>
    </span>
  );
}

export function CardSteps({
  t,
  open,
  onToggle,
  qs,
  selected,
  selection,
  face,
  tz,
  showAssignee,
  onChanged,
}: {
  t: HdTicketListRow;
  open: boolean;
  onToggle: () => void;
  qs: string;
  /** The open ticket's number. */
  selected: number | null;
  selection?: RowSelection;
  face: (id: number | null) => string | undefined;
  tz: string;
  showAssignee: boolean;
  /** A step was finished, or opened again: the list and the counts are old. */
  onChanged: () => void;
}) {
  const router = useRouter();
  const steps = t.steps!;
  // Ticked here and not yet gone from the list: "going" until the server has it.
  const [ticked, setTicked] = useState<ReadonlyMap<number, "going" | "done">>(() => new Map());
  const set = (id: number, v: "going" | "done" | null) =>
    setTicked((prev) => {
      const next = new Map(prev);
      if (v) next.set(id, v);
      else next.delete(id);
      return next;
    });
  // A step that has left the card is no longer "ticked here", so the same one opened again is an open one.
  useEffect(() => {
    setTicked((prev) => {
      const here = new Set(steps.items.map((s) => s.id));
      return [...prev.keys()].every((id) => here.has(id)) ? prev : new Map([...prev].filter(([id]) => here.has(id)));
    });
  }, [steps.items]);
  if (!steps.items.length) return null;

  async function tick(s: HdOpenStep) {
    if (ticked.has(s.id)) return;
    set(s.id, "going");
    try {
      await sendJson(`/api/helpdesk/steps/${s.id}/complete`, "POST", {}, "Couldn't finish the step.");
    } catch (e) {
      set(s.id, null);
      toast("error", (e as Error).message);
      // It wants a hand-off field or a checklist item first: that is done where the step is.
      if (e instanceof ApiError && (e.status === 400 || e.status === 409)) router.push(stepHref(t, s, qs));
      onChanged();
      return;
    }
    set(s.id, "done");
    onChanged();
    toastUndo(`Done: ${s.title}.`, () => fetch(`/api/helpdesk/steps/${s.id}/reopen`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), {
      done: `"${s.title}" is open again.`,
      fallback: "Couldn't open the step again.",
      after: () => {
        set(s.id, null);
        onChanged();
      },
      refresh: false,
    });
  }

  const today = dayOf(Date.now(), tz);
  const faces = [...new Map(steps.items.filter((s) => s.assignee_id !== null).map((s) => [s.assignee_id!, s])).values()];
  const bodyId = `steps-${t.number}`;
  // A name says which team only when the card holds more than one's.
  const many = new Set(steps.items.map((s) => s.team_id)).size > 1;
  return (
    <div className="border-t border-slate-200" data-testid="card-steps">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
        className={`flex min-h-10 w-full items-center gap-2 px-3.5 py-2 text-left text-sm font-semibold text-slate-800 outline-offset-[-2px] transition hover:bg-slate-50 pointer-coarse:min-h-11 ${open ? "" : "rounded-b-xl"}`}
      >
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform motion-reduce:transition-none ${open ? "" : "-rotate-90"}`} aria-hidden />
        <span className="min-w-0 flex-1 truncate">{stepsTitle(steps.items)}</span>
        {!open && steps.items.some((s) => s.late) && <span className={chipClass("error", "sm")}>Late</span>}
        {!open && showAssignee && faces.length > 0 && (
          <span className="flex shrink-0 items-center gap-1">
            {faces.slice(0, 3).map((s) => (
              <UserAvatar key={s.assignee_id} name={s.assignee_name ?? "?"} avatar={face(s.assignee_id)} size="2xs" />
            ))}
            {faces.length > 3 && <span className="text-xs font-normal text-slate-500">+{faces.length - 3}</span>}
            <span className="sr-only">, with {faces.map((s) => s.assignee_name).join(", ")}</span>
          </span>
        )}
      </button>
      {open && (
        <ul id={bodyId} aria-label={`Open steps of ${ticketRef(t)}`}>
          {steps.items.map((s) => {
            const on = s.ticket_number !== null && s.ticket_number === selected;
            const did = ticked.get(s.id);
            const due = s.due_at ? dayOf(Date.parse(s.due_at), tz) : null;
            const picking = !!selection && selection.count > 0 && s.ticket_number !== null;
            return (
              <li
                key={s.id}
                data-pick={s.ticket_number ?? ""}
                data-testid="card-step"
                className={`relative flex min-h-11 items-stretch border-t border-slate-100 last:rounded-b-xl ${on ? "bg-compass-50" : "hover:bg-slate-50"}`}
              >
                <span className="flex w-11 shrink-0 items-center justify-center pl-1">
                  {picking ? (
                    <input
                      type="checkbox"
                      checked={selection.has(s.ticket_number!)}
                      onChange={() => {}}
                      onClick={(e) => selection.toggle(s.ticket_number!, e.shiftKey)}
                      aria-label={`Select #${s.ref} ${s.title}`}
                      className="h-4 w-4 cursor-pointer accent-compass-600 print:hidden"
                    />
                  ) : s.where === "line" && s.can_finish ? (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={!!did}
                      aria-busy={did === "going" || undefined}
                      aria-label={`Done: ${s.title}`}
                      data-tt="Mark done"
                      onClick={() => void tick(s)}
                      className="group/tick flex h-9 w-9 items-center justify-center rounded-full"
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full border-2 transition ${
                          did ? "border-compass-600 bg-compass-600 text-white" : "border-compass-600 text-transparent group-hover/tick:bg-compass-50 group-hover/tick:text-compass-600"
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                      </span>
                    </button>
                  ) : s.where === "line" ? (
                    <span className="h-5 w-5 rounded-full border-2 border-slate-300" aria-hidden />
                  ) : (
                    <Ticket className="h-4 w-4 text-slate-400" aria-hidden />
                  )}
                </span>
                <DeskLink
                  data-row
                  href={stepHref(t, s, qs)}
                  aria-current={on ? "page" : undefined}
                  className="flex min-w-0 flex-1 items-center gap-2 py-2 pr-3.5 text-sm outline-offset-[-2px]"
                >
                  <span className="min-w-0 flex-1">
                    <span className={`line-clamp-2 break-words ${did ? "text-slate-500 line-through" : "text-slate-800"}`}>{s.title}</span>
                    <span className="block truncate text-xs text-slate-500">
                      #{s.ref}
                      {many && s.team_name ? ` · ${s.team_name}` : ""}
                      {s.checklist ? ` · ${s.checklist.done} of ${s.checklist.of} ticked` : ""}
                    </span>
                  </span>
                  {s.state === "failed" ? (
                    <span className={chipClass("error", "sm")}>Can&apos;t be done</span>
                  ) : (
                    due && (
                      <span className={`shrink-0 text-xs tabular-nums ${s.late ? "font-semibold text-red-600" : "text-slate-500"}`}>
                        <span className="sr-only">, due </span>
                        {due === today ? "Today" : monthDay(due)}
                        {s.late && <span className="sr-only">, late</span>}
                      </span>
                    )
                  )}
                  {showAssignee &&
                    (s.assignee_id === null ? (
                      <span className="shrink-0 text-xs text-slate-500">Unassigned</span>
                    ) : (
                      <span className="shrink-0" data-tt={`Assigned to ${s.assignee_name ?? "an agent"}`}>
                        <UserAvatar name={s.assignee_name ?? "?"} avatar={face(s.assignee_id)} size="2xs" />
                        <span className="sr-only">, assigned to {s.assignee_name ?? "an agent"}</span>
                      </span>
                    ))}
                </DeskLink>
              </li>
            );
          })}
          {steps.others > 0 && (
            <li className="border-t border-slate-100 px-3.5 py-2 text-xs text-slate-500">
              {steps.others} more open {steps.others === 1 ? "step" : "steps"} not in this list
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
