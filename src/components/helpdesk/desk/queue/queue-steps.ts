"use client";

// 1.41.0: a request's open steps in the queue (lib/helpdesk/queue-cards).
//
//   - the person's own setting, steps folded into their request's card or
//     each on a card of its own: starts from their desk preference (DeskMe
//     queue_steps), counts at once and is saved, and the list reloads once
//     the server knows (`saved` changes), since the server lays the cards out;
//   - which cards are unfolded, remembered in this browser. A card that is in
//     the list for its steps starts unfolded, one that is there itself folded;
//   - what can be opened and what can be selected, in the order of the list,
//     now that one card holds several tickets.
//
// The pure parts are tested in test/helpdesk-queue-steps.

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "@/components/Toasts";
import type { HdOpenStep } from "@/lib/helpdesk/run-steps-shared";
import type { HdQueueSteps } from "@/lib/helpdesk/notify-prefs-shared";
import type { HdTicketListRow } from "@/lib/helpdesk/types";
import { sendJson } from "../api";
import { useDeskMe } from "../me";

// --- The setting ---------------------------------------------------------------------------

let chosen: HdQueueSteps | null = null;
let saved = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useQueueSteps(): HdQueueSteps {
  const loaded: HdQueueSteps = useDeskMe().queue_steps ?? "folded";
  return useSyncExternalStore(subscribe, () => chosen ?? loaded, () => loaded);
}

/** Changes each time the setting was saved: the lists and the counts read again. */
export const useQueueStepsSaved = (): number => useSyncExternalStore(subscribe, () => saved, () => 0);

export async function chooseQueueSteps(v: HdQueueSteps, was: HdQueueSteps): Promise<void> {
  chosen = v;
  emit();
  try {
    await sendJson("/api/helpdesk/me/notification-prefs", "PUT", { queue_steps: v }, "Couldn't save how steps are shown.");
    saved++;
  } catch (e) {
    if (chosen === v) chosen = was;
    toast("error", (e as Error).message);
  }
  emit();
}

// --- Folding -------------------------------------------------------------------------------

const KEY = "compass:queue-steps";
/** The newest choices kept; an old request's is not worth the room. */
const KEEP = 200;

/** Request number to unfolded, the newest choice last. */
export type Folds = ReadonlyMap<number, boolean>;

export const stepsOpen = (t: Pick<HdTicketListRow, "number" | "steps">, folds: Folds): boolean => folds.get(t.number) ?? !!t.steps?.reason;

export function withFold(folds: Folds, number: number, open: boolean): Folds {
  const rest = [...folds].filter(([n]) => n !== number);
  return new Map([...rest.slice(-(KEEP - 1)), [number, open]]);
}

export function useStepFolds(): { isOpen: (t: HdTicketListRow) => boolean; toggle: (t: HdTicketListRow) => void } {
  const [folds, setFolds] = useState<Folds>(() => new Map());
  useEffect(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      if (Array.isArray(v)) setFolds(new Map(v.filter((x): x is [number, boolean] => Array.isArray(x) && Number.isInteger(x[0]) && typeof x[1] === "boolean")));
    } catch {
      /* no storage: each card starts as its list says */
    }
  }, []);
  const isOpen = useCallback((t: HdTicketListRow) => stepsOpen(t, folds), [folds]);
  const toggle = useCallback((t: HdTicketListRow) => {
    setFolds((prev) => {
      const next = withFold(prev, t.number, !stepsOpen(t, prev));
      try {
        localStorage.setItem(KEY, JSON.stringify([...next]));
      } catch {
        /* kept for this page */
      }
      return next;
    });
  }, []);
  return { isOpen, toggle };
}

// --- What a list holds, now that a card holds several ------------------------------------------

/** A row's own key in the list: its ticket's number, or a line step's id, negative. */
export const rowKey = (t: Pick<HdTicketListRow, "number" | "line_step">): number => (t.line_step ? -t.line_step : t.number);

/** The step's ticket as a row of the list, for what acts on selected tickets. */
export function stepRow(t: HdTicketListRow, s: HdOpenStep): HdTicketListRow {
  return {
    ...t,
    id: -s.id,
    number: s.ticket_number!,
    step_ref: s.ref,
    subject: `${s.title}: ${t.subject}`,
    team_id: s.team_id,
    team_name: s.team_name,
    assignee_id: s.assignee_id,
    assignee_name: s.assignee_name,
    parent_ticket_id: t.id,
    steps: undefined,
    steps_only: undefined,
  };
}

const ticketSteps = (t: HdTicketListRow) => (t.steps?.items ?? []).filter((s) => s.ticket_number !== null);

/**
 * The tickets a list on screen can select, in order: each request the person works, and the steps with a ticket of
 * their own that are unfolded. A line has no ticket, and what is folded is out of sight, so neither is ever changed.
 * `all`: what "select all" takes: a card that is here for its steps gives those, not the request behind them.
 */
export function selectableRows(rows: HdTicketListRow[] | null, isOpen: (t: HdTicketListRow) => boolean): { rows: HdTicketListRow[] | null; all: number[] } {
  if (!rows) return { rows, all: [] };
  const out: HdTicketListRow[] = [];
  const all: number[] = [];
  for (const t of rows) {
    if (t.line_step) continue;
    if (!t.steps_only) {
      out.push(t);
      if (!t.steps?.reason) all.push(t.number);
    }
    if (!isOpen(t)) continue;
    for (const s of ticketSteps(t)) {
      out.push(stepRow(t, s));
      if (t.steps?.reason) all.push(s.ticket_number!);
    }
  }
  return { rows: out, all };
}

/** The tickets Next and Previous walk: a card that is here for its steps is those steps' tickets, folded or not. */
export function openableNumbers(rows: HdTicketListRow[] | null): { number: number }[] | null {
  if (!rows) return null;
  const out: { number: number }[] = [];
  const seen = new Set<number>();
  const add = (number: number) => !seen.has(number) && (seen.add(number), out.push({ number }));
  for (const t of rows) {
    if (t.steps?.reason) {
      const own = ticketSteps(t);
      for (const s of own) add(s.ticket_number!);
      if (!t.steps_only && own.length < t.steps.items.length) add(t.number);
    } else if (!t.steps_only) add(t.number);
  }
  return out;
}

/** "3 steps for IT Support" when one team has them all, else "3 open steps". */
export function stepsTitle(items: readonly Pick<HdOpenStep, "team_id" | "team_name">[]): string {
  const n = items.length;
  const one = items[0]?.team_name && items.every((s) => s.team_id === items[0].team_id) ? items[0].team_name : null;
  return one ? `${n} ${n === 1 ? "step" : "steps"} for ${one}` : `${n} open ${n === 1 ? "step" : "steps"}`;
}
