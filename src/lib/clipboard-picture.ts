// What a paste into the rich editor is: a picture, or text that merely comes
// with one. Excel and Word put a rendered picture of the copied cells or
// words on the clipboard beside the real thing, so a picture being there is
// not enough to paste it.

type Clipboard = Pick<DataTransfer, "items" | "getData">;

/** The first picture in what was pasted or dropped. */
export function firstPicture(items: DataTransferItemList | null | undefined): File | null {
  for (const item of Array.from(items ?? [])) {
    if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile();
  }
  return null;
}

/** Words to read in this HTML. A browser copying a picture writes an <img> alone; styles and comments are not words. */
function htmlHasText(html: string): boolean {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  body.querySelectorAll("style, script, title").forEach((el) => el.remove());
  return !!body.textContent?.trim();
}

/** The name or path of the copied file itself, which file managers put beside its picture. */
function namesTheFile(text: string, file: File): boolean {
  const last = text.split(/[\\/]/).pop() ?? "";
  let decoded = last;
  try {
    decoded = decodeURIComponent(last);
  } catch {
    /* a name with a bare % */
  }
  return !!file.name && (last === file.name || decoded === file.name);
}

/** The picture to paste, or null when the clipboard's text is what was meant (or there is no picture). */
export function pastedPicture(data: Clipboard | null | undefined): File | null {
  const file = firstPicture(data?.items);
  if (!data || !file) return null;
  const html = data.getData("text/html");
  if (html.trim()) return htmlHasText(html) ? null : file;
  const text = data.getData("text/plain").trim();
  return text && !namesTheFile(text.split(/\r?\n/)[0].trim(), file) ? null : file;
}

/** Word's own pictures arrive as addresses on the writer's disk ("file:///C:/…"), which nobody can open: left out. */
export function dropLocalPictures(html: string): string {
  return html.replace(/<img\b[^>]*>/gi, (tag) => (/\ssrc\s*=\s*["']?file:/i.test(tag) ? "" : tag));
}
