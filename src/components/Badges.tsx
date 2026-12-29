import Link from "next/link";
import type { DocType, DocStatus } from "@/lib/types";
import { TYPE_TONE, TYPE_LABEL, STATUS_TONE } from "@/lib/ui";
import { Chip, labelCase } from "./Chip";

export function TypeBadge({ type }: { type: DocType }) {
  return <Chip tone={TYPE_TONE[type]}>{TYPE_LABEL[type]}</Chip>;
}

export function StatusBadge({ status }: { status: DocStatus }) {
  return <Chip tone={STATUS_TONE[status]}>{labelCase(status)}</Chip>;
}

/** A tag; with `href`, a link to what else carries it (lib/search-query tagSearchHref). */
export function Tag({ label, href }: { label: string; href?: string }) {
  const look = "inline-flex max-w-full items-center break-all rounded-sm bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500";
  if (!href) return <span className={look}>#{label}</span>;
  return (
    <Link href={href} className={`${look} hover:bg-compass-50 hover:text-compass-700`} data-tt="Find documents with this tag">
      #{label}
    </Link>
  );
}
