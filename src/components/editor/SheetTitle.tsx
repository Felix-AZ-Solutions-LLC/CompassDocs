"use client";

// The title, written on the sheet where readers see it (1.38.0): the same
// letters at the same place (components/doc/DocTitle), as a field. With a
// cover it is on the cover, and the summary is under it as it is there.

import type { Ref } from "react";

const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ");

export function SheetTitle({
  title,
  onTitle,
  onLeave,
  cover,
  ref,
}: {
  title: string;
  onTitle: (next: string) => void;
  /** Enter: on to the text. */
  onLeave: () => void;
  cover?: { summary: string; onSummary: (next: string) => void };
  ref?: Ref<HTMLTextAreaElement>;
}) {
  const enter = (to: (el: HTMLElement) => void) => (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    // One line, however long: Enter is the way on.
    e.preventDefault();
    if (!e.ctrlKey && !e.metaKey && !e.altKey) to(e.currentTarget);
  };
  const field = (
    <Growing text={title}>
      <textarea
        ref={ref}
        rows={1}
        value={title}
        onChange={(e) => onTitle(oneLine(e.target.value))}
        onKeyDown={enter((el) => {
          const next = el.closest("header")?.querySelector<HTMLElement>("[data-cover-summary]");
          if (next) next.focus();
          else onLeave();
        })}
        placeholder="Document title"
        aria-label="Document title"
        className="doc-write-field frame-input"
      />
    </Growing>
  );
  if (!cover) return <header className="doc-write-title mb-5 text-3xl font-bold tracking-tight text-slate-900">{field}</header>;
  return (
    <div className="doc-cover">
      <header>
        <div className="doc-write-title text-3xl font-bold tracking-tight text-slate-900">{field}</div>
        <div className="doc-cover-summary">
          <Growing text={cover.summary}>
            <textarea
              rows={1}
              data-cover-summary
              value={cover.summary}
              onChange={(e) => cover.onSummary(oneLine(e.target.value))}
              onKeyDown={enter(onLeave)}
              placeholder="A sentence on what this is, for the cover, cards and search"
              aria-label="Summary, on the cover"
              className="doc-write-field frame-input"
            />
          </Growing>
        </div>
      </header>
    </div>
  );
}

/** A field as tall as its text: the same words lie under it, unseen. */
function Growing({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <div className="doc-write-grow" data-text={`${text} `}>
      {children}
    </div>
  );
}
