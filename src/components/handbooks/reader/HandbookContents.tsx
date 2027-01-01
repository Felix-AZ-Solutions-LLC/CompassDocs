"use client";

// The handbook reader's contents rail (1.18.0): which handbook this is, the
// reader's progress (with read confirmation licensed and at least one policy
// asking them), then every section with its numbered policies, a tick on each
// one the reader has confirmed, and, nested under the policy on screen, that
// policy's own headings, marked as they are read. A sticky card beside the
// sheet where the page has room for both (`rail:`, globals.css); elsewhere
// above it, collapsed behind one "Contents" button, so the policy is the first
// thing a small screen shows.
//
// The headings are the ones the bar at the bottom has (DocToc useHeadings).
// Policies are links (one URL each, so a policy can be bookmarked and shared);
// the one on screen carries aria-current="page" and a heading being read
// aria-current="location".
//
// Since 1.29.9 the rail opens with "Find in this handbook" (HandbookFind),
// whose results stand in the list's place, and it remembers the heading being
// read as this person's place (useKeptPlace).

import { useId, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, TableOfContents } from "lucide-react";
import { useHeadings } from "@/components/DocToc";
import { RAIL_GROUP_TEXT } from "@/components/RailLink";
import { CARD_CLASS } from "@/components/Card";
import type { DocType } from "@/lib/types";
import { handbookKind, handbookPositionLabel, handbookTypeCounts, itemKind, kindNoun, kindNounTitle } from "@/lib/handbook-shared";
import { HandbookFind, useFoundWords } from "./HandbookFind";
import { useKeptPlace } from "./use-kept-place";

export interface ContentsItem {
  docId: number;
  number: number;
  title: string;
  href: string;
  /** The document's type (1.18.2): "Policy k of N" or "Document k of N", "On this SOP". */
  type: DocType;
  /** The reader holds a confirmation that counts for this policy. */
  confirmed: boolean;
}

export interface ContentsSection {
  id: number;
  number: number;
  title: string;
  items: ContentsItem[];
}

export function HandbookContents({
  handbookId,
  keepPlace,
  title,
  about,
  sections,
  activeDocId,
  activeTitle,
  introHref,
  introActive,
  hasIntroduction,
  inShortId,
  progress,
}: {
  handbookId: number;
  /** Remember where they are: a published handbook, not a draft its editor looks through. */
  keepPlace: boolean;
  /** The handbook's. */
  title: string;
  /** "8 policies in 3 sections · updated Nov 2, 2026 · owned by People Ops", said here while a policy has the page's title. */
  about: string;
  sections: ContentsSection[];
  /** The policy on screen; null on the introduction. */
  activeDocId: number | null;
  /** The title over the text on screen. */
  activeTitle: string;
  introHref: string;
  /** The introduction is on screen. */
  introActive: boolean;
  hasIntroduction: boolean;
  /** The "In short" anchor of the policy on screen, when it has summary points. */
  inShortId: string | null;
  /** Policies that ask this reader to confirm, and how many they have; null hides the bar. */
  progress: { confirmed: number; total: number } | null;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  // The same headings, and the same one marked, as in the bar at the bottom.
  const { items, active, begun } = useHeadings(activeTitle);
  const top = Math.min(...items.map((h) => h.level));
  const headings = activeDocId === null ? [] : items.filter((h) => h.level <= top + 1);
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  const flat = sections.flatMap((s) => s.items);
  const activeItem = flat.find((i) => i.docId === activeDocId) ?? null;
  const mix = handbookTypeCounts(flat);
  useFoundWords(activeDocId);
  useKeptPlace(keepPlace ? handbookId : null, activeDocId, begun ? active : "", flat[0]?.docId === activeDocId);
  const pct = progress && progress.total > 0 ? Math.round((progress.confirmed / progress.total) * 100) : 0;

  // A phone closes the panel after a jump, so the policy is what it shows.
  const close = () => setOpen(false);

  return (
    <nav aria-label="Handbook contents" className={`${CARD_CLASS} px-2 py-3 rail:sticky rail:top-14 rail:max-h-[calc(var(--pane-h,100vh)-4.5rem)] rail:overflow-y-auto print:hidden`}>
      <HandbookFind handbookId={handbookId} noun={handbookKind(mix)}>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm font-medium text-slate-700 rail:hidden"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
        >
          <TableOfContents className="h-4 w-4 text-slate-400" aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            Contents
            {activeItem ? ` · ${handbookPositionLabel(mix, activeItem.number, total)}` : ""}
            {progress ? ` · ${progress.confirmed} of ${progress.total} confirmed` : ""}
          </span>
          <ChevronDown className={`h-4 w-4 text-slate-400 transition ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>

        <div id={listId} className={`${open ? "mt-2 block" : "hidden"} rail:mt-0 rail:block`}>
          {!introActive && (
            <div className="px-2 pb-3 pt-1">
              <Link href={introHref} onClick={close} className="break-words text-sm font-semibold text-slate-900 hover:text-compass-700 hover:underline">
                {title}
              </Link>
              <p className="mt-0.5 text-xs text-slate-500">{about}</p>
            </div>
          )}
          {progress && progress.total > 0 && (
            <div className="px-2 pb-2">
              <div className={RAIL_GROUP_TEXT}>Your progress</div>
              <div className="mt-1.5 flex justify-between text-sm text-slate-700">
                <span>
                  {progress.confirmed} of {progress.total} confirmed
                </span>
                <span>{pct}%</span>
              </div>
              <div
                className="mt-1.5 h-1.5 rounded-full bg-slate-100"
                role="progressbar"
                aria-label={`${kindNounTitle(handbookKind(mix), 2)} confirmed`}
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.confirmed}
                aria-valuetext={`${progress.confirmed} of ${progress.total} confirmed`}
              >
                <div className="h-1.5 rounded-full bg-compass-600" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}

          {hasIntroduction && (
            <Link
              href={introHref}
              onClick={close}
              aria-current={introActive ? "page" : undefined}
              className={`mt-1 flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition ${
                introActive
                  ? "bg-compass-50 font-semibold text-compass-700"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-800"
              }`}
            >
              <span className="w-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">Introduction</span>
            </Link>
          )}

          {sections.map((s) => (
            <div key={s.id}>
              {/* A group label, not a heading: the policy's title is the
                  page's h2, and the rail should not compete in the outline. */}
              {s.title && (
                <div id={`${listId}-s${s.id}`} className={`${RAIL_GROUP_TEXT} px-2 pb-1 pt-3`}>
                  {s.number} · {s.title}
                </div>
              )}
              <ol className={s.title ? "" : "pt-2"} aria-labelledby={s.title ? `${listId}-s${s.id}` : undefined}>
                {s.items.map((it) => {
                  const on = it.docId === activeDocId;
                  return (
                    <li key={it.docId}>
                      <Link
                        href={it.href}
                        onClick={close}
                        aria-current={on ? "page" : undefined}
                        className={`flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm transition ${
                          on ? "bg-compass-50 font-semibold text-compass-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-800"
                        }`}
                      >
                        <span className="w-4 shrink-0 font-normal tabular-nums text-slate-500">{it.number}</span>
                        <span className="min-w-0 flex-1">{it.title}</span>
                        {it.confirmed && (
                          <>
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                            <span className="sr-only">(confirmed)</span>
                          </>
                        )}
                      </Link>
                      {on && (inShortId || headings.length > 0) && (
                        <ol aria-label={`On this ${kindNoun(itemKind(it.type))}`} className="mb-1 mt-0.5">
                          {inShortId && (
                            <li>
                              <a
                                href={`#${inShortId}`}
                                onClick={close}
                                className="block py-0.5 pl-10 pr-2 text-xs text-slate-500 hover:text-compass-700"
                              >
                                In short
                              </a>
                            </li>
                          )}
                          {headings.map((h) => {
                            const cur = begun && h.id === active;
                            const indent = h.level > top ? "pl-13" : "pl-10";
                            return (
                              <li key={h.id}>
                                <a
                                  href={`#${h.id}`}
                                  onClick={close}
                                  aria-current={cur ? "location" : undefined}
                                  className={`block py-0.5 pr-2 text-xs transition ${indent} ${
                                    cur
                                      ? "font-semibold text-compass-700 shadow-[inset_2px_0_0_rgb(var(--compass-600))]"
                                      : "text-slate-500 hover:text-compass-700"
                                  }`}
                                >
                                  {h.text}
                                </a>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
      </HandbookFind>
    </nav>
  );
}
