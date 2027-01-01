"use client";

// Confirm the whole handbook (1.18.0): the list of every policy with where
// it stands for the reader, then the one confirmation card (ConfirmCard,
// 1.39.0) with the handbook's statement, the typed signature when one is
// asked, and the button that confirms every policy still waiting.
//
// A policy that asks to be confirmed in its own words (its own
// confirmation statement, not the handbook's sentence) is listed under the
// statement: the one press covers the handbook's statement and every listed
// one, and each listed policy's row stores its own words (lib/handbook-confirm).
//
// The statement printed beside the button is the question; the button does
// not open a dialog (STYLEGUIDE §Feedback, "An attestation whose statement
// is printed beside the button is the question"), and pressing it is the
// `agreed` the route asks for. The POST carries the version each
// outstanding policy showed here, and the statement and contents
// fingerprint the page was drawn with, so a policy that changed meanwhile,
// or contents that changed under the statement, answer 409 {stale} and the
// page refreshes into them instead of recording a confirmation of words
// nobody saw.
//
// The done state is a sentence in the same card ("You confirmed this
// handbook on …") with the reader's record under it; the toast is the
// announcement and focus moves to the card.

import { useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmCard, STATEMENT_TEXT, type Signed } from "@/components/confirm/ConfirmCard";
import { CardTitle } from "@/components/Heading";
import { MarkdownView } from "@/components/MarkdownView";
import { useFormatDate } from "@/components/SettingsProvider";
import { toast } from "@/components/Toasts";
import { useAction } from "@/lib/use-action";
import {
  confirmItemPrefix,
  confirmListTitle,
  confirmStale,
  confirmedToast,
  confirmsLine,
  countsLine,
  ownStatementsIntro,
  signatureReason,
} from "@/lib/handbook-confirm-shared";
import { handbookTypeCounts } from "@/lib/handbook-shared";
import type { ConfirmResult, HandbookConfirmView } from "@/lib/handbook-confirm-shared";
import { StandingChip } from "./StandingChip";

export function HandbookConfirm({ view, readerName }: { view: HandbookConfirmView; readerName: string }) {
  const fmt = useFormatDate();
  const router = useRouter();
  const { run, isBusy } = useAction();
  const card = useRef<HTMLElement>(null);

  const { handbook, items, counts, signature } = view;
  const own = view.own_statements;
  const base = `/handbooks/${handbook.id}`;
  const busy = isBusy("confirm");
  // What the handbook holds and what is waiting, by kind (1.18.2): a handbook
  // of policies only reads exactly as before; SOPs and mixes are named.
  const mix = handbookTypeCounts(items);
  const waiting = items.filter((i) => i.standing === "to_confirm" || i.standing === "updated");
  const stale = confirmStale(mix);

  async function confirm(signed: Signed): Promise<boolean> {
    const outcome: { stale: boolean; result: ConfirmResult | null } = { stale: false, result: null };
    // Every outstanding policy at the version this page showed.
    const versions = Object.fromEntries(
      items
        .filter((i) => (i.standing === "to_confirm" || i.standing === "updated") && i.version_id !== null)
        .map((i) => [i.doc_id, i.version_id])
    );
    const ok = await run(
      "confirm",
      async () => {
        const res = await fetch(`/api/handbooks/${handbook.id}/confirm`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            agreed: true,
            versions,
            // The sentence above the button and the contents it was drawn
            // for: the server compares both with its own before writing,
            // so a change since (a document added, a type changed) answers
            // stale instead of storing words this page never showed.
            statement: view.statement,
            fingerprint: handbook.fingerprint,
            ...(signature.required
              ? { signed_name: signed.name, ...(signature.local_account ? { password: signed.password } : {}) }
              : {}),
          }),
        });
        if (res.status === 409) {
          const data = (await res.json().catch(() => ({}))) as { stale?: boolean; error?: string };
          // The house sentence for a stale page, through the same toast
          // path as every other failure; the refresh below makes it true.
          if (data?.stale) outcome.stale = true;
          return new Response(JSON.stringify({ error: data?.stale ? stale : data?.error }), {
            status: 409,
            headers: { "content-type": "application/json" },
          });
        }
        if (res.ok) {
          outcome.result = (await res.json().catch(() => null)) as ConfirmResult | null;
          // A policy that changed between the check and its own write:
          // the others are recorded; say so and show what changed.
          if (outcome.result && outcome.result.stale.length > 0) {
            outcome.stale = true;
            return new Response(JSON.stringify({ error: stale }), {
              status: 409,
              headers: { "content-type": "application/json" },
            });
          }
        }
        return res;
      },
      // No fixed ok sentence: the toast below carries the count.
      { fallback: "Couldn't record your confirmation." }
    );
    if (outcome.stale) {
      router.refresh();
      return false;
    }
    if (ok && outcome.result) {
      toast("ok", confirmedToast(outcome.result));
      card.current?.focus({ preventScroll: true });
    }
    return ok;
  }

  return (
    <div className="space-y-5">
      <Card padding="none">
        {/* The card's own header row (Card's recipe), so the count line can
            wrap under the title on a phone and the title is this page's h2. */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-slate-100 px-4 py-3">
          <CardTitle as="h2" className="">
            {confirmListTitle(items)}
          </CardTitle>
          <p className="text-sm text-slate-500">{countsLine(counts)}</p>
        </div>
        <ol className="divide-y divide-slate-100">
          {items.map((i) => (
            <li key={i.doc_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
              <Link
                href={`${base}/${i.doc_id}`}
                className="min-w-0 flex-1 text-sm font-medium text-slate-800 hover:text-compass-700 hover:underline"
              >
                <span className="sr-only">{confirmItemPrefix(mix, i.number, i.type)}</span>
                {i.title}
              </Link>
              <StandingChip standing={i.standing} />
            </li>
          ))}
        </ol>
      </Card>

      <ConfirmCard
        what="handbook"
        cardRef={card}
        done={view.confirmed ? { sentence: `You confirmed this handbook on ${fmt.dateTime(view.confirmed.at)}.` } : null}
        statement={view.statement}
        lines={[confirmsLine(counts.outstanding, handbookTypeCounts(waiting))]}
        more={
          own.length > 0 && (
            // Under the statement: the button covers these too.
            <div className="mt-4 w-full max-w-md text-left text-sm text-slate-600">
              <p>{ownStatementsIntro(handbookTypeCounts(items.filter((i) => own.some((o) => o.doc_id === i.doc_id))))}</p>
              <ul className="mt-2 space-y-2.5">
                {own.map((o) => (
                  <li key={o.doc_id} className="border-l-2 border-slate-200 pl-3">
                    <p className="font-medium text-slate-800">{o.title}</p>
                    <div className={`mt-0.5 ${STATEMENT_TEXT}`}>
                      <MarkdownView content={o.statement} docKey={`hb-own-statement-${o.doc_id}`} inline />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )
        }
        signature={signature.required ? { readerName, localAccount: signature.local_account, why: signatureReason(signature) } : null}
        busy={busy}
        onConfirm={confirm}
        foot={
          <Button variant={view.confirmed ? "secondary" : "ghost"} href={base} className="mt-4">
            Back to the handbook
          </Button>
        }
      />
    </div>
  );
}
