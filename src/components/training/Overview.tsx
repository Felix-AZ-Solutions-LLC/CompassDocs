"use client";

// Training › Overview: the numbers (each opens its list), what needs
// attention, and the decks, lowest completion first.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, CalendarX2, CircleAlert, Download, Layers, Percent, Timer, Users } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { SectionEmpty } from "@/components/form";
import { LoadingRow } from "@/components/Spinner";
import { StatTiles } from "@/components/StatTiles";
import { RemindOverdue } from "@/components/todo/RemindOverdue";
import { onError, onNotice, useFmtDue, type Deck } from "./shared";

interface AttentionRow {
  assignment_id: number;
  deck_id: number;
  deck: string;
  user_id: number;
  name: string;
  username: string;
  due_at: string | null;
  quiz_score: number | null;
  quiz_total: number | null;
  pass_pct: number;
  reason: "overdue" | "failed_quiz" | "stalled";
}

interface OverviewData {
  overview: {
    decks: number;
    people_assigned: number;
    open: number;
    overdue: number;
    completed: number;
    waived: number;
  };
  decks: Deck[];
  attention: { rows: AttentionRow[]; total: number };
}

const REASON_LABEL: Record<AttentionRow["reason"], { text: string; cls: string }> = {
  overdue: { text: "Overdue", cls: "bg-red-100 text-red-700" },
  failed_quiz: { text: "Quiz below pass", cls: "bg-amber-100 text-amber-700" },
  stalled: { text: "Stalled 14d+", cls: "bg-slate-100 text-slate-500" },
};

export function TrainingOverview() {
  const fmtDue = useFmtDue();
  const [data, setData] = useState<OverviewData | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const refresh = useCallback(async () => {
    const d = await fetch("/api/training/overview").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (d) setData(d);
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function act(row: AttentionRow, body: Record<string, unknown>, path?: string, done?: string) {
    setBusyId(row.assignment_id);
    const res = await fetch(path ?? `/api/training/decks/${row.deck_id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) onError(d.error || "Something went wrong.");
    else onNotice(done ?? "Done.");
    setBusyId(null);
    await refresh();
  }

  if (!data) {
    return (
      <LoadingRow className="py-10" />
    );
  }
  const o = data.overview;
  const doneAll = o.completed + o.waived;
  const totalAll = doneAll + o.open;
  const pct = totalAll ? Math.round((doneAll / totalAll) * 100) : 0;
  // Worst-completion first, so the deck needing attention tops the list.
  const decksSorted = [...data.decks].sort((a, b) => {
    const pa = a.assigned ? (a.completed + a.waived) / a.assigned : 1;
    const pb = b.assigned ? (b.completed + b.waived) / b.assigned : 1;
    return pa - pb;
  });

  return (
    <div className="space-y-5">
      <StatTiles
        min="11rem"
        stats={[
          { icon: <Layers />, label: "Active decks", value: o.decks, href: "/training/decks" },
          { icon: <Users />, label: "People with assignments", value: o.people_assigned, href: "/training/people" },
          { icon: <Percent />, label: "Overall completion", value: `${pct}%`, href: "/training/decks?sort=progress" },
          { icon: <CalendarX2 />, label: "Overdue", value: o.overdue, alert: o.overdue > 0, href: "/training/decks?only=overdue" },
        ]}
      />

      {/* Needs attention: work this list to zero. */}
      <section className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <CircleAlert className="h-4 w-4 text-red-500" /> Needs attention
            <span className="text-xs font-normal text-slate-500">
              {data.attention.total > data.attention.rows.length
                ? `showing ${data.attention.rows.length} of ${data.attention.total}`
                : `${data.attention.total}`}
            </span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <a href="/api/training/overview?format=csv" className={buttonClass("secondary")}>
              <Download className="h-4 w-4" /> All records (CSV)
            </a>
            <RemindOverdue kinds={["training"]} scope="all" onSent={() => void refresh()} />
          </div>
        </div>
        {data.attention.rows.length === 0 ? (
          <SectionEmpty className="mt-2">Nothing needs attention.</SectionEmpty>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {data.attention.rows.map((r) => (
              <li key={r.assignment_id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <Link
                  href={`/training/person/${r.user_id}`}
                  className="font-medium text-slate-700 hover:text-compass-600 hover:underline"
                >
                  {r.name}
                </Link>
                <span className="min-w-0 flex-1 truncate text-slate-500">{r.deck}</span>
                <span className={`rounded-full px-2 py-0.5 text-2xs font-medium ${REASON_LABEL[r.reason].cls}`}>
                  {REASON_LABEL[r.reason].text}
                  {r.reason === "overdue" && r.due_at ? ` · ${fmtDue(r.due_at)}` : ""}
                  {r.reason === "failed_quiz" && r.quiz_total ? ` · ${r.quiz_score}/${r.quiz_total}` : ""}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => void act(r, { remind_assignment_ids: [r.assignment_id] }, undefined, "Reminder sent.")}
                    disabled={busyId === r.assignment_id}
                    data-tt="Remind now"
                    className={buttonClass("secondary", "sm")}
                  >
                    <BellRing className="h-3 w-3" /> Remind
                  </button>
                  <button
                    onClick={() =>
                      void act(r, { extend_assignment_ids: [r.assignment_id], extend_days: 7 }, undefined, "Due date pushed out 7 days.")
                    }
                    disabled={busyId === r.assignment_id}
                    data-tt="Extend due date by 7 days"
                    className={buttonClass("secondary", "sm")}
                  >
                    <Timer className="h-3 w-3" /> +7d
                  </button>
                  <button
                    onClick={() =>
                      void act(
                        r,
                        { snooze_assignment_ids: [r.assignment_id], days: 7 },
                        "/api/training/overview",
                        "Snoozed for 7 days."
                      )
                    }
                    disabled={busyId === r.assignment_id}
                    data-tt="Hide from this queue for 7 days"
                    className={buttonClass("secondary", "sm")}
                  >
                    Snooze
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h2 className="text-sm font-semibold text-slate-800">Decks — lowest completion first</h2>
        <ul className="mt-3 space-y-2">
          {decksSorted.map((d) => {
            const done = d.completed + d.waived;
            const p = d.assigned ? Math.round((done / d.assigned) * 100) : 0;
            return (
              <li key={d.id} className="flex items-center gap-3 text-sm">
                <Link href={`/training/decks?deck=${d.id}`} className="w-56 truncate font-medium text-slate-700 hover:text-compass-600 hover:underline max-sm:w-auto max-sm:flex-1">
                  {d.title}
                </Link>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 max-sm:hidden" aria-hidden>
                  <div className="h-full rounded-full bg-compass-500" style={{ width: `${p}%` }} />
                </div>
                <span className="w-40 shrink-0 text-right text-xs text-slate-500">
                  {d.completed} done{d.waived ? ` · ${d.waived} waived` : ""}
                  {d.overdue ? ` · ${d.overdue} overdue` : ""} / {d.assigned}
                </span>
              </li>
            );
          })}
          {decksSorted.length === 0 && (
            <li>
              <SectionEmpty>No decks yet. Create one under Decks.</SectionEmpty>
            </li>
          )}
        </ul>
      </section>

    </div>
  );
}

