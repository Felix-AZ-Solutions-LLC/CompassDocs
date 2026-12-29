// Which step a checklist's tick belongs to (1.29.3). Pure and client-safe:
// MarkdownView runs it as the last rehype step, after the sanitiser.
//
// Ticks were kept by where the checkbox stands in the text, which a checkbox
// made from "- [ ]" doesn't know: they all shared one key, so one tick was
// every tick on the next visit. A step is its own words now,
// and which one it is among steps that say the same ("Reboot", twice). Edit
// a step's words and it is a new step, not done yet; edit around it and its
// tick stays.

export interface ChecklistStep {
  /** The step's own key: a hash of its words, and its place among equals. */
  key: string;
  /** What its tick was kept under before 1.29.3: a line and column, "0:0" for every "- [ ]". */
  at: string;
}

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
  position?: { start?: { line?: number; column?: number } };
}

/** 53 bits of a string, as letters and digits: short, and the same in every browser (cyrb53). */
function hash(s: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const isList = (n: HastNode) => n.type === "element" && (n.tagName === "ul" || n.tagName === "ol");
const isBox = (n: HastNode) => n.type === "element" && n.tagName === "input" && n.properties?.type === "checkbox";

/** The words of a step: everything in it but the lists under it, which are steps of their own. */
function wordsOf(item: HastNode): string {
  const read = (n: HastNode): string =>
    n.type === "text" ? (n.value ?? "") : isList(n) ? " " : n.tagName === "img" ? ` ${String(n.properties?.alt ?? "")} ` : (n.children ?? []).map(read).join("");
  return (item.children ?? []).map(read).join("").replace(/\s+/g, " ").trim();
}

/**
 * Gives every checkbox its step (data-step, and its words as data-step-name),
 * and puts one empty `div` with the whole list (data-steps) before the first
 * checklist, where MarkdownView draws "3 of 8 done".
 */
export function rehypeChecklist() {
  return (tree: HastNode) => {
    const steps: ChecklistStep[] = [];
    const seen = new Map<string, number>();
    let first: { parent: HastNode; before: HastNode } | null = null;
    // `item` is the list item we are in, `list` the outermost list, with its parent.
    const walk = (node: HastNode, item: HastNode | null, list: { parent: HastNode; before: HastNode } | null) => {
      for (const child of node.children ?? []) {
        if (isBox(child)) {
          const words = wordsOf(item ?? node);
          const id = hash(words);
          const nth = (seen.get(id) ?? 0) + 1;
          seen.set(id, nth);
          const at = child.position?.start;
          const step = { key: `${id}-${nth}`, at: `${at?.line ?? 0}:${at?.column ?? 0}` };
          steps.push(step);
          child.properties = { ...child.properties, dataStep: step.key, dataStepName: words.slice(0, 200) };
          first ??= list ?? { parent: node, before: child };
        } else if (child.type === "element") {
          walk(child, child.tagName === "li" ? child : item, list ?? (isList(child) ? { parent: node, before: child } : null));
        }
      }
    };
    walk(tree, null, null);
    // Assigned inside the walk, which the compiler doesn't follow.
    const at = first as { parent: HastNode; before: HastNode } | null;
    if (!at) return;
    const mark: HastNode = { type: "element", tagName: "div", properties: { dataSteps: JSON.stringify(steps.map((s) => [s.key, s.at])) }, children: [] };
    at.parent.children!.splice(at.parent.children!.indexOf(at.before), 0, mark);
  };
}

/** The steps written by rehypeChecklist, read back; none for anything else. */
export function readSteps(raw: unknown): ChecklistStep[] {
  try {
    const list = JSON.parse(String(raw)) as unknown;
    return Array.isArray(list) ? list.filter((s) => Array.isArray(s) && s.length === 2).map(([key, at]) => ({ key: String(key), at: String(at) })) : [];
  } catch {
    return [];
  }
}
