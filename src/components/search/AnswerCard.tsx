"use client";

// What the AI answered on the search page, and what was asked after it
// (1.29.6): the answer with its sources, Copy, "Was this right?", and one box
// for a follow-up. The words live in lib/kept-answers, for this tab only.

import { useState } from "react";
import Link from "next/link";
import { RefreshCw, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button, buttonClass, iconButtonClass } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { CopyButton } from "@/components/CopyButton";
import { TextInput } from "@/components/form";
import { MarkdownView } from "@/components/MarkdownView";
import { AiPlanLine } from "@/components/plan/AiPlan";
import { Spinner } from "@/components/Spinner";
import { useAction } from "@/lib/use-action";
import { askQuestion, rateTurn, type Thread, type Turn } from "@/lib/kept-answers";
import { filtersOf, parseSearchQuery } from "@/lib/search-query";
import type { AiAnswer, AiPerson } from "@/lib/ai";
import { Failed } from "./Failed";

const FOLLOW_UP_MAX = 500;

/** The answer as it goes into an email: without "[Doc 1]", which means nothing there, and with the documents it came from. */
export function answerToCopy(a: Pick<AiAnswer, "answer" | "sources">, origin: string): string {
  const text = a.answer.replace(/ ?\[(?:Doc \d+|Directory)(?:,\s*(?:Doc \d+|Directory))*\]/g, "").trim();
  // The documents the answer names; all it was given when it names none.
  const cited = a.sources.filter((_, i) => new RegExp(`\\bDoc ${i + 1}\\b`).test(a.answer));
  const from = (cited.length ? cited : a.sources).map((s) => `${s.title}: ${origin}/doc/${s.id}`);
  return from.length ? `${text}\n\nFrom:\n${from.join("\n")}` : text;
}

function People({ people }: { people: AiPerson[] }) {
  if (!people.length) return null;
  return (
    <div className="mt-4 border-t border-compass-100 pt-3">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">From the people directory</div>
      <div className="flex flex-wrap gap-2">
        {people.map((p) => (
          <Link key={p.id} href={`/directory/${p.id}`} className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-surface px-3 py-2 hover:border-compass-300">
            {p.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.photo} alt="" className="h-8 w-8 rounded-full object-cover" />
            ) : (
              <span className="grid h-8 w-8 place-items-center rounded-full bg-compass-100 text-xs font-semibold text-compass-700" aria-hidden>
                {p.name
                  .split(/\s+/)
                  .map((w) => w[0])
                  .slice(0, 2)
                  .join("")}
              </span>
            )}
            <span className="text-sm">
              <span className="block font-medium text-slate-800">{p.name}</span>
              <span className="block text-xs text-slate-500">{[p.title, p.department].filter(Boolean).join(" · ")}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function Answered({ user, q, turn, index, onAgain }: { user: number; q: string; turn: Turn; index: number; onAgain?: () => void }) {
  const { run, busy } = useAction();
  const answer = turn.answer!;
  const asked = answer.asked;
  const byAi = answer.mode === "ai" && !answer.pausedUntil;
  const rate = (helpful: boolean) => {
    const next = turn.helpful === helpful ? null : helpful;
    void run(
      "rate",
      async () => {
        const res = await fetch("/api/ai-search/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ asked, helpful: next }) });
        if (res.ok) rateTurn(user, q, index, next);
        return res;
      },
      { fallback: "Couldn't save that. Try again in a moment.", refresh: false }
    );
  };
  const thumb = (on: boolean) => iconButtonClass("bordered", "sm", on ? "border-compass-300! bg-compass-50! text-compass-700!" : "");
  return (
    <>
      {/* 1.22.0 (design D3): paused at the plan's AI cap: the pause in place of an answer, once, in the
          reader's words, then the keyword matches (which cost nothing). Else past the allowance (admins only). */}
      {answer.pausedUntil && (
        <>
          <AiPlanLine pausedUntil={answer.pausedUntil} className="mb-3" />
          <p className="mb-2 text-xs text-slate-500">Here are the keyword matches instead, which don't use AI.</p>
        </>
      )}
      <MarkdownView content={answer.answer} modelOutput citations={answer.sources.map((s) => ({ href: `/doc/${s.id}`, title: s.title }))} />
      {!answer.pausedUntil && <AiPlanLine className="mt-3" />}
      <People people={answer.people ?? []} />
      {answer.sources.length > 0 && (
        <div className="mt-4 border-t border-compass-100 pt-3">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Sources</div>
          <div className="flex flex-wrap gap-2">
            {answer.sources.map((s, i) => (
              <Link key={s.id} href={`/doc/${s.id}`} className="rounded-lg border border-slate-200 bg-surface px-3 py-1 text-sm text-slate-600 hover:border-compass-300 hover:text-compass-700">
                {byAi && (
                  <span aria-hidden className="mr-1.5 text-xs font-semibold text-slate-500">
                    {i + 1}
                  </span>
                )}
                {s.title}
              </Link>
            ))}
          </div>
        </div>
      )}
      {byAi && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <CopyButton text={() => answerToCopy(answer, window.location.origin)} label="Copy answer" />
          {onAgain && (
            <button type="button" onClick={onAgain} className={buttonClass("ghost", "sm")}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Ask again
            </button>
          )}
          {asked != null && (
            <span className="ml-auto flex items-center gap-1.5 text-xs text-slate-500" role="group" aria-label="Was this right?">
              <span aria-live="polite">{turn.helpful == null ? "Was this right?" : turn.helpful ? "Thanks." : "Thanks. It shows in Analytics, for the people who look after your documents."}</span>
              <button type="button" onClick={() => rate(true)} disabled={busy} aria-pressed={turn.helpful === true} aria-label="Yes, this is right" data-tt="Right" className={thumb(turn.helpful === true)}>
                <ThumbsUp aria-hidden />
              </button>
              <button type="button" onClick={() => rate(false)} disabled={busy} aria-pressed={turn.helpful === false} aria-label="No, this isn't right" data-tt="Not right" className={thumb(turn.helpful === false)}>
                <ThumbsDown aria-hidden />
              </button>
            </span>
          )}
        </div>
      )}
    </>
  );
}

export function AnswerCard({ user, thread }: { user: number; thread: Thread }) {
  const [next, setNext] = useState("");
  const { q, turns } = thread;
  const filters = filtersOf(q);
  const last = turns[turns.length - 1];
  const asking = !last.answer && !last.failure;
  const again = (i: number) => void askQuestion(user, q, turns[i].question, { filters, turns: turns.slice(0, i) });
  // A follow-up needs an answer from the AI to follow.
  const canFollow = turns.some((t) => t.answer?.mode === "ai" && !t.answer.pausedUntil);

  function follow(e: React.FormEvent) {
    e.preventDefault();
    const question = parseSearchQuery(next).text;
    if (!question || asking) return;
    setNext("");
    void askQuestion(user, q, question, { filters, turns: turns.filter((t) => t.answer) });
  }

  return (
    <section aria-label="Answer" className="mb-6 rounded-xl border border-compass-200 dark:border-compass-500/40 bg-linear-to-br from-compass-50/70 to-surface p-4 shadow-xs sm:p-5">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-compass-700">
        <Sparkles className="h-4 w-4" aria-hidden /> Answer
        {last.answer?.mode === "fallback" && <span className={chipClass("neutral")}>keyword mode</span>}
      </h2>
      <p className="sr-only" role="status">
        {asking ? "Reading your documents." : last.answer ? "The answer is ready." : ""}
      </p>
      {turns.map((t, i) => (
        <div key={i} className={i ? "mt-5 border-t border-compass-200 pt-4 dark:border-compass-500/40" : ""}>
          {i > 0 && <h3 className="mb-2 text-sm font-semibold text-slate-800">{t.question}</h3>}
          {t.answer ? (
            <Answered user={user} q={q} turn={t} index={i} onAgain={i === turns.length - 1 ? () => again(i) : undefined} />
          ) : t.failure ? (
            <Failed failure={t.failure} back={{ q, ask: i === 0 }} onRetry={() => again(i)} />
          ) : (
            <div className="flex items-center gap-2 py-3 text-slate-500">
              <Spinner /> Reading your documents…
            </div>
          )}
        </div>
      ))}
      {canFollow && (
        <form onSubmit={follow} className="mt-4 flex gap-2">
          <TextInput value={next} onChange={(e) => setNext(e.target.value)} maxLength={FOLLOW_UP_MAX} aria-label="Ask a follow-up" placeholder="Ask a follow-up…" autoComplete="off" enterKeyHint="send" className="min-w-0 flex-1" />
          <Button type="submit" variant="secondary" disabled={!next.trim() || asking}>
            Ask
          </Button>
        </form>
      )}
    </section>
  );
}
