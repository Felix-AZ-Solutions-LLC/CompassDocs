"use client";

// One suggestion to answer (1.29.13). Whoever sent it hears back: "Thanks,
// done." when the reviewer writes nothing, their own words when they do.
// Closing one without a word is behind More, and says so.

import Link from "next/link";
import { BellOff, Check, Pencil, X } from "lucide-react";
import { Button } from "@/components/Button";
import { MoreMenu } from "@/components/MoreMenu";
import { RelativeTime } from "@/components/RelativeTime";
import { toast } from "@/components/Toasts";
import { SUGGESTION_THANKS, type SuggestionDetail } from "@/lib/review-shared";
import { PaneCard, useDecision, useNote, type PaneActions } from "./pane";

export function SuggestionPane({ detail: sg, ...actions }: { detail: SuggestionDetail } & PaneActions) {
  const words = useNote(`suggestions-${sg.id}`);
  const { busy, send } = useDecision(actions);
  const title = sg.document?.title || sg.proposed_title || "A new document";

  async function answer(which: "accept" | "dismiss", tell = true) {
    if (which === "dismiss" && tell && sg.tells && !words.need(`Say why, so ${sg.author_name} knows. To close it without a word, use More.`)) return;
    const res = await send(which, `/api/suggestions/${sg.id}`, "PATCH", { action: which, ...(tell && words.note ? { reply: words.note } : {}) });
    if (!res) return;
    toast("ok", sg.tells && tell ? `Answered. ${sg.author_name} is told.` : which === "accept" ? "Marked done." : "Closed.");
    words.draft.clear();
    actions.onDone();
  }

  return (
    <PaneCard
      label={title}
      headingRef={actions.headingRef}
      about={
        <>
          Suggested by {sg.own ? "you" : sg.author_name}, <RelativeTime value={sg.created_at} />
          {sg.document && (
            <>
              {" "}
              · {sg.document.space} ·{" "}
              <Link href={`/doc/${sg.document.id}`} className="link">
                Open the document
              </Link>
            </>
          )}
        </>
      }
    >
      {sg.document && sg.proposed_title && sg.proposed_title !== sg.document.title && <p className="text-sm text-slate-700">New title: {sg.proposed_title}</p>}
      <blockquote className="whitespace-pre-wrap break-words border-l-2 border-slate-300 pl-3 text-sm text-slate-800">{sg.body}</blockquote>
      <div className="space-y-3 border-t border-slate-200 pt-4">
        {sg.tells ? (
          words.field(`Answer to ${sg.author_name}`, `It goes to them by bell and email. Left empty, Mark done says “${SUGGESTION_THANKS}”`, SUGGESTION_THANKS)
        ) : (
          <p className="text-sm text-slate-500">{sg.own ? "You suggested this yourself, so nobody is told." : `${sg.author_name} no longer has an account here, so nobody is told.`}</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={<Check />} busy={busy === "accept"} disabled={busy !== ""} onClick={() => void answer("accept")}>
            Mark done
          </Button>
          <Button variant="secondary" icon={<X />} busy={busy === "dismiss"} disabled={busy !== ""} onClick={() => void answer("dismiss")}>
            Dismiss
          </Button>
          {sg.document?.can_edit && (
            <Button variant="ghost" icon={<Pencil />} href={`/doc/${sg.document.id}/edit`}>
              Edit the document
            </Button>
          )}
          {sg.tells && (
            <MoreMenu
              name="this suggestion"
              variant="bordered"
              size="md"
              disabled={busy !== ""}
              items={[{ key: "quiet", label: `Dismiss without telling ${sg.author_name}`, icon: <BellOff />, onClick: () => void answer("dismiss", false) }]}
            />
          )}
        </div>
      </div>
    </PaneCard>
  );
}
