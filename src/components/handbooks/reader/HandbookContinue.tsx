"use client";

// "Continue where you stopped" over the first document of a handbook that has
// no introduction to offer it on (1.29.9). Gone once it is followed: a place
// further down this same document is a jump, not a new page.

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Bookmark } from "lucide-react";
import { buttonClass } from "@/components/Button";

export function HandbookContinue({ href, title, here }: { href: string; title: string; /** The place is in the document on screen. */ here: boolean }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-slate-200 bg-surface px-4 py-2.5 text-sm text-slate-600 print:hidden">
      <Bookmark className="h-4 w-4 shrink-0 text-compass-600" aria-hidden />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{here ? "You stopped further down here last time." : <>You stopped at <strong className="font-semibold text-slate-800">{title}</strong> last time.</>}</span>
      <Link href={href} onClick={() => setGone(true)} className={buttonClass("secondary", "sm")}>
        Continue <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </p>
  );
}
