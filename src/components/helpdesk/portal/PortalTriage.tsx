"use client";

// New request from free text (1.23.0, the front door, design sheet
// Direction C): while the assistant answers, New request opens on one box,
// "Tell us what's going on". Continue asks /support/api/requests/triage,
// which suggests one of the request types the portal offers and a subject
// (and, from the Help Center's search, an article that might fix it); the
// form then opens filled in, the type as one row with Change, so the person
// can always pick another. Unavailable (off, paused, capped, limited, a
// failure) or no type fits: the type picker as before, the description
// already filled. "Choose the type yourself" skips the assistant and keeps
// what was typed; a session that ran out keeps it too (help/draft), and so
// does this browser until it is sent (components/drafts, 1.29.0). With an
// article to suggest, "This might fix it" comes first on a narrow screen and
// sits beside the form from lg; the form's own suggestions stay away then.

import { useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, ExternalLink, Sparkles } from "lucide-react";
import { Button } from "@/components/Button";
import { Field, FormError, Textarea } from "@/components/form";
import { portalFetch } from "./client";
import { PORTAL_REQUEST_THING, PortalNewRequest, parsePortalRequestDraft, type PortalRequestDraft, type PortalTypeForForm } from "./PortalNewRequest";
import { useDraftOwner } from "@/components/drafts/DraftOwner";
import { useDraft } from "@/components/drafts/use-draft";
import { DraftNotice } from "@/components/drafts/DraftNotice";
import { AttachFilesButton, DropVeil, FileChips } from "@/components/files/FileChips";
import { useFileIntake } from "@/components/files/use-file-intake";
import { portalFilesHint, usePortalFiles, type PortalFileLimits } from "./portal-files";
import { ArticleLink } from "./help/HelpBits";
import { saveRequestDraft, signInAgainHref } from "./help/draft";

interface Triage {
  type_id: number | null;
  subject: string;
  article: { title: string; href: string; summary: string } | null;
  assisted: boolean;
}

export function PortalTriage({ types, askName, helpCentre, limits }: { types: PortalTypeForForm[]; askName: boolean; helpCentre: boolean; limits: PortalFileLimits }) {
  const { owner } = useDraftOwner();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Triage | null>(null);
  const [skipped, setSkipped] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  // A screenshot pasted here goes on to the form with the text (1.29.7).
  const files = usePortalFiles(limits);
  const intake = useFileIntake({ onFiles: files.add, onFolders: files.addFolders, disabled: busy });
  // A kept draft that had got as far as the form opens the form.
  const [resumed, setResumed] = useState<PortalRequestDraft | null>(null);
  const onForm = skipped || !!result || !!resumed;
  const draft = useDraft<PortalRequestDraft>({
    thing: PORTAL_REQUEST_THING,
    value: { type_id: null, subject: "", body: text, name: "", answers: {} },
    dirty: !onForm && !!text.trim(),
    files: files.done.length,
    separate: true,
    parse: parsePortalRequestDraft,
    onRestore: (d) => {
      if (d.type_id === null && !d.subject && !Object.keys(d.answers).length) setText(d.body);
      else setResumed(d);
    },
  });
  const moveOn = draft.clear;
  useEffect(() => {
    if (resumed) moveOn();
  }, [resumed, moveOn]);

  /** The form gets the text and keeps it from here on; two copies would offer it back to itself. */
  function toForm(open: () => void) {
    draft.clear();
    open();
  }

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
    if (r.ok) toForm(() => setResult(r.data));
    else if (r.status === 401) {
      if (!draft.flush()) saveRequestDraft({ subject: "", body: text.trim() }, { owner: owner ?? undefined });
      window.location.assign(signInAgainHref());
    }
    // Anything else: the type picker, with the description kept.
    else toForm(() => setResult({ type_id: null, subject: "", article: null, assisted: false }));
  }

  if (resumed) return <PortalNewRequest types={types} limits={limits} files={files} askName={askName} initialType={null} helpCentre={helpCentre} initialDraft={resumed} />;

  if (skipped) return <PortalNewRequest types={types} limits={limits} files={files} askName={askName} initialType={null} helpCentre={helpCentre} initialBody={text.trim()} />;

  if (result) {
    const suggested = result.type_id !== null && types.some((t) => t.id === result.type_id);
    return (
      <div className={result.article ? "grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]" : ""}>
        {/* The article first in the reading order (above the form on a phone); beside it from lg. */}
        {result.article && <TriageArticle article={result.article} />}
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          {!suggested && (
            <p className="mb-3 text-sm text-slate-500" role="status">
              Choose what it&apos;s about. We kept what you wrote.
            </p>
          )}
          <PortalNewRequest
            types={types}
            limits={limits}
            files={files}
            askName={askName}
            initialType={suggested ? result.type_id : null}
            suggested={suggested}
            initialSubject={result.subject}
            initialBody={text.trim()}
            helpCentre={helpCentre}
            bodyFirst
            suggestions={!result.article}
          />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={go} noValidate className="relative space-y-4 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs sm:p-5" data-testid="triage-start" {...intake.zone}>
      <DropVeil over={intake.over} />
      <DraftNotice draft={draft} focusRef={box} />
      <Field label="What's going on?" help="A sentence or two is plenty: what happened, and what you expected.">
        <Textarea ref={box} rows={5} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} className="text-base sm:text-sm" />
      </Field>
      <div className="space-y-2">
        <FileChips files={files} label="Files to send" locked={busy} />
        <div className="flex items-center gap-2">
          <AttachFilesButton onFiles={files.add} disabled={files.full || busy} />
          <span className="text-xs text-slate-500">{portalFilesHint(limits)}</span>
        </div>
      </div>
      <FormError>{error}</FormError>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <button type="button" className="text-sm font-medium text-compass-700 hover:underline" onClick={() => toForm(() => setSkipped(true))}>
          Choose the type yourself
        </button>
        <Button type="submit" busy={busy} icon={<ArrowRight />}>
          Continue
        </Button>
      </div>
    </form>
  );
}

function TriageArticle({ article }: { article: NonNullable<Triage["article"]> }) {
  return (
    <aside aria-label="This might fix it" className="hc-answer rounded-xl border p-4 lg:col-start-2 lg:row-start-1" data-testid="triage-article">
      <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Sparkles className="h-4 w-4 text-compass-600" aria-hidden /> This might fix it
      </p>
      <ArticleLink href={article.href} newTab className="mt-2.5 block rounded-lg border border-slate-200 bg-surface p-3 transition hover:border-compass-300">
        <span className="flex items-start gap-2 text-sm font-semibold text-slate-900">
          <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-compass-600" aria-hidden />
          <span className="min-w-0">
            {article.title}
            <ExternalLink className="ml-1 inline h-3 w-3 align-[-0.1em] text-compass-600" aria-hidden />
            <span className="sr-only"> (opens in a new tab)</span>
          </span>
        </span>
        {article.summary && <span className="mt-1 block text-xs text-slate-500">{article.summary}</span>}
      </ArticleLink>
    </aside>
  );
}
