// The search page's starter questions (1.29.6), made from the workspace's own
// pages with no AI: a heading that is already a question (an FAQ's), a title
// that is one, else a plain question about the document. Pure: the documents
// come from lib/db starterDocuments, which gives only published ones this
// person finds. One question a document, so a few pages give a few questions
// and an empty workspace gives none.

import type { DocType } from "./types";
import { withoutPageBreaks } from "./page-breaks";

const ASKS = /^(how|what|when|where|who|whom|whose|which|why|can|could|do|does|did|is|are|may|should|must|will)\b/i;

/** Without its tags, until none is left: taking one out can join two halves into another. */
function untagged(s: string): string {
  for (let last = ""; last !== s; ) {
    last = s;
    s = s.replace(/<[^<>]*>/g, "");
  }
  return s;
}

/** Heading text without its Markdown. */
const plain = (s: string): string =>
  untagged(
    s
      .slice(0, 300)
      .replace(/\s+/g, " ")
      .replace(/ #+ ?$/, "")
      .replace(/\{[^{}]*\} ?$/, "")
      .replace(/!?\[([^[\]]*)\]\([^()]*\)/g, "$1")
      .replace(/[*_`~]/g, "")
  )
    .replace(/\s+/g, " ")
    .trim();

const isQuestion = (s: string): boolean => s.length >= 10 && s.length <= 90 && s.endsWith("?") && ASKS.test(s);

/** The first heading that is a question, outside code. */
function questionHeading(content: string): string | null {
  let fence = "";
  for (const line of withoutPageBreaks(content).split(/\r?\n/)) {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1][0] ?? "";
    if (f && (!fence || f === fence)) {
      fence = fence ? "" : f;
      continue;
    }
    const h = !fence && line.length < 300 && /^#{1,4}\s+(.+)$/.exec(line);
    // "3. What if I'm late?" and "Q: …" in an FAQ
    const text = h ? plain(h[1]).replace(/^(\d+[.)]|Q\d*[:.])\s+/i, "") : "";
    if (text && isQuestion(text)) return text;
  }
  return null;
}

function aboutTitle(title: string, type: DocType): string | null {
  const t = plain(title);
  if (isQuestion(t)) return t;
  if (t.length < 4 || t.length > 70 || t.includes("?")) return null;
  const how = /^how to\s+(.+)$/i.exec(t);
  if (how) return `How do I ${how[1]}?`;
  if (type === "sop") return `What are the steps in “${t}”?`;
  if (type === "policy") return `What does “${t}” say?`;
  return `What should I know about “${t}”?`;
}

/** Up to `max` questions, headings that are questions first. */
export function starterQuestions(docs: { title: string; type: DocType; content: string }[], max = 4): string[] {
  const asked: string[] = [];
  const made: string[] = [];
  for (const d of docs) {
    const h = questionHeading(d.content);
    const q = h ?? aboutTitle(d.title, d.type);
    if (q && !asked.includes(q) && !made.includes(q)) (h ? asked : made).push(q);
  }
  return [...asked, ...made].slice(0, max);
}
