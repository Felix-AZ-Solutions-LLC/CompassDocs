"use client";

// A workflow task's requester line (1.40.0), where any other ticket has its
// requester strip: the person who sent the request, to read and not to
// change, and the way to ask them something. The task's own ticket has no
// requester, so a reply on it would reach nobody: "Ask the requester" opens
// the request with its reply box ready. An agent who may read the request
// but not work it gets the read-only request instead.

import { Eye, MessageSquareReply } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { UserAvatar } from "@/components/UserAvatar";
import type { HdTicketDetail } from "@/lib/helpdesk/types";
import { DeskLink } from "../DeskLink";
import { requestViewHref } from "./RequestPanels";

/** Opening a ticket with this at the end puts the cursor in its reply (ticket/TicketPane). */
export const REPLY_HASH = "#reply";

export function TaskRequester({ number, step }: { number: number; step: NonNullable<HdTicketDetail["step"]> }) {
  const name = step.requester_name || "Someone";
  return (
    <section aria-label="Requester" data-testid="task-requester" className={`${CARD_CLASS} mt-3 flex flex-wrap items-center gap-3 px-3 py-2.5`}>
      <UserAvatar name={name} size="sm" />
      <div className="min-w-0 flex-1 basis-48">
        <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
        <p className="text-xs text-slate-500">Asked for this in #{step.parent}. Notes here stay with the team.</p>
      </div>
      {step.can_work_request ? (
        <DeskLink href={`/desk/tickets/${step.parent}${REPLY_HASH}`} className={buttonClass("secondary", "sm", "print:hidden")}>
          <MessageSquareReply aria-hidden className="h-3.5 w-3.5" /> Ask the requester
        </DeskLink>
      ) : (
        <DeskLink href={requestViewHref(step.parent, number)} className={buttonClass("secondary", "sm", "print:hidden")}>
          <Eye aria-hidden className="h-3.5 w-3.5" /> See the request
        </DeskLink>
      )}
    </section>
  );
}
