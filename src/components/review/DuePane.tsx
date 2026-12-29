"use client";

// One document whose review date has come (1.29.13): its text, when somebody
// last checked it, and "Still correct".

import { Check, Pencil } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/Button";
import { MarkdownView } from "@/components/MarkdownView";
import { useFormatDate } from "@/components/SettingsProvider";
import type { DueDetail } from "@/lib/review-shared";
import { PaneCard, TextBox, type PaneActions } from "./pane";

export function DuePane({ detail: d, busy, onStillCorrect, headingRef }: { detail: DueDetail; busy: boolean; onStillCorrect: () => void } & Pick<PaneActions, "headingRef">) {
  const fmt = useFormatDate();
  return (
    <PaneCard
      label={d.title}
      headingRef={headingRef}
      about={
        <>
          Due {fmt.due(d.due_at)}, every {d.interval_days} days · {d.space} ·{" "}
          <Link href={`/doc/${d.id}`} className="link">
            Open the document
          </Link>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        {d.last_reviewed_at ? `Last checked by ${d.last_reviewed_by || "someone"} on ${fmt.date(d.last_reviewed_at)}.` : "Nobody has checked it yet."} Last edited on {fmt.date(d.updated_at)}.
      </p>
      <TextBox label="The document">
        <div className="p-4">
          <MarkdownView content={d.content} docKey={`review-due-${d.id}`} checklistProgress={false} />
        </div>
      </TextBox>
      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
        {d.can ? (
          <Button icon={<Check />} busy={busy} onClick={onStillCorrect}>
            Still correct
          </Button>
        ) : (
          <p className="text-sm text-slate-500">Someone who looks after reviews in this space checks it.</p>
        )}
        {d.can_edit && (
          <Button variant="secondary" icon={<Pencil />} href={`/doc/${d.id}/edit`}>
            Edit
          </Button>
        )}
      </div>
    </PaneCard>
  );
}
