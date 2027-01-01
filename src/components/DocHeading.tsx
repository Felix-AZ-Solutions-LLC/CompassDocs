"use client";

// A heading of the page being read, with the link to it (1.36.0): a chain icon
// after the words, seen on hover, on focus and always on a touch screen. It
// copies the address with the heading's #anchor and says "Link copied".
//
// The heading is named by its words alone (aria-labelledby), and the button
// holds no text, so neither a screen reader's list of headings nor a contents
// list built from the page reads the button as part of it.

import { useEffect, useId, useRef, useState, type HTMLAttributes } from "react";
import { Check, Link2 } from "lucide-react";
import { copyText } from "./CopyButton";
import { toast } from "./Toasts";
import { assignHeadingIds, idsOfHeadings } from "@/lib/open-heading";

export type HeadingTag = "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

export function DocHeading({
  as: Tag,
  beside,
  children,
  ...rest
}: HTMLAttributes<HTMLHeadingElement> & { as: HeadingTag; /** The text stands beside the page's own: where its own page is, and how many levels lower it is drawn. */ beside?: { address: string; offset: number } }) {
  const words = useId();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy(e: React.MouseEvent<HTMLButtonElement>) {
    const heading = e.currentTarget.parentElement!;
    const text = heading.closest("article, .doc-read") ?? document;
    // All the sheets of the page's text (1.38.0): an id counts over them.
    const sheets = beside ? undefined : heading.closest("[data-reading-area]")?.querySelectorAll("article.doc-read");
    if (!beside && !heading.id) assignHeadingIds(sheets?.length ? [...sheets] : text);
    const id = beside ? (idsOfHeadings(text, beside.offset).get(heading) ?? "") : heading.id;
    await copyText(`${location.origin}${beside?.address ?? location.pathname}#${encodeURIComponent(id)}`);
    setCopied(true);
    toast("ok", "Link copied");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  const Icon = copied ? Check : Link2;
  return (
    <Tag {...rest} aria-labelledby={words}>
      <span id={words}>{children}</span>
      <button type="button" onClick={copy} data-tt={copied ? "Link copied" : "Copy link to this section"} aria-label="Copy link to this section" data-copied={copied || undefined} className="doc-heading-link">
        <Icon className="h-4 w-4" aria-hidden />
      </button>
    </Tag>
  );
}
