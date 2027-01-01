// The branches of the sidebar's tree a person opened (1.29.5): spaces and
// pages, kept in a cookie the server reads, so a reload draws them open from
// the start. The branch being read opens by itself and isn't kept. Pure.

import type { PageRow } from "./doc-tree";

/** Where the document being read is in its space's tree. */
export interface Place {
  spaceId: number;
  docId: number;
  title: string;
  status: string;
  /** The pages it is under, outermost first. */
  trail: number[];
  /** When it was last saved: a new one means its sections may have changed. */
  stamp?: string;
}

/** One level of a space's pages, as GET /api/spaces/[id]/tree answers it. */
export interface PageLevel {
  pages: PageRow[];
  more: boolean;
}

export const TREE_COOKIE = "compass-tree";
/** Of each kind, the newest: a cookie travels with every request. */
const MAX_KEPT = 30;

export interface TreeOpen {
  spaces: number[];
  pages: number[];
}

const list = (s: string) =>
  s
    .split(".")
    .filter((x) => /^[1-9]\d{0,9}$/.test(x))
    .map(Number)
    .slice(-MAX_KEPT);

/** "s3.5p12.17"; anything else is nothing kept. */
export function readTreeOpen(raw: string | undefined | null): TreeOpen {
  const m = /^s([\d.]*)p([\d.]*)$/.exec((raw ?? "").slice(0, 2000));
  return { spaces: list(m?.[1] ?? ""), pages: list(m?.[2] ?? "") };
}

export function turnBranch(kept: TreeOpen, kind: keyof TreeOpen, id: number, open: boolean): TreeOpen {
  const rest = kept[kind].filter((x) => x !== id);
  return { ...kept, [kind]: (open ? [...rest, id] : rest).slice(-MAX_KEPT) };
}

export function treeCookie(kept: TreeOpen, secure = false): string {
  return `${TREE_COOKIE}=s${kept.spaces.join(".")}p${kept.pages.join(".")}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? "; Secure" : ""}`;
}
