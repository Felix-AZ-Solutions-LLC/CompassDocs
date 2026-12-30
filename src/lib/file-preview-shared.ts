// Opening a file in a new tab instead of downloading it (1.29.8,
// STYLEGUIDE.md "Opening a file"). Pure, client-safe: the address of the
// preview, and which names are worth opening one for. What the preview
// shows is decided on the server, from the file's bytes (lib/file-preview);
// the plain address of a file is still its download.

import { codeLanguage, extOf, isPictureName } from "./file-kinds";

/** The query that asks a file's address for its preview: the page (1), or what the page shows (pdf, media). */
export const PREVIEW_PARAM = "preview";

const PLAYS = new Set([".pdf", ".mp4", ".m4v", ".mov", ".webm", ".ogv", ".mp3", ".m4a", ".wav", ".ogg", ".oga", ".flac"]);

/**
 * Whether a click on this file opens its preview. Files a browser can't show
 * (Office files, zips), and HTML, SVG and XML, which are never opened on our
 * own address, download on a click as they always did.
 */
export function opensInTab(filename: string): boolean {
  if (isPictureName(filename) || PLAYS.has(extOf(filename))) return true;
  const language = codeLanguage(filename);
  return language !== null && language !== "xml" && language !== "html";
}

/** The preview of the file at `href` (which may have a query of its own: a share token, an earlier version). */
export function previewHref(href: string): string {
  return `${href}${href.includes("?") ? "&" : "?"}${PREVIEW_PARAM}=1`;
}

/** What a file's name links to: its preview in a new tab, or the download when there is nothing to preview. */
export function fileLinkProps(href: string, filename: string): { href: string; target: "_blank"; rel: string } | { href: string; download: string } {
  return opensInTab(filename) ? { href: previewHref(href), target: "_blank", rel: "noopener noreferrer" } : { href, download: filename };
}
