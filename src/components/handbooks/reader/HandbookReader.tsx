// The handbook reader's frame (1.18.0), shared by /handbooks/{id} (the
// introduction) and /handbooks/{id}/{docId} (one policy). Since 1.39.0 it is
// a document being read (STYLEGUIDE §A document being read): the same desk,
// the row above the sheet, the slim bar once that row is gone, the sheet and
// the bar at the bottom, all from components/doc. What a handbook adds is its
// own contents (HandbookContents), beside the sheet where there is room.
// Server component.

import Link from "next/link";
import { Pencil, Printer, ShieldCheck } from "lucide-react";
import { AckProvider, type AckSeed } from "@/components/AckState";
import { AckStickyControl } from "@/components/AckStickyControl";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Button, iconButtonClass } from "@/components/Button";
import { ReadingBar } from "@/components/doc/ReadingBar";
import { ReadingColumn, ReadingDesk } from "@/components/doc/ReadingDesk";
import { ReadingOptions } from "@/components/doc/ReadingOptions";
import { ReadingProgress } from "@/components/doc/ReadingProgress";
import { StickyDocBar, StickyDocBarFrom } from "@/components/StickyDocBar";
import type { AckView } from "@/lib/ack-view";
import { HandbookContents } from "./HandbookContents";
import { IN_SHORT_ID } from "./InShort";
import { handbookHref, type ReaderBase } from "./reader-data";

export function HandbookReader({
  base,
  active = null,
  canEdit,
  children,
}: {
  base: ReaderBase;
  /** The policy on screen; null on the introduction. */
  active?: { docId: number; title: string; position: string; hasInShort: boolean; ackSeed: AckSeed | null; dueSticky: AckView["dueSticky"] } | null;
  /** The reader may edit this handbook (its editors see drafts and an Edit button). */
  canEdit: boolean;
  /** One sheet, or several. */
  children: React.ReactNode;
}) {
  const { handbook } = base;
  const href = handbookHref(handbook.id);
  const draft = handbook.status !== "published";
  const title = active?.title ?? handbook.title;
  return (
    <ReadingDesk>
      <ReadingProgress />
      <AckProvider seed={active?.ackSeed ?? null}>
        <StickyDocBar>
          {/* First, so it survives truncation (STYLEGUIDE §Two bars, both light). */}
          {active?.ackSeed && <AckStickyControl due={active.dueSticky} />}
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{title}</span>
          {active && <span className="shrink-0 text-xs text-slate-500">{active.position}</span>}
        </StickyDocBar>

        <div className="handbook-page">
          <div className="handbook-row">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 print:hidden">
              <Breadcrumbs
                className="min-w-0"
                items={[{ href: "/handbooks", label: "Handbooks" }, ...(active ? [{ href, label: handbook.title, title: handbook.title }] : [])]}
              />
              <div className="doc-actions flex min-w-0 flex-wrap items-center gap-2">
                {canEdit && (
                  <Button href={`${href}/edit`} variant="secondary" icon={<Pencil />}>
                    Edit
                  </Button>
                )}
                {base.confirmWhole && !draft && base.items.length > 0 && (
                  <Button href={`${href}/confirm`} variant="primary" icon={<ShieldCheck />}>
                    Confirm handbook
                  </Button>
                )}
                <ReadingOptions className={iconButtonClass("bordered", "md")} />
                <Link href={`${href}/print?print=1`} aria-label="Print or save as PDF" data-tt="Print" className={iconButtonClass("bordered", "md")}>
                  <Printer aria-hidden />
                </Link>
              </div>
            </div>
            <StickyDocBarFrom />
          </div>

          {base.items.length > 0 && (
            <div className="handbook-rail">
              <HandbookContents
                handbookId={handbook.id}
                keepPlace={!draft}
                title={handbook.title}
                about={base.subtitle}
                sections={base.contents}
                activeDocId={active?.docId ?? null}
                activeTitle={title}
                introHref={href}
                introActive={!active}
                hasIntroduction={handbook.introduction.trim() !== ""}
                inShortId={active?.hasInShort ? IN_SHORT_ID : null}
                progress={base.progress}
              />
            </div>
          )}
          <div className="handbook-text">
            <ReadingColumn>
              {draft && (
                <div className="notice-warn mb-3 rounded-lg border px-3 py-2 text-sm print:hidden">
                  This handbook is a draft. Only its editors can see it until it is published.
                </div>
              )}
              {children}
            </ReadingColumn>
            <ReadingBar title={title} />
          </div>
        </div>
      </AckProvider>
    </ReadingDesk>
  );
}
