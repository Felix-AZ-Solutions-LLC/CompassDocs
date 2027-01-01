// An attached PDF on the page it is attached to (1.36.0, STYLEGUIDE.md "A PDF
// on the page"): its name, Open and Download, and under them the PDF. A phone
// shows a PDF only in a tab of its own, so there it is the row with Open.
// lib/attached-pdf says which files; the bytes come from the file's own
// address, which checks the reader's rights as it does for a download.

import { FileText } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { startsAsPdf } from "@/lib/file-preview";
import { PREVIEW_PARAM, previewHref } from "@/lib/file-preview-shared";
import { DownloadFile } from "./FileLink";
import { PdfFrame } from "./PdfFrame";

interface PdfFile {
  id: number;
  filename: string;
  stored_name: string;
  mime_type: string;
  size: number;
  replaced?: number | null;
}

/** `query`: what the address needs besides, a share link's token. */
export async function AttachedPdf({ files, query = "" }: { files: PdfFile[]; query?: string }) {
  // By its bytes, not its name: anything else would come as a download nobody asked for.
  const real = await Promise.all(files.map((f) => startsAsPdf(f)));
  const shown = files.filter((_, i) => real[i]);
  if (!shown.length) return null;
  return shown.map((f) => {
    const href = `/api/attachments/${f.id}${query ? `?${query}` : ""}`;
    // The address changes with the file, so a replaced one is not shown from before.
    const src = `${href}${query ? "&" : "?"}${f.replaced ? `v=${f.replaced}&` : ""}${PREVIEW_PARAM}=pdf`;
    return (
      <section key={f.id} aria-label={f.filename} className="my-6 overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
        <div className="flex items-center gap-3 py-2 pl-4 pr-2">
          <FileText className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
          <p className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-slate-800 [overflow-wrap:anywhere]">{f.filename}</span>
            <span className="block text-xs text-slate-500">PDF, {sizeText(Number(f.size))}</span>
          </p>
          <span className="flex shrink-0 items-center gap-1 print:hidden">
            <DownloadFile href={href} name={f.filename} />
            <a href={previewHref(href)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.filename} in a new tab`} className={buttonClass("secondary", "md")}>
              Open
            </a>
          </span>
        </div>
        <PdfFrame src={src} title={f.filename} />
      </section>
    );
  });
}

function sizeText(n: number): string {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}
