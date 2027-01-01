// Going to a part of a document that may be tucked away (1.36.0): a heading in
// a tab that is not the one shown, or in a closed accordion, has no place on
// the page, so a link to it did nothing. `openHeading` opens what holds it,
// then goes there; the contents list, an address with a #heading and a search
// result all use it. Browser only.

import { headingIds } from "./heading-slug";

/** Told to a hidden tab's panel (`.md-tab`), which answers by showing it (DocTabs in components/DocBlocks). */
export const SHOW_TAB = "compass:show-tab";

/** Opens every closed accordion and shows every hidden tab around `el`, outermost first. True when something opened. */
export function reveal(el: Element): boolean {
  const closed: Element[] = [];
  for (let p: Element | null = el; p; p = p.parentElement) {
    if (p.tagName === "DETAILS" ? !(p as HTMLDetailsElement).open : p.matches(".md-tab-panels[data-ready] > .md-tab:not([data-on])")) closed.unshift(p);
  }
  for (const p of closed) {
    if (p.tagName === "DETAILS") (p as HTMLDetailsElement).open = true;
    else p.dispatchEvent(new CustomEvent(SHOW_TAB, { bubbles: true }));
  }
  return closed.length > 0;
}

/**
 * Gives a text's headings their ids (lib/heading-slug), leaving the ones that
 * have one. Levels 1 to 3 are numbered first, as the contents list does, so an
 * h4 "Scope" never takes the address an h2 "Scope" had. A text on several
 * sheets (1.38.0) is given all of them: the second "Scope" is "scope-2"
 * whichever sheet it is on.
 */
export function assignHeadingIds(text: ParentNode | ParentNode[]): void {
  for (const [h, id] of idsOfHeadings(text)) {
    if (!h.id) h.id = id;
    // Clear of the bar that sits at the top while you read.
    if (!h.style.scrollMarginTop) h.style.scrollMarginTop = "5rem";
  }
}

/**
 * The ids a text's headings have on its own page, without giving them. A text
 * that stands beside the page's own (components/doc/OpenBeside) leaves its
 * headings without one: both may have a "Scope", and the contents list would
 * find the wrong one. `offset` is how many levels lower than on its own page
 * its headings are drawn.
 */
export function idsOfHeadings(text: ParentNode | ParentNode[], offset = 0): Map<HTMLElement, string> {
  const ids = new Map<HTMLElement, string>();
  const idFor = headingIds();
  const all = (Array.isArray(text) ? text : [text]).flatMap((root) => [...root.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6")]);
  const first = (h: HTMLElement) => Number(h.tagName[1]) - offset <= 3;
  for (const h of [...all.filter(first), ...all.filter((x) => !first(x))]) {
    const text = (h.textContent || "").trim();
    if (text) ids.set(h, idFor(text));
  }
  return ids;
}

/** The element an address's #part names, or null. */
export function partOf(hash: string): HTMLElement | null {
  const raw = hash.replace(/^#/, "");
  if (!raw) return null;
  let id = raw;
  try {
    id = decodeURIComponent(raw);
  } catch {
    /* not encoded: as it stands */
  }
  return document.getElementById(id);
}

/** Goes to a heading (the element, its id, or "#id"), opening the tab or accordion it is in. False when there is none. */
export function openHeading(target: string | HTMLElement, behavior: ScrollBehavior = "auto"): boolean {
  const el = typeof target === "string" ? partOf(target) : target;
  if (!el) return false;
  reveal(el);
  el.scrollIntoView({ behavior });
  return true;
}
