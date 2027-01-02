// "[Doc 1]" in an answer the AI wrote, as a link to the document it names
// (lib/ai buildContext numbers them; `sources` come in the same order). Runs
// after the sanitizer, so the mark is ours and never the model's: MarkdownView
// draws a[data-cite] from `sources`, not from what the text says.
//
// A number with no source stays as it was written, and so do a citation in
// code and one that is already in a link. "[Directory]" stays too: the people
// it means are shown under the answer.

const MARK = / ?\[((?:Doc \d{1,2}|Directory)(?:,\s*(?:Doc \d{1,2}|Directory))*)\]/g;

const text = (value: string) => ({ type: "text", value });
const cite = (n: number) => ({
  type: "element",
  tagName: "sup",
  properties: {},
  children: [{ type: "element", tagName: "a", properties: { dataCite: n }, children: [text(String(n))] }],
});

export function rehypeCitations(sources: number) {
  const split = (value: string): any[] => {
    const out: any[] = [];
    let last = 0;
    for (const m of value.matchAll(MARK)) {
      const names = m[1].split(/,\s*/);
      const cited = names.map((n) => Number(/^Doc (\d+)$/.exec(n)?.[1])).filter((n) => n >= 1 && n <= sources);
      if (cited.length === 0) continue;
      const rest = names.filter((n) => !cited.includes(Number(/^Doc (\d+)$/.exec(n)?.[1])));
      out.push(text(value.slice(last, m.index)), ...cited.map(cite), ...(rest.length ? [text(` [${rest.join(", ")}]`)] : []));
      last = m.index + m[0].length;
    }
    return last ? [...out, text(value.slice(last))] : [text(value)];
  };
  const walk = (node: any) => {
    node.children = (node.children ?? []).flatMap((c: any) => {
      if (c.type === "text") return split(c.value);
      if (c.type === "element" && !["a", "code", "pre"].includes(c.tagName)) walk(c);
      return [c];
    });
  };
  return (tree: any) => walk(tree);
}
