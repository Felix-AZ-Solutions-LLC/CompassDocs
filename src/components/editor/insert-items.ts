// Everything that can be put into a document, in one list (1.29.4;
// STYLEGUIDE §The editor's tools). The Insert menu shows it in groups, typing
// "/" searches it, and the Markdown tab offers the entries that have a
// `snippet`. A new block is one entry here, never a button of its own.

import type { Editor } from "@tiptap/react";
import {
  Braces,
  Film,
  Globe,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  List,
  ListChecks,
  ListCollapse,
  ListOrdered,
  Mail,
  MessageSquareWarning,
  Minus,
  MousePointerSquareDashed,
  Network,
  PaintBucket,
  PanelTop,
  Presentation,
  ShieldCheck,
  Split,
  SquareSplitVertical,
  SquareCheck,
  SquareCode,
  Table,
  TextQuote,
  UnfoldVertical,
  Workflow,
} from "lucide-react";
import { formDialog } from "@/components/Dialog";
import { insertPageBreak } from "./page-blocks";

/** What an entry may ask of the editor around it. */
export interface InsertContext {
  editor: Editor;
  openVideo: () => void;
  pickFiles?: () => void;
}

export interface InsertItem {
  key: string;
  label: string;
  group: string;
  /** Other words people look for it by. */
  words?: string;
  Icon: React.ComponentType<{ className?: string }>;
  /** Put it in the rich editor; an entry without one is for the Markdown tab. */
  run?: (c: InsertContext) => void;
  /** The same block as text, for the Markdown tab. */
  snippet?: string;
}

/** Starter text of the copy-and-send email block (```email). */
const EMAIL_STARTER = `Subject:

Hi ,



Thanks,
`;

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const fence = (language: string, text: string) => ({ type: "codeBlock", attrs: { language }, content: [{ type: "text", text }] });
const put = (content: object) => (c: InsertContext) => void c.editor.chain().focus().insertContent(content).run();

const MERMAID = "flowchart LR\n  A[Start] --> B{Decision?}\n  B -- Yes --> C[Do it]\n  B -- No --> D[Skip]";
const PLANTUML = "Alice -> Bob: Request\nBob --> Alice: Response";
const DECISION =
  "start: Is the service responding?\n- Yes -> logs\n- No -> Escalate to the on-call engineer.\nlogs: Any errors in the log?\n- Yes -> Follow the runbook for that error.\n- No -> Open a ticket with details.";

async function insertEmbed({ editor }: InsertContext) {
  const r = await formDialog({
    title: "Embed a web page",
    fields: [
      { key: "src", label: "Page URL", type: "url", placeholder: "https://…" },
      { key: "height", label: "Height in pixels", type: "number", initial: "420", min: 100, max: 2000, required: false },
    ],
    confirmLabel: "Embed",
  });
  if (!r?.src.trim()) return;
  editor
    .chain()
    .focus()
    .insertContent({ type: "siteEmbed", attrs: { src: r.src.trim(), height: r.height.trim() || "420" } })
    .run();
}

async function insertButton({ editor }: InsertContext) {
  const r = await formDialog({
    title: "Insert button",
    fields: [
      { key: "label", label: "Button label", initial: "Read more" },
      { key: "href", label: "Link URL", type: "url", initial: "https://" },
    ],
    confirmLabel: "Insert",
  });
  if (r === null) return;
  editor
    .chain()
    .focus()
    .insertContent({ type: "emailButton", attrs: { label: r.label.trim() || "Open", href: r.href.trim() } })
    .run();
}

const BLOCKS: InsertItem[] = [
  {
    key: "table",
    label: "Table",
    group: "Blocks",
    words: "grid rows columns",
    Icon: Table,
    run: ({ editor }) => void editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    snippet: "| Name | Team | Status |\n| --- | --- | --- |\n| Alice | Platform | Active |\n| Bob | Support | Active |",
  },
  {
    key: "callout",
    label: "Callout",
    group: "Blocks",
    words: "note info tip warning danger box admonition",
    Icon: MessageSquareWarning,
    run: put({ type: "calloutBlock", attrs: { kind: "tip", title: "" }, content: [para("Your advice here.")] }),
    snippet: ":::tip[Pro tip]\nYour advice here.\n:::",
  },
  {
    key: "tabs",
    label: "Tabs",
    group: "Blocks",
    Icon: PanelTop,
    run: put({
      type: "tabsBlock",
      content: [
        { type: "tabPanel", attrs: { title: "First tab" }, content: [para("First tab content.")] },
        { type: "tabPanel", attrs: { title: "Second tab" }, content: [para("Second tab content.")] },
      ],
    }),
    snippet: "::::tabs\n:::tab[First tab]\nContent for the first tab.\n:::\n:::tab[Second tab]\nContent for the second tab.\n:::\n::::",
  },
  {
    key: "details",
    label: "Accordion",
    group: "Blocks",
    words: "details expand collapse fold toggle",
    Icon: ListCollapse,
    run: put({ type: "detailsBlock", attrs: { title: "Details" }, content: [para("Hidden until the reader expands it.")] }),
    snippet: ":::details[Click to expand]\nHidden until the reader opens it.\n:::",
  },
  {
    key: "panel",
    label: "Color panel",
    group: "Blocks",
    words: "background highlight box",
    Icon: PaintBucket,
    run: ({ editor }) => {
      if (editor.isActive("colorPanel")) editor.chain().focus().lift("colorPanel").run();
      else editor.chain().focus().wrapIn("colorPanel").run();
    },
  },
  {
    key: "code",
    label: "Code block",
    group: "Blocks",
    words: "snippet pre command",
    Icon: SquareCode,
    run: ({ editor }) => void editor.chain().focus().toggleCodeBlock().run(),
    snippet: "```\nYour code here\n```",
  },
  {
    key: "email",
    label: "Email to copy",
    group: "Blocks",
    words: "email template subject letter message",
    Icon: Mail,
    run: ({ editor }) => {
      if (editor.isActive("codeBlock", { language: "email" })) editor.chain().focus().toggleCodeBlock().run();
      else editor.chain().focus().insertContent(fence("email", EMAIL_STARTER)).run();
    },
    snippet: "```email\n" + EMAIL_STARTER + "```",
  },
];

const MEDIA: InsertItem[] = [
  {
    key: "file",
    label: "Picture or file",
    group: "Pictures and pages",
    words: "image photo screenshot attachment upload pdf document",
    Icon: ImagePlus,
    run: (c) => c.pickFiles?.(),
  },
  {
    key: "video",
    label: "Video",
    group: "Pictures and pages",
    words: "youtube vimeo loom movie recording",
    Icon: Film,
    run: (c) => c.openVideo(),
    snippet: '::video[Optional caption]{src="https://www.youtube.com/watch?v=VIDEO_ID"}',
  },
  {
    key: "embed",
    label: "Web page",
    group: "Pictures and pages",
    words: "website embed iframe dashboard",
    Icon: Globe,
    run: (c) => void insertEmbed(c),
    snippet: '::embed{src="https://example.com/status" height="500"}',
  },
];

const DIAGRAMS: InsertItem[] = [
  {
    key: "decision",
    label: "Decision guide",
    group: "Diagrams",
    words: "tree question troubleshooting yes no",
    Icon: Split,
    run: put(fence("decision", DECISION)),
    snippet: "```decision\n" + DECISION + "\n```",
  },
  {
    key: "mermaid",
    label: "Mermaid diagram",
    group: "Diagrams",
    words: "flowchart chart sequence graph",
    Icon: Workflow,
    run: put(fence("mermaid", MERMAID)),
    snippet: "```mermaid\n" + MERMAID + "\n```",
  },
  {
    key: "plantuml",
    label: "PlantUML diagram",
    group: "Diagrams",
    words: "uml sequence class",
    Icon: Network,
    run: put(fence("plantuml", PLANTUML)),
    snippet: "```plantuml\n" + PLANTUML + "\n```",
  },
];

const heading = (level: 1 | 2 | 3, Icon: InsertItem["Icon"]): InsertItem => ({
  key: `h${level}`,
  label: `Heading ${level}`,
  group: "Text",
  words: `title section h${level}`,
  Icon,
  run: ({ editor }) => void editor.chain().focus().toggleHeading({ level }).run(),
});

const TEXT: InsertItem[] = [
  heading(1, Heading1),
  heading(2, Heading2),
  heading(3, Heading3),
  {
    key: "bullets",
    label: "Bulleted list",
    group: "Text",
    words: "unordered points",
    Icon: List,
    run: ({ editor }) => void editor.chain().focus().toggleBulletList().run(),
  },
  {
    key: "numbers",
    label: "Numbered list",
    group: "Text",
    words: "ordered steps",
    Icon: ListOrdered,
    run: ({ editor }) => void editor.chain().focus().toggleOrderedList().run(),
  },
  {
    key: "checklist",
    label: "Checklist",
    group: "Text",
    words: "task todo tick",
    Icon: ListChecks,
    run: ({ editor }) => void editor.chain().focus().toggleTaskList().run(),
    snippet: "- [ ] First step\n- [ ] Second step\n- [ ] Third step",
  },
  {
    key: "quote",
    label: "Quote",
    group: "Text",
    words: "blockquote",
    Icon: TextQuote,
    run: ({ editor }) => void editor.chain().focus().toggleBlockquote().run(),
  },
  {
    key: "divider",
    label: "Divider line",
    group: "Text",
    words: "rule separator horizontal",
    Icon: Minus,
    run: ({ editor }) => void editor.chain().focus().setHorizontalRule().run(),
  },
  {
    key: "pageBreak",
    label: "Page break",
    group: "Text",
    words: "sheet section new print",
    Icon: SquareSplitVertical,
    run: ({ editor }) => insertPageBreak(editor),
    snippet: "::page-break[Section name]",
  },
];

/** Newsletters only. */
const NEWSLETTER: InsertItem[] = [
  { key: "button", label: "Button", group: "Newsletter", words: "link call to action", Icon: MousePointerSquareDashed, run: (c) => void insertButton(c) },
  { key: "spacer", label: "Spacer", group: "Newsletter", words: "gap space room", Icon: UnfoldVertical, run: put({ type: "spacerBlock" }) },
];

/** Written in the Markdown tab: the rich editor keeps these as they are and shows them as a card. */
const TRAINING: InsertItem[] = [
  { key: "slideBreak", label: "Training slide", group: "Training", words: "page break next", Icon: Presentation, snippet: "---" },
  {
    key: "compliance",
    label: "Compliance confirmation",
    group: "Training",
    Icon: ShieldCheck,
    snippet: ":::compliance\nI confirm that I have completed this training and understood the material.\n:::",
  },
  {
    key: "quiz",
    label: "Quiz question",
    group: "Training",
    Icon: SquareCheck,
    snippet: ":::quiz\nQ: Which statement is correct?\n- [ ] A wrong answer\n- [x] The right answer\n- [ ] Another wrong answer\n:::",
  },
];

/** What the rich editor offers, in the order of the menu. */
export function richInsertItems(o: { files: boolean; newsletter?: boolean; tags?: { tag: string; label: string }[] }): InsertItem[] {
  return [
    ...BLOCKS,
    ...(o.newsletter ? NEWSLETTER : []),
    ...MEDIA.filter((i) => i.key !== "file" || o.files),
    ...DIAGRAMS,
    // An email has one page.
    ...TEXT.filter((i) => i.key !== "pageBreak" || !o.newsletter),
    ...(o.tags ?? []).map((t) => ({
      key: `tag:${t.tag}`,
      label: t.label,
      group: "Filled in for the writer",
      words: `placeholder ${t.tag}`,
      Icon: Braces,
      run: ({ editor }: InsertContext) => void editor.chain().focus().insertContent(`{{${t.tag}}}`).run(),
    })),
  ];
}

/** What the Markdown tab offers: the blocks as text, and files. */
export const markdownInsertItems: InsertItem[] = [...BLOCKS, ...MEDIA, ...DIAGRAMS, ...TEXT, ...TRAINING].filter((i) => i.snippet || i.key === "file");

/** The entries in their groups, each group once, in the order they first come. */
export function grouped(items: readonly InsertItem[]): { group: string; items: InsertItem[] }[] {
  const out = new Map<string, InsertItem[]>();
  for (const i of items) out.set(i.group, [...(out.get(i.group) ?? []), i]);
  return [...out].map(([group, list]) => ({ group, items: list }));
}

/** The entries for what was typed after "/": by name first, then by the other words. */
export function findInsert(items: readonly InsertItem[], typed: string): InsertItem[] {
  const q = typed.trim().toLowerCase();
  if (!q) return [...items];
  const rank = (i: InsertItem): number => {
    const label = i.label.toLowerCase();
    if (label.startsWith(q)) return 1;
    if (label.split(/\s+/).some((w) => w.startsWith(q))) return 2;
    if (i.key.toLowerCase().startsWith(q) || (i.words ?? "").split(/\s+/).some((w) => w.startsWith(q))) return 3;
    return 0;
  };
  return items
    .map((item, at) => ({ item, at, r: rank(item) }))
    .filter((x) => x.r > 0)
    .sort((a, b) => a.r - b.r || a.at - b.at)
    .map((x) => x.item);
}
