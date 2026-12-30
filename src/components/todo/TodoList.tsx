"use client";

// To do (1.29.10): everything that waits on this person, most pressing
// first. A row is the kind's icon, the title, one line of what it is, when
// it is due and one button; the first row's is the primary. Under Policies
// the rows stand in their sets, as My policies had them.

import Link from "next/link";
import { ArrowRight, ClipboardCheck, CircleCheckBig, StickyNote } from "lucide-react";
import { Card } from "@/components/Card";
import { buttonClass } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { Eyebrow } from "@/components/Heading";
import { EmptyState, SectionEmpty } from "@/components/form";
import { ListFilter } from "@/components/ListFilter";
import { useFormatDate } from "@/components/SettingsProvider";
import { text, useListParam } from "@/lib/use-list-state";
import { KIND_LABEL, dueChipFor, type TodoItem, type TodoKind } from "@/lib/todo-shared";
import { KindIcon, KindSwitch, useKind } from "./kinds";

/** The filter box appears above this many rows (STYLEGUIDE §Tables). */
const FILTER_FROM = 10;

/** Rows under their set's heading, in the set's order; the ones in no set last, without one. */
function bySet(items: TodoItem[]): { label: string | null; rows: TodoItem[] }[] {
  const groups = new Map<string, TodoItem[]>();
  const rest: TodoItem[] = [];
  for (const i of items) {
    if (i.set) groups.set(i.set.label, [...(groups.get(i.set.label) ?? []), i]);
    else rest.push(i);
  }
  const out: { label: string | null; rows: TodoItem[] }[] = [...groups].map(([label, rows]) => ({
    label,
    rows: rows.sort((a, b) => a.set!.position - b.set!.position),
  }));
  if (rest.length) out.push({ label: null, rows: rest });
  return out;
}

export function TodoList({ items, kinds, reviews, done }: { items: TodoItem[]; kinds: TodoKind[]; reviews: number; done: number }) {
  const { kind, choice, choose } = useKind(kinds);
  const [q, setQ] = useListParam("q", text());
  const ofKind = kind ? items.filter((i) => i.kind === kind) : items;
  const needle = q.trim().toLowerCase();
  const shown = needle ? ofKind.filter((i) => `${i.title} ${i.detail} ${i.set?.name ?? ""}`.toLowerCase().includes(needle)) : ofKind;
  // Sets are a policy's own order; mixed with training, what is due comes first.
  const groups = kind === "policy" || (kinds.length === 1 && kinds[0] === "policy") ? bySet(shown) : [{ label: null, rows: shown }];
  const first = groups[0]?.rows[0]?.key;

  return (
    <>
      {(kinds.length > 1 || ofKind.length > FILTER_FROM) && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <KindSwitch kinds={kinds} choice={choice} choose={choose} />
          {ofKind.length > FILTER_FROM && (
            <ListFilter value={q} onChange={setQ} label="Filter to-dos" noun="to-dos" shown={shown.length} total={ofKind.length} className="flex-1" />
          )}
        </div>
      )}

      {ofKind.length === 0 ? (
        <EmptyState
          icon={<CircleCheckBig />}
          title="You're up to date"
          body={
            items.length > 0
              ? "Nothing of this kind waits on you."
              : "Policies to confirm, training and requests that need your decision show up here, with their due dates."
          }
          action={items.length === 0 && done > 0 ? { href: "/todo/done", label: "See what you've done" } : undefined}
        />
      ) : shown.length === 0 ? (
        <SectionEmpty>No to-dos match your filter.</SectionEmpty>
      ) : (
        <Card padding="none">
          {groups.map((g) => (
            <section key={g.label ?? "rest"} aria-label={g.label ?? "To do"} className="border-b border-slate-100 last:border-b-0">
              {g.label && (
                <Eyebrow as="h2" className="border-b border-slate-100 bg-canvas px-4 py-2">
                  {g.label}
                </Eyebrow>
              )}
              <ul className="divide-y divide-slate-100">
                {g.rows.map((i) => (
                  <Row key={i.key} item={i} primary={i.key === first} />
                ))}
              </ul>
            </section>
          ))}
        </Card>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-500">
        {items.length > 0 && !needle && !kind && <span>Finish these and you&apos;re up to date.</span>}
        {reviews > 0 && (
          <Link href="/review" className="link font-medium">
            {reviews} {reviews === 1 ? "change" : "changes"} to documents {reviews === 1 ? "waits" : "wait"} in Review
          </Link>
        )}
        {kinds.includes("policy") && (
          <Link href="/compliance/person/me" className="inline-flex items-center gap-1.5 font-medium text-compass-700 hover:underline print:hidden">
            <ClipboardCheck className="h-4 w-4" aria-hidden />
            Your record
          </Link>
        )}
      </div>
    </>
  );
}

function Row({ item: i, primary }: { item: TodoItem; primary: boolean }) {
  // A deadline is a day the workspace set: its day there, wherever the reader is (lib/format formatDue).
  const due = useFormatDate().due;
  const chip = dueChipFor(i);
  return (
    <li className="flex items-start gap-3 px-4 py-3 sm:items-center">
      <KindIcon kind={i.kind} />
      <div className="min-w-0 flex-1">
        <Link href={i.href} className="block break-words text-sm font-semibold text-slate-800 hover:text-compass-700 sm:truncate">
          {i.title}
        </Link>
        <p className="text-xs text-slate-500">
          {KIND_LABEL[i.kind]} · {i.detail}
          {/* On a phone the title gets the row, so the date is said here. */}
          {chip && <span className={`sm:hidden ${chip.tone === "error" ? "font-semibold text-red-600" : ""}`}> · {chip.label}</span>}
        </p>
        {i.again && <p className="text-xs font-medium text-amber-700">{i.again}</p>}
        {i.note && (
          <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-600">
            <StickyNote className="mt-px h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
            <span className="min-w-0 whitespace-pre-line break-words">
              <span className="font-semibold">{i.note_by}:</span> {i.note}
            </span>
          </p>
        )}
      </div>
      {chip && (
        <span className={chipClass(chip.tone, "md", "max-sm:hidden")} data-tt={`Due ${due(i.due_at)}`}>
          <span className="sr-only">Due: </span>
          {chip.label}
        </span>
      )}
      <Link href={i.href} aria-label={`${i.action} ${i.title}`} className={buttonClass(primary ? "primary" : "secondary", "sm", "shrink-0")}>
        {i.action}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </li>
  );
}
