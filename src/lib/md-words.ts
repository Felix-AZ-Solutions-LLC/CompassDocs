// The changed words of a rewritten passage, marked where they stand in the
// rendered text (1.36.0): a comparison shows the two passages whole, and in
// them what was taken out (<del>, struck through) and what was put in (<ins>,
// underlined). Words are compared as they read, not as Markdown, so making a
// word bold is not a change of words. Pure; lib/diff compares.

import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkDirective from "remark-directive";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { changedTokens } from "./diff";
import { remarkDocBlocks } from "./doc-blocks";
import { MD_SANITIZE_SCHEMA } from "./md-html";

export interface WordMarks {
  as: "ins" | "del";
  /** The words that changed, by their place in the text (wordsOfTree counts them). */
  at: Set<number>;
}

/** A word with what belongs in it ("don't", "7.5", "e-mail"), a run of spaces, or one sign. */
const TOKEN = /[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*|\s+|[^\s\p{L}\p{N}]/gu;
const tokens = (s: string): string[] => s.match(TOKEN) ?? [];

/** Code and diagrams are taken as they are by what draws them: nothing is marked in there. */
const whole = (node: any) => node.tagName === "pre" || node.tagName === "script" || node.tagName === "style";

function eachText(node: any, see: (text: any, parent: any) => void): void {
  for (const child of [...(node?.children ?? [])]) {
    if (child.type === "text") see(child, node);
    else if (child.type === "element" && !whole(child)) eachText(child, see);
  }
}

/** The same steps the page takes to its elements (MarkdownView), so both count the same words. */
const reader = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkDirective)
  .use(remarkDocBlocks)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeSanitize, MD_SANITIZE_SCHEMA);

function wordsIn(markdown: string): string[] {
  const out: string[] = [];
  eachText(reader.runSync(reader.parse(markdown), markdown), (t) => {
    for (const w of tokens(t.value)) if (w.trim()) out.push(w);
  });
  return out;
}

/** What to mark in a passage and in what it became; null where the words are the same, or hardly any stayed. */
export function wordMarksOf(oldText: string, newText: string): { del: WordMarks; ins: WordMarks } | null {
  const a = wordsIn(oldText);
  const b = wordsIn(newText);
  const changed = changedTokens(a, b);
  if (!changed) return null;
  const { a: gone, b: come } = changed;
  if (!gone.size && !come.size) return null;
  // Mostly other words: marking nearly everything says less than the two passages do.
  if (gone.size > a.length * 0.7 && come.size > b.length * 0.7) return null;
  return { del: { as: "del", at: gone }, ins: { as: "ins", at: come } };
}

/** Rehype plugin: wraps the changed words. After the sanitizer, so the marks are ours. */
export function rehypeWordMarks(marks: WordMarks) {
  return (tree: any) => {
    let n = 0;
    const texts: { text: any; parent: any }[] = [];
    eachText(tree, (text, parent) => texts.push({ text, parent }));
    for (const { text, parent } of texts) {
      const out: any[] = [];
      let changed = false;
      const put = (value: string, on: boolean) => {
        const last = out[out.length - 1];
        if (last && last.on === on) last.value += value;
        else out.push({ value, on });
      };
      for (const w of tokens(text.value)) {
        if (!w.trim()) {
          put(w, false);
          continue;
        }
        const on = marks.at.has(n++);
        changed ||= on;
        // The space between two changed words belongs to the change.
        const gap = out[out.length - 1];
        const before = out[out.length - 2];
        if (on && gap && !gap.on && before?.on && !gap.value.trim()) {
          out.pop();
          before.value += gap.value;
        }
        put(w, on);
      }
      if (!changed) continue;
      const nodes = out.map((p) =>
        p.on
          ? { type: "element", tagName: marks.as, properties: { className: [`word-${marks.as}`] }, children: [{ type: "text", value: p.value }] }
          : { type: "text", value: p.value }
      );
      parent.children.splice(parent.children.indexOf(text), 1, ...nodes);
    }
  };
}
