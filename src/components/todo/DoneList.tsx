"use client";

// Done (1.29.10): what this person confirmed, completed and decided, newest
// first. Only a list: the evidence behind a confirmation is on their record.

import Link from "next/link";
import { Award, Check, CircleCheckBig, ClipboardCheck, X } from "lucide-react";
import { Card } from "@/components/Card";
import { iconButtonClass } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { EmptyState, SectionEmpty } from "@/components/form";
import { ListFilter } from "@/components/ListFilter";
import { useFormatDate } from "@/components/SettingsProvider";
import { text, useListParam } from "@/lib/use-list-state";
import { KIND_LABEL, type DoneItem, type TodoKind } from "@/lib/todo-shared";
import { KindIcon, KindSwitch, useKind } from "./kinds";

const FILTER_FROM = 10;

export function DoneList({ items, kinds }: { items: DoneItem[]; kinds: TodoKind[] }) {
  const { kind, choice, choose } = useKind(kinds);
  const [q, setQ] = useListParam("q", text());
  const fmt = useFormatDate();
  const ofKind = kind ? items.filter((i) => i.kind === kind) : items;
  const needle = q.trim().toLowerCase();
  const shown = needle ? ofKind.filter((i) => `${i.title} ${i.detail}`.toLowerCase().includes(needle)) : ofKind;

  return (
    <>
      {(kinds.length > 1 || ofKind.length > FILTER_FROM) && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <KindSwitch kinds={kinds} choice={choice} choose={choose} />
          {ofKind.length > FILTER_FROM && (
            <ListFilter value={q} onChange={setQ} label="Filter what you've done" noun="to-dos" shown={shown.length} total={ofKind.length} className="flex-1" />
          )}
        </div>
      )}
      {ofKind.length === 0 ? (
        <EmptyState icon={<CircleCheckBig />} title="Nothing done yet" body="What you confirm, complete and decide is listed here." />
      ) : shown.length === 0 ? (
        <SectionEmpty>Nothing matches your filter.</SectionEmpty>
      ) : (
        <Card padding="none">
          <ul className="divide-y divide-slate-100" aria-label="Done">
            {shown.map((i) => (
              <li key={i.key} className="flex items-center gap-3 px-4 py-3">
                <KindIcon kind={i.kind} />
                <div className="min-w-0 flex-1">
                  <Link href={i.href} className="block break-words text-sm font-semibold text-slate-800 hover:text-compass-700 sm:truncate">
                    {i.title}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {KIND_LABEL[i.kind]}
                    {i.detail && ` · ${i.detail}`}
                    <span className="sm:hidden">
                      {" "}
                      · {i.outcome} {fmt.date(i.done_at)}
                    </span>
                  </p>
                </div>
                <span className={chipClass(i.outcome === "Declined" || i.outcome === "Waived" ? "neutral" : "ok", "md", "max-sm:hidden")}>
                  {i.outcome === "Declined" ? <X className="h-3 w-3" aria-hidden /> : <Check className="h-3 w-3" aria-hidden />}
                  {i.outcome} {fmt.date(i.done_at)}
                </span>
                {i.certificate && (
                  <Link href={i.certificate} data-tt="View certificate" aria-label={`Certificate for ${i.title}`} className={iconButtonClass("quiet", "sm")}>
                    <Award aria-hidden />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {kinds.includes("policy") && (
        <p className="mt-4 text-sm">
          <Link href="/compliance/person/me" className="inline-flex items-center gap-1.5 font-medium text-compass-700 hover:underline print:hidden">
            <ClipboardCheck className="h-4 w-4" aria-hidden />
            Your record
          </Link>
        </p>
      )}
    </>
  );
}
