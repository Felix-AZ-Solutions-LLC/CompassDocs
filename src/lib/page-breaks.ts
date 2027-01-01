// Page breaks (1.38.0): `::page-break`, or `::page-break[Section name]`, on a
// line of its own. On a document's page the sheet ends there and the next one
// begins (components/doc/ReadingSheets); on paper the next part starts on a
// new page; a name is a heading at the top of that part.
//
// This is the text side, for everything that reads Markdown as lines and not
// as a page: where the breaks are, and the same text without them. Only a
// break at the top level of a document counts, by the rules of the parser the
// page uses (lib/doc-blocks): one in a callout, a tab, an accordion, a list or
// a code block does nothing. Pure, client-safe.

/** A break as one line; the name, when it has one, is what the brackets hold. */
const LINE = /^ {0,3}::page-break(?:\[(.*)\])?(?:\{[^{}]*\})?[ \t]*$/i;

/** Quick: most documents have none. */
export const mayHavePageBreaks = (markdown: string): boolean => /::page-break/i.test(markdown);

/** The name a break's line gives: null without one, undefined when the line is not a break. */
export function breakName(line: string): string | null | undefined {
  const m = LINE.exec(line);
  return m ? plainLabel(m[1] ?? "") || null : undefined;
}

/** What is between the brackets, as written; "" without any. Undefined when the line is not a break. */
export function breakLabel(line: string): string | undefined {
  const m = LINE.exec(line);
  return m ? (m[1] ?? "") : undefined;
}

/** A label as it reads: without the marks of bold, italic and code, and without the backslashes. */
export function plainLabel(label: string): string {
  return label
    .replace(/\\([!-/:-@[-`{-~])|(\*{1,3}|`{1,3}|~~)/g, (_m, kept: string | undefined) => kept ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A name as a label that reads exactly so. */
export const labelOf = (name: string): string =>
  name
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\\[\]*_`~<>&$]/g, "\\$&");

/**
 * Calls `see` for every line, saying which breaks count: `name` is undefined
 * for an ordinary line, null for a break without a name, and `nested` is true
 * for a break that does nothing.
 */
function eachLine(markdown: string, see: (line: string, name: string | null | undefined, nested: boolean) => void): void {
  /** Inside ::: … :::, the colons that end it. The first line of as many does, whatever stands between. */
  let colons = 0;
  let fence = "";
  let html = false;
  /** In a list, how far in its text is: a line at least as far in belongs to it. */
  let list = 0;
  for (const line of markdown.split(/\r?\n/)) {
    let name: string | null | undefined;
    let nested = false;
    if (colons) {
      const end = /^ {0,3}(:{3,})[ \t]*$/.exec(line)?.[1].length ?? 0;
      if (end >= colons) colons = 0;
      // A code block in there shows its lines; a break is not one of its own.
      const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1] ?? "";
      if (mark && !fence) fence = mark;
      else if (fence && (!colons || (mark[0] === fence[0] && mark.length >= fence.length))) fence = "";
      if (colons && !fence && breakName(line.trim()) !== undefined) nested = true;
    } else if (fence) {
      const mark = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1] ?? "";
      if (mark[0] === fence[0] && mark.length >= fence.length) fence = "";
    } else if (html) {
      if (!line.trim()) html = false;
    } else {
      const indent = /^ */.exec(line)![0].length;
      const item = list && indent >= list ? null : /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?: {1,4}(?=\S)|[ \t]|$)/.exec(line);
      if (item) list = Math.max(item[0].length, 2);
      else if (line.trim() && indent < list) list = 0;
      const mark = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/.exec(line)?.[1] ?? "";
      const open = /^ {0,3}(:{3,})[a-z]/i.exec(line)?.[1].length ?? 0;
      if (mark) fence = mark;
      else if (open) colons = open;
      else if (/^ {0,3}<[a-z!/?]/i.test(line)) html = true;
      else {
        // Under a list item or in a quote: the page leaves it out.
        if (list && indent >= list) nested = breakName(line.trim()) !== undefined;
        else if (/^ {0,3}>/.test(line)) nested = breakName(line.replace(/^[\s>]+/, "")) !== undefined;
        else name = breakName(line);
      }
    }
    see(line, nested ? undefined : name, nested);
  }
}

/** The breaks that count, in order: the line each is on (from 0) and its name. */
export function pageBreaks(markdown: string): { line: number; name: string | null }[] {
  const out: { line: number; name: string | null }[] = [];
  if (!mayHavePageBreaks(markdown)) return out;
  let n = 0;
  eachLine(markdown, (_line, name) => {
    if (name !== undefined) out.push({ line: n, name });
    n++;
  });
  return out;
}

/**
 * The same text for what has no pages (an email, a slide, the words an
 * assistant or a search reads): a name is the heading it is on the page, and
 * nothing else is left of a break.
 */
export function withoutPageBreaks(markdown: string): string {
  if (!mayHavePageBreaks(markdown)) return markdown;
  const out: string[] = [];
  eachLine(markdown, (line, name, nested) => {
    if (name) out.push("", `## ${labelOf(name)}`, "");
    else if (name === null || nested) out.push("");
    else out.push(line);
  });
  return out.join("\n");
}
