"use client";

// New, in the bar across the top (1.33.0): the one thing there that starts
// something, so it is the one with a color of its own (`.nav-new`). A plus
// alone on a phone. It starts in the space you are in (nav/new-document).

import Link from "next/link";
import { Plus } from "lucide-react";
import { useNewDocumentHref } from "./new-document";

export function NewDocumentButton({ spaces }: { spaces: { id: number; slug: string }[] }) {
  return (
    <Link href={useNewDocumentHref(spaces)} aria-label="New document" data-tt="New document" data-tt-pos="bottom" className="nav-new grid h-9 w-9 shrink-0 place-items-center rounded-lg text-sm font-semibold transition md:flex md:w-auto md:items-center md:gap-1.5 md:pl-2.5 md:pr-3.5">
      <Plus className="h-4.5 w-4.5" aria-hidden />
      <span className="hidden md:inline">New</span>
    </Link>
  );
}
