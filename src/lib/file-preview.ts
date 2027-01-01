import "server-only";

// A file's preview in a new tab (1.29.8). Every address that serves a file
// (a ticket's, a document's, the customer portal's, the public help
// center's) answers three more requests, after its own rights check and
// under it:
//
//   ?preview=1      a small page: the file's name, a Download button and the
//                   file: a PDF in a frame, a picture, audio or video in its
//                   element, text as escaped text. Anything else says that
//                   it can't be previewed and offers the download.
//   ?preview=pdf    the bytes of a PDF, for that frame
//   ?preview=media  the bytes of a picture, audio or video, for that page
//
// The plain address is the download it always was: links people saved, API
// clients and the connector get what they got.
//
// Files come from strangers (every email address can send one), so an
// uploaded file must never run or be taken for a page of ours:
//
//   - The type is read from the bytes (sniffPreview), never from the name or
//     from what the sender claimed, and only the types listed there are ever
//     sent as themselves, always with nosniff. The rest is the download.
//   - HTML, SVG and XML are never opened, not even as text.
//   - The page has no script and allows none: text is escaped into it, and
//     its policy loads nothing but this file.
//   - Pictures, audio and video keep the sandbox policy of the download. The
//     PDF's bytes can't: Chrome and Edge show a PDF with a viewer of their
//     own that older versions refuse to start inside a sandbox. Their policy
//     allows no script and no request instead, and only our own pages may
//     frame them. A browser never reads application/pdf as a page.
//
// next.config.js states the same policies for these addresses: on a built
// server its headers win over a route's own (test/file-preview.test.ts
// compares the two).

import { serveFile, type ServedFile } from "./attachment-files";
import { extOf } from "./file-kinds";
import { PREVIEW_PARAM } from "./file-preview-shared";
import { sniffImage, uploadReadStream } from "./uploads";

export type PreviewAsk = "page" | "pdf" | "media";
export type PreviewKind = { kind: "pdf" | "image" | "audio" | "video"; mime: string } | { kind: "text"; charset: "utf-8" | "utf-16le" | "utf-16be" | "windows-1252" } | { kind: "none" };

/** The preview page's own policy: no script, and nothing loaded but the file itself. */
export const PREVIEW_PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; media-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
/** The PDF's bytes: object-src and style-src are what the browsers' own viewers need. */
export const PREVIEW_PDF_CSP =
  "default-src 'none'; object-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
/** A picture, audio or video: the download's own policy. */
export const PREVIEW_MEDIA_CSP = "default-src 'none'; sandbox";

/** What a request asks for; null for the download, also when the question is asked twice or is not one of ours. */
export function previewAsked(req: Request): PreviewAsk | null {
  const all = new URL(req.url).searchParams.getAll(PREVIEW_PARAM);
  if (all.length !== 1) return null;
  return all[0] === "1" ? "page" : all[0] === "pdf" || all[0] === "media" ? all[0] : null;
}

// --- What a file is -------------------------------------------------------------------------

/** How much of a file is read to say what it is. */
const HEAD_BYTES = 64 * 1024;
/** How much of a text file the page shows. */
export const TEXT_BYTES = 512 * 1024;

const latin = (b: Buffer, from: number, to: number) => b.subarray(from, to).toString("latin1");

/** Text that a browser, or a reader who saves it, would take for a page or a drawing. */
const MARKUP = /^\s*(?:<\?xml|<!doctype|<!entity|<!--|<\/?[a-z][a-z0-9:_-]*(?:[\s/>]|$))/i;

/** What these first bytes are, among the few types a preview shows; "none" for everything else. */
export function sniffPreview(head: Buffer): PreviewKind {
  if (latin(head, 0, 5) === "%PDF-") return { kind: "pdf", mime: "application/pdf" };
  const image = sniffImage(head);
  if (image) return { kind: "image", mime: image.mime };
  if (latin(head, 4, 8) === "ftyp") {
    const brand = latin(head, 8, 12);
    if (/^M4[AB] $/.test(brand)) return { kind: "audio", mime: "audio/mp4" };
    if (brand === "qt  ") return { kind: "video", mime: "video/quicktime" };
    return /^(?:iso[a-z0-9]|mp4[0-9]|avc1|M4V |M4VP|dash|MSNV|3g[a-z0-9]{2})$/.test(brand) ? { kind: "video", mime: "video/mp4" } : { kind: "none" };
  }
  if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return latin(head, 0, 64).includes("webm") ? { kind: "video", mime: "video/webm" } : { kind: "none" };
  if (latin(head, 0, 4) === "OggS") return latin(head, 0, 256).includes("theora") ? { kind: "video", mime: "video/ogg" } : { kind: "audio", mime: "audio/ogg" };
  if (latin(head, 0, 4) === "RIFF" && latin(head, 8, 12) === "WAVE") return { kind: "audio", mime: "audio/wav" };
  if (latin(head, 0, 4) === "fLaC") return { kind: "audio", mime: "audio/flac" };
  if (latin(head, 0, 3) === "ID3" || (head.length > 3 && head[0] === 0xff && (head[1] & 0xe6) === 0xe2)) return { kind: "audio", mime: "audio/mpeg" };
  return sniffText(head);
}

function sniffText(head: Buffer): PreviewKind {
  let charset: "utf-8" | "utf-16le" | "utf-16be" | "windows-1252" = "utf-8";
  if (head.length >= 2 && head[0] === 0xff && head[1] === 0xfe) charset = "utf-16le";
  else if (head.length >= 2 && head[0] === 0xfe && head[1] === 0xff) charset = "utf-16be";
  else {
    if (head.includes(0)) return { kind: "none" };
    try {
      // stream: the bytes may stop in the middle of a letter.
      new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });
    } catch {
      charset = "windows-1252"; // an older program's log or CSV
    }
  }
  const text = new TextDecoder(charset).decode(head, { stream: true });
  if (MARKUP.test(text) || text.startsWith("{\\rtf")) return { kind: "none" };
  // Bytes that are no text say so with control characters. Tab, line ends, form feed and Escape (a colored log) are text.
  const odd = text.match(/[\u0000-\u0008\u000b\u000e-\u001a\u001c-\u001f]/g)?.length ?? 0;
  return odd > text.length / 1000 ? { kind: "none" } : { kind: "text", charset };
}

async function firstBytes(storedName: string, bytes: number, size: number): Promise<Buffer | null> {
  if (size <= 0) return Buffer.alloc(0);
  const stream = uploadReadStream(storedName, { start: 0, end: Math.min(bytes, size) - 1 });
  if (!stream) return null;
  const parts: Buffer[] = [];
  try {
    for await (const part of stream) parts.push(Buffer.from(part as Uint8Array));
  } catch {
    return null;
  }
  return Buffer.concat(parts);
}

/** Whether a stored file is a PDF by its first bytes: what a page may put in a frame (components/files/AttachedPdf). */
export async function startsAsPdf(file: Pick<ServedFile, "stored_name" | "size">): Promise<boolean> {
  const head = await firstBytes(file.stored_name, 16, Number(file.size));
  return head !== null && sniffPreview(head).kind === "pdf";
}

// --- The answers ----------------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function sizeText(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// The app's own colors, by the device's setting: a page without script can't read the choice this browser keeps.
const STYLE = `
:root{color-scheme:light dark;--bg:#f8fafc;--bar:#fff;--line:#e2e8f0;--ink:#0f172a;--soft:#475569;--btn:#2e75bd}
@media (prefers-color-scheme:dark){:root{--bg:#0b1220;--bar:#111a2c;--line:#26334a;--ink:#e2e8f0;--soft:#a3b1c6;--btn:#2563a8}}
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
header{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:8px 16px;background:var(--bar);border-bottom:1px solid var(--line)}
h1{flex:1 1 10rem;min-width:0;margin:0;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.size{color:var(--soft);font-size:12px;font-variant-numeric:tabular-nums}
a{color:inherit;border-radius:8px;padding:6px 12px;font-weight:500;text-decoration:none;border:1px solid var(--line)}
a.main{background:var(--btn);border-color:var(--btn);color:#fff}a:hover{text-decoration:underline}
a:focus-visible,main:focus-visible{outline:2px solid var(--btn);outline-offset:2px}
main{flex:1;min-height:0;overflow:auto;display:flex}
iframe{flex:1;border:0;width:100%;background:var(--bg)}
img,video{margin:auto;max-width:100%;max-height:100%;object-fit:contain}audio{margin:auto;width:min(32rem,90%)}
pre{margin:0;padding:16px;width:100%;font:13px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;tab-size:4}
.say{margin:auto;padding:24px;max-width:28rem;text-align:center}.say p{margin:0 0 16px;color:var(--soft)}
.note{margin:0;padding:8px 16px;background:var(--bar);border-bottom:1px solid var(--line);color:var(--soft);font-size:13px}
@media print{header,.note{display:none}main{overflow:visible}}`;

/** The address of this same file with another answer: relative, so a proxy in front of the server changes nothing. */
function sibling(req: Request, ask: PreviewAsk | null): string {
  const url = new URL(req.url);
  if (ask) url.searchParams.set(PREVIEW_PARAM, ask);
  else url.searchParams.delete(PREVIEW_PARAM);
  return `${url.pathname.split("/").pop() ?? ""}${url.search}`;
}

function page(req: Request, file: ServedFile, body: string, more = "", note = ""): Response {
  const name = esc(file.filename);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${name}</title><style>${STYLE}</style></head>
<body><header><h1 title="${name}">${name}</h1><span class="size">${sizeText(Number(file.size))}</span>${more}<a class="main" href="${esc(sibling(req, null))}" download="${name}">Download</a></header>${note}<main tabindex="0" aria-label="${name}">${body}</main></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": PREVIEW_PAGE_CSP,
      "Referrer-Policy": "same-origin",
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * The answer to a preview request for a file this caller may read (the route
 * has checked, exactly as for the download). `res` null: not something to
 * show, so the route goes on to its download. `opened`: a page that showed
 * what would otherwise have been downloaded, for the download count.
 */
export async function servePreview(req: Request, file: ServedFile, ask: PreviewAsk, extra: Record<string, string> = {}): Promise<{ res: Response | null; opened: boolean }> {
  const size = Number(file.size);
  const head = await firstBytes(file.stored_name, HEAD_BYTES, size);
  if (!head) return { res: null, opened: false };
  const what = sniffPreview(head);

  if (ask !== "page") {
    const wanted = what.kind === "pdf" ? "pdf" : what.kind === "image" || what.kind === "audio" || what.kind === "video" ? "media" : null;
    if (wanted !== ask || !("mime" in what)) return { res: null, opened: false };
    const served = serveFile(req, file, {
      ...extra,
      "Content-Type": what.mime,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      "Content-Security-Policy": ask === "pdf" ? PREVIEW_PDF_CSP : PREVIEW_MEDIA_CSP,
    });
    return { res: served?.res ?? null, opened: false };
  }

  const src = esc(sibling(req, what.kind === "pdf" ? "pdf" : "media"));
  const name = esc(file.filename);
  switch (what.kind) {
    case "pdf":
      // Phones show only a PDF that has the whole tab.
      return { res: page(req, file, `<iframe src="${src}" title="${name}"></iframe>`, `<a href="${src}">Full page</a>`), opened: true };
    case "image":
      return { res: page(req, file, `<img src="${src}" alt="${name}">`), opened: false };
    case "audio":
    case "video":
      return { res: page(req, file, `<${what.kind} src="${src}" controls preload="metadata" aria-label="${name}"></${what.kind}>`), opened: what.kind === "audio" };
    case "text": {
      if (size === 0) return { res: page(req, file, `<div class="say"><p>This file is empty.</p></div>`), opened: true };
      const bytes = size > head.length ? await firstBytes(file.stored_name, TEXT_BYTES, size) : head;
      if (!bytes) return { res: null, opened: false };
      const text = new TextDecoder(what.charset).decode(bytes, { stream: true });
      const note = size > bytes.length ? `<p class="note">This is the first ${sizeText(bytes.length)}. Download the file to see all of it.</p>` : "";
      return { res: page(req, file, `<pre>${esc(text)}</pre>`, "", note), opened: true };
    }
    default: {
      const ending = extOf(file.filename).slice(1).toUpperCase();
      return {
        res: page(req, file, `<div class="say"><p>${ending ? `This ${esc(ending)} file` : "This file"} can’t be previewed. Download it to open it on your computer.</p></div>`),
        opened: false,
      };
    }
  }
}
