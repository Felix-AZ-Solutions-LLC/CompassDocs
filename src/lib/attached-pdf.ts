// Which attached PDFs a page shows in itself, not only in its list of files
// (1.36.0). An editor's choice for a file decides; where nobody chose, a page
// with little text and one PDF is a page about that PDF, and shows it. Pure,
// for the page and for the Attachments panel's menu.

import { withoutPageBreaks } from "./page-breaks";

/** Text shorter than this is "little": a line or two about the file. */
export const LITTLE_TEXT = 400;

export interface MaybePdf {
  filename: string;
  mime_type: string;
  /** The editor's choice: true, false, or null where nobody chose. */
  on_page?: boolean | null;
}

export const isPdf = (a: Pick<MaybePdf, "filename" | "mime_type">): boolean => a.mime_type === "application/pdf" || /\.pdf$/i.test(a.filename);

/** How much a reader sees of a text: its letters, without addresses, marks and what embeds something. */
export function readLength(markdown: string): number {
  return withoutPageBreaks(markdown)
    .replace(/^::\w+.*$/gm, " ")
    .replace(/^:::+.*$/gm, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]{0,500}>/g, " ")
    .replace(/[#*_`~|>-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim().length;
}

/** The PDFs to show on the page, in the order the files are listed. */
export function pdfsOnPage<T extends MaybePdf>(files: T[], content: string): T[] {
  const pdfs = files.filter(isPdf);
  const auto = pdfs.length === 1 && readLength(content) < LITTLE_TEXT;
  return pdfs.filter((a) => a.on_page ?? auto);
}
