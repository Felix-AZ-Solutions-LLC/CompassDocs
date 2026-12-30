"use client";

// The people of one deck: filters, and what can be done for one or several.

import { useMemo, useState } from "react";
import Link from "next/link";
import { Award, BellRing, RotateCcw, Search, Timer } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { confirmDialog, promptDialog } from "@/components/Dialog";
import { SectionEmpty, TextInput } from "@/components/form";
import { LoadingRow } from "@/components/Spinner";
import { oneOf, text, useListParam } from "@/lib/use-list-state";
import { useFmtDay, useFmtDue, type PersonRow } from "./shared";

const PEOPLE_FILTERS = ["all", "open", "overdue", "completed", "waived"] as const;
type PeopleFilter = (typeof PEOPLE_FILTERS)[number];

export function DeckPeople({
  people,
  busy,
  post,
}: {
  people: PersonRow[] | null;
  busy: boolean;
  post: (body: Record<string, unknown>, done: string) => Promise<boolean>;
}) {
  const fmtDay = useFmtDay();
  const fmtDue = useFmtDue();
  const [filter, setFilter] = useListParam("show", oneOf(PEOPLE_FILTERS, "all"));
  const [query, setQuery] = useListParam("person", text());
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const status = (p: PersonRow): PeopleFilter =>
    p.completed_at
      ? p.source === "waived"
        ? "waived"
        : "completed"
      : p.due_at && new Date(p.due_at).getTime() < Date.now()
        ? "overdue"
        : "open";

  const visible = useMemo(() => {
    let list = people ?? [];
    if (filter !== "all") list = list.filter((p) => status(p) === filter || (filter === "open" && status(p) === "overdue"));
    const needle = query.trim().toLowerCase();
    if (needle) list = list.filter((p) => `${p.name} ${p.username}`.toLowerCase().includes(needle));
    return list;
  }, [people, filter, query]);

  const openSelected = [...selected].filter((id) => {
    const p = (people ?? []).find((x) => x.assignment_id === id);
    return p && !p.completed_at;
  });

  function toggle(id: number) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function bulk(body: Record<string, unknown>, done: string) {
    await post(body, done);
    setSelected(new Set());
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "open", "overdue", "completed", "waived"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${
              filter === f ? "bg-compass-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {f}
          </button>
        ))}
        <div className="relative ml-auto min-w-44">
          <Search className="pointer-events-none absolute left-2.5 top-1.5 h-3.5 w-3.5 text-slate-400" />
          <TextInput
            dense
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a person…"
            className="py-1 pl-7 pr-2"
          />
        </div>
      </div>

      {openSelected.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-compass-200 bg-compass-50/60 px-3 py-2 text-sm dark:bg-compass-100/20">
          <span className="font-medium text-compass-ink-strong">{openSelected.length} selected</span>
          <button
            onClick={() => void bulk({ remind_assignment_ids: openSelected }, "Reminded {n} people.")}
            disabled={busy}
            className={buttonClass("secondary", "sm")}
          >
            <BellRing className="h-3 w-3" /> Remind
          </button>
          <button
            onClick={async () => {
              const value = await promptDialog({
                title: "Extend due dates",
                label: "Days",
                type: "number",
                initial: "7",
                min: 1,
                max: 365,
                confirmLabel: "Extend",
              });
              if (value === null) return;
              const days = Number(value);
              if (Number.isFinite(days) && days > 0)
                void bulk({ extend_assignment_ids: openSelected, extend_days: days }, `Extended {n} due dates.`);
            }}
            disabled={busy}
            className={buttonClass("secondary", "sm")}
          >
            <Timer className="h-3 w-3" /> Extend due
          </button>
          <button
            onClick={async () => {
              if (
                await confirmDialog({
                  title: "Waive the selected open assignments?",
                  body: "Recorded as waived, no notifications.",
                  confirmLabel: "Waive",
                })
              )
                void bulk({ waive_assignment_ids: openSelected }, "Waived {n} people.");
            }}
            disabled={busy}
            className={buttonClass("secondary", "sm")}
          >
            Waive
          </button>
          <button
            onClick={async () => {
              if (
                await confirmDialog({
                  title: "Remove the selected open assignments?",
                  body: "Completed records are never removed.",
                  confirmLabel: "Remove",
                  danger: true,
                })
              )
                void bulk({ unassign_assignment_ids: openSelected }, "Removed {n} assignments.");
            }}
            disabled={busy}
            className="rounded-md border border-slate-200 bg-surface px-2 py-0.5 text-xs font-medium text-red-600 hover-danger"
          >
            Unassign
          </button>
        </div>
      )}

      <div className="mt-2 overflow-x-auto rounded-lg border border-slate-100">
        {!people ? (
          <LoadingRow className="px-3 py-3" />
        ) : visible.length === 0 ? (
          <SectionEmpty className="px-3 py-3">
            {people.length === 0 ? "Nobody assigned yet." : "Nobody matches."}
          </SectionEmpty>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-2xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="w-8 px-3 py-1.5"></th>
                <th className="px-2 py-1.5">Person</th>
                <th className="px-2 py-1.5">Status</th>
                <th className="px-2 py-1.5">Due</th>
                <th className="px-2 py-1.5">Completed</th>
                <th className="px-2 py-1.5">Quiz</th>
                <th className="px-2 py-1.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((p) => {
                const st = status(p);
                return (
                  <tr key={p.assignment_id}>
                    <td className="px-3 py-1.5">
                      {!p.completed_at && (
                        <input
                          type="checkbox"
                          checked={selected.has(p.assignment_id)}
                          onChange={() => toggle(p.assignment_id)}
                          aria-label={`Select ${p.name}`}
                        />
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <Link
                        href={`/training/person/${p.user_id}`}
                        className="font-medium text-slate-700 hover:text-compass-600 hover:underline"
                      >
                        {p.name}
                      </Link>
                      {p.prior_completions > 0 && (
                        <span className="ml-1.5 text-xs text-slate-500">· {p.prior_completions} prior</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-2xs font-medium capitalize ${
                          st === "completed"
                            ? "bg-emerald-100 text-emerald-700"
                            : st === "waived"
                              ? "bg-slate-100 text-slate-500"
                              : st === "overdue"
                                ? "bg-red-100 text-red-700"
                                : "bg-compass-50 text-compass-700"
                        }`}
                      >
                        {st}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-xs text-slate-500">{fmtDue(p.due_at) ?? "—"}</td>
                    <td className="px-2 py-1.5 text-xs text-slate-500">{fmtDay(p.completed_at) ?? "—"}</td>
                    <td className="px-2 py-1.5 text-xs text-slate-500">
                      {p.quiz_total ? `${p.quiz_score}/${p.quiz_total}` : "—"}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      {!p.completed_at ? (
                        <button
                          onClick={() => void post({ remind_assignment_ids: [p.assignment_id] }, "Reminder sent.")}
                          disabled={busy}
                          data-tt="Send a reminder now"
                          className={buttonClass("secondary", "sm")}
                        >
                          <BellRing className="h-3 w-3" /> Remind
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          {p.source !== "waived" && (
                            <a
                              href={`/training/certificate/${p.assignment_id}`}
                              data-tt="Certificate"
                              className={buttonClass("secondary", "sm")}
                            >
                              <Award className="h-3 w-3" /> Certificate
                            </a>
                          )}
                          <button
                            onClick={async () => {
                              if (
                                await confirmDialog({
                                  title: `Reopen this training for ${p.name}?`,
                                  body: "Their completion moves to history and they're asked to retake it.",
                                  confirmLabel: "Reopen",
                                })
                              )
                                void post({ reopen_assignment_id: p.assignment_id }, "Reopened — prior completion kept in history.");
                            }}
                            disabled={busy}
                            data-tt="Reopen for this person"
                            className={buttonClass("secondary", "sm")}
                          >
                            <RotateCcw className="h-3 w-3" /> Reopen
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
