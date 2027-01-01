"use client";

// The meta line under a request in My requests (1.19.0): the number, then
// the one thing the requester most wants to know. A running workflow says
// which step it is on ("step 3 of 4: IT is setting it up"), or its stage
// where the steps are the desk's own (1.41.0); a request
// waiting on them says who asked; otherwise who replied last, or when it
// was sent.

import { RelativeTime } from "@/components/RelativeTime";
import type { HdRequestSummary } from "@/lib/helpdesk/types";
import type { HdRequestSummaryExtras } from "@/lib/helpdesk/types";
import { firstName } from "./shared";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";

export function RequestRowMeta({
  request: r,
  showTeam = false,
  viewerName,
}: {
  request: HdRequestSummary & HdRequestSummaryExtras;
  /** Add the team ("IT") after the number: the full list, where requests of every team mix. */
  showTeam?: boolean;
  /** The viewer's own name: their own last reply reads "You replied", never their first name. */
  viewerName?: string;
}) {
  const replier = r.last_public_author && r.last_public_author === viewerName ? "You" : firstName(r.last_public_author);
  const head = [`${ticketRef(r)}`, showTeam ? r.team_name : null].filter(Boolean).join(" · ");
  let tail: React.ReactNode = null;
  if (r.in_workflow && r.current_step) {
    const { index, total, title, stage } = r.current_step;
    if (!stage) tail = `step ${index} of ${total}: ${title}`;
    else tail = `${title}, ${stage.done} of ${stage.of} done${total > 1 ? ` · stage ${index} of ${total}` : ""}`;
  } else if (r.status === "pending" && r.last_public_author) {
    tail = (
      <>
        {firstName(r.last_public_author)} asked you a question{" "}
        {r.last_public_at && <RelativeTime value={r.last_public_at} />}
      </>
    );
  } else if (r.status === "solved" || r.status === "closed") {
    tail = r.csat_score ? `Rated ${r.csat_score} of 5` : r.solved_at ? <>Solved <RelativeTime value={r.solved_at} /></> : "Solved";
  } else if (r.last_public_author && r.last_public_at) {
    tail = (
      <>
        {replier} replied <RelativeTime value={r.last_public_at} />
      </>
    );
  } else {
    tail = (
      <>
        sent <RelativeTime value={r.created_at} />
      </>
    );
  }
  return (
    <span className="block truncate text-xs text-slate-500">
      {head} · {tail}
    </span>
  );
}
