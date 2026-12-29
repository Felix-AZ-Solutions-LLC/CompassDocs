"use client";

// The front door's client pieces (1.23.0, design sheet Direction C):
//
//   AnswerCard       the assistant's answer above the search results: a
//                    labelled region with an sr-only "AI-generated" note,
//                    numbered citations (each a link to its public article),
//                    "Did this answer it?" Yes / No (aria-pressed, a live
//                    "Thanks"), "Raise a request with this answer" and the
//                    disclaimer. Off, paused, capped, limited or with no
//                    article to answer from, it draws nothing at all: the
//                    page is plain search (a silent fallback). It asks by
//                    itself only after a search submitted on the page (a
//                    same-tab flag, ASK_FLAG_KEY); a `q` from a link gets
//                    "Ask the assistant" instead, so a crafted link can't
//                    make the branded card speak on its own.
//   ArticleFeedback  "Was this helpful?" on an article: counts only, no
//                    personal data; No offers a request with the article
//                    already linked.
//   CheckedAgo       "checked 1 min ago" in the reader's clock.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquarePlus, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button, buttonClass } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { citationParts, type AnswerSource } from "@/lib/helpdesk/help-front-shared";
import { DocToc, TocPlacementContext, type TocPlacement } from "@/components/DocToc";
import { ArticleLink } from "./HelpBits";
import { saveRequestDraft } from "./draft";
import { useDraftOwner } from "@/components/drafts/DraftOwner";
import { forgetTypedHere, typedHere } from "./ask-flag";

export function CheckedAgo({ at }: { at: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const mins = now === null ? 0 : Math.max(0, Math.round((now - new Date(at).getTime()) / 60_000));
  return <span suppressHydrationWarning>{mins < 1 ? "checked just now" : mins === 1 ? "checked 1 min ago" : `checked ${mins} min ago`}</span>;
}

interface Answer {
  kind: "answer";
  id: number;
  token: string;
  paragraphs: string[];
  sources: AnswerSource[];
  disclaimer: string;
}

type Vote = "yes" | "no" | null;

export function AnswerCard({ q, canRaise, disclaimer }: { q: string; canRaise: boolean; disclaimer: string }) {
  const router = useRouter();
  const { owner } = useDraftOwner();
  // "idle": nothing asked yet (the server render, and a `q` from a link): the card offers Ask.
  const [state, setState] = useState<"idle" | "loading" | "done" | "gone">("idle");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [vote, setVote] = useState<Vote>(null);
  // Bumped by the card's own Ask: a person on this page asked.
  const [askedHere, setAskedHere] = useState(0);

  useEffect(() => {
    const question = q.trim();
    if (question.length < 3) {
      setState("gone");
      return;
    }
    // Only a search submitted on the page (this tab, just now) or the card's Ask: never a link's q alone.
    if (!askedHere && !typedHere(question)) {
      setState("idle");
      return;
    }
    setState("loading");
    setAnswer(null);
    setVote(null);
    // No guard ref: in development StrictMode runs this twice, and the first run's abort must not
    // leave the card waiting (the second run asks again; the flag stays until an answer lands).
    const ctl = new AbortController();
    (async () => {
      try {
        const res = await fetch("/support/api/help/answer", {
          method: "POST",
          signal: ctl.signal,
          credentials: "same-origin",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ q: question }),
        });
        const data = (await res.json().catch(() => ({}))) as Partial<Answer> & { kind?: string };
        if (ctl.signal.aborted) return;
        forgetTypedHere();
        if (res.ok && data.kind === "answer" && Array.isArray(data.paragraphs) && Array.isArray(data.sources) && data.sources.length) {
          setAnswer(data as Answer);
          setState("done");
        } else setState("gone");
      } catch {
        if (!ctl.signal.aborted) setState("gone");
      }
    })();
    return () => ctl.abort();
  }, [q, askedHere]);

  if (state === "gone") return null;
  if (state === "idle") {
    return (
      <section aria-labelledby="hc-answer-offer" className="hc-answer flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-3.5 print:hidden" data-testid="hc-answer-offer">
        <p id="hc-answer-offer" className="flex min-w-0 items-center gap-2 text-sm text-slate-700">
          <Sparkles className="h-4 w-4 shrink-0 text-compass-600" aria-hidden />
          Get an answer from our articles
        </p>
        <Button size="sm" icon={<Sparkles />} onClick={() => setAskedHere((n) => n + 1)}>
          Ask the assistant
        </Button>
      </section>
    );
  }
  if (state === "loading" || !answer) {
    return (
      <section aria-label="Answer" aria-busy="true" className="hc-answer rounded-xl border px-5 py-4 print:hidden" data-testid="hc-answer-loading">
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Sparkles className="h-4 w-4 animate-pulse text-compass-600" aria-hidden />
          Finding an answer in our articles…
        </p>
      </section>
    );
  }

  async function send(helpful: boolean) {
    if (!answer || vote) return;
    setVote(helpful ? "yes" : "no");
    try {
      await fetch("/support/api/help/answer/feedback", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: answer.id, token: answer.token, helpful }),
      });
    } catch {
      /* the thanks stands; a lost vote is a number, not a failure */
    }
  }

  function raise() {
    if (!answer) return;
    const lines = [
      q.trim(),
      "",
      "The Help Center's assistant suggested:",
      ...answer.paragraphs.map((p) => p.replace(/\[(\d+)\]/g, "[$1]")),
      "",
      ...answer.sources.map((s, i) => `[${i + 1}] ${s.title}: ${s.href}`),
    ];
    // localStorage for 30 minutes (help/draft): signed out, the sign-in link opens a new tab, and the draft must be there.
    saveRequestDraft({ subject: q.trim().slice(0, 120), body: lines.join("\n").slice(0, 4000) }, { owner: owner ?? undefined });
    router.push("/support/new?from=answer");
  }

  const n = answer.sources.length;
  return (
    <section aria-labelledby="hc-answer-title" className="hc-answer rounded-xl border px-5 py-4 print:border-slate-200" data-testid="hc-answer">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-compass-50 text-compass-700">
          <Sparkles className="h-4 w-4" aria-hidden />
        </span>
        <h2 id="hc-answer-title" className="min-w-0 flex-1 font-semibold text-slate-900">
          Answer from {n === 1 ? "1 Help Center article" : `${n} Help Center articles`}
          <span className="sr-only"> (AI-generated)</span>
        </h2>
        <span className={chipClass("label", "sm")} aria-hidden>
          AI
        </span>
      </div>
      <div className="mt-3 space-y-2 text-[0.95rem] leading-relaxed text-slate-700">
        {answer.paragraphs.map((p, i) => (
          <p key={i}>
            {citationParts(p).map((part, j) =>
              "text" in part ? (
                <span key={j}>{part.text}</span>
              ) : answer.sources[part.cite - 1] ? (
                <sup key={j} className="ml-0.5">
                  <ArticleLink
                    href={answer.sources[part.cite - 1].href}
                    className="rounded-sm bg-compass-50 px-1 text-[0.7rem] font-bold text-compass-700 no-underline hover:underline"
                  >
                    <span aria-hidden>{part.cite}</span>
                    <span className="sr-only">Source {part.cite}: {answer.sources[part.cite - 1].title}</span>
                  </ArticleLink>
                </sup>
              ) : null
            )}
          </p>
        ))}
      </div>
      <ol className="mt-3 list-decimal space-y-0.5 pl-5 text-sm" aria-label="Sources">
        {answer.sources.map((s) => (
          <li key={s.id} className="text-slate-500">
            <ArticleLink href={s.href} className="font-medium text-compass-700 hover:underline">
              {s.title}
            </ArticleLink>
            <span className="text-xs"> · {s.category}</span>
          </li>
        ))}
      </ol>
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 border-t border-slate-100 pt-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Did this answer it?">
          <span className="text-slate-500">Did this answer it?</span>
          <button type="button" className={buttonClass("secondary", "sm")} aria-pressed={vote === "yes"} disabled={vote !== null && vote !== "yes"} onClick={() => send(true)}>
            <ThumbsUp className="h-3.5 w-3.5" aria-hidden /> Yes
          </button>
          <button type="button" className={buttonClass("secondary", "sm")} aria-pressed={vote === "no"} disabled={vote !== null && vote !== "no"} onClick={() => send(false)}>
            <ThumbsDown className="h-3.5 w-3.5" aria-hidden /> No
          </button>
          <span role="status" aria-live="polite" className="text-slate-500">
            {vote ? "Thanks for letting us know." : ""}
          </span>
        </div>
        {canRaise && (
          <Button size="sm" icon={<MessageSquarePlus />} onClick={raise}>
            Raise a request with this answer
          </Button>
        )}
      </div>
      <p className="mt-2.5 text-xs text-slate-500">{answer.disclaimer || disclaimer}</p>
    </section>
  );
}

export function ArticleFeedback({ articleId, canRaise }: { articleId: number; canRaise: boolean }) {
  const [vote, setVote] = useState<Vote>(null);

  async function send(helpful: boolean) {
    if (vote) return;
    setVote(helpful ? "yes" : "no");
    try {
      await fetch("/support/api/help/feedback", {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ article: articleId, helpful }),
      });
    } catch {
      /* best effort: a number, not a record */
    }
  }

  return (
    <section aria-labelledby="hc-helpful" className="mt-5 rounded-xl border border-slate-200 bg-surface px-4 py-3.5 shadow-xs sm:px-5 print:hidden" data-testid="hc-feedback">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="hc-helpful" className="font-semibold text-slate-900">
          Was this helpful?
        </h2>
        <div className="flex items-center gap-2">
          <button type="button" className={buttonClass("secondary", "sm")} aria-pressed={vote === "yes"} disabled={vote !== null && vote !== "yes"} onClick={() => send(true)}>
            <ThumbsUp className="h-3.5 w-3.5" aria-hidden /> Yes
          </button>
          <button type="button" className={buttonClass("secondary", "sm")} aria-pressed={vote === "no"} disabled={vote !== null && vote !== "no"} onClick={() => send(false)}>
            <ThumbsDown className="h-3.5 w-3.5" aria-hidden /> No
          </button>
        </div>
      </div>
      <p role="status" aria-live="polite" className={vote ? "mt-2 text-sm text-slate-500" : "sr-only"}>
        {vote === "yes" ? "Thanks for letting us know." : vote === "no" ? "Thanks. We'll use that to improve this article." : ""}
      </p>
      {vote === "no" && canRaise && (
        <p className="mt-1.5 text-sm">
          <a href={`/support/new?about=${articleId}`} className="font-medium text-compass-700 hover:underline">
            Raise a request about this article
          </a>
          <span className="text-slate-500"> and we&apos;ll help, with the article already linked.</span>
        </p>
      )}
    </section>
  );
}

/**
 * The article's "On this page": core's DocToc, as a card above the body on
 * narrow screens and as rail furniture beside it from lg (the placement is
 * DocToc's own context, set here because a server page can't provide it).
 */
export function PortalToc({ placement, title }: { placement: TocPlacement; title: string }) {
  return (
    <TocPlacementContext.Provider value={placement}>
      <DocToc title={title} />
    </TocPlacementContext.Provider>
  );
}
