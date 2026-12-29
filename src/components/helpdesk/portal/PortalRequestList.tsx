"use client";

// Your requests as cards (1.23.0, the front door, design sheet Direction C):
// a segmented filter (Open, Solved, All, each with its count) and a search by
// subject or #number above the list, then a card per request: the subject
// (a link), "#N · type · updated …", a three-step timeline (Received → In
// progress → Solved: an <ol> with aria-current="step" and the step named in
// words beside it, never the bars alone; a request joined into another has
// no timeline: "Continues in #N", and it is neither Open nor Solved), the status chip, and, for a
// request an announcement is linked to, "Part of …" (Desk settings →
// Customer portal → Notices). Filtering happens on the rows the page holds
// (at most 200). 1.29.7: the ones waiting for the customer's answer come
// first and say so (Reply, an amber edge), then the latest; the filter is
// remembered in this browser.

import { useMemo } from "react";
import { oneOf, text, useListParam } from "@/lib/use-list-state";
import { useRememberedParam } from "@/lib/use-remembered-param";
import Link from "next/link";
import { GitMerge, Megaphone, Reply, Search, TriangleAlert } from "lucide-react";
import { chipClass } from "@/components/Chip";
import { SectionEmpty, TextInput } from "@/components/form";
import { Segmented } from "@/components/Segmented";
import { REQUEST_STAGES, filterRequests, requestOpen, requestSolved, type RequestFilter, type RequestStage } from "@/lib/helpdesk/help-front-shared";
import type { HdScheduled } from "@/lib/helpdesk/types";
import { PortalTime } from "./PortalTime";
import { PortalScheduledChip } from "@/components/helpdesk/help/ScheduledChip";

export interface PortalRequestCard {
  number: number;
  subject: string;
  status: string;
  status_label: string;
  tone: "accent" | "warn" | "ok" | "neutral";
  request_type_title: string | null;
  updated_at: string;
  scheduled: HdScheduled | null;
  /** null: joined into another request (no timeline of its own). */
  stage: RequestStage | null;
  joined_into: number | null;
  /** 1.29.7: the team waits for this person's answer. */
  waiting: boolean;
  notice: { kind: "info" | "maintenance" | "incident"; title: string } | null;
}

export function PortalRequestList({ rows }: { rows: PortalRequestCard[] }) {
  const open = rows.filter(requestOpen).length;
  const solved = rows.filter(requestSolved).length;
  const [filter, setFilter] = useRememberedParam<RequestFilter>("show", oneOf(["open", "solved", "all"], open > 0 ? "open" : "all"), "compass_portal_requests_show");
  const [q, setQ] = useListParam("q", text());
  const shown = useMemo(() => filterRequests(rows, filter, q), [rows, filter, q]);
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Segmented<RequestFilter>
          label="Show requests"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "open", label: `Open · ${open}` },
            { value: "solved", label: `Solved · ${solved}` },
            { value: "all", label: `All · ${rows.length}` },
          ]}
        />
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
          <TextInput type="search" aria-label="Search your requests" placeholder="Subject or #number" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {shown.length === 1 ? "1 request shown" : `${shown.length} requests shown`}
      </p>
      {shown.length === 0 ? (
        <SectionEmpty className="mt-4 rounded-xl border border-slate-200 bg-surface px-5 py-6 text-center">
          {q ? "No requests match that search." : filter === "open" ? "Nothing open right now." : "No solved requests yet."}
        </SectionEmpty>
      ) : (
        <ul className="mt-4 space-y-2.5" aria-label="Your requests">
          {shown.map((r) => (
            <li key={r.number} className={`rounded-xl border border-slate-200 bg-surface shadow-xs transition hover:border-compass-300 ${r.waiting ? "border-l-3 border-l-amber-400" : ""}`.trim()}>
              <Link href={`/support/requests/${r.number}`} className="grid gap-x-5 gap-y-2.5 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-center sm:px-5">
                <span className="min-w-0">
                  <span className="block break-words font-semibold text-slate-900">{r.subject}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    #{r.number}
                    {r.request_type_title && ` · ${r.request_type_title}`} · updated <PortalTime value={r.updated_at} />
                  </span>
                  {r.waiting && (
                    <span className="ink-warn mt-1.5 flex items-center gap-1.5 text-xs font-medium" data-testid="request-waiting">
                      <Reply className="h-3.5 w-3.5 shrink-0" aria-hidden /> Needs your answer
                    </span>
                  )}
                  {r.notice && (
                    <span className="mt-1.5 inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-slate-600" data-testid="request-notice">
                      {r.notice.kind === "incident" ? (
                        <TriangleAlert className="ink-warn h-3.5 w-3.5 shrink-0" aria-hidden />
                      ) : (
                        <Megaphone className="h-3.5 w-3.5 shrink-0 text-compass-600" aria-hidden />
                      )}
                      <span className="truncate">Part of: {r.notice.title}</span>
                    </span>
                  )}
                </span>
                {r.stage === null ? (
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500" data-testid="request-joined">
                    <GitMerge className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {r.joined_into ? `Continues in #${r.joined_into}` : "Joined with another request"}
                  </span>
                ) : (
                  <Timeline stage={r.stage} label={r.status === "pending" ? "In progress, waiting on you" : REQUEST_STAGES[r.stage - 1]} />
                )}
                <span className="sm:justify-self-end">
                  {r.scheduled && r.status === "on_hold" ? (
                    <PortalScheduledChip scheduled={r.scheduled} className="min-w-0" />
                  ) : (
                    <span className={chipClass(r.tone, "md")}>{r.status_label}</span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Timeline({ stage, label }: { stage: RequestStage; label: string }) {
  return (
    <span className="block min-w-0">
      <ol className="flex gap-1" aria-label={`Progress: step ${stage} of 3, ${label}`}>
        {REQUEST_STAGES.map((name, i) => (
          <li key={name} aria-current={i + 1 === stage ? "step" : undefined} className={`h-1.5 flex-1 rounded-full ${i < stage ? "bg-compass-500" : "bg-slate-200"}`}>
            <span className="sr-only">{name}</span>
          </li>
        ))}
      </ol>
      <span className="mt-1 block text-xs text-slate-500" aria-hidden>
        {label}
      </span>
    </span>
  );
}
