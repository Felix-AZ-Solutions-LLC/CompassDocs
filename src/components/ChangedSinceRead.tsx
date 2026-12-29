"use client";

// "2 versions since you last read it · See what changed" (1.29.3), one quiet
// line above the text. The server says it once, before this visit is
// recorded; a refresh of the page (a file added, a review marked) would say
// there is nothing new, so the first answer stays for as long as the page is
// open. Key it by the document.

import { useState } from "react";
import Link from "next/link";
import { GitCompare } from "lucide-react";

export function ChangedSinceRead({ docId, since }: { docId: number; since: { count: number; from: number } | null }) {
  const [first] = useState(since);
  if (!first) return null;
  return (
    <p className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600 print:hidden">
      <GitCompare className="h-4 w-4 shrink-0 text-compass-600" aria-hidden />
      <span>
        {first.count} version{first.count === 1 ? "" : "s"} since you last read it.
      </span>
      <Link href={`/doc/${docId}/history?from=${first.from}&to=current`} className="link font-medium">
        See what changed
      </Link>
    </p>
  );
}
