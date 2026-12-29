"use client";

// 1.29.8: where the agent goes once a ticket is solved, "stay" (the default),
// "next" (the next ticket of the list they came from) or "list". The page
// starts from their desk preference (DeskMe after_solve, lib/helpdesk/
// notify-prefs); a choice in the menu beside Solve counts at once and is
// saved, so it follows them. And the ticket's place in that list, for the
// header's arrows: the list moves under an open ticket, so the place is
// remembered while the ticket is out of it (just solved, or answered).

import { useMemo, useRef, useSyncExternalStore } from "react";
import type { HdAfterSolve } from "@/lib/helpdesk/notify-prefs-shared";
import { sendJson } from "../api";
import { useDeskMe } from "../me";

let chosen: HdAfterSolve | null = null;
const listeners = new Set<() => void>();

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useAfterSolve(): HdAfterSolve {
  const loaded: HdAfterSolve = useDeskMe().after_solve ?? "stay";
  return useSyncExternalStore(subscribe, () => chosen ?? loaded, () => loaded);
}

export function chooseAfterSolve(v: HdAfterSolve): void {
  chosen = v;
  for (const fn of listeners) fn();
  void sendJson("/api/helpdesk/me/notification-prefs", "PUT", { after_solve: v }).catch(() => undefined);
}

export interface Place {
  prev: number | null;
  next: number | null;
  /** 1-based; null once the ticket has left the list. */
  at: number | null;
  of: number;
}

/** Where `number` is among the list's tickets; `was` is the index it last had, for one that has left it. */
export function placeIn(numbers: number[], number: number, was: number | null): Place | null {
  const i = numbers.indexOf(number);
  if (i >= 0) return { prev: numbers[i - 1] ?? null, next: numbers[i + 1] ?? null, at: i + 1, of: numbers.length };
  // Whatever moved up into its place is next.
  return was === null || !numbers.length ? null : { prev: numbers[was - 1] ?? null, next: numbers[was] ?? null, at: null, of: numbers.length };
}

export function usePlace(rows: { number: number }[] | null, number: number, list: string): Place | null {
  const last = useRef<{ key: string; at: number } | null>(null);
  const key = `${list}:${number}`;
  return useMemo(() => {
    if (!rows) return null;
    const p = placeIn(rows.map((r) => r.number), number, last.current?.key === key ? last.current.at : null);
    if (p?.at) last.current = { key, at: p.at - 1 };
    return p;
  }, [rows, number, key]);
}
