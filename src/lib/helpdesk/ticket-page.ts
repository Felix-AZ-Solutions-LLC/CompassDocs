// Helpdesk 1.41.0: a desk page's [number] segment. "1003" is a ticket's key,
// as before. "1003-4" (or "#1003-4") is a step's number as people read and
// type it: the page sends them to the step's own ticket, or, for a step that
// is a line in its request, to the request with its steps open.
//
// Access first: a step the person may not read is "not found", so an address
// never says which step a ticket is. Server-only.

import "server-only";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "../auth";
import { canWorkTicket } from "./access";
import { refsOf, ticketTarget } from "./ticket-lookup";
import { parseTypedRef, ticketRef } from "./ticket-ref";
import { getTicketByNumber } from "./tickets";

/** A plain ticket number, or null (also for a step's: openTypedStep). */
export function pageTicketNumber(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw && /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(n) ? n : null;
}

/** `raw` is no plain number: go to the step it names, on the page `to` builds for a ticket; else not found. Never returns. */
export async function openTypedStep(raw: string, to: (number: number) => string, query?: Record<string, string | string[] | undefined>): Promise<never> {
  let typed = raw;
  try {
    typed = decodeURIComponent(raw);
  } catch {
    notFound();
  }
  const ref = parseTypedRef(typed);
  const user = ref ? await getCurrentUser() : undefined;
  const target = user ? await ticketTarget(typed) : null;
  if (!user || !target) notFound();
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) qs.append(k, x);
  const tail = () => (qs.size ? `?${qs}` : "");
  const ticket = await getTicketByNumber(target.number);
  if (ticket && (await canWorkTicket(user, ticket))) {
    if (target.kind === "ticket") redirect(to(target.number) + tail());
    qs.set("tab", "steps");
    redirect(`/desk/tickets/${target.number}${tail()}`);
  }
  // Someone with a step of the request reads it (lib/helpdesk/task-context), without working it.
  if (target.kind === "line" && (await (await import("./task-context")).getWorkflowContext(user, target.number))) redirect(`/desk/requests/${target.number}`);
  notFound();
}

/** "#1003-4" for a page's title, when the person works the ticket; "#1057" otherwise. */
export async function pageTicketRef(number: number): Promise<string> {
  const step_ref = (await refsOf([number])).get(number);
  if (!step_ref) return `#${number}`;
  const [user, t] = await Promise.all([getCurrentUser(), getTicketByNumber(number)]);
  return user && t && (await canWorkTicket(user, t)) ? ticketRef(t) : `#${number}`;
}
