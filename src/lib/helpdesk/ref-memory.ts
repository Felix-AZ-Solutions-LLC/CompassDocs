// Helpdesk 1.41.0: the step numbers this browser has been given, so a toast,
// a tab or a dialog that holds only a ticket's key (its `number`) still
// writes it the way the lists do (#1003-4, lib/helpdesk/ticket-ref).
//
// The queue, the open ticket and the finder hand their rows over from an
// effect; `refOf` answers "#1003-4" for a step it has seen and "#1003"
// otherwise. Client only: nothing is remembered on the server, where a
// module is shared between people.

import { ticketRef, type RefTicket } from "./ticket-ref";

const seen = new Map<number, string>();

export function rememberRefs(rows: readonly (RefTicket | null | undefined)[]): void {
  if (typeof window === "undefined") return;
  for (const r of rows) if (r?.step_ref) seen.set(r.number, r.step_ref);
}

/** "#1003-4", or "#1003" for a ticket that is no step. */
export function refOf(number: number): string {
  return ticketRef({ number, step_ref: seen.get(number) });
}
