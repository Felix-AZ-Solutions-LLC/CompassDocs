// Where a file goes in the rich editor (1.29.4): at the place it was dropped,
// moved along with whatever was typed while it went up.

import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { insertPoint } from "@tiptap/pm/transform";
import type { AddedFile } from "./use-text-files";

/** On the transaction that put a file in: its place in the order they were added. */
export const FILE_PLACED = "textFilePlaced";

/** "Team photo.png" is described as "Team photo" until someone writes better. */
export const altOf = (name: string): string => name.replace(/\.[a-z0-9]+$/i, "") || "image";

/** The same as Markdown, for the Markdown tab. */
export function fileMarkdown(f: AddedFile): string {
  const label = (s: string) => s.replace(/[\\[\]]/g, "\\$&");
  return f.picture ? `![${label(altOf(f.name))}](${f.url})` : `[${label(f.name)}](${f.url})`;
}

/**
 * Put it in: in a line of text it becomes part of the line; between blocks it
 * gets a line of its own; dropped on code it goes under the code. `at` null is
 * the caret. Only when it lands at the caret does the caret go after it.
 */
export function placeFile(editor: Editor, at: number | null, f: AddedFile, order = 0): void {
  const { state, view } = editor;
  const { schema, selection: sel } = state;
  const pos = Math.min(Math.max(0, at ?? sel.to), state.doc.content.size);
  const follow = at === null || (sel.empty && sel.from === pos);
  const node = f.picture
    ? schema.nodes.image.create({ src: f.url, alt: altOf(f.name) })
    : schema.text(f.name, [schema.marks.link.create({ href: f.url })]);
  const $pos = state.doc.resolve(pos);
  const tr = state.tr;
  if ($pos.parent.inlineContent && !$pos.parent.type.spec.code) {
    const before = $pos.nodeBefore;
    const apart = !!before && (before.isText ? !f.picture && !/\s$/.test(before.text ?? "") : before.type === node.type || !f.picture);
    // The space after a link is outside it, so what is typed next is plain.
    const spaced = /^\s/.test($pos.nodeAfter?.text ?? "");
    tr.insert(pos, [...(apart ? [schema.text(" ")] : []), node, ...(f.picture || spaced ? [] : [schema.text(" ")])]);
  } else {
    const paragraph = schema.nodes.paragraph;
    const near = $pos.parent.type.spec.code ? $pos.after() : pos;
    tr.insert(insertPoint(state.doc, near, paragraph) ?? state.doc.content.size, paragraph.create(null, node));
  }
  tr.setMeta(FILE_PLACED, order);
  if (follow) {
    tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(pos, 1)), -1)).scrollIntoView();
  }
  view.dispatch(tr);
}
