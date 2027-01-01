// The words a search was for, in the text on screen (1.36.0). Shared by the
// document page (components/FoundWords) and a handbook's reader
// (handbooks/reader/HandbookFind). The CSS Custom Highlight API paints them
// (::highlight in globals.css), so the text's own elements stay as they were
// rendered. Browser only; which words is lib/handbook-find and lib/find-in-doc.

import { paneTop } from "./pane";
import { reveal } from "./open-heading";

/** One match: where it starts and ends, across elements where it has to ("reset <b>password</b>"). */
export interface FoundMatch {
  startContainer: Text;
  startOffset: number;
  endContainer: Text;
  endOffset: number;
}

const MAX = 500;
/** Names in the highlight registry (globals.css). */
const MARK = "found-words";
const CURRENT = "found-word-current";

/** What is not the document's text: pictures of text, controls, and what only a printed page shows. */
const SKIP = "svg, button:not(.md-sort), input, textarea, select, script, style, [data-not-text]";
/** Text on two sides of one of these is not one run of words. */
const BLOCK = "p, li, td, th, h1, h2, h3, h4, h5, h6, pre, summary, blockquote, dt, dd, figcaption, div, section, details, ul, ol, table, tr";

/** Every place `re` matches in the text under `root`, in reading order; hidden tabs and closed accordions included. */
export function findWords(root: Element, re: RegExp): FoundMatch[] {
  const found: FoundMatch[] = [];
  let run: Text[] = [];
  let holder: Element | null = null;
  const look = () => {
    const nodes = run;
    run = [];
    if (!nodes.length || found.length >= MAX) return;
    const starts: number[] = [];
    let text = "";
    for (const n of nodes) {
      starts.push(text.length);
      text += n.data;
    }
    /** The node that holds a place in the run; for an end, the one the last character is in. */
    const at = (pos: number, end: boolean): [Text, number] => {
      let i = starts.length - 1;
      while (i > 0 && (end ? starts[i] >= pos : starts[i] > pos)) i--;
      return [nodes[i], pos - starts[i]];
    };
    for (const m of text.matchAll(new RegExp(re.source, re.flags))) {
      if (!m[0] || found.length >= MAX) break;
      const [startContainer, startOffset] = at(m.index, false);
      const [endContainer, endOffset] = at(m.index + m[0].length, true);
      found.push({ startContainer, startOffset, endContainer, endOffset });
    }
  };
  const walk = document.createTreeWalker(root, 4 /* text */);
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    const el = n.parentElement;
    if (!el || el.closest(SKIP)) continue;
    const block = el.closest(BLOCK);
    if (block !== holder) look();
    holder = block;
    run.push(n);
  }
  look();
  return found;
}

const supported = () => typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined" && typeof StaticRange !== "undefined";

/** Marks them, one of them as the one being looked at. */
export function paintWords(found: FoundMatch[], current = -1): void {
  if (!supported()) return;
  // Static ranges: sorting a table moves its rows, and a live range there would empty itself.
  CSS.highlights.set(MARK, new Highlight(...found.map((m) => new StaticRange(m))));
  if (found[current]) {
    const one = new Highlight(new StaticRange(found[current]));
    one.priority = 1;
    CSS.highlights.set(CURRENT, one);
  } else CSS.highlights.delete(CURRENT);
}

export function unpaintWords(): void {
  if (!supported()) return;
  CSS.highlights.delete(MARK);
  CSS.highlights.delete(CURRENT);
}

/** Brings a match into the middle of the page, out of the tab or accordion it is in. `onlyIfAway`: not when it is in view already. */
export function goToMatch(m: FoundMatch, onlyIfAway = false): void {
  const el = m.startContainer.parentElement;
  if (!el) return;
  reveal(el);
  if (onlyIfAway) {
    const r = document.createRange();
    r.setStart(m.startContainer, m.startOffset);
    r.setEnd(m.endContainer, m.endOffset);
    const box = r.getBoundingClientRect?.();
    if (box && box.top >= paneTop() + 80 && box.bottom <= window.innerHeight - 80) return;
  }
  el.scrollIntoView({ block: "center", behavior: "instant" });
}
