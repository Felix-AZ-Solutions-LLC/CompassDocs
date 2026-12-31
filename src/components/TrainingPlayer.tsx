"use client";

// The deck player: one slide at a time, next/back (buttons + arrow keys),
// progress dots, resume position, and a final compliance gate whose
// confirmation is recorded server-side with the doc version.

import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { buttonClass } from "@/components/Button";
import { PageContainer } from "@/components/PageWidth";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CircleCheck,
  GraduationCap,
  ListChecks,
  ShieldCheck,
  X,
} from "lucide-react";
import { MarkdownView } from "@/components/MarkdownView";
import { isTypingTarget } from "@/lib/hotkeys";
import { overlayOpen } from "@/lib/overlay-stack";
import { useFormatDate } from "@/components/SettingsProvider";
import { controlClass } from "@/components/form";
import { confirmDialog } from "@/components/Dialog";
import { NextTodo } from "@/components/todo/NextTodo";
import { blankQuestions, fitAnswers, questionSlides } from "@/lib/training-shared";

export interface PlayerQuizQuestion {
  text: string;
  options: string[];
  multi: boolean;
}

export interface PlayerSignature {
  required: boolean;
  /** Local accounts re-enter their password; SSO accounts sign by name only. */
  passwordRequired: boolean;
  /** The name the trainee must type (their account name). */
  expectedName: string;
}

export function TrainingPlayer({
  assignmentId,
  preview = false,
  title,
  spaceName,
  slides,
  quizzes,
  passPct,
  quizScore,
  quizTotal,
  keptAnswers = null,
  note = "",
  noteBy = "",
  complianceText,
  initialSlide,
  completedAt,
  waived = false,
  dueAt,
  signature,
}: {
  assignmentId: number;
  /** Manager preview: nothing is recorded; quiz + confirm are disabled. */
  preview?: boolean;
  title: string;
  spaceName: string;
  slides: string[];
  /** Per-slide quiz questions (answer key stays server-side). */
  quizzes: PlayerQuizQuestion[][];
  passPct: number;
  quizScore: number | null;
  quizTotal: number | null;
  /** The answers ticked on an earlier visit and not handed in (1.29.10). */
  keptAnswers?: number[][] | null;
  /** What the person who assigned it wrote. */
  note?: string;
  noteBy?: string;
  complianceText: string;
  initialSlide: number;
  completedAt: string | null;
  /** Waived completions don't earn a certificate. */
  waived?: boolean;
  dueAt: string | null;
  /** E-signature gate: typed name (+ password for local accounts). */
  signature?: PlayerSignature;
}) {
  const fmt = useFormatDate();
  const router = useRouter();
  // Index slides.length is the compliance gate.
  const total = slides.length + 1;
  const [idx, setIdx] = useState(Math.min(initialSlide, slides.length));
  const [done, setDone] = useState(Boolean(completedAt));
  // Finished on this visit: the next one is offered here.
  const [justNow, setJustNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const signatureRequired = signature?.required === true && !done;
  const [typedName, setTypedName] = useState("");
  const [signPassword, setSignPassword] = useState("");
  const signatureIncomplete =
    signatureRequired &&
    (!typedName.trim() || (signature?.passwordRequired === true && !signPassword));

  // Quiz state: answers[qi] = selected option indexes, in deck-wide question
  // order. Result comes back from the server (graded there).
  const totalQuestions = quizzes.reduce((n, qs) => n + qs.length, 0);
  const questions = quizzes.flat();
  const slideOf = questionSlides(quizzes);
  const [answers, setAnswers] = useState<number[][]>(() => fitAnswers(keptAnswers, questions));
  const blanks = blankQuestions(answers);
  const [quizResult, setQuizResult] = useState<{
    score: number;
    total: number;
    passed: boolean;
    results: boolean[];
    /** This attempt, when it scored lower than the pass shown, which still counts. */
    kept?: { score: number; total: number };
  } | null>(
    quizScore !== null && quizTotal
      ? {
          score: quizScore,
          total: quizTotal,
          passed: quizScore / quizTotal >= passPct / 100,
          results: [],
        }
      : null
  );
  const [quizBusy, setQuizBusy] = useState(false);
  // The ones the last grading marked wrong, by number, until each is answered
  // again: the same "Incorrect" the slide shows, never the right answer.
  const [wrong, setWrong] = useState<number[]>([]);
  // First question index of each slide (deck-wide numbering).
  const questionBase: number[] = [];
  for (let i = 0, acc = 0; i < quizzes.length; i++) {
    questionBase.push(acc);
    acc += quizzes[i].length;
  }
  const quizGateBlocked = totalQuestions > 0 && !done && !(quizResult?.passed ?? false);

  // What is ticked is kept on the server as it is ticked (1.29.10), beside the
  // place in the deck, so it is there on another computer too and only for
  // this person. A moment after the last tick, and at once on the way out.
  const pending = useRef<number[][] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keep = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const toKeep = pending.current;
    pending.current = null;
    if (!toKeep || preview) return Promise.resolve();
    return fetch(`/api/training/assignments/${assignmentId}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "answers", answers: toKeep }),
      keepalive: true,
    }).then(
      () => {},
      // Not kept (offline): the next tick or the way out tries again.
      () => void (pending.current ??= toKeep)
    );
  }, [assignmentId, preview]);
  useEffect(() => {
    const leaving = () => void keep();
    window.addEventListener("pagehide", leaving);
    return () => {
      window.removeEventListener("pagehide", leaving);
      void keep();
    };
  }, [keep]);

  function toggleAnswer(qi: number, oi: number, multi: boolean) {
    setAnswers((prev) => {
      const next = prev.map((a) => [...a]);
      if (multi) {
        next[qi] = next[qi].includes(oi) ? next[qi].filter((x) => x !== oi) : [...next[qi], oi];
      } else {
        next[qi] = [oi];
      }
      pending.current = next;
      return next;
    });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void keep(), 700);
    setQuizResult((r) => (r && r.results.length ? null : r));
    setWrong((w) => w.filter((x) => x !== qi));
  }

  async function submitQuiz() {
    if (blanks.length > 0 && blanks.length < totalQuestions) {
      const go = await confirmDialog({
        title: `${blanks.length} ${blanks.length === 1 ? "question has" : "questions have"} no answer`,
        body: "A question without an answer counts as wrong. You can go back and answer, or hand it in as it is.",
        confirmLabel: "Hand in anyway",
        cancelLabel: "Go back",
      });
      if (!go) return;
    }
    // The last ticks first, so an answer kept late never overtakes the result.
    await keep();
    setQuizBusy(true);
    setError("");
    const res = await fetch(`/api/training/assignments/${assignmentId}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "quiz", answers }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      score?: number;
      total?: number;
      passed?: boolean;
      results?: boolean[];
      kept?: { score: number; total: number };
    };
    if (!res.ok) setError(data.error || "Could not grade the quiz — try again.");
    else {
      setWrong(data.passed === true ? [] : (data.results ?? []).flatMap((ok, i) => (ok ? [] : [i])));
      setQuizResult({
        score: data.score ?? 0,
        total: data.total ?? 0,
        passed: data.passed === true,
        results: data.results ?? [],
        kept: data.kept,
      });
    }
    setQuizBusy(false);
  }

  const go = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(next, total - 1));
      setIdx(clamped);
      if (preview) return;
      // Fire-and-forget resume position (content slides only).
      void fetch(`/api/training/assignments/${assignmentId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "progress", slide: Math.min(clamped, slides.length) }),
      }).catch(() => {});
    },
    [assignmentId, preview, slides.length, total]
  );

  const leave = useCallback(() => {
    // Ticked and gone: kept before the page goes.
    void keep();
    router.push(preview ? "/training/decks" : "/todo");
  }, [keep, preview, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.key === "ArrowRight") go(idx + 1);
      if (e.key === "ArrowLeft") go(idx - 1);
      // An open overlay owns Escape — closing a lightboxed slide image must not
      // also throw the trainee out of the deck.
      if (e.key === "Escape" && !overlayOpen()) leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [idx, go, leave]);

  async function confirm() {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/training/assignments/${assignmentId}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "confirm",
        ...(signatureRequired ? { typed_name: typedName, password: signPassword } : {}),
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error || "Could not record your confirmation — try again.");
    } else {
      setDone(true);
      setJustNow(true);
    }
    setBusy(false);
  }

  const onGate = idx === slides.length;

  return (
    <PageContainer className="flex min-h-[calc(var(--pane-h,100vh)-4rem)] flex-col">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <GraduationCap className="h-3.5 w-3.5" /> Training · {spaceName}
            {dueAt && !done && <span>· due {fmt.due(dueAt)}</span>}
          </div>
          <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">{title}</h1>
        </div>
        <button
          onClick={leave}
          data-tt={preview || done ? "Esc" : totalQuestions > 0 ? "Your place and your answers are saved. Pick up where you left off any time (Esc)" : "Your place is saved. Pick up where you left off any time (Esc)"}
          data-tt-wrap=""
          className={buttonClass("secondary")}
        >
          <X className="h-4 w-4" /> {done || preview ? "Exit" : "Save & exit"}
        </button>
      </div>

      {note && !done && !preview && (
        <p className="mb-4 whitespace-pre-line break-words rounded-lg border border-slate-200 bg-canvas px-4 py-2.5 text-sm text-slate-600">
          <span className="font-semibold text-slate-700">{noteBy}:</span> {note}
        </p>
      )}

      {/* Progress dots */}
      <div className="mb-4 flex items-center gap-1.5" aria-label={`Slide ${idx + 1} of ${total}`}>
        {Array.from({ length: total }, (_, i) => (
          <button
            key={i}
            onClick={() => go(i)}
            aria-label={i === total - 1 ? "Confirmation" : `Slide ${i + 1}`}
            className={`h-1.5 flex-1 rounded-full transition ${
              i < idx ? "bg-compass-400" : i === idx ? "bg-compass-600" : "bg-slate-200"
            }`}
          />
        ))}
      </div>

      {/* Slide */}
      <div className="flex-1 rounded-xl border border-slate-200 bg-surface p-6 shadow-xs sm:p-8">
        {onGate ? (
          <div className="flex h-full flex-col items-center justify-center py-8 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-compass-50 text-compass-600">
              {done ? <CircleCheck className="h-6 w-6 text-emerald-500" /> : <ShieldCheck className="h-6 w-6" />}
            </span>
            <h2 className="mt-3 text-lg font-semibold text-slate-900">
              {done ? "Training complete" : "One last step"}
            </h2>
            <div className="prose prose-sm mt-2 max-w-md text-slate-600 dark:prose-invert">
              <MarkdownView content={complianceText} />
            </div>
            {preview && (
              <p className="mt-4 w-full max-w-md rounded-lg border border-slate-200 bg-canvas px-4 py-3 text-sm text-slate-500">
                Preview — nothing is recorded. Trainees answer the quiz and confirm here.
              </p>
            )}
            {totalQuestions > 0 && !done && !preview && (
              <div className="mt-4 w-full max-w-md rounded-lg border border-slate-200 bg-canvas px-4 py-3 text-sm">
                {quizResult ? (
                  <p className={quizResult.passed ? "text-emerald-600" : "text-red-600"}>
                    Quiz: {quizResult.score}/{quizResult.total} correct
                    {quizResult.passed
                      ? quizResult.kept
                        ? ` — passed. This attempt scored ${quizResult.kept.score}/${quizResult.kept.total}, so your earlier result still counts.`
                        : " — passed."
                      : ` — ${passPct}% needed. Review the slides and try again.`}
                  </p>
                ) : (
                  <p className="text-slate-500">
                    This deck has a {totalQuestions}-question quiz — answer on the slides, then
                    submit here. {passPct}% or better unlocks the confirmation.
                  </p>
                )}
                {blanks.length > 0 && <Questions label={blanks.length === totalQuestions ? "Nothing is answered yet." : `${blanks.length} not answered yet:`} at={blanks} slideOf={slideOf} go={go} />}
                {wrong.length > 0 && <Questions label="Look again at:" at={wrong} slideOf={slideOf} go={go} />}
                <button
                  onClick={() => void submitQuiz()}
                  disabled={quizBusy || blanks.length === totalQuestions}
                  className={buttonClass("secondary", "md", "mt-2")}
                >
                  {quizBusy ? <Spinner /> : <ListChecks className="h-4 w-4" />}
                  {quizResult ? "Resubmit answers" : "Submit answers"}
                </button>
              </div>
            )}
            {signatureRequired && !preview && (
              <div className="mt-4 w-full max-w-md rounded-lg border border-slate-200 bg-canvas px-4 py-3 text-left text-sm">
                <p className="font-medium text-slate-700">Sign to confirm</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Type your full name{signature?.passwordRequired ? " and re-enter your password" : ""} —
                  recorded with this confirmation.
                </p>
                <input
                  value={typedName}
                  onChange={(e) => setTypedName(e.target.value)}
                  placeholder={signature?.expectedName}
                  aria-label="Type your full name to sign"
                  className={controlClass(false, "mt-2 px-3", true)}
                />
                {signature?.passwordRequired && (
                  <input
                    type="password"
                    value={signPassword}
                    onChange={(e) => setSignPassword(e.target.value)}
                    placeholder="Account password"
                    aria-label="Re-enter your account password to sign"
                    autoComplete="current-password"
                    className={controlClass(false, "mt-2 px-3", true)}
                  />
                )}
              </div>
            )}
            {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            {done ? (
              <div className="mt-4 text-sm text-slate-500">
                <p>
                  Your confirmation is recorded
                  {completedAt ? ` (${fmt.date(completedAt)})` : ""}.
                </p>
                {!waived && (
                  <a
                    href={`/training/certificate/${assignmentId}`}
                    className="mt-2 inline-flex items-center gap-1.5 font-medium text-compass-600 hover:underline"
                  >
                    <Award className="h-4 w-4" /> View certificate
                  </a>
                )}
                {justNow && <NextTodo kind="training" id={assignmentId} className="mt-4" />}
              </div>
            ) : (
              <button
                onClick={() => void confirm()}
                disabled={busy || quizGateBlocked || preview || signatureIncomplete}
                data-tt={
                  quizGateBlocked
                    ? `Pass the quiz first (${passPct}% or better)`
                    : signatureIncomplete
                      ? "Sign above to confirm"
                      : undefined
                }
                className={buttonClass("primary", "lg", "mt-5")}
              >
                {busy ? <Spinner /> : <ShieldCheck className="h-4 w-4" />}
                I confirm — mark complete
              </button>
            )}
          </div>
        ) : (
          <>
            <MarkdownView content={slides[idx]} docKey={`training-${assignmentId}-${idx}`} checklistProgress={false} />
            {quizzes[idx]?.length > 0 && (
              <div className="mt-6 rounded-xl border border-compass-200 bg-compass-50/60 p-4 dark:bg-compass-100/20">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                  <ListChecks className="h-4 w-4 text-compass-600" /> Check your understanding
                </h3>
                <div className="mt-3 space-y-4">
                  {quizzes[idx].map((q, si) => {
                    const qi = questionBase[idx] + si;
                    const graded = quizResult?.results.length ? quizResult.results[qi] : wrong.includes(qi) ? false : undefined;
                    return (
                      <fieldset key={qi}>
                        <legend className="text-sm font-medium text-slate-800">
                          {q.text}
                          {graded !== undefined && (
                            <span className={`ml-2 text-xs font-semibold ${graded ? "text-emerald-600" : "text-red-600"}`}>
                              {graded ? "Correct" : "Incorrect"}
                            </span>
                          )}
                        </legend>
                        <div className="mt-1.5 space-y-1">
                          {q.options.map((opt, oi) => (
                            <label
                              key={oi}
                              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm text-slate-700 hover:bg-compass-100/60"
                            >
                              <input
                                type={q.multi ? "checkbox" : "radio"}
                                name={`q-${qi}`}
                                checked={answers[qi]?.includes(oi) ?? false}
                                onChange={() => toggleAnswer(qi, oi, q.multi)}
                                disabled={done}
                              />
                              {opt}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Nav */}
      <div className="mt-4 flex items-center justify-between">
        <button
          onClick={() => go(idx - 1)}
          disabled={idx === 0}
          className={buttonClass("secondary")}
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <span className="text-xs text-slate-500">
          {onGate ? "Confirmation" : `Slide ${idx + 1} of ${slides.length}`}
        </span>
        <button
          onClick={() => go(idx + 1)}
          disabled={onGate}
          className={buttonClass("primary")}
        >
          Next <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </PageContainer>
  );
}

/** Questions by number, each a button to its slide. */
function Questions({ label, at, slideOf, go }: { label: string; at: number[]; slideOf: number[]; go: (slide: number) => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-slate-600">
      <span>{label}</span>
      {at.map((q) => (
        <button key={q} type="button" onClick={() => go(slideOf[q])} className={buttonClass("secondary", "sm")}>
          Question {q + 1}, slide {slideOf[q] + 1}
        </button>
      ))}
    </div>
  );
}
