// Is what was pasted Markdown? (1.29.4, "Type / to insert anything".) Text
// written in a code editor, a chat or a README arrives as plain characters;
// the rich editor turns it into formatting, with one Undo to have the plain
// text back. Only signs that nobody types by accident count, so a paragraph,
// a path or a sum stays what it is. Client-safe; `sourceHtml` needs a DOM.

const LINE: RegExp[] = [
  /^#{1,6}[ \t]+\S/m, // # Heading
  /^[ \t]{0,3}(```|~~~)/m, // code fence
  /^:{3,}(note|info|tip|warning|danger|details|tabs)\b/m, // our own blocks
  /^::(video|embed)(\[.*\])?\{.*\}[ \t]*$/m,
  /^::page-break(\[.*\])?[ \t]*$/m,
  /^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+\S/m, // - [ ] task
  /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$/m, // table rule
  /^>[ \t]+\S/m, // > quote
];
const INLINE: RegExp[] = [
  /(^|[\s(])\*\*[^\s*]([^*\n]*[^\s*])?\*\*(?=$|[\s).,;:!?])/m, // **bold**
  /(^|[^\\])\[[^\]\n]+\]\((https?:\/\/|mailto:|\/)[^)\s]*\)/, // [text](address)
  /(^|\s)~~[^\s~][^~\n]*~~/,
  /(^|[\s(])`[^`\n]+`(?=$|[\s).,;:!?])/m, // `code`
];

/** Two or more items in a row: one line that starts with a dash is not a list. */
function hasList(text: string): boolean {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const bullet = (l: string | undefined) => !!l && /^[ \t]*[-*+][ \t]+\S/.test(l);
  const number = (l: string | undefined) => !!l && /^[ \t]*\d{1,3}[.)][ \t]+\S/.test(l);
  return lines.some((l, i) => (bullet(l) && bullet(lines[i + 1])) || (number(l) && number(lines[i + 1])));
}

export function looksLikeMarkdown(text: string): boolean {
  if (!text.trim()) return false;
  return LINE.some((re) => re.test(text)) || INLINE.some((re) => re.test(text)) || hasList(text);
}

/**
 * Clipboard HTML that only shows source text (VS Code's colored lines):
 * nothing but div, span, br and pre. Formatting from a page or from Word has
 * paragraphs, headings, lists or tables, and is pasted as it is.
 */
export function sourceHtml(html: string): boolean {
  if (!html.trim()) return true;
  const body = new DOMParser().parseFromString(html, "text/html").body;
  return Array.from(body.querySelectorAll("*")).every((el) => /^(DIV|SPAN|BR|PRE|CODE|META|STYLE)$/.test(el.tagName));
}

/** The Markdown to turn into formatting, or null to paste as always. */
export function pastedMarkdown(data: Pick<DataTransfer, "getData"> | null | undefined): string | null {
  if (!data) return null;
  const text = data.getData("text/plain");
  return looksLikeMarkdown(text) && sourceHtml(data.getData("text/html")) ? text : null;
}
