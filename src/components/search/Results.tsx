"use client";

// The search page's list (1.29.6): documents, then files by name, and what to
// do when there is neither.

import { useState } from "react";
import Link from "next/link";
import { Check, FilePlus2, FileText, Flag, LifeBuoy, Paperclip, SearchX, Sparkles } from "lucide-react";
import { TypeBadge, StatusBadge } from "@/components/Badges";
import { Button } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { DownloadFile, FileLink } from "@/components/files/FileLink";
import { EmptyState } from "@/components/form";
import { useAction } from "@/lib/use-action";
import { foundHref } from "@/lib/find-in-doc";
import { filtersOf, parseSearchQuery } from "@/lib/search-query";
import { safeSnippet } from "@/lib/snippet";
import { timeAgo } from "@/lib/ui";
import type { FileHit } from "@/lib/db";
import type { SearchHit } from "@/lib/types";

const count = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;
/** "3 matching documents and 1 file" */
export function countLine(hits: number, files: number): string {
  if (!files) return count(hits, "matching document");
  return hits ? `${count(hits, "matching document")} and ${count(files, "file")}` : count(files, "matching file");
}

export function ResultList({ query, hits, files }: { /** What they were found by: a document opens at the words. */ query: string; hits: SearchHit[]; files: FileHit[] }) {
  if (!hits.length && !files.length) return null;
  const row = "flex items-start gap-3 px-3 py-3 sm:px-4";
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-surface shadow-xs">
      {hits.map((h) => (
        <li key={h.id}>
          <Link href={foundHref(query, h)} className={`group ${row} transition hover:bg-slate-50`}>
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
            <div className="min-w-0 flex-1">
              <h3 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-compass-700">{h.title}</h3>
              {h.also && (
                <p className="mt-0.5 text-sm text-slate-600">
                  “{h.also.word}” also means “{h.also.found}”
                </p>
              )}
              {h.snippet && <p className="mt-0.5 line-clamp-2 text-sm text-slate-500" dangerouslySetInnerHTML={{ __html: safeSnippet(h.snippet) }} />}
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500">
                <span className="min-w-0 break-words">
                  {h.space_icon} {h.space_name}
                  {h.path && h.path.length > 0 && ` › ${h.path.join(" › ")}`} · {timeAgo(h.updated_at)}
                </span>
                {h.match === "semantic" && (
                  <span data-tt="Found by meaning, not keywords" className={chipClass("accent", "sm")}>
                    <Sparkles className="h-3 w-3" aria-hidden /> related
                  </span>
                )}
              </p>
            </div>
            <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row">
              {h.status === "draft" && <StatusBadge status="draft" />}
              <TypeBadge type={h.type} />
            </span>
          </Link>
        </li>
      ))}
      {/* Two places to go, so two links: the file, and the document it is on. */}
      {files.map((f) => (
        <li key={`f${f.id}`} className={row}>
          <Paperclip className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <div className="min-w-0 flex-1">
            <h3 className="break-words font-semibold">
              <FileLink href={`/api/attachments/${f.id}`} name={f.filename} className="text-slate-900 hover:text-compass-700 hover:underline" />
            </h3>
            <p className="mt-0.5 text-sm text-slate-500">
              in{" "}
              <Link href={`/doc/${f.document_id}`} className="link">
                {f.document_title}
              </Link>{" "}
              · {f.space_name}
            </p>
          </div>
          <DownloadFile href={`/api/attachments/${f.id}`} name={f.filename} />
        </li>
      ))}
    </ul>
  );
}

export interface NextSteps {
  /** May start a document somewhere. */
  create: boolean;
  /** The helpdesk is there for them. */
  request: boolean;
  /** May send a suggestion to the reviewers. */
  report: boolean;
}

/** Nothing found: say so, and offer what helps. The search is on record already (Analytics, Searches with no results); a report puts it in front of the reviewers. */
export function NothingFound({ query, may, onChange }: { query: string; may: NextSteps; onChange: (q: string) => void }) {
  const { text } = parseSearchQuery(query);
  const { run, isBusy } = useAction();
  const [reported, setReported] = useState("");
  const title = `${text.charAt(0).toUpperCase()}${text.slice(1)}`.slice(0, 200);
  const report = async () => {
    const ok = await run(
      "report",
      () =>
        fetch("/api/suggestions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ proposed_title: title, body: `I searched for “${text.slice(0, 200)}” and found nothing. Can we have a document about it?` }),
        }),
      { fallback: "Couldn't send that. Try again in a moment.", ok: "Sent to the people who review documents.", refresh: false }
    );
    if (ok) setReported(text);
  };
  return (
    <EmptyState
      icon={<SearchX />}
      title={<>No documents matched &ldquo;{query}&rdquo;</>}
      body={text ? "Try fewer or more general words." : "No document you can open has all of these."}
    >
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {text && filtersOf(query) && (
          <Button variant="secondary" onClick={() => onChange(text)}>
            Search without filters
          </Button>
        )}
        {text && may.create && (
          <Button variant="secondary" icon={<FilePlus2 />} href={`/doc/new?${new URLSearchParams({ title })}`}>
            Create this document
          </Button>
        )}
        {text &&
          may.report &&
          (reported === text ? (
            <span className="inline-flex h-9 items-center gap-1.5 px-2 text-sm text-slate-600" role="status">
              <Check className="h-4 w-4 text-emerald-600" aria-hidden /> Reported
            </span>
          ) : (
            <Button variant="secondary" icon={<Flag />} busy={isBusy("report")} onClick={report}>
              Report it as missing
            </Button>
          ))}
        {text && may.request && (
          <Button variant="secondary" icon={<LifeBuoy />} href={`/help/new?${new URLSearchParams({ subject: title })}`}>
            Send a request
          </Button>
        )}
      </div>
    </EmptyState>
  );
}
