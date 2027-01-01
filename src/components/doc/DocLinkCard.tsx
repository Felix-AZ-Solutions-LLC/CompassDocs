// Another document as a compact card at the end of the one being read
// (1.37.0): its title, what it is about, and how the two belong together.
// `data-doc-link` names the document for whatever opens it beside this one.

import Link from "next/link";
import type { ReactNode } from "react";
import { FileText } from "lucide-react";

export interface LinkedDoc {
  id: number;
  title: string;
  summary: string;
  status: string;
  space_name: string;
  space_icon: string;
}

/** Cards side by side as the sheet allows. */
export const LINK_CARDS = "card-grid gap-2.5 [--card-min:16rem]";

export function DocLinkCard({ doc, note, action }: { doc: LinkedDoc; /** "Procedure for": how it belongs to this one. */ note?: string; /** A control at the card's corner. */ action?: ReactNode }) {
  return (
    <li className="group relative flex min-w-0">
      <Link
        href={`/doc/${doc.id}`}
        data-doc-link={doc.id}
        className={`flex min-w-0 flex-1 gap-2.5 rounded-lg border border-slate-200 bg-surface p-3 text-sm transition hover:border-compass-300 ${action ? "pr-10" : ""}`}
      >
        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-compass-600" aria-hidden />
        <span className="min-w-0">
          <span className="block break-words font-medium leading-snug text-slate-800">{doc.title}</span>
          {doc.summary && <span className="mt-0.5 line-clamp-2 text-slate-500">{doc.summary}</span>}
          <span className="mt-1 block text-xs text-slate-500">
            {note && `${note} · `}
            {doc.space_icon} {doc.space_name}
            {doc.status === "draft" ? " · draft" : ""}
          </span>
        </span>
      </Link>
      {action && <span className="absolute right-1.5 top-1.5">{action}</span>}
    </li>
  );
}
