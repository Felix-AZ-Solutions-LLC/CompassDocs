// The text being read, for what follows the reader down the page (1.37.0):
// the contents, "3 of 9", the line at the top and whether the end has been on
// screen. A page marks its reading area (`data-reading-area`) and every
// `article.doc-read` in it is a part of the text, in order. A page without
// one (the help center's article) has its one article. Browser only.

const IN_AREA = "[data-reading-area] article.doc-read";

/** The text what stands beside it belongs to: the sheets next to it (1.38.0), or the one article it is in. */
export function partsBeside(el: Element): HTMLElement[] {
  const holder = el.parentElement;
  if (!holder) return [];
  const sheets = [...holder.querySelectorAll<HTMLElement>("article.doc-read")];
  return sheets.length > 0 ? sheets : [holder];
}

/** The parts of the text, first to last; a document open beside it is not among them. */
export function readingParts(): HTMLElement[] {
  const parts = [...document.querySelectorAll<HTMLElement>(IN_AREA)];
  if (parts.length > 0) return parts;
  const one = document.querySelector<HTMLElement>("article.doc-read") ?? document.querySelector<HTMLElement>("article");
  return one ? [one] : [];
}

/** Where the text ends on screen, or null when there is none. */
export function readingEnd(): number | null {
  return readingParts().at(-1)?.getBoundingClientRect().bottom ?? null;
}
