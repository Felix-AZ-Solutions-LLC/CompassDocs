// Pasted Markdown becomes formatting (1.29.4), in two steps that Undo takes
// back one at a time: first the plain text lands as it always did, then it is
// replaced by what it says. One Undo gives the plain text back; the next
// takes the paste out. Never in a code block or inline code, and never for a
// paste without formatting (Ctrl Shift V).

import type { Editor } from "@tiptap/core";
import { DOMParser as SchemaParser, Fragment, Slice } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { closeHistory } from "@tiptap/pm/history";
import { pastedMarkdown } from "@/lib/pasted-markdown";

/** The Markdown as the editor would load it, cut to fit where it goes. */
function sliceOf(editor: Editor, text: string): Slice {
  const html = (editor.storage.markdown as unknown as { parser: { parse: (s: string, o?: object) => string } }).parser.parse(text, { inline: true });
  const body = new window.DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body;
  return SchemaParser.fromSchema(editor.schema).parseSlice(body, { preserveWhitespace: true, context: editor.state.selection.$from });
}

function inCode(editor: Editor): boolean {
  const { $from, $to } = editor.state.selection;
  return !!$from.parent.type.spec.code || !!$to.parent.type.spec.code || editor.isActive("code");
}

/** The characters as they were copied, a paragraph a line. Not a "paste" to the editor, whose own rules would format some of it. */
function plainSlice(editor: Editor, text: string): Slice {
  const { schema, selection } = editor.state;
  const lines = text.replace(/\r\n?/g, "\n").split(/\n+/);
  return new Slice(Fragment.from(lines.map((l) => schema.nodes.paragraph.create(null, l ? schema.text(l, selection.$from.marks()) : null))), 1, 1);
}

/** Take this paste, or false to leave it to the editor. */
export function pasteAsFormatting(editor: Editor, data: DataTransfer | null): boolean {
  if (inCode(editor)) return false;
  // Ctrl Shift V: the person asked for the plain text.
  if ((editor.view as unknown as { input?: { shiftKey?: boolean } }).input?.shiftKey) return false;
  const text = pastedMarkdown(data);
  if (text === null) return false;
  const { from } = editor.state.selection;
  // Its own step in Undo, apart from the typing before it.
  editor.view.dispatch(closeHistory(editor.state.tr).replaceSelection(plainSlice(editor, text)));
  const { state } = editor;
  const to = state.selection.to;
  if (to <= from) return true;
  const slice = sliceOf(editor, text);
  const tr = closeHistory(state.tr).setSelection(TextSelection.create(state.doc, from, to));
  const single = slice.openStart === 0 && slice.openEnd === 0 && slice.content.childCount === 1 ? slice.content.firstChild : null;
  if (single) tr.replaceSelectionWith(single, false);
  else tr.replaceSelection(slice);
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}
