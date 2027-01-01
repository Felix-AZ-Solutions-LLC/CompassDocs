// What comes after a document's text (1.37.0), always in this order: its
// files, the documents it is linked to, the ones that link to it, the pages
// under it where the side panel's tree isn't on screen, and the way on. Then
// the page's own: the confirmation card, feedback, comments.

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Link2 } from "lucide-react";
import { EYEBROW_TEXT } from "@/components/Heading";
import type { NextDoc } from "@/lib/reading-order";
import { DocLinkCard, LINK_CARDS, type LinkedDoc } from "./DocLinkCard";

/** The sections, apart from each other and from the text; nothing is drawn around none. */
export function DocEnd({ children }: { children: ReactNode }) {
  return <div className="doc-end print:hidden">{children}</div>;
}

export function LinkedFrom({ docs }: { docs: LinkedDoc[] }) {
  if (docs.length === 0) return null;
  return (
    <section aria-label="Linked from">
      <h2 className={`mb-2.5 flex items-center gap-1.5 ${EYEBROW_TEXT}`}>
        <Link2 className="h-3.5 w-3.5" aria-hidden /> Linked from
      </h2>
      <ul className={LINK_CARDS}>
        {docs.map((d) => (
          <DocLinkCard key={d.id} doc={d} />
        ))}
      </ul>
    </section>
  );
}

/** The way on, with an address of its own where that isn't the document's page: a handbook's. */
type Way = NextDoc & { href?: string };

/** The documents before and after this one in the space (lib/reading-order), or in a handbook, where "Next" is "Next policy". */
export function PreviousNext({ previous, next, nextLabel = "Next" }: { previous: Way | null; next: Way | null; nextLabel?: string }) {
  if (!previous && !next) return null;
  const card = "flex min-h-11 min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-surface px-3.5 py-2.5 text-sm transition hover:border-compass-300";
  const word = "block text-xs text-slate-500";
  const name = "block break-words font-medium leading-snug text-slate-800";
  return (
    <nav aria-label="Previous and next" className="grid gap-2.5 sm:grid-cols-2">
      {previous && (
        <Link href={previous.href ?? `/doc/${previous.id}`} rel="prev" className={card}>
          <ArrowLeft className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <span className="min-w-0">
            <span className={word}>Previous</span>
            <span className={name}>{previous.title}</span>
          </span>
        </Link>
      )}
      {next && (
        <Link href={next.href ?? `/doc/${next.id}`} rel="next" className={`${card} justify-end text-right sm:col-start-2`}>
          <span className="min-w-0">
            <span className={word}>{nextLabel}</span>
            <span className={name}>{next.title}</span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        </Link>
      )}
    </nav>
  );
}
