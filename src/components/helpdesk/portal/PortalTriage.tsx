"use client";

// New request from free text (1.23.0, the front door, design sheet
// Direction C): while the assistant answers, New request opens on one box,
// "Tell us what's going on". Continue asks /support/api/requests/triage,
// which suggests one of the request types the portal offers and a subject
// (and, from the Help Center's search, an article that might fix it); the
// form then opens filled in, the type as one row with Change, so the person
// can always pick another. Unavailable (off, paused, capped, limited, a
// failure) or no type fits: the type picker as before, the description
// already filled. "Choose the type yourself" skips the assistant.

import { useRef, useState } from "react";
import { ArrowRight, BookOpen, ExternalLink, Sparkles } from "lucide-react";
import { Button } from "@/components/Button";
import { Field, FormError, Textarea } from "@/components/form";
import { portalFetch } from "./client";
import { PortalNewRequest, type PortalTypeForForm } from "./PortalNewRequest";
import { ArticleLink } from "./help/HelpBits";

interface Triage {
  type_id: number | null;
  subject: string;
  article: { title: string; href: string; summary: string } | null;
  assisted: boolean;
}

export function PortalTriage({ types, askName, helpCentre }: { types: PortalTypeForForm[]; askName: boolean; helpCentre: boolean }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Triage | null>(null);
  const [skipped, setSkipped] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (text.trim().length < 3) {
      setError("Tell us a little about what's going on.");
      box.current?.focus();
      return;
    }
    setBusy(true);
    const r = await portalFetch<Triage>(
      "/support/api/requests/triage",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: text.trim() }) },
      "Couldn't read that. Try again."
    );
    setBusy(false);
    if (r.ok) setResult(r.data);
    else if (r.status === 401) window.location.assign("/support?next=/support/new");
    // Anything else: the type picker, with the description kept.
    else setResult({ type_id: null, subject: "", article: null, assisted: false });
  }

  if (skipped) return <PortalNewRequest types={types} askName={askName} initialType={null} helpCentre={helpCentre} />;

  if (result) {
    const suggested = result.type_id !== null && types.some((t) => t.id === result.type_id);
    return (
      <div className={result.article ? "grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]" : ""}>
        <div className="min-w-0">
          {!suggested && (
            <p className="mb-3 text-sm text-slate-500" role="status">
              Choose what it&apos;s about. We kept what you wrote.
            </p>
          )}
          <PortalNewRequest
            types={types}
            askName={askName}
            initialType={suggested ? result.type_id : null}
            suggested={suggested}
            initialSubject={result.subject}
            initialBody={text.trim()}
            helpCentre={helpCentre}
          />
        </div>
        {result.article && (
          <aside aria-label="This might fix it" className="hc-answer rounded-xl border p-4" data-testid="triage-article">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Sparkles className="h-4 w-4 text-compass-600" aria-hidden /> This might fix it
            </p>
            <ArticleLink href={result.article.href} newTab className="mt-2.5 block rounded-lg border border-slate-200 bg-surface p-3 transition hover:border-compass-300">
              <span className="flex items-start gap-2 text-sm font-semibold text-slate-900">
                <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-compass-600" aria-hidden />
                <span className="min-w-0">
                  {result.article.title}
                  <ExternalLink className="ml-1 inline h-3 w-3 align-[-0.1em] text-compass-600" aria-hidden />
                  <span className="sr-only"> (opens in a new tab)</span>
                </span>
              </span>
              {result.article.summary && <span className="mt-1 block text-xs text-slate-500">{result.article.summary}</span>}
            </ArticleLink>
          </aside>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={go} noValidate className="space-y-4 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs sm:p-5" data-testid="triage-start">
      <Field label="What's going on?" help="A sentence or two is plenty: what happened, and what you expected.">
        <Textarea ref={box} rows={5} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} className="text-base sm:text-sm" />
      </Field>
      <FormError>{error}</FormError>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <button type="button" className="text-sm font-medium text-compass-700 hover:underline" onClick={() => setSkipped(true)}>
          Choose the type yourself
        </button>
        <Button type="submit" busy={busy} icon={<ArrowRight />}>
          Continue
        </Button>
      </div>
    </form>
  );
}
