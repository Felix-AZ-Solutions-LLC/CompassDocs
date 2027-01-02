// A linked document opened beside the one being read (1.37.0): what the
// panel is sent (GET /api/documents/[id]/beside) and which links open it.
// Pure, client-safe.

import type { UrlRewrite } from "./md-url-rewrite";
import type { DocStatus, DocType } from "./types";

export interface BesideDocument {
  id: number;
  title: string;
  type: DocType;
  status: DocStatus;
  author: string;
  updated_at: string;
  minutes: number;
  summary: string;
  content: string;
  /** A training deck: its slide breaks are not drawn, as on its page. */
  deck: boolean;
  /** Files replaced since they were put in, by id: their address says so (lib/md-url-rewrite). */
  replaced: Record<number, number>;
  /** The PDFs its page shows under the text (lib/attached-pdf): here a row that opens each. */
  pdfs: { id: number; filename: string }[];
  /** The facts box of a policy or a procedure (1.38.0, lib/doc-facts). */
  facts: { appliesTo: string; owner: string; lastReviewed: string | null; points: string[] } | null;
  /** This reader is asked to confirm it and hasn't: only its own page can take that. */
  confirm: boolean;
}

/** A document in the panel, and the heading the link asked for. */
export interface BesideStop {
  id: number;
  hash: string;
}

/** The document an address opens: /doc/12 or /doc/12#section on this site, nothing else of it (its editor, its history, one with a query). */
export function docAddress(href: string, here: string): BesideStop | null {
  let url: URL;
  try {
    url = new URL(href, here);
  } catch {
    return null;
  }
  if (url.origin !== new URL(here).origin || url.search) return null;
  const id = /^\/doc\/([1-9]\d{0,8})\/?$/.exec(url.pathname)?.[1];
  if (!id) return null;
  let hash = url.hash.slice(1);
  try {
    hash = decodeURIComponent(hash);
  } catch {
    /* as written */
  }
  return { id: Number(id), hash };
}

/** The files of a document that were replaced, each with the number of its latest version. */
export const replacedIn = (files: { id: number; replaced?: number | null }[]): Record<number, number> =>
  Object.fromEntries(files.flatMap((f) => (f.replaced ? [[f.id, f.replaced]] : [])));

/** A picture or a video whose file was replaced, under an address a browser hasn't kept. */
export function replacedFiles(replaced: Record<number, number>): UrlRewrite | undefined {
  if (Object.keys(replaced).length === 0) return undefined;
  return (url, at) => {
    const id = /^\/api\/attachments\/(\d+)$/.exec(url)?.[1];
    return at.attribute !== "href" && id && replaced[Number(id)] ? `${url}?v=${replaced[Number(id)]}` : url;
  };
}

/** A deck's text without its questions: the page doesn't draw them, and they name the right answers. */
export function withoutQuizzes(markdown: string): string {
  let fence = "";
  let quiz = false;
  return markdown
    .split("\n")
    .filter((line) => {
      if (quiz) {
        if (/^\s*:::+\s*$/.test(line)) quiz = false;
        return false;
      }
      const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (mark && (!fence || (mark[0] === fence[0] && mark.length >= fence.length))) fence = fence ? "" : mark;
      else if (!fence && /^\s*:::+\s*quiz\b/.test(line)) {
        quiz = true;
        return false;
      }
      return true;
    })
    .join("\n");
}
