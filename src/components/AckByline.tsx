"use client";

// "You confirmed it on Mar 3" at the end of a document's quiet line (1.37.0),
// for a reader who was asked to. It took the place of a green row above the
// text: what is done isn't a notice. The card after the text has the record.

import { CircleCheckBig } from "lucide-react";
import { useAckState } from "@/components/AckState";
import { useFormatDate } from "@/components/SettingsProvider";

export function AckByline() {
  const ack = useAckState();
  const fmt = useFormatDate();
  if (!ack?.ackedAt) return null;
  return (
    <>
      <span aria-hidden>·</span>
      <span className="inline-flex items-center gap-1">
        <CircleCheckBig className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
        You confirmed it on {fmt.date(ack.ackedAt)}
      </span>
    </>
  );
}
