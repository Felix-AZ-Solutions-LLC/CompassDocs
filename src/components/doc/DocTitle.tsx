// A document's title block (1.37.0): its title and one quiet line under it:
// what it is, when it last changed and by whom, how long it takes, and when
// somebody last checked that it still holds (on a policy or a procedure the
// facts box says that, DocFacts). With a cover (1.38.0) the same block, and
// the summary, is on a colored top. A status shows only when it isn't simply
// published. Tags, the versions and who wrote it first are after
// the text (DocAbout).

import Link from "next/link";
import type { ReactNode } from "react";
import { AckByline } from "@/components/AckByline";
import { StatusBadge, Tag } from "@/components/Badges";
import { RelativeTime } from "@/components/RelativeTime";
import { tagSearchHref } from "@/lib/search-query";
import type { DocStatus, DocType } from "@/lib/types";
import { TYPE_LABEL } from "@/lib/ui";

/** A name, and its page in the directory when there is one. */
export interface Byline {
  name: string;
  href: string | null;
  /** Their title and department. */
  about?: string;
}

function Person({ who }: { who: Byline }) {
  if (!who.href) return <>{who.name}</>;
  return (
    <Link href={who.href} className="hover:text-compass-700 hover:underline" data-tt={who.about || undefined}>
      {who.name}
    </Link>
  );
}

export function DocTitle({
  title,
  type,
  status,
  updatedAt,
  by,
  minutes,
  lastReviewed,
  cover,
}: {
  title: string;
  type: DocType;
  status: DocStatus;
  updatedAt: string;
  /** Who made the newest version. */
  by: Byline;
  minutes: number;
  /** The day, formatted for this reader; null when nobody has reviewed it. */
  lastReviewed: string | null;
  /** On a cover, with this summary ("" for none). It goes in the Sheet's `above`. */
  cover?: string;
}) {
  const parts: [string, ReactNode][] = [
    ["type", TYPE_LABEL[type]],
    [
      "updated",
      <>
        Updated <RelativeTime value={updatedAt} />
        {by.name && (
          <>
            {" "}
            by <Person who={by} />
          </>
        )}
      </>,
    ],
    ["minutes", `${minutes} min read`],
  ];
  if (lastReviewed) parts.push(["reviewed", `Last reviewed ${lastReviewed}`]);
  const block = (
    <header className={cover === undefined ? "mb-5" : undefined}>
      <h1 className="break-words text-3xl font-bold tracking-tight text-slate-900">{title}</h1>
      {cover && <p className="doc-cover-summary">{cover}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-sm text-slate-500" data-doc-byline>
        {status !== "published" && <StatusBadge status={status} />}
        {parts.map(([key, part], i) => (
          // The dot stays with what is before it when the line wraps.
          <span key={key}>
            {part}
            {i < parts.length - 1 && <span aria-hidden> ·</span>}
          </span>
        ))}
        <AckByline />
      </div>
    </header>
  );
  return cover === undefined ? block : <div className="doc-cover">{block}</div>;
}

/** Under the text: its tags, its versions, and who wrote it when that isn't who changed it last. */
export function DocAbout({ id, tags, versions, writtenBy }: { id: number; tags: string[]; versions: number; writtenBy: Byline | null }) {
  return (
    <div className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-slate-500 print:hidden">
      {tags.length > 0 && (
        <span className="flex flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <Tag key={t} label={t} href={tagSearchHref(t)} />
          ))}
        </span>
      )}
      <Link href={`/doc/${id}/history`} className="hover:text-compass-700 hover:underline">
        {versions} version{versions === 1 ? "" : "s"}
      </Link>
      {writtenBy && (
        <span>
          Written by <Person who={writtenBy} />
        </span>
      )}
    </div>
  );
}
