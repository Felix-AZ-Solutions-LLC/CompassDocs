"use client";

// A request type as people see it in Get help. The desk's settings draw the
// same card beside the form being edited (1.29.14), as a picture without the
// link.

import Link from "next/link";
import { Clock } from "lucide-react";
import { CARD_CLASS } from "@/components/Card";
import type { HdRequestType } from "@/lib/helpdesk/types";
import { requestTypeIcon } from "./request-type-icon";

type Face = Pick<HdRequestType, "slug" | "title" | "description" | "icon" | "eta_label">;

export function RequestTypeCard({ type, link = true }: { type: Face; link?: boolean }) {
  const Icon = requestTypeIcon(type.icon);
  const face = (
    <>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-compass-50 text-compass-700" aria-hidden>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-slate-900 group-hover:text-compass-700">{type.title}</span>
        {type.description && <span className="mt-0.5 block text-sm leading-snug text-slate-500">{type.description}</span>}
        {type.eta_label && (
          <span className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Clock className="h-3 w-3" aria-hidden /> {type.eta_label}
          </span>
        )}
      </span>
    </>
  );
  if (!link) return <div className={`${CARD_CLASS} flex gap-3.5 p-4`}>{face}</div>;
  return (
    <Link
      href={`/help/new/${encodeURIComponent(type.slug)}`}
      className={`${CARD_CLASS} group flex h-full gap-3.5 p-4 transition hover:border-compass-300 hover:shadow-sm`}
    >
      {face}
    </Link>
  );
}
