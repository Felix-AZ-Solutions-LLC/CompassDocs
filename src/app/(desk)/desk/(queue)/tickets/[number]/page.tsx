// /desk/tickets/[number]: a ticket open beside its queue. The pane loads
// the ticket from GET /api/helpdesk/tickets/[number], so a deep link and a
// click in the list render the same thing.

import type { Metadata } from "next";
import { TicketPane } from "@/components/helpdesk/desk/ticket/TicketPane";
import { openTypedStep, pageTicketNumber, pageTicketRef } from "@/lib/helpdesk/ticket-page";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ number: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const n = pageTicketNumber((await params).number);
  return { title: n ? `Ticket ${await pageTicketRef(n)}` : "Ticket" };
}

export default async function TicketPage({ params, searchParams }: Props) {
  const raw = (await params).number;
  const n = pageTicketNumber(raw);
  // "1003-4": the step's ticket, or its request with its steps open.
  if (!n) return openTypedStep(raw, (t) => `/desk/tickets/${t}`, await searchParams);
  return <TicketPane number={n} />;
}
