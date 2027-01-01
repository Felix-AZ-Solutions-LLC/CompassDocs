"use client";

// Find a ticket by number, subject or requester and pick it: "Merge into
// another ticket" and, since 1.29.8, the Calendar's "Add an event". A field
// with the matches under it; once picked, one line with "Choose another".

import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import { controlClass, SectionEmpty } from "@/components/form";
import { Spinner } from "@/components/Spinner";
import { HD_STATUS_LABEL, type HdTicketListRow } from "@/lib/helpdesk/types";
import { getJson, listOf } from "./api";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";

export type FoundTicket = Pick<
  HdTicketListRow,
  "number" | "step_ref" | "subject" | "requester_id" | "requester_name" | "status" | "created_at" | "due_label" | "sla_state"
>;

export function TicketFinder({
  label,
  help,
  empty,
  chosen = "",
  exclude = [],
  accept,
  picked,
  onPick,
}: {
  label: string;
  help: string;
  /** Said when nothing that can be picked matches. */
  empty: string;
  /** Before the ticket once it is picked ("With #1049 …"). */
  chosen?: string;
  exclude?: number[];
  /** Which of the matches can be picked. */
  accept: (t: HdTicketListRow) => boolean;
  picked: FoundTicket | null;
  onPick: (t: FoundTicket | null) => void;
}) {
  const id = useId();
  const ok = useRef(accept);
  ok.current = accept;
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<FoundTicket[] | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  // A stable key: the caller passes a fresh array each render.
  const skip = exclude.join(",");

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setRows(null);
      return;
    }
    const n = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      getJson(`/api/helpdesk/tickets?view=all&q=${encodeURIComponent(term)}&limit=8&sort=updated`, "Couldn't search the tickets.")
        .then((d) => {
          if (n !== seq.current) return;
          const out = new Set(skip.split(",").map(Number));
          setRows(listOf<HdTicketListRow>(d, "tickets", "rows").filter((t) => !out.has(t.number) && ok.current(t)));
        })
        .catch(() => n === seq.current && setRows([]))
        .finally(() => n === seq.current && setLoading(false));
    }, 200);
    return () => clearTimeout(timer);
  }, [q, skip]);

  if (picked) {
    return (
      <p className="mt-3 text-sm text-slate-600">
        {chosen} {ticketRef(picked)} {picked.subject}.{" "}
        <button type="button" className="link" onClick={() => onPick(null)}>
          Choose another
        </button>
      </p>
    );
  }
  return (
    <div className="mt-4">
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      <div className="relative mt-1">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          id={id}
          data-autofocus=""
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Number, subject or requester"
          autoComplete="off"
          className={controlClass(false, "pl-8")}
          aria-describedby={`${id}-help`}
        />
      </div>
      <p id={`${id}-help`} className="mt-1 text-xs text-slate-500">
        {help}
      </p>
      {loading && !rows && <Spinner size="sm" className="mt-2" label="Searching" />}
      {rows && rows.length === 0 && <SectionEmpty className="mt-2">{empty}</SectionEmpty>}
      {rows && rows.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200" aria-label="Matching tickets">
          {rows.map((t) => (
            <li key={t.number}>
              <button type="button" onClick={() => onPick(t)} className="block w-full px-3 py-2 text-left hover:bg-slate-50">
                <span className="block truncate text-sm font-medium text-slate-800">
                  {ticketRef(t)} {t.subject}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {t.requester_name} · {HD_STATUS_LABEL[t.status]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
