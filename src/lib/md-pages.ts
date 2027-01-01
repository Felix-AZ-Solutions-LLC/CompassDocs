// Page breaks on a rendered page (1.38.0; the text side is lib/page-breaks).
// Runs after the sanitizer, on what remarkDocBlocks made of `::page-break`.
//
// A document is its parts. A break with a name begins its part with that name
// as a heading, which is what the contents, the "3 of 9", a link to the
// section and the copy-link icon go by. A part with nothing in it is none: a
// break at the start, at the end, or two in a row make no empty sheet, and a
// name that stood there stays, as the heading it is, with the next part (or
// at the end of the last one).

type Node = any;

const isBreak = (n: Node): boolean =>
  n?.type === "element" && n.tagName === "div" && Array.isArray(n.properties?.className) && n.properties.className.includes("md-page-break");
/** A deck's slide breaks and questions, which its page leaves out (MarkdownView slideBreaks "hidden"). */
const slideThing = (n: Node): boolean => n.tagName === "hr" || (Array.isArray(n.properties?.className) && n.properties.className.includes("md-quiz"));
const hasSomething = (nodes: Node[], deck: boolean): boolean =>
  nodes.some((n) => (n.type === "element" && !(deck && slideThing(n))) || (n.type === "text" && n.value.trim() !== ""));
const heading = (name: string): Node => ({ type: "element", tagName: "h2", properties: {}, children: [{ type: "text", value: name }] });

/** The parts of a rendered text, each with the heading its break named. One part when there is no break. */
function partsOf(root: Node, deck: boolean): Node[][] {
  const parts: Node[][] = [];
  let names: Node[] = [];
  let now: Node[] = [];
  const end = () => {
    if (hasSomething(now, deck)) {
      parts.push([...names, ...now]);
      names = [];
    }
    now = [];
  };
  for (const n of root.children ?? []) {
    if (!isBreak(n)) {
      now.push(n);
      continue;
    }
    end();
    const name = String(n.properties.dataTitle ?? "").trim();
    if (name) names.push(heading(name));
  }
  end();
  if (names.length) {
    if (parts.length) parts[parts.length - 1].push(...names);
    else parts.push(names);
  }
  return parts.length ? parts : [[]];
}

/**
 * "sheets": each part is one `section[data-part]`, which the page draws as a
 * sheet of its own. Otherwise the text is one piece, with a line
 * (`div.md-page-break`) where a part begins: a new page on paper.
 */
export function rehypePages(mode: "sheets" | "line", deck = false) {
  return (tree: Node) => {
    const breaks = (tree.children ?? []).some(isBreak);
    if (mode === "line") {
      if (!breaks) return;
      tree.children = partsOf(tree, deck).flatMap((part, i) =>
        i ? [{ type: "element", tagName: "div", properties: { className: ["md-page-break"], dataPart: i }, children: [] }, ...part] : part
      );
      return;
    }
    const parts = partsOf(tree, deck);
    tree.children = parts.map((children, i) => ({
      type: "element",
      tagName: "section",
      properties: { dataPart: i, dataParts: parts.length },
      children,
    }));
  };
}
