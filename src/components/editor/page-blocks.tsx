"use client";

// Two blocks of the rich editor that are a line or more of the document's own
// text and not a box to write in.
//
// A page break (1.38.0, lib/page-breaks): the sheet ends at the line, and the
// new section's name, if it has one, is written under it. At the top of a
// document only; where text or a paste puts one inside another block it says
// that it does nothing there.
//
// A training page's quiz and compliance blocks (1.38.0): kept letter for
// letter, shown as a card. They are written in the Markdown tab. Before this
// they came apart into plain text on the first save here.

import { useEffect, useState } from "react";
import { Node } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { ShieldCheck, SquareCheck, SquareSplitVertical, X } from "lucide-react";
import { breakName, labelOf } from "@/lib/page-breaks";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const TRAINING_OPEN = /^(:{3,})(quiz|compliance)(?![\w-]).*$/;

/** The markdown-it rules for both, by what the page's own parser takes for one (lib/doc-blocks, lib/training). */
export function pageBlockRules(md: any): void {
  const opts = { alt: ["paragraph", "reference", "blockquote", "list"] };
  md.block.ruler.before(
    "fence",
    "cd_page_break",
    (state: any, startLine: number, _endLine: number, silent: boolean) => {
      if (state.sCount[startLine] - state.blkIndent >= 4) return false;
      const line = state.src.slice(state.bMarks[startLine] + state.tShift[startLine], state.eMarks[startLine]).trimEnd();
      const name = breakName(line);
      if (name === undefined) return false;
      if (silent) return true;
      const token = state.push("html_block", "", 0);
      token.content = `<div class="md-page-break" data-title="${esc(name ?? "")}" data-source="${esc(line)}"></div>\n`;
      token.map = [startLine, startLine + 1];
      state.line = startLine + 1;
      return true;
    },
    opts
  );
  md.block.ruler.before(
    "fence",
    "cd_training_block",
    (state: any, startLine: number, endLine: number, silent: boolean) => {
      if (state.sCount[startLine] - state.blkIndent >= 4) return false;
      const at = (n: number) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]).trimEnd();
      const open = TRAINING_OPEN.exec(at(startLine));
      if (!open) return false;
      if (silent) return true;
      let end = startLine + 1;
      while (end < endLine && !(/^:{3,}$/.test(at(end)) && at(end).length >= open[1].length)) end++;
      const closed = end < endLine;
      const source = state.getLines(startLine, closed ? end + 1 : end, state.blkIndent, false).trimEnd();
      const token = state.push("html_block", "", 0);
      token.content = `<div class="md-training" data-source="${esc(source)}"></div>\n`;
      token.map = [startLine, closed ? end + 1 : end];
      state.line = closed ? end + 1 : end;
      return true;
    },
    opts
  );
}

// --- Page break ---------------------------------------------------------------

/** Into the text after (or before) a block that holds none itself; a paragraph is made where there is none. */
function leaveTo(editor: Editor, from: number, size: number, dir: 1 | -1): void {
  const { state, view } = editor;
  const edge = dir > 0 ? from + size : from;
  const next = dir > 0 ? state.doc.resolve(edge).nodeAfter : state.doc.resolve(edge).nodeBefore;
  const tr = state.tr;
  if (!next || (dir > 0 && !next.isTextblock && next.isAtom)) tr.insert(edge, state.schema.nodes.paragraph.create());
  const sel = TextSelection.findFrom(tr.doc.resolve(edge), dir, true) ?? TextSelection.near(tr.doc.resolve(edge), dir);
  view.dispatch(tr.setSelection(sel).scrollIntoView());
  view.focus();
}

function PageBreakView({ node, editor, getPos, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const at = () => getPos() ?? 0;
  // Where it stands decides whether it does anything, and it can be moved: asked on every change of the text.
  const [nested, setNested] = useState(() => editor.state.doc.resolve(at()).depth > 0);
  useEffect(() => {
    const look = () => {
      const pos = getPos();
      if (pos !== undefined) setNested(editor.state.doc.resolve(pos).depth > 0);
    };
    look();
    editor.on("update", look);
    return () => void editor.off("update", look);
  }, [editor, getPos]);

  const remove = () => {
    const pos = at();
    deleteNode();
    const { state, view } = editor;
    view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(Math.min(pos, state.doc.content.size)))));
    view.focus();
  };

  return (
    <NodeViewWrapper contentEditable={false} className={`doc-break ${selected ? "is-selected" : ""}`} data-page-break>
      <div className="doc-break-line">
        <span className="doc-break-label">
          <SquareSplitVertical className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {nested ? "This page break does nothing inside another block" : "Page break"}
          <button type="button" onClick={remove} data-tt="Remove the page break" aria-label="Remove the page break" className="doc-break-remove">
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </span>
      </div>
      {!nested && (
        <input
          className="doc-break-name frame-input"
          value={String(node.attrs.name ?? "")}
          aria-label="Name of the new section (optional)"
          placeholder="Section name (optional)"
          maxLength={200}
          onChange={(e) => updateAttributes({ name: e.target.value })}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              leaveTo(editor as Editor, at(), node.nodeSize, 1);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              leaveTo(editor as Editor, at(), node.nodeSize, -1);
            } else if ((e.key === "Backspace" || e.key === "Delete") && e.currentTarget.value === "") {
              e.preventDefault();
              remove();
            }
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

export const PageBreakNode = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  addAttributes() {
    return {
      name: { default: "" },
      /** The line as it was written, kept while the name stays what it was. */
      source: { default: "" },
    };
  },
  parseHTML() {
    return [
      {
        tag: "div.md-page-break",
        getAttrs: (el) => ({
          name: (el as HTMLElement).getAttribute("data-title") ?? "",
          source: (el as HTMLElement).getAttribute("data-source") ?? "",
        }),
      },
    ];
  },
  renderHTML({ node }) {
    return ["div", { class: "md-page-break", "data-title": node.attrs.name, "data-source": node.attrs.source }];
  },
  addKeyboardShortcuts() {
    return {
      // On the break itself, Enter goes to its name.
      Enter: ({ editor }) => {
        const { selection } = editor.state;
        if (!(selection instanceof NodeSelection) || selection.node.type.name !== this.name) return false;
        return focusName(editor as Editor, selection.from);
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(PageBreakView);
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const name = String(node.attrs.name ?? "").replace(/\s+/g, " ").trim();
          const source = String(node.attrs.source ?? "");
          state.write(source && (breakName(source) ?? "") === name && breakName(source) !== undefined ? source : `::page-break${name ? `[${labelOf(name)}]` : ""}`);
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});

function focusName(editor: Editor, pos: number): boolean {
  const el = editor.view.nodeDOM(pos);
  const input = el instanceof HTMLElement ? el.querySelector<HTMLInputElement>("input.doc-break-name") : null;
  input?.focus();
  return !!input;
}

/**
 * Puts a page break where the caret is, at the top of the document: out of
 * whatever block the caret is in, between two halves of a paragraph when it
 * is in the middle of one. Text always follows it. Then its name is next.
 */
export function insertPageBreak(editor: Editor): void {
  const { state, view } = editor;
  const { schema, selection } = state;
  const tr = state.tr;
  const node = schema.nodes.pageBreak.create();
  let at: number;
  const { $from } = selection;
  if (!selection.empty && $from.depth === 1 && !(selection instanceof NodeSelection)) tr.deleteSelection();
  const $at = tr.selection.$from;
  if ($at.depth === 0) at = tr.selection.to;
  else if ($at.depth > 1 || !$at.parent.isTextblock || $at.parent.type.spec.code) at = $at.after(1);
  else if ($at.parent.content.size === 0) {
    at = $at.before(1);
    tr.delete(at, $at.after(1));
  } else if ($at.parentOffset === 0) at = $at.before(1);
  else if ($at.parentOffset === $at.parent.content.size) at = $at.after(1);
  else {
    tr.split($at.pos);
    at = tr.doc.resolve($at.pos).after(1);
  }
  tr.insert(at, node);
  const after = at + node.nodeSize;
  if (after >= tr.doc.content.size) tr.insert(after, schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.near(tr.doc.resolve(after), 1)).scrollIntoView();
  view.dispatch(tr);
  view.focus();
  // Its input is drawn by React a moment later.
  let tries = 0;
  const next = () => {
    if (editor.isDestroyed || focusName(editor, at) || ++tries > 20) return;
    requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
}

// --- Training blocks ----------------------------------------------------------

const TRAINING_KIND = {
  quiz: { label: "Quiz", Icon: SquareCheck },
  compliance: { label: "Compliance confirmation", Icon: ShieldCheck },
} as const;

const kindOf = (source: string): keyof typeof TRAINING_KIND => (TRAINING_OPEN.exec(source.split("\n", 1)[0])?.[2] === "compliance" ? "compliance" : "quiz");

/** How many colons its first line has: a block around it needs more. */
export const trainingColons = (source: string): number => /^:+/.exec(source)?.[0].length ?? 3;

const isClosed = (source: string): boolean => {
  const lines = source.split("\n");
  return lines.length > 1 && /^:{3,}$/.test(lines[lines.length - 1].trim());
};

/** What it says, without the marks. */
function saysOf(source: string, kind: keyof typeof TRAINING_KIND): string {
  const inside = source.split("\n").slice(1, isClosed(source) ? -1 : undefined).map((l) => l.trim()).filter(Boolean);
  if (kind === "compliance") return inside.join(" ");
  const questions = inside.filter((l) => /^Q\s*:/i.test(l)).map((l) => l.replace(/^Q\s*:\s*/i, ""));
  return questions.length > 1 ? `${questions.length} questions: ${questions.join(" · ")}` : (questions[0] ?? "");
}

function TrainingBlockView({ node, deleteNode, selected }: NodeViewProps) {
  const source = String(node.attrs.source ?? "");
  const kind = kindOf(source);
  const { label, Icon } = TRAINING_KIND[kind];
  const says = saysOf(source, kind);
  return (
    <NodeViewWrapper contentEditable={false} className={`my-3 rounded-lg border bg-slate-50 px-3 py-2 text-sm ${selected ? "border-compass-500" : "border-slate-200"}`} data-training-block={kind}>
      <div className="flex items-center gap-1.5">
        <Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        <span className="font-semibold text-slate-800">{label}</span>
        <span className="min-w-0 flex-1 text-xs text-slate-500">Edited in the Markdown tab</span>
        <button type="button" onClick={deleteNode} data-tt="Remove" aria-label={`Remove: ${label}`} className="doc-break-remove">
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
      {says && <p className="!my-1 line-clamp-3 text-slate-700">{says}</p>}
    </NodeViewWrapper>
  );
}

export const TrainingBlockNode = Node.create({
  name: "trainingBlock",
  group: "block",
  atom: true,
  addAttributes() {
    return { source: { default: "" } };
  },
  parseHTML() {
    return [
      {
        tag: "div.md-training",
        getAttrs: (el) => {
          const source = (el as HTMLElement).getAttribute("data-source") ?? "";
          return TRAINING_OPEN.test(source.split("\n", 1)[0]) ? { source } : false;
        },
      },
    ];
  },
  renderHTML({ node }) {
    return ["div", { class: "md-training", "data-source": node.attrs.source }];
  },
  addNodeView() {
    return ReactNodeViewRenderer(TrainingBlockView);
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any, parent: any, index: number) {
          const source = String(node.attrs.source ?? "");
          state.text(source, false);
          // One that was never closed runs to the end: what was written after it here is not part of it.
          if (!isClosed(source) && parent && index < parent.childCount - 1) state.text(`\n${":".repeat(trainingColons(source))}`, false);
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});
