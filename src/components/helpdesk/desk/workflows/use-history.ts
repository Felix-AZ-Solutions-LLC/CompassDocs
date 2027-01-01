"use client";

// Undo and redo for the workflow builder (1.42.0): every change to the
// working draft is kept, so one button (or Ctrl+Z) takes back a typed name,
// a move or twelve steps deleted at once. Changes that carry the same tag
// one after the other (the letters of a name, a number being typed) are one
// step back.

import { useCallback, useReducer } from "react";
import type { HdWorkflowDefinition } from "@/lib/helpdesk/types";

/** How many steps back are kept. */
const DEPTH = 100;
/** Typing in the same place after a pause this long is a new step back. */
const PAUSE_MS = 2000;

export interface History {
  def: HdWorkflowDefinition | null;
  past: HdWorkflowDefinition[];
  future: HdWorkflowDefinition[];
  tag: string;
  at: number;
}

export type HistoryAction =
  | { type: "load"; def: HdWorkflowDefinition }
  | { type: "change"; next: HdWorkflowDefinition | ((now: HdWorkflowDefinition) => HdWorkflowDefinition); tag?: string; at: number }
  | { type: "undo" }
  | { type: "redo" };

export const EMPTY_HISTORY: History = { def: null, past: [], future: [], tag: "", at: 0 };

export function history(s: History, a: HistoryAction): History {
  if (a.type === "load") return { ...EMPTY_HISTORY, def: a.def };
  if (!s.def) return s;
  if (a.type === "undo") {
    const def = s.past[s.past.length - 1];
    return def ? { def, past: s.past.slice(0, -1), future: [s.def, ...s.future], tag: "", at: 0 } : s;
  }
  if (a.type === "redo") {
    const def = s.future[0];
    return def ? { def, past: [...s.past, s.def], future: s.future.slice(1), tag: "", at: 0 } : s;
  }
  const next = typeof a.next === "function" ? a.next(s.def) : a.next;
  if (next === s.def) return s;
  const tag = a.tag ?? "";
  const same = tag !== "" && tag === s.tag && a.at - s.at < PAUSE_MS;
  return { def: next, past: same ? s.past : [...s.past, s.def].slice(-DEPTH), future: [], tag, at: a.at };
}

export function useHistory() {
  const [s, dispatch] = useReducer(history, EMPTY_HISTORY);
  return {
    def: s.def,
    canUndo: s.past.length > 0,
    canRedo: s.future.length > 0,
    load: useCallback((def: HdWorkflowDefinition) => dispatch({ type: "load", def }), []),
    change: useCallback((next: HdWorkflowDefinition | ((now: HdWorkflowDefinition) => HdWorkflowDefinition), tag?: string) => dispatch({ type: "change", next, tag, at: Date.now() }), []),
    undo: useCallback(() => dispatch({ type: "undo" }), []),
    redo: useCallback(() => dispatch({ type: "redo" }), []),
  };
}
