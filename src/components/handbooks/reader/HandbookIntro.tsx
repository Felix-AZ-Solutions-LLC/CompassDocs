// The handbook's first page in the reader (1.18.0): a sheet with the handbook's
// own title and what is in it, its introduction (plain text or Markdown, the
// words the printed copy opens with) and the way in,
// "Start reading" at the first policy, or "Continue" where this reader
// stopped last time (1.29.9, lib/handbook-place). A
// handbook without an introduction has no such page: /handbooks/{id} goes
// straight to its first policy. Server component.

import { ArrowRight } from "lucide-react";
import { Button } from "@/components/Button";
import { SheetTitle } from "@/components/doc/DocTitle";
import { Sheet } from "@/components/doc/Sheet";
import { MarkdownView } from "@/components/MarkdownView";

export function HandbookIntro({
  handbookId,
  title,
  about,
  introduction,
  start,
  resume,
  children,
}: {
  handbookId: number;
  title: string;
  /** "8 policies in 3 sections", "updated Nov 2, 2026", … */
  about: string[];
  introduction: string;
  /** The first policy. */
  start: { href: string; title: string } | null;
  /** Where they stopped, or the next one to confirm; null for someone who hasn't begun. */
  resume: { href: string; title: string } | null;
  /** In place of the way in, for a handbook with nothing in it yet. */
  children?: React.ReactNode;
}) {
  return (
    <Sheet title={<SheetTitle title={title} parts={about.map((part) => [part, part])} />}>
      {introduction && (
        <article className="doc-read">
          <MarkdownView content={introduction} docKey={`handbook-intro-${handbookId}`} dropTitle={title} reading />
        </article>
      )}
      {(start || resume) && (
        <div className="mt-8 flex flex-wrap gap-2 print:hidden">
          {resume ? (
            <>
              <Button href={resume.href} variant="primary" className="max-w-full">
                <span className="min-w-0 truncate">Continue: {resume.title}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </Button>
              {start && start.href !== resume.href && (
                <Button href={start.href} variant="secondary">
                  Start from the beginning
                </Button>
              )}
            </>
          ) : (
            start && (
              <Button href={start.href} variant="primary" className="max-w-full">
                <span className="min-w-0 truncate">Start reading: {start.title}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </Button>
            )
          )}
        </div>
      )}
      {children}
    </Sheet>
  );
}
