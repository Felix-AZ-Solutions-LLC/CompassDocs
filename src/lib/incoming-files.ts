// What a paste or a drop brings in (1.29.0, "Paste, drop, see"; STYLEGUIDE
// §Attaching files). Pure and client-safe, so tests can run it.
//
// The paste rule: when the clipboard also carries text, text wins. Excel,
// Word and web pages put a picture of the copied cells beside the text, and
// someone pasting a table wants the table. Only a clipboard with files and
// no words of its own attaches: a screenshot, a copied picture, files copied
// in the file manager (macOS adds their names as text, which is not writing).

export interface TransferLike {
  types?: readonly string[];
  items?: ArrayLike<{ kind: string; type: string; getAsFile(): File | null; webkitGetAsEntry?(): { isDirectory: boolean } | null }> | null;
  files?: ArrayLike<File> | null;
  getData(type: string): string;
}

/** Is someone dragging files (not text or a link) over the page? */
export function carriesFiles(dt: Pick<TransferLike, "types"> | null | undefined): boolean {
  return !!dt?.types && Array.from(dt.types).includes("Files");
}

/** The words in a piece of clipboard HTML: none in `<img src=…>`, which is what copying a picture gives. */
function wordsIn(html: string): string {
  if (!html || typeof DOMParser === "undefined") return "";
  // An inert document: nothing in it loads or runs.
  const body = new DOMParser().parseFromString(html, "text/html").body;
  body.querySelectorAll("style, script").forEach((el) => el.remove());
  return (body.textContent ?? "").replace(/\s+/g, " ").trim();
}

function read(dt: TransferLike): { files: File[]; folders: number } {
  const files: File[] = [];
  let folders = 0;
  const items = dt.items ? Array.from(dt.items).filter((i) => i.kind === "file") : [];
  if (items.length) {
    for (const i of items) {
      if (i.webkitGetAsEntry?.()?.isDirectory) folders++;
      else {
        const f = i.getAsFile();
        if (f) files.push(f);
      }
    }
  } else files.push(...Array.from(dt.files ?? []));
  return { files, folders };
}

const NAMELESS_RE = /^(image|blob|clipboard|unknown)?(\.(png|jpe?g|gif|webp|bmp|tiff?))?$/i;
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/bmp": "bmp", "image/tiff": "tiff" };

/**
 * "Screenshot 2026-12-29 at 10.42.07.png": every browser calls a pasted
 * screenshot image.png, and six of those on a ticket tell nobody anything.
 * The clock is the person's own. A file with a real name keeps it.
 */
export function pastedName(file: File, now: Date, nth = 0): string {
  const name = file.name ?? "";
  if (!NAMELESS_RE.test(name)) return name;
  const ext = EXT[file.type] ?? /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  if (!ext) return name || "Pasted file";
  const p = (n: number) => String(n).padStart(2, "0");
  const day = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  return `Screenshot ${day} at ${p(now.getHours())}.${p(now.getMinutes())}.${p(now.getSeconds())}${nth ? ` (${nth + 1})` : ""}.${ext}`;
}

/** The files a paste attaches; [] leaves the paste to the text box. */
export function filesFromPaste(dt: TransferLike | null | undefined, now = new Date()): File[] {
  if (!dt) return [];
  const { files } = read(dt);
  if (!files.length) return [];
  const text = dt.getData("text/plain").trim();
  if (text) {
    const names = new Set(files.map((f) => f.name));
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.every((l) => names.has(l) || names.has(l.split(/[\\/]/).pop() ?? ""))) return [];
  } else if (wordsIn(dt.getData("text/html"))) return [];
  let nth = 0;
  return files.map((f) => {
    const name = pastedName(f, now, nth);
    if (name === f.name) return f;
    nth++;
    return new File([f], name, { type: f.type, lastModified: f.lastModified });
  });
}

/** The files a drop attaches, and how many folders came with them (a browser can't attach a folder). */
export function filesFromDrop(dt: TransferLike | null | undefined): { files: File[]; folders: number } {
  return dt ? read(dt) : { files: [], folders: 0 };
}

/** The picture types a browser can show as a thumbnail (never svg: it can carry script). */
const PICTURES: ReadonlySet<string> = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp"]);
export const isPicture = (type: string): boolean => PICTURES.has(type.toLowerCase());

export function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** How far each file of one combined request has gone up, from the bytes sent so far (files go in order). */
export function spreadProgress(sizes: readonly number[], loaded: number, total: number): number[] {
  // The form's own text goes first and its size isn't known apart: what is over the files' sum is taken off the front.
  let left = loaded - Math.max(0, total - sizes.reduce((a, b) => a + b, 0));
  return sizes.map((size) => {
    const sent = Math.max(0, Math.min(size, left));
    left -= size;
    return size ? Math.floor((sent / size) * 100) : 100;
  });
}
