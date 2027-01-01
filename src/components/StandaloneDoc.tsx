// A document read outside the app shell: the share page and the public
// document page (1.9.2). One component, so the two stop drifting, and since
// 1.39.0 the same sheet as the document's own page (STYLEGUIDE §A document
// being read): the title and its quiet line, the text, the bar at the bottom
// with Contents, Aa and "3 of 9". Server-safe.
//
// Anybody reads this, so it says less than the document's own page: nobody is
// named, nothing related is listed, and a link into the workspace is plain
// text unless it leads to another public document (`links`, lib/public-doc).
//
// The pages keep what differs: the share page its own header and footer and
// the token on every attachment URL; the public page its breadcrumb and view
// tracking. The title is passed as `dropTitle` so a body that opens with
// "# Title" does not show it twice.

import { cookies } from "next/headers";
import { Paperclip } from "lucide-react";
import { DownloadFile, FileLink } from "./files/FileLink";
import { iconButtonClass } from "./Button";
import { EYEBROW_TEXT } from "./Heading";
import { MarkdownView } from "./MarkdownView";
import { Tag } from "./Badges";
import { WidthProvider } from "./PageWidth";
import { PrintButton } from "./PrintButton";
import { ToastHost } from "./Toasts";
import { DocEnd } from "./doc/DocEnd";
import { DocFacts } from "./doc/DocFacts";
import { DocTitle } from "./doc/DocTitle";
import { ReadingBar } from "./doc/ReadingBar";
import { ReadingColumn, ReadingDesk } from "./doc/ReadingDesk";
import { ReadingOptions } from "./doc/ReadingOptions";
import { ReadingProgress } from "./doc/ReadingProgress";
import { Sheet } from "./doc/Sheet";
import { readMinutes } from "@/lib/helpdesk/help-front-shared";
import type { UrlRewrite } from "@/lib/md-url-rewrite";
import type { publicFacts } from "@/lib/public-doc";
import { READING_COOKIE, readingFromCookie } from "@/lib/reading-prefs";
import type { DocType } from "@/lib/types";

export async function StandaloneDoc({
  doc,
  updatedLabel,
  docKey,
  slideBreaks,
  links,
  facts,
  attachments,
  afterText,
  leading,
}: {
  doc: { id: number; title: string; type: DocType; summary?: string | null; tags?: string[]; content: string; updated_at: string; cover?: boolean };
  /** "Updated 2 Oct 2026", already formatted for the workspace. */
  updatedLabel: string;
  docKey: string;
  slideBreaks?: "indicator" | "hidden";
  /** Where every link in the text goes (lib/public-doc publicLinks). */
  links: UrlRewrite;
  /** A policy's or a procedure's box, without its owner (lib/public-doc publicFacts). */
  facts: Awaited<ReturnType<typeof publicFacts>>;
  attachments: { id: number; filename: string; href: string }[];
  /** Under the text: an attached PDF the page shows (files/AttachedPdf). */
  afterText?: React.ReactNode;
  /** Left of the row above the sheet: the public site's breadcrumb. */
  leading?: React.ReactNode;
}) {
  const reading = readingFromCookie((await cookies()).get(READING_COOKIE)?.value);
  const title = (
    <DocTitle title={doc.title} type={doc.type} updatedAt={doc.updated_at} updatedLabel={updatedLabel} minutes={readMinutes(doc.content)} cover={doc.cover ? (doc.summary ?? "").trim() : undefined} />
  );
  const between = (
    <>
      {/* On a cover the summary is there already. */}
      {doc.summary && !doc.cover && <p className="mb-6 text-lg leading-relaxed text-slate-600">{doc.summary}</p>}
      {facts && <DocFacts {...facts} />}
    </>
  );
  const after = (
    <>
      {afterText}

      {doc.tags && doc.tags.length > 0 && (
        <div className="mt-10 flex flex-wrap items-center gap-1.5 print:hidden">
          {doc.tags.map((t) => (
            <Tag key={t} label={t} />
          ))}
        </div>
      )}
      {attachments.length > 0 && (
        <DocEnd>
          <section aria-labelledby="standalone-files">
            <h2 id="standalone-files" className={`mb-2.5 flex items-center gap-1.5 ${EYEBROW_TEXT}`}>
              <Paperclip className="h-3.5 w-3.5" aria-hidden /> Attachments
            </h2>
            <ul className="space-y-1">
              {attachments.map((a) => (
                <li key={a.id} className="flex items-center gap-1">
                  <FileLink href={a.href} name={a.filename} className="min-w-0 break-words text-sm font-medium text-compass-700 hover:underline" />
                  <DownloadFile href={a.href} name={a.filename} />
                </li>
              ))}
            </ul>
          </section>
        </DocEnd>
      )}
    </>
  );
  return (
    <WidthProvider initial="wide" reading={reading} account={false}>
      <ReadingDesk>
        <ReadingProgress />
        <ReadingColumn>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 print:hidden">
            <div className="min-w-0">{leading}</div>
            <div className="doc-actions flex shrink-0 items-center gap-2">
              <ReadingOptions className={iconButtonClass("bordered", "md")} />
              <PrintButton iconOnly />
            </div>
          </div>
          {/* A sheet for each part a page break makes. */}
          <MarkdownView
            content={doc.content}
            docKey={docKey}
            slideBreaks={slideBreaks}
            dropTitle={doc.title}
            rewriteUrl={links}
            reading
            sheet={({ index, last, text }) => (
              <Sheet above={index === 0 && doc.cover ? title : undefined} title={index === 0 && !doc.cover ? title : undefined} between={index === 0 ? between : undefined}>
                <article className="doc-read">{text}</article>
                {last && after}
              </Sheet>
            )}
          />
        </ReadingColumn>
        <ReadingBar title={doc.title} />
      </ReadingDesk>
      {/* These pages are outside the app shell: a checklist's Start over says so here, with its Undo. */}
      <ToastHost />
    </WidthProvider>
  );
}
