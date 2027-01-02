// A list with checkboxes on some of its items, or on numbered ones (1.44.6).
// The editor knew a checklist only as a list of nothing else, so a list that
// mixed them came apart as it opened: an empty checkbox in front, its plain
// items in a list of their own, and it was saved that way. Any list may hold
// both now; one that is all checkboxes and no numbers is still a checklist.

import { findParentNode, type RawCommands } from "@tiptap/core";
import { BulletList, OrderedList, TaskList } from "@tiptap/extension-list";
import { Fragment, type Node as PmNode, type NodeType, type Schema } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";

type ListName = "bulletList" | "orderedList" | "taskList";
const isList = (n: PmNode) => n.type.name === "bulletList" || n.type.name === "orderedList" || n.type.name === "taskList";
const boxes = (n: PmNode) => n.children.filter((item) => item.type.name === "taskItem").length;

/** This list and those inside it as the other kind. Each node keeps its size, so the caret keeps its place. */
function asKind(list: PmNode, schema: Schema, kind: NodeType, attrs: PmNode["attrs"] | null): PmNode {
  const item = schema.nodes[kind.name === "taskList" ? "taskItem" : "listItem"];
  const items = list.children.map((it) => item.create(null, Fragment.from(it.children.map((c) => (isList(c) ? asKind(c, schema, kind, c.attrs) : c)))));
  return kind.create(attrs, items);
}

/**
 * The list buttons where there are checkboxes: a mix becomes what was asked
 * for, all of it, and so does a checklist asked to be bullets or numbers.
 * Everything else is the editor's own command, `plain`.
 */
function toggle(name: ListName, plain: () => ReturnType<RawCommands["toggleList"]>): ReturnType<RawCommands["toggleList"]> {
  return (props) => {
    const { state, tr, dispatch } = props;
    const at = findParentNode(isList)(state.selection);
    const n = at ? boxes(at.node) : 0;
    if (!at || !n || (name === "taskList" && n === at.node.childCount)) return plain()(props);
    if (!dispatch) return true;
    const kind = state.schema.nodes[name];
    const { anchor, head } = state.selection;
    const end = at.pos + at.node.nodeSize;
    tr.replaceWith(at.pos, end, asKind(at.node, state.schema, kind, null));
    tr.setSelection(TextSelection.create(tr.doc, anchor, head));
    // One list with its neighbour of the same kind, as the editor's own command leaves it.
    for (const edge of [end, at.pos]) {
      const $edge = tr.doc.resolve(edge);
      if ($edge.nodeBefore?.type === kind && $edge.nodeAfter?.type === kind) tr.join(edge);
    }
    return true;
  };
}

const ITEMS = "(listItem | taskItem)+";

// The order matters twice: a checklist comes first, so that "[ ] " typed on an
// empty line starts one, and the marks tiptap-markdown puts on a checklist are
// taken off the lists that aren't one after it put them there.
export const MIXED_LISTS = [
  TaskList.extend({
    addCommands() {
      const own = this.parent!();
      return { ...own, toggleTaskList: () => toggle("taskList", own.toggleTaskList!) };
    },
  }),
  BulletList.extend({
    content: ITEMS,
    addStorage() {
      return {
        markdown: {
          parse: {
            updateDOM(element: HTMLElement) {
              for (const list of element.querySelectorAll('[data-type="taskList"]'))
                if (list.tagName !== "UL" || [...list.children].some((li) => !li.classList.contains("task-list-item"))) list.removeAttribute("data-type");
            },
          },
        },
      };
    },
    addCommands() {
      const own = this.parent!();
      return { ...own, toggleBulletList: () => toggle("bulletList", own.toggleBulletList!) };
    },
  }),
  OrderedList.extend({
    content: ITEMS,
    addCommands() {
      const own = this.parent!();
      return { ...own, toggleOrderedList: () => toggle("orderedList", own.toggleOrderedList!) };
    },
  }),
];
