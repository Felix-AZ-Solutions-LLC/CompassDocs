"use client";

// What a trashed document says, before it is restored (1.29.5). Read-only:
// the text as it was, its pictures included (the attachment route serves them
// to whoever may see this preview).

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button, iconButtonClass } from "./Button";
import { MarkdownView } from "./MarkdownView";
import { Modal } from "./Modal";
import { SectionEmpty } from "./form";
import { LoadingRow } from "./Spinner";

export function TrashPreview({
  doc,
  busy,
  onRestore,
  onClose,
}: {
  doc: { id: number; title: string; space_name: string; deleted_by: string };
  busy: boolean;
  /** Left out for someone who can read it and not restore it. */
  onRestore?: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let on = true;
    setError("");
    fetch(`/api/trash/${doc.id}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || typeof data?.doc?.content !== "string") throw new Error(data?.error || "Couldn't load the document.");
        if (on) setText(data.doc.content);
      })
      .catch((e: Error) => on && setError(e instanceof TypeError ? "Couldn't load the document." : e.message));
    return () => {
      on = false;
    };
  }, [doc.id, attempt]);

  return (
    <Modal
      open
      onClose={onClose}
      labelledBy="trash-preview-title"
      className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-modal"
    >
      <div className="flex items-start gap-3 border-b border-slate-200 px-5 py-3">
        <div className="min-w-0 flex-1">
          <h2 id="trash-preview-title" className="break-words text-base font-semibold text-slate-900">
            {doc.title}
          </h2>
          <p className="text-xs text-slate-500">
            In the Trash, from {doc.space_name}
            {doc.deleted_by && ` · deleted by ${doc.deleted_by}`}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close the preview" data-tt="Close" data-tt-pos="bottom" className={iconButtonClass("quiet", "md")}>
          <X aria-hidden />
        </button>
      </div>
      {/* Focusable, so the keyboard can scroll a long document. */}
      <div className="min-h-32 flex-1 overflow-y-auto px-5 py-4" tabIndex={0} role="region" aria-label="Document text">
        {error ? (
          <div role="alert" className="notice-error flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">{error}</span>
            <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </div>
        ) : text === null ? (
          <LoadingRow />
        ) : text.trim() ? (
          <article className="prose max-w-none">
            <MarkdownView content={text} docKey={`trash-${doc.id}`} dropTitle={doc.title} checklistProgress={false} />
          </article>
        ) : (
          <SectionEmpty>This document has no text.</SectionEmpty>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
        {onRestore && (
          <Button onClick={onRestore} busy={busy}>
            Restore
          </Button>
        )}
      </div>
    </Modal>
  );
}
