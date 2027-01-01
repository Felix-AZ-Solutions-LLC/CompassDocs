// Helpdesk 1.29.8: Undo on a reply or a solve (lib/helpdesk/undo-send), the
// parts the desk's client code shares. Dependency-free.

import type { HdContactWay } from "./contact-shared";
import type { HdAttachment, HdStatus } from "./types";

/** Seconds a reply or a solve waits, so it can be taken back: the setting's range (0 is off) and what it is until an admin changes it. */
export const UNDO_SEND_SECONDS = { max: 30, usual: 8 } as const;

export function undoSecondsProblem(v: unknown): string {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= UNDO_SEND_SECONDS.max ? "" : `The time to undo is a whole number of seconds from 0 (off) to ${UNDO_SEND_SECONDS.max}.`;
}

export type HdPendingKind = "public" | "internal" | "solve";
export type HdPendingState = "waiting" | "sending" | "posted" | "done" | "undone" | "failed";

/** What waits, or didn't go out, on a ticket. */
export interface HdPendingSend {
  id: number;
  ticket_number: number;
  /** 1.41.0: a workflow step's number ("1003-4"); '' otherwise. */
  ticket_ref: string;
  user_id: number;
  /** Who sent it. */
  name: string;
  kind: HdPendingKind;
  state: HdPendingState;
  /** How long until it goes, by the server's clock. */
  ms_left: number;
  /** Why it didn't go out ("failed"). */
  error: string;
  body: string;
  then_status: HdStatus | null;
  attachments: HdAttachment[];
  /** 1.30.0: a note that logs a contact (lib/helpdesk/contact-log). */
  contact: { how: HdContactWay; at: string } | null;
}

/** What the agent gets back: their own words, as they sent them. */
export type HdTakenBack = Pick<HdPendingSend, "id" | "ticket_number" | "kind" | "body" | "attachments" | "then_status" | "contact">;
