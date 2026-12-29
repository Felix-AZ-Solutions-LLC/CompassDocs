"use client";

// My requests (/help/requests, 1.19.0): every request the person raised or
// is copied on. The ones whose team waits for an answer come first, under
// "Needs your answer" (1.29.7), then the latest. A Show control (Open ·
// Solved · All, remembered in this browser) and a search by subject, kind
// or number narrow the rows the page holds. A row is one link to the
// request; its chip is the requester's status ("Waiting on you" when
// someone asked them something).

import { useEffect, useState } from "react";
import Link from "next/link";
import { Inbox, Plus, Search } from "lucide-react";
import { CARD_CLASS } from "@/components/Card";
import { EmptyState, SectionEmpty, TextInput } from "@/components/form";
import { LoadingRow } from "@/components/Spinner";
import { EYEBROW_TEXT } from "@/components/Heading";
import { Segmented } from "@/components/Segmented";
import { useRememberedParam } from "@/lib/use-remembered-param";
import { oneOf, text, useListParam } from "@/lib/use-list-state";
import { filterRequests, requestOpen, requestSolved, type RequestFilter } from "@/lib/helpdesk/help-front-shared";
import type { HdRequestSummary } from "@/lib/helpdesk/types";
import type { HdRequestSummaryExtras } from "@/lib/helpdesk/types";
import { RequestRowMeta } from "./RequestRowMeta";
import { RequestStatusChip, fetchJson } from "./shared";

type Summary = HdRequestSummary & HdRequestSummaryExtras;

export function RequestList({ viewerName }: { viewerName: string }) {
  const [rows, setRows] = useState<Summary[] | null>(null);
  const [error, setError] = useState("");
  const [show, setShow] = useRememberedParam<RequestFilter>("show", oneOf(["open", "solved", "all"], "open"), "compass_help_requests_show");
  const [q, setQ] = useListParam("q", text());

  async function load() {
    setError("");
    const res = await fetchJson<{ requests?: Summary[] }>("/api/helpdesk/requests", undefined, "Couldn't load your requests.");
    if (res.ok) setRows(res.data.requests ?? []);
    else setError(res.error);
  }
  useEffect(() => {
    void load();
  }, []);

  if (error) {
    return <EmptyState icon={<Inbox />} title="Couldn't load your requests" body={error} action={{ onClick: () => void load(), label: "Try again" }} />;
  }
  if (rows === null) return <LoadingRow>Loading your requests…</LoadingRow>;
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Inbox />}
        title="No requests yet"
        body="When you send a request it shows up here, with where it is and every reply."
        action={{ href: "/help", label: "Get help", icon: <Plus /> }}
      />
    );
  }

  const open = rows.filter(requestOpen).length;
  const solved = rows.filter(requestSolved).length;
  const shown = filterRequests(rows, show, q);
  const waiting = shown.filter((r) => r.waiting_on_me);
  const rest = shown.filter((r) => !r.waiting_on_me);

  return (
    <section className={`${CARD_CLASS} overflow-hidden`} aria-label="Your requests">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
        <p className="text-sm text-slate-500" aria-live="polite">
          {q.trim() ? `${shown.length} of ${rows.length} shown` : `${open} open · ${solved} solved`}
        </p>
        <div className="ml-auto flex w-full flex-wrap items-center gap-3 sm:w-auto print:hidden">
          <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <TextInput type="search" aria-label="Search your requests" placeholder="Subject or #number" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
          <Segmented<RequestFilter>
            size="sm"
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { value: "open", label: "Open" },
              { value: "solved", label: "Solved" },
              { value: "all", label: "All" },
            ]}
          />
        </div>
      </div>
      {shown.length === 0 ? (
        <SectionEmpty className="px-4 py-6">
          {q.trim() ? "No requests match that search." : show === "open" ? "Nothing open. Everything you asked for is sorted." : "Nothing solved yet."}
        </SectionEmpty>
      ) : (
        <>
          {waiting.length > 0 && <Rows label="Needs your answer" rows={waiting} viewerName={viewerName} heading />}
          {rest.length > 0 && <Rows label={waiting.length > 0 ? "Everything else" : "Requests"} rows={rest} viewerName={viewerName} heading={waiting.length > 0} />}
        </>
      )}
    </section>
  );
}

function Rows({ label, rows, viewerName, heading }: { label: string; rows: Summary[]; viewerName: string; heading: boolean }) {
  return (
    <>
      {heading && <h2 className={`${EYEBROW_TEXT} border-b border-slate-100 bg-slate-50 px-4 py-2 [ul+&]:border-t`}>{label}</h2>}
      <ul className="divide-y divide-slate-100" aria-label={label}>
        {rows.map((r) => (
          <li key={r.number}>
            <Link href={`/help/requests/${r.number}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900">{r.subject}</span>
                <RequestRowMeta request={r} showTeam viewerName={viewerName} />
              </span>
              <RequestStatusChip status={r.status} inWorkflow={r.in_workflow} scheduled={r.scheduled} className="min-w-0 shrink-0 max-sm:max-w-[45%]" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
