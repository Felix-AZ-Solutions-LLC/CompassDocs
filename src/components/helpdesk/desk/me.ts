"use client";

// The signed-in agent as the desk's screens need them ("Assign to me",
// "You" on their own notes), provided by DeskShell.

import { createContext, useContext } from "react";
import type { HdQueueSort } from "@/lib/helpdesk/queue-sort-shared";

export interface DeskMe {
  id: number;
  name: string;
  agent: boolean;
  admin: boolean;
  reports: boolean;
  /** The desk role (Newbie, Agent, Team lead, Manager, Admin). */
  role: { key: string; label: string } | null;
  /** The role's capabilities ("tickets.assign_any", "replies.review", …). */
  caps: string[];
  /** 1.20.11: emails formatted (default) or as plain text in the conversation, as the page loaded (ticket/email-view keeps it after). */
  email_view?: "formatted" | "plain";
  /** 1.20.28: the ticket pane's conversation order, as the page loaded (ticket/ticket-order keeps it after). */
  ticket_order?: "newest" | "oldest";
  /** 1.29.8: where Solve leaves them (./ticket/after-solve). */
  after_solve?: "stay" | "next" | "list";
  /** 1.41.0: a request's open steps on its card in the queue, or each on its own (queue/queue-steps keeps it after). */
  queue_steps?: "folded" | "own";
  /** 1.20.36: the queue's sort, as the page loaded (null: the default; queue/queue-sort keeps it after). */
  queue_sort?: HdQueueSort | null;
  /** 1.41.0 (lib/helpdesk/workflow-starters): may start a workflow on the desk with no ticket, and may be offered it on a ticket or New ticket. */
  start_workflows?: { desk: boolean; ticket: boolean };
}

export const DeskMeContext = createContext<DeskMe>({ id: 0, name: "", agent: false, admin: false, reports: false, role: null, caps: [] });
export const useDeskMe = () => useContext(DeskMeContext);

/** Does the agent's desk role carry this capability? Controls it lacks are hidden, not just refused. */
export function useCan(): (cap: string) => boolean {
  const me = useContext(DeskMeContext);
  return (cap: string) => me.caps.includes(cap);
}
