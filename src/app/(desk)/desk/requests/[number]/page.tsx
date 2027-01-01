// /desk/requests/[number]: a workflow request, read-only, for a team that
// has a task on it (1.19.0 multi-team workflows). `?from=<task number>` is
// the task the agent came from; the API decides what they may see. Agents
// who may work the request itself are sent to /desk/tickets/[number].

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { RequestView } from "@/components/helpdesk/desk/workflow-multi/RequestView";
import { openTypedStep, pageTicketNumber, pageTicketRef } from "@/lib/helpdesk/ticket-page";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ number: string }>; searchParams: Promise<{ from?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const n = pageTicketNumber((await params).number);
  return { title: n ? `Request ${await pageTicketRef(n)} (read-only)` : "Request" };
}

export default async function RequestReadOnlyPage({ params, searchParams }: Props) {
  const raw = (await params).number;
  const n = pageTicketNumber(raw);
  if (!n) return openTypedStep(raw, (t) => `/desk/requests/${t}`);
  const from = pageTicketNumber((await searchParams).from);
  return <RequestView number={n} from={from} />;
}
