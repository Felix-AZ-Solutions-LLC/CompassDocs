// When "/" means "insert something" (1.29.4). Apart from the menu, so the rule
// can be tested without a screen.

import type { EditorState } from "@tiptap/pm/state";

export interface SlashTrigger {
  /** The position of the "/". */
  from: number;
  /** What was typed after it. */
  typed: string;
}

const MAX = 30;

/**
 * "/" at the start of a line or after a space, with the caret right behind it
 * and what was typed since. Not in code, not inside "[[" (that looks for a
 * document), and not in "and/or", "24/7" or an address.
 */
export function slashTrigger(state: EditorState): SlashTrigger | null {
  const { $from, empty, from } = state.selection;
  if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return null;
  if ((state.storedMarks ?? $from.marks()).some((m) => m.type.name === "code")) return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
  if (/\[\[[^[\]\n]*$/.test(before)) return null;
  const m = new RegExp(`(?:^|[\\s\\ufffc])/((?:[^\\s/][^/\\n]{0,${MAX}})?)$`).exec(before);
  return m ? { from: from - m[1].length - 1, typed: m[1] } : null;
}
