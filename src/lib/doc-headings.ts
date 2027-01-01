// A document's sections for the side panel (1.37.0): its top-level headings,
// read from the page itself (components/nav/DocSections), and the same list
// made from the text for the first paint (lib/space-panel). Pure.

import { headingIds } from "./heading-slug";
import { sameTitle } from "./drop-title";
import { plainSnippet } from "./snippet";

export interface DocHeading {
  id: string;
  text: string;
  level: number;
}

/** The shallowest level that has more than one heading; one section alone is no list. */
export function topSections(all: DocHeading[]): DocHeading[] {
  for (const level of [1, 2, 3]) {
    const some = all.filter((h) => h.level === level);
    if (some.length > 1) return some;
  }
  return [];
}

/** The headings of a document's text, with the ids the page gives them. A heading inside a block may be missed: the page corrects it. */
export function headingsIn(markdown: string, title: string): DocHeading[] {
  const idFor = headingIds();
  const out: DocHeading[] = [];
  let fence = "";
  let first = true;
  for (const line of markdown.split(/\r?\n/)) {
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && (!fence || (mark[0] === fence[0] && mark.length >= fence.length))) fence = fence ? "" : mark;
    else if (!fence) {
      const h = /^\s{0,3}(#{1,3})\s+(.*?)\s*#*\s*$/.exec(line);
      const text = h ? plainSnippet(h[2]) : "";
      if (h && text && !(first && h[1].length === 1 && sameTitle(text, title))) out.push({ id: idFor(text), text, level: h[1].length });
    }
    if (line.trim()) first = false;
  }
  return out;
}
