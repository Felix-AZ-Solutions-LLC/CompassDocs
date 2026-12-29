"use client";

// Training › People: where everyone stands on every deck.

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Search } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { SectionEmpty, TextInput } from "@/components/form";
import { LoadingRow } from "@/components/Spinner";
import { text, useListParam } from "@/lib/use-list-state";

type MatrixCell = "completed" | "waived" | "overdue" | "open" | null;

interface MatrixData {
  decks: { id: number; title: string; tag: string }[];
  people: { user_id: number; name: string; username: string; cells: MatrixCell[] }[];
}

const CELL_STYLE: Record<Exclude<MatrixCell, null>, string> = {
  completed: "bg-emerald-100 text-emerald-700",
  waived: "bg-slate-100 text-slate-500",
  overdue: "bg-red-100 text-red-700",
  open: "bg-compass-50 text-compass-700",
};
const CELL_SHORT: Record<Exclude<MatrixCell, null>, string> = {
  completed: "Done",
  waived: "Waived",
  overdue: "Overdue",
  open: "Open",
};

export function PeopleMatrix() {
  const [data, setData] = useState<MatrixData | null>(null);
  const [query, setQuery] = useListParam("q", text());
  useEffect(() => {
    void fetch("/api/training/matrix")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setData(d))
      .catch(() => {});
  }, []);

  if (!data) {
    return (
      <LoadingRow className="py-10" />
    );
  }
  const needle = query.trim().toLowerCase();
  const people = needle
    ? data.people.filter((p) => `${p.name} ${p.username}`.toLowerCase().includes(needle))
    : data.people;

  return (
    <section className="rounded-xl border border-slate-200 bg-surface shadow-xs">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Everyone, deck by deck</h2>
          <p className="text-xs text-slate-500">
            People with at least one training. A name opens their full record.
          </p>
        </div>
        <div className="relative ml-auto min-w-44 print:hidden">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
          <TextInput
            dense
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a person…"
            className="pl-8 pr-3"
          />
        </div>
        <a
          href="/api/training/matrix?format=csv"
          className={buttonClass("secondary", "md", "print:hidden")}
        >
          <Download className="h-4 w-4" /> CSV
        </a>
      </div>
      {data.decks.length === 0 || data.people.length === 0 ? (
        <SectionEmpty className="px-4 py-8 text-center">
          Nothing to show yet — assign a deck first.
        </SectionEmpty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-2xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="sticky left-0 bg-surface px-4 py-2">Person</th>
                {data.decks.map((d) => (
                  <th key={d.id} className="max-w-40 truncate px-2 py-2" title={d.title}>
                    {d.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {people.map((p) => (
                <tr key={p.user_id}>
                  <td className="sticky left-0 bg-surface px-4 py-1.5">
                    <Link
                      href={`/training/person/${p.user_id}`}
                      className="font-medium text-slate-700 hover:text-compass-600 hover:underline"
                    >
                      {p.name}
                    </Link>
                  </td>
                  {p.cells.map((c, i) => (
                    <td key={i} className="px-2 py-1.5">
                      {c ? (
                        <span className={`rounded-full px-2 py-0.5 text-2xs font-medium ${CELL_STYLE[c]}`}>
                          {CELL_SHORT[c]}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              {people.length === 0 && (
                <tr>
                  <td colSpan={1 + data.decks.length}>
                    <SectionEmpty className="px-4 py-6 text-center">Nobody matches.</SectionEmpty>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

