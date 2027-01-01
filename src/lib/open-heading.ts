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
 * h4 "Scope" never takes the address an h2 "Scope" had.
 */
export function assignHeadingIds(root: ParentNode): void {
  const idFor = headingIds();
  for (const levels of ["h1, h2, h3", "h4, h5, h6"]) {
    root.querySelectorAll<HTMLElement>(levels).forEach((h) => {
      const text = (h.textContent || "").trim();
      if (!text) return;
      const id = idFor(text);
      if (!h.id) h.id = id;
      // Clear of the bar that sits at the top while you read.
      if (!h.style.scrollMarginTop) h.style.scrollMarginTop = "5rem";
    });
  }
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
