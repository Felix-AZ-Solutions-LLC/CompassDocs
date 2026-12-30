"use client";

// What people say is wrong, for whoever edits the directory (1.29.12): on the person's profile, and all of them at
// the top of Settings → Directory. One click puts a detail in; one that a sync writes is corrected at its source; a
// no carries a reason. Whoever suggested it hears back.

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, MessageSquareWarning } from "lucide-react";
import { Button } from "@/components/Button";
import { promptDialog } from "@/components/Dialog";
import { RelativeTime } from "@/components/RelativeTime";
import { toast } from "@/components/Toasts";
import { MAX_ANSWER, type Correction, type CorrectionAnswer } from "@/lib/directory-corrections-shared";

export function Corrections({
  list,
  named = false,
  editHref,
  onEdit,
  onAnswered,
}: {
  list: Correction[];
  /** Say whose detail each one is: a list about several people. */
  named?: boolean;
  /** Where one that takes more than a click is made. */
  editHref?: (personId: number) => string | undefined;
  /** The editor is on this page: open it here instead. */
  onEdit?: (personId: number) => void;
  /** One was answered, or was gone: read the list, and the person, again. */
  onAnswered: () => void;
}) {
  const [busy, setBusy] = useState(0);
  if (!list.length) return null;

  async function answer(c: Correction, action: CorrectionAnswer) {
    let reason: string | null = "";
    if (action === "decline") {
      reason = await promptDialog({
        title: `Why not?`,
        body: `${c.by} gets your answer.`,
        label: "Your answer",
        placeholder: "That number is the fax.",
        validate: (v) => (v.trim().length > MAX_ANSWER ? `Up to ${MAX_ANSWER} characters.` : undefined),
        confirmLabel: "Send answer",
      });
      if (reason === null) return;
    }
    setBusy(c.id);
    const res = await fetch(`/api/admin/directory/corrections/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...(action === "accept" ? { now: c.now_raw } : {}), ...(reason ? { answer: reason } : {}) }),
    }).catch(() => null);
    setBusy(0);
    if (!res?.ok) {
      const said = (await res?.json().catch(() => null)) as { error?: string } | null;
      toast("error", said?.error || "Couldn't send the answer. Check your connection and try again.");
      // Changed or answered by somebody else: show what is true now.
      if (res) onAnswered();
      return;
    }
    toast("ok", action === "accept" ? `${c.label} is corrected. ${c.by} has been told.` : `${c.by} has been told.`);
    onAnswered();
  }

  return (
    <section id="corrections" aria-label="Suggested corrections" className="scroll-mt-6 rounded-lg border border-slate-200 bg-surface p-4">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
        <MessageSquareWarning className="h-4 w-4 text-compass-600" aria-hidden /> Suggested corrections <span className="font-normal text-slate-500">({list.length})</span>
      </h2>
      <ul className="mt-1 divide-y divide-slate-100">
        {list.map((c) => {
          const edit = c.how === "edit" ? editHref?.(c.person_id) : undefined;
          const about = `${c.person_name}: ${c.label}`;
          return (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 text-sm">
              <div className="min-w-0 flex-1 basis-56">
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 wrap-anywhere">
                  {named && <Link href={`/directory/${c.person_id}`} className="font-medium text-compass-700 hover:underline">{c.person_name}</Link>}
                  <span className="text-slate-500">{c.label}</span>
                  {c.suggested && (
                    <>
                      <span className="text-slate-500 line-through"><span className="sr-only">now </span>{c.now || "(empty)"}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                      <span className="font-medium text-slate-900"><span className="sr-only">should be </span>{c.suggested}</span>
                    </>
                  )}
                </p>
                {c.note && <p className="mt-0.5 whitespace-pre-line text-slate-700 wrap-anywhere">{c.note}</p>}
                <p className="mt-0.5 text-xs text-slate-500">
                  {c.by} · <RelativeTime value={c.at} />
                  {c.was !== undefined && ` · It said ${c.was || "nothing"} then`}
                  {c.how === "source" && ` · Comes from ${c.from}: correct it there, then choose Done`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {c.how === "accept" ? (
                  <Button size="sm" disabled={busy === c.id} onClick={() => answer(c, "accept")} aria-label={`Put it in: ${about}`}>Put it in</Button>
                ) : (
                  <>
                    {onEdit && c.how === "edit" && <Button size="sm" variant="secondary" onClick={() => onEdit(c.person_id)} aria-label={`Edit ${c.person_name}`}>Edit</Button>}
                    {edit && <Button size="sm" variant="secondary" href={edit} aria-label={`Edit ${c.person_name}`}>Edit</Button>}
                    <Button size="sm" variant="secondary" disabled={busy === c.id} onClick={() => answer(c, "done")} aria-label={`Done: ${about}`}>Done</Button>
                  </>
                )}
                <Button size="sm" variant="ghost" disabled={busy === c.id} onClick={() => answer(c, "decline")} aria-label={`Not this one: ${about}`}>Not this one</Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
