// One policy as the handbook reader shows it: the document's own page (1.39.0,
// STYLEGUIDE §A document being read) with what only a handbook has. On the
// sheet: the title block with "Policy k of N" (SOP / Document k of N for other
// contents, lib/handbook-shared) in its quiet line; then the request to
// confirm, the facts box with "In short", and "What changed in version N" for a
// reader who confirmed an earlier version; the text and the PDF attached to
// it; the related documents; the confirmation card, the document page's own
// (AckCard); and the way on.
//
// The policy's title is the page's h1, as on its own page: the handbook's is
// in the breadcrumb and over the contents. Server component.

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { AckCard } from "@/components/AckCard";
import { Button } from "@/components/Button";
import { DocNotices } from "@/components/DocNotices";
import { DocFacts } from "@/components/doc/DocFacts";
import { PreviousNext } from "@/components/doc/DocEnd";
import { DocTitle } from "@/components/doc/DocTitle";
import { Sheet } from "@/components/doc/Sheet";
import { AttachedPdf } from "@/components/files/AttachedPdf";
import { MarkdownView } from "@/components/MarkdownView";
import { ViewTracker } from "@/components/ViewTracker";
import { AskAboutPolicyTrigger } from "@/components/helpdesk/help/server-triggers";
import { kindNoun, nextItemLabel } from "@/lib/handbook-shared";
import { HandbookOnlyChip } from "../HandbookOnlyChip";
import { IN_SHORT_ID } from "./InShort";
import { WhatChanged } from "./WhatChanged";
import type { PolicyView } from "./reader-data";

export function PolicyPage({ view }: { view: PolicyView }) {
  const title = (
    <DocTitle
      title={view.title}
      type={view.type}
      place={view.position}
      chip={view.handbookOnly && <HandbookOnlyChip handbooks={[view.handbookTitle]} className="mr-1" />}
      updatedAt={view.updatedAt}
      by={view.by}
      minutes={view.minutes}
      cover={view.cover}
    />
  );
  const between = (
    <>
      {view.card && <DocNotices docId={view.docId} ack={{ canSubmit: true, dueBy: view.dueBy }} />}
      <DocFacts more={view.facts} lastReviewed={view.lastReviewed} points={view.summaryPoints} shortId={IN_SHORT_ID} />
      {view.whatChanged && (
        <div className="mb-6">
          <WhatChanged {...view.whatChanged} />
        </div>
      )}
    </>
  );
  const afterText = (
    <>
      <AttachedPdf files={view.pdfs} />

        {view.related.length > 0 && (
          <p className="mt-10 text-sm text-slate-500 print:hidden">
            Related:{" "}
            {view.related.map((r, i) => (
              <span key={r.href}>
                {i > 0 && <span aria-hidden> · </span>}
                <Link href={r.href} className="link font-medium">
                  {r.title}
                </Link>
              </span>
            ))}
          </p>
        )}

        {/* Read, then confirm, then the next one. */}
        {view.card && <AckCard docId={view.docId} handbookId={view.handbookId} history={view.canOpenDocument} {...view.card} />}
        {view.forInformation && (
          <p className="mt-10 text-sm text-slate-500 print:hidden">For information. This {kindNoun(view.noun)} doesn&apos;t ask you to confirm it.</p>
        )}
        {(view.prev || view.next) && (
          <div className="mt-6 print:hidden">
            <PreviousNext previous={view.prev} next={view.next} nextLabel={nextItemLabel(view.handbookNoun)} />
          </div>
        )}
        {view.finish && (
          <div className="mt-6 flex justify-center print:hidden">
            <Button href={view.finish} variant="primary" size="lg" icon={<ShieldCheck />}>
              Confirm handbook
            </Button>
          </div>
        )}

        <AskAboutPolicyTrigger handbookId={view.handbookId} handbookTitle={view.handbookTitle} docId={view.docId} title={view.title} />
    </>
  );
  return (
    <>
      <ViewTracker docId={view.docId} />
      {/* A sheet for each part a page break makes, as on the document's own page. */}
      <MarkdownView
        content={view.content}
        docKey={`handbook-doc-${view.docId}`}
        dropTitle={view.title}
        reading
        sheet={({ index, last, text }) => (
          <Sheet above={index === 0 && view.cover !== undefined ? title : undefined} title={index === 0 && view.cover === undefined ? title : undefined} between={index === 0 ? between : undefined}>
            <article className="doc-read" aria-label={index === 0 ? view.title : undefined}>
              {text}
            </article>
            {last && afterText}
          </Sheet>
        )}
      />
    </>
  );
}
