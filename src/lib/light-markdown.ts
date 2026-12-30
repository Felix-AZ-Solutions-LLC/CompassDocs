// The light formatting of an announcement (1.29.11): bold, italic, links,
// lists and line breaks, over the text people already typed. The page
// (components/LightMarkdown) and the email (lib/newsletter renderLightHtml)
// run the same two steps, so they show the same thing. Isomorphic.
//
//   - HTML is not read: "<b>" is those characters, never a tag.
//   - The sanitizer's list below is all that can come out. Links go to http,
//     https, mailto, or a page of this workspace; nothing else is a link.
//   - A line break is a line break, as it was when the text was plain.
//   - A heading is a bold line, a picture is a link to it: a notice stays a
//     notice.

import { defaultSchema } from "rehype-sanitize";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";

export const LIGHT_SANITIZE_SCHEMA: typeof defaultSchema = {
  ...defaultSchema,
  tagNames: ["p", "strong", "em", "del", "a", "code", "pre", "br", "ul", "ol", "li", "blockquote", "hr", "table", "thead", "tbody", "tr", "th", "td"],
  attributes: { a: ["href"], ol: ["start"] },
  protocols: { href: ["http", "https", "mailto"] },
  clobber: [],
};

interface Node {
  type: string;
  value?: string;
  url?: string;
  alt?: string | null;
  children?: Node[];
}

const FLOW = new Set(["root", "blockquote", "listItem", "footnoteDefinition"]);

export function remarkLight() {
  const inline = (n: Node): Node[] => {
    if (n.type === "text") {
      return (n.value ?? "").split(/\r?\n/).flatMap((line, i) => {
        const text = { type: "text", value: i ? line.replace(/^[ \t]+/, "") : line };
        return i ? [{ type: "break" }, text] : [text];
      });
    }
    if (n.type === "html") return inline({ type: "text", value: n.value });
    if (n.type === "image") return n.url ? [{ type: "link", url: n.url, children: [{ type: "text", value: n.alt || n.url }] }] : [];
    if (n.type === "imageReference") return [{ type: "text", value: n.alt || "" }];
    if (n.children) n.children = n.children.flatMap(inline);
    return [n];
  };
  const flow = (n: Node): void => {
    n.children = n.children?.map((c) => {
      if (c.type === "html") return { type: "paragraph", children: inline(c) };
      if (c.type === "heading") return { type: "paragraph", children: [{ type: "strong", children: (c.children ?? []).flatMap(inline) }] };
      if (FLOW.has(c.type) || c.type === "list") {
        flow(c);
        return c;
      }
      if (c.children) c.children = c.children.flatMap(inline);
      return c;
    });
  };
  return (tree: unknown) => flow(tree as Node);
}

/** The first words of a text in Markdown, as plain words: a newsletter's line in the feed, an announcement's in its writers' list. */
export function newsExcerpt(markdown: string, max = 180): string {
  const words: string[] = [];
  let length = 0;
  const walk = (n: Node): void => {
    if (length > max || n.type === "html" || n.type === "image" || n.type === "code") return;
    if (n.value && (n.type === "text" || n.type === "inlineCode")) {
      words.push(n.value);
      length += n.value.length;
    }
    n.children?.forEach(walk);
    if (!n.children || n.type === "paragraph" || n.type === "heading" || n.type === "listItem" || n.type === "tableCell") words.push(n.type === "text" ? "" : " ");
  };
  // The editor's blocks (:::callout …) are markers, not words.
  walk(unified().use(remarkParse).use(remarkGfm).parse(markdown.replace(/^:{2,}.*$/gm, "")) as unknown as Node);
  const line = words.join("").replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 30)).replace(/[\s,;:.]+$/, "")}…`;
}
