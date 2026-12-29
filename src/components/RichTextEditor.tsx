"use client";

import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import { DocLinkSuggest } from "./DocLinkSuggest";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import Paragraph from "@tiptap/extension-paragraph";
import Heading from "@tiptap/extension-heading";
import { Table, TableRow, TableHeader, TableCell } from "@tiptap/extension-table";
import { TextStyle, FontFamily } from "@tiptap/extension-text-style";
import { Node, Extension, mergeAttributes, getHTMLFromFragment } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { Markdown, type MarkdownStorage } from "tiptap-markdown";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import { EDITOR_BLOCK_EXTENSIONS, PreviewCodeBlock } from "./EditorBlocks";
import { VideoInsertDialog } from "./VideoInsertDialog";
import { promptDialog, formDialog } from "@/components/Dialog";
import { Popover } from "@/components/Popover";
import { TextInput } from "@/components/form";
import { buttonClass } from "@/components/Button";
import { videoEmbedUrl } from "@/lib/doc-blocks";
import { dropLocalPictures, firstPicture, pastedPicture } from "@/lib/clipboard-picture";
import {
  Bold as BoldIcon,
  Italic as ItalicIcon,
  Underline as UnderlineIcon,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  List as ListIcon,
  ListOrdered,
  TextQuote,
  Link as LinkIcon,
  Code as CodeIcon,
  SquareCode,
  ImagePlus,
  Mail,
  AlignLeft,
  AlignCenter,
  AlignRight,
  IndentIncrease,
  IndentDecrease,
  RemoveFormatting,
  Paintbrush,
  Minus,
  MousePointerSquareDashed,
  UnfoldVertical,
  Table as TableIcon,
  Rows3,
  Columns3,
  Trash2,
  Grid2x2X,
  Highlighter,
  PaintBucket,
  SquareX,
  MessageSquareWarning,
  PanelTop,
  ListCollapse,
  ListChecks,
  Workflow,
  Network,
  Split,
  Film,
  Globe,
} from "lucide-react";

// Tiptap 3 types extension storage per extension; tiptap-markdown predates
// that and doesn't declare its own.
declare module "@tiptap/core" {
  interface Storage {
    markdown: MarkdownStorage;
  }
}

// Starter content inserted by the "Email template" toolbar button. Rendered
// on document pages as a letter-style card with copy buttons (```email).
const EMAIL_STARTER = `Subject:

Hi ,



Thanks,
`;

const TB_ICON = "h-4 w-4";

// Indent steps are stored as a small integer and rendered as margin-left, so
// the value survives the HTML round-trip through Markdown.
const INDENT_STEP_PX = 32;
const INDENT_MAX = 4;

// --- Tiptap 2 schema, kept under Tiptap 3 ---------------------------------------
// Tiptap 3 gives some nodes and marks new attributes or parsing. Each would
// change what the editor writes back (HTML islands, link titles) or how a
// loaded document behaves, so these keep the Tiptap 2 behaviour; the
// round-trip test (test/editor-roundtrip.test.ts) pins the result.

/** Drop attributes Tiptap 3 added to an extension's Tiptap 2 set. */
function withoutAttrs<T extends Record<string, unknown>>(attrs: T | undefined, names: string[]): T {
  const out = { ...(attrs ?? {}) } as Record<string, unknown>;
  for (const n of names) delete out[n];
  return out as T;
}

// Image: no width/height (Tiptap 2 ignored those on a raw <img>; the
// display width lives in the "w=NN%" title token).
const V2Image = Image.extend({
  addAttributes() {
    return withoutAttrs(this.parent?.(), ["width", "height"]);
  },
});

// Link: no title (Tiptap 2 dropped it, so `[a](u "t")` saves as `[a](u)`).
const V2Link = Link.extend({
  addAttributes() {
    return withoutAttrs(this.parent?.(), ["title"]);
  },
});

// Table cells: no align attribute, column widths only from `colwidth`, one
// parse rule, and colspan/rowspan always written, so tables stored as HTML
// islands serialize byte for byte as before.
const v2CellAttributes = () => ({
  colspan: { default: 1 },
  rowspan: { default: 1 },
  colwidth: {
    default: null,
    parseHTML: (el: HTMLElement) => {
      const colwidth = el.getAttribute("colwidth");
      return colwidth ? colwidth.split(",").map((w) => parseInt(w, 10)) : null;
    },
  },
});
const V2TableCell = TableCell.extend({
  addAttributes: v2CellAttributes,
  parseHTML: () => [{ tag: "td" }],
  renderHTML({ HTMLAttributes }) {
    return ["td", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0];
  },
});
const V2TableHeader = TableHeader.extend({
  addAttributes: v2CellAttributes,
  parseHTML: () => [{ tag: "th" }],
  renderHTML({ HTMLAttributes }) {
    return ["th", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0];
  },
});

// Text style: Tiptap 2's span rule (consuming, nested span styles not
// merged into each other), which decides how pasted or raw nested spans load.
const V2TextStyle = TextStyle.extend({
  parseHTML: () => [{ tag: "span", getAttrs: (el) => (el.hasAttribute("style") ? {} : false) }],
});

// Font family read through the CSSOM, as Tiptap 2 did (Tiptap 3 keeps the
// raw declaration's quotes), so loaded text carries the same mark attrs.
const V2FontFamily = FontFamily.extend({
  addGlobalAttributes() {
    return (this.parent?.() ?? []).map((g) => ({
      ...g,
      attributes: Object.fromEntries(
        Object.entries(g.attributes).map(([name, attr]) => [
          name,
          name === "fontFamily" ? { ...attr, parseHTML: (el: HTMLElement) => el.style.fontFamily } : attr,
        ])
      ),
    }));
  },
});

// Image with an author-chosen display width. The width is carried in the
// node's `title` attribute as "w=NN%", which tiptap-markdown serializes to
// standard `![alt](src "w=NN%")` — the same token MarkdownView renders.
const SizableImage = V2Image.extend({
  renderHTML({ node, HTMLAttributes }) {
    const m = /^w=(\d{1,3})%$/.exec(String(node.attrs.title ?? ""));
    return [
      "img",
      mergeAttributes(HTMLAttributes, m ? { style: `width:${Math.min(100, Number(m[1]))}%` } : {}),
    ];
  },
});

/** Current display width (%) from the image's "w=NN%" title token. */
function imageWidthPct(title: unknown): number {
  const m = /^w=(\d{1,3})%$/.exec(String(title ?? ""));
  return m ? Math.min(100, Math.max(10, Number(m[1]))) : 100;
}

const SPACER_SIZES: { label: string; size: number }[] = [
  { label: "S", size: 16 },
  { label: "M", size: 32 },
  { label: "L", size: 48 },
];

// A small, deliberate set of email-safe fonts (web-safe stacks so newsletters
// look the same in inboxes).
const FONTS: { label: string; value: string | null }[] = [
  { label: "Default", value: null },
  { label: "Serif", value: "Georgia, 'Times New Roman', serif" },
  { label: "Typewriter", value: "'Courier New', monospace" },
  { label: "Rounded", value: "'Trebuchet MS', Verdana, sans-serif" },
];

// --- Markdown round-trip for styled blocks -----------------------------------
// Markdown can't express alignment or indent, so paragraphs/headings carrying
// either serialize as a single line of HTML (which markdown-it hands back to
// the ProseMirror parser on load). Unstyled blocks keep plain Markdown.

function blockIsStyled(node: any): boolean {
  const align = node.attrs?.textAlign;
  return (align && align !== "left") || (node.attrs?.indent ?? 0) > 0;
}

function writeBlockAsHtml(state: any, node: any): void {
  const html = getHTMLFromFragment(Fragment.from(node), node.type.schema);
  state.write(html);
  state.closeBlock(node);
}

const MdParagraph = Paragraph.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          if (blockIsStyled(node)) return writeBlockAsHtml(state, node);
          state.renderInline(node);
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});

// Headings additionally carry an optional highlight color; any styled heading
// (aligned, indented, or highlighted) serializes as an HTML island.
const MdHeading = Heading.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      bgColor: {
        default: null,
        // The DOM serializes hex colors back as rgb(...), so accept both and
        // normalize to hex — the palette's active-swatch match depends on it.
        parseHTML: (el: HTMLElement) => {
          const style = el.getAttribute("style") || "";
          let m = /background-color:\s*(#[0-9a-fA-F]{3,8})/.exec(style);
          if (m) return m[1].toLowerCase();
          m = /background-color:\s*rgb\((\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\)/.exec(style);
          if (m) {
            return (
              "#" +
              [m[1], m[2], m[3]]
                .map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0"))
                .join("")
            );
          }
          return null;
        },
        renderHTML: (attrs: any) =>
          attrs.bgColor ? { style: `background-color: ${attrs.bgColor}` } : {},
      },
    };
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          if (blockIsStyled(node) || node.attrs.bgColor) return writeBlockAsHtml(state, node);
          state.write(state.repeat("#", node.attrs.level) + " ");
          state.renderInline(node, false);
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});

// Heading highlight palette (light pastels — headings force dark text when
// highlighted, so they read in both themes and in email).
const HEADING_COLORS: { label: string; value: string | null; swatch: string }[] = [
  { label: "None", value: null, swatch: "transparent" },
  { label: "Gray", value: "#f1f5f9", swatch: "#f1f5f9" },
  { label: "Yellow", value: "#fef3c7", swatch: "#fef3c7" },
  { label: "Green", value: "#dcfce7", swatch: "#dcfce7" },
  { label: "Blue", value: "#dbeafe", swatch: "#dbeafe" },
  { label: "Purple", value: "#f3e8ff", swatch: "#f3e8ff" },
  { label: "Pink", value: "#fce7f3", swatch: "#fce7f3" },
];

// --- Color panel -----------------------------------------------------------------
// A colored container block (like the code/email blocks, but free-form): any
// content on a background color. Text color follows the background's
// luminance automatically unless the author overrides it.

const PANEL_COLORS: { label: string; value: string }[] = [
  { label: "Gray", value: "#f1f5f9" },
  { label: "Yellow", value: "#fef3c7" },
  { label: "Green", value: "#dcfce7" },
  { label: "Blue", value: "#dbeafe" },
  { label: "Purple", value: "#f3e8ff" },
  { label: "Pink", value: "#fce7f3" },
  { label: "Navy", value: "#1e3a5f" },
  { label: "Forest", value: "#14532d" },
  { label: "Slate", value: "#0f172a" },
];

function parseCssColor(value: string): string | null {
  let m = /^#([0-9a-fA-F]{6})$/.exec(value.trim());
  if (m) return `#${m[1].toLowerCase()}`;
  m = /^rgb\((\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\)$/.exec(value.trim());
  if (m) {
    return (
      "#" +
      [m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("")
    );
  }
  return null;
}

/** Readable text color for a background: dark ink on light, white on dark. */
export function contrastText(bgHex: string): string {
  const hex = parseCssColor(bgHex) ?? "#f1f5f9";
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#0f172a" : "#ffffff";
}

function styleColor(el: HTMLElement, prop: "background-color" | "color"): string | null {
  const m = new RegExp(`(?:^|;)\\s*${prop}:\\s*([^;]+)`).exec(el.getAttribute("style") || "");
  return m ? parseCssColor(m[1]) : null;
}

const ColorPanel = Node.create({
  name: "colorPanel",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      bg: { default: "#f1f5f9" },
      /** null = automatic (contrast-picked from bg). */
      textColor: { default: null },
    };
  },
  parseHTML() {
    return [
      {
        tag: "div.nl-panel",
        getAttrs: (el) => {
          const bg = styleColor(el as HTMLElement, "background-color") ?? "#f1f5f9";
          const explicit = styleColor(el as HTMLElement, "color");
          return { bg, textColor: explicit && explicit !== contrastText(bg) ? explicit : null };
        },
      },
    ];
  },
  renderHTML({ node }) {
    const color = node.attrs.textColor || contrastText(node.attrs.bg);
    return [
      "div",
      { class: "nl-panel", style: `background-color: ${node.attrs.bg}; color: ${color}` },
      0,
    ];
  },
});

// --- Tables --------------------------------------------------------------------
// Simple tables keep GFM pipe syntax; a table marked transparent (or one using
// header cells outside the first row / spans) serializes as an HTML island.

function tableChildNodes(node: any): any[] {
  return node?.content?.content ?? [];
}

function tableHasSpan(cell: any): boolean {
  return cell.attrs.colspan > 1 || cell.attrs.rowspan > 1;
}

function tableIsPipeSerializable(node: any): boolean {
  const rows = tableChildNodes(node);
  if (rows.length === 0) return false;
  const [firstRow, ...bodyRows] = rows;
  if (
    tableChildNodes(firstRow).some(
      (cell) => cell.type.name !== "tableHeader" || tableHasSpan(cell) || cell.childCount > 1
    )
  ) {
    return false;
  }
  return !bodyRows.some((row) =>
    tableChildNodes(row).some(
      (cell) => cell.type.name === "tableHeader" || tableHasSpan(cell) || cell.childCount > 1
    )
  );
}

const MdTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      // Transparent layout table: no borders or header shading — handy for
      // placing photos or content side by side.
      transparent: {
        default: false,
        parseHTML: (el: HTMLElement) => el.classList.contains("nl-borderless"),
        renderHTML: (attrs: any) => (attrs.transparent ? { class: "nl-borderless" } : {}),
      },
    };
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          if (node.attrs.transparent || !tableIsPipeSerializable(node)) {
            return writeBlockAsHtml(state, node);
          }
          // GFM pipe table (mirrors tiptap-markdown's default writer).
          node.forEach((row: any, _p: any, i: number) => {
            state.write("| ");
            row.forEach((col: any, _p2: any, j: number) => {
              if (j) state.write(" | ");
              const cellContent = col.firstChild;
              if (cellContent.textContent.trim()) state.renderInline(cellContent);
            });
            state.write(" |");
            state.ensureNewLine();
            if (!i) {
              const delimiter = Array.from({ length: row.childCount }).map(() => "---").join(" | ");
              state.write(`| ${delimiter} |`);
              state.ensureNewLine();
            }
          });
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});

// Paragraph/heading indent, persisted as margin-left in the HTML form.
const Indentable = Extension.create({
  name: "indentable",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el: HTMLElement) => {
              const m = /margin-left:\s*(\d{1,3})px/.exec(el.getAttribute("style") || "");
              return m ? Math.max(0, Math.min(INDENT_MAX, Math.round(Number(m[1]) / INDENT_STEP_PX))) : 0;
            },
            renderHTML: (attrs: any) =>
              attrs.indent > 0 ? { style: `margin-left: ${attrs.indent * INDENT_STEP_PX}px` } : {},
          },
        },
      },
    ];
  },
});

// A call-to-action button for newsletters: stored as a styled link the email
// renderer (and doc view CSS) turn into a real button.
const EmailButton = Node.create({
  name: "emailButton",
  group: "block",
  atom: true,
  addAttributes() {
    return {
      label: { default: "Open" },
      href: { default: "" },
    };
  },
  parseHTML() {
    return [
      {
        tag: "a.email-btn",
        getAttrs: (el) => ({
          label: (el as HTMLElement).textContent?.trim() || "Open",
          href: (el as HTMLElement).getAttribute("href") || "",
        }),
      },
    ];
  },
  renderHTML({ node }) {
    return ["a", { class: "email-btn", href: node.attrs.href }, node.attrs.label];
  },
});

// Vertical breathing room between newsletter sections.
const SpacerBlock = Node.create({
  name: "spacerBlock",
  group: "block",
  atom: true,
  addAttributes() {
    return {
      size: {
        default: 32,
        parseHTML: (el: HTMLElement) => {
          const m = /height:\s*(\d{1,3})px/.exec(el.getAttribute("style") || "");
          return m ? Math.max(8, Math.min(120, Number(m[1]))) : 32;
        },
        renderHTML: (attrs: any) => ({ style: `height:${attrs.size}px` }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "div.nl-spacer" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes({ class: "nl-spacer" }, HTMLAttributes)];
  },
});

/** The editor's schema and Markdown pipeline. Exported so the round-trip
 *  test (test/editor-roundtrip.test.ts) parses and serializes with exactly
 *  what the editor uses. */
export function richTextExtensions() {
  return [
    StarterKit.configure({
      heading: false,
      paragraph: false,
      codeBlock: false,
      // Tiptap 3's kit also bundles these. Link and Underline are registered
      // below in their Tiptap 2 positions (extension order is schema order,
      // which decides how stacked marks serialize); the trailing empty
      // paragraph and the list keymap would change the document and the
      // keyboard, so they stay off as they were.
      link: false,
      underline: false,
      trailingNode: false,
      listKeymap: false,
    }),
    // Code blocks with a live diagram preview for mermaid/plantuml/decision.
    PreviewCodeBlock,
    // Rich blocks (callouts, accordions, tabs, embeds) + directive parsing.
    ...EDITOR_BLOCK_EXTENSIONS,
    TaskList,
    TaskItem.configure({ nested: true }),
    MdParagraph,
    MdHeading.configure({ levels: [1, 2, 3] }),
    Underline,
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    Indentable,
    EmailButton,
    SpacerBlock,
    ColorPanel,
    V2TextStyle,
    V2FontFamily,
    MdTable.configure({ resizable: false }),
    TableRow,
    V2TableHeader,
    V2TableCell,
    // shouldAutoLink: Tiptap 2's default (Tiptap 3 skips IPs and dotless hosts).
    V2Link.configure({ openOnClick: false, autolink: true, shouldAutoLink: (url) => !!url }),
    // Inline so two sized photos can sit next to each other in one paragraph.
    SizableImage.configure({ inline: true }),
    Markdown.configure({ html: true, linkify: true, breaks: true }),
  ];
}

// A WYSIWYG editor for people who don't want to write Markdown. It reads and
// writes Markdown under the hood (via tiptap-markdown), so the stored content,
// search, export, and preview all stay Markdown — the same format the raw
// editor uses. Formatting Markdown can't express (underline, alignment,
// indent, buttons, spacers) is stored as small sanitized HTML islands.
// Parent owns the Markdown string; this component just presents it.
export function RichTextEditor({
  value,
  onChange,
  onUploadImage,
  emailBlocks = false,
  tagMenu,
  docLinks = false,
  measure = false,
}: {
  value: string;
  onChange: (markdown: string) => void;
  /** Upload an image file, resolving to its serving URL (null on failure). */
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Show the newsletter block tools (button, spacer). */
  emailBlocks?: boolean;
  /** Dynamic {{tag}} placeholders offered by an "Insert tag" toolbar menu. */
  tagMenu?: { tag: string; label: string }[];
  /** [[ document-link autocomplete (backlinks feature, admin-gated). */
  docLinks?: boolean;
  /** Cap running text at the reading measure, as the document page does
   *  (`.doc-edit` in globals.css). The document editor sets it; the
   *  newsletter and template editors do not. */
  measure?: boolean;
}) {
  // Keep the latest callback in a ref so the editor (created once) always
  // calls the current closure — uploads depend on live parent state.
  const uploadRef = useRef(onUploadImage);
  uploadRef.current = onUploadImage;

  function insertUploaded(editor: Editor, file: File) {
    void uploadRef.current?.(file).then((url) => {
      if (!url) return;
      const alt = (file.name || "image").replace(/\.[a-z0-9]+$/i, "") || "image";
      editor.chain().focus().setImage({ src: url, alt }).run();
    });
  }

  const editor = useEditor({
    // Next.js renders this on the server first; defer creation to the client to
    // avoid a hydration mismatch.
    immediatelyRender: false,
    // The toolbar reads isActive()/getAttributes() while rendering, so it
    // re-renders on every transaction, as Tiptap 2 did by default.
    shouldRerenderOnTransaction: true,
    extensions: richTextExtensions(),
    content: value,
    editorProps: {
      attributes: {
        // Reuse the app's document styling so editing looks like the rendered doc.
        class: "doc-prose min-h-[26.25rem] px-5 py-4 focus:outline-hidden",
      },
      // Pasted or dropped screenshots upload as attachments and insert inline.
      // Cells from Excel and text from Word come with a picture of themselves:
      // there the text is pasted (lib/clipboard-picture).
      transformPastedHTML: dropLocalPictures,
      handlePaste: (view, event) => {
        const file = pastedPicture(event.clipboardData);
        if (file && uploadRef.current && editor) {
          event.preventDefault();
          insertUploaded(editor, file);
          return true;
        }
        return false;
      },
      handleDrop: (view, event) => {
        const file = firstPicture(event.dataTransfer?.items);
        if (file && uploadRef.current && editor) {
          event.preventDefault();
          insertUploaded(editor, file);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      onChange(editor.storage.markdown.getMarkdown());
    },
  });

  // Reflect external changes to `value` (mode switch, AI proofread "Apply")
  // without clobbering the cursor while the user is typing here.
  useEffect(() => {
    if (!editor) return;
    const current = editor.storage.markdown.getMarkdown();
    if (value !== current) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor]);

  if (!editor) {
    return <div className="min-h-[26.25rem] px-5 py-4 text-sm text-slate-500">Loading editor…</div>;
  }

  return (
    <div className={measure ? "doc-edit" : undefined}>
      <Toolbar
        editor={editor}
        emailBlocks={emailBlocks}
        tagMenu={tagMenu}
        onPickImage={onUploadImage ? (file) => insertUploaded(editor, file) : undefined}
        onUploadFile={onUploadImage}
      />
      <EditorContent editor={editor} />
      {docLinks && <DocLinkSuggest editor={editor} />}
    </div>
  );
}

// One-click rich-block toolbar buttons (also used by the Markdown tab in
// DocEditor, which inserts text templates for the same blocks).
export const RICH_BLOCK_BUTTONS: {
  kind: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { kind: "callout", label: "Callout", Icon: MessageSquareWarning },
  { kind: "tabs", label: "Tabs", Icon: PanelTop },
  { kind: "details", label: "Accordion", Icon: ListCollapse },
  { kind: "checklist", label: "Checklist", Icon: ListChecks },
  { kind: "mermaid", label: "Mermaid diagram", Icon: Workflow },
  { kind: "plantuml", label: "PlantUML diagram", Icon: Network },
  { kind: "decision", label: "Decision guide", Icon: Split },
  { kind: "video", label: "Video", Icon: Film },
  { kind: "embed", label: "Website embed", Icon: Globe },
];

const VIDEO_URL_ERROR =
  "Unsupported URL. Use YouTube, Vimeo, Loom, SharePoint/Stream, Google Drive, Wistia, Dailymotion, or a direct video file.";

// Rich-block templates for the toolbar buttons. Async because the video and
// embed kinds ask for a URL first; the chain is rebuilt after the await so it
// never runs against a stale editor state.
async function insertRichBlock(editor: Editor, kind: string): Promise<void> {
  const para = (text: string) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });
  const fence = (language: string, text: string) => ({
    type: "codeBlock",
    attrs: { language },
    content: [{ type: "text", text }],
  });
  const chain = editor.chain().focus();
  switch (kind) {
    case "callout":
      chain
        .insertContent({
          type: "calloutBlock",
          attrs: { kind: "tip", title: "" },
          content: [para("Your advice here.")],
        })
        .run();
      break;
    case "details":
      chain
        .insertContent({
          type: "detailsBlock",
          attrs: { title: "Details" },
          content: [para("Hidden until the reader expands it.")],
        })
        .run();
      break;
    case "tabs":
      chain
        .insertContent({
          type: "tabsBlock",
          content: [
            { type: "tabPanel", attrs: { title: "First tab" }, content: [para("First tab content.")] },
            { type: "tabPanel", attrs: { title: "Second tab" }, content: [para("Second tab content.")] },
          ],
        })
        .run();
      break;
    case "checklist":
      (chain as any).toggleTaskList().run();
      break;
    case "mermaid":
      chain
        .insertContent(
          fence("mermaid", "flowchart LR\n  A[Start] --> B{Decision?}\n  B -- Yes --> C[Do it]\n  B -- No --> D[Skip]")
        )
        .run();
      break;
    case "plantuml":
      chain.insertContent(fence("plantuml", "Alice -> Bob: Request\nBob --> Alice: Response")).run();
      break;
    case "decision":
      chain
        .insertContent(
          fence(
            "decision",
            "start: Is the service responding?\n- Yes -> logs\n- No -> Escalate to the on-call engineer.\nlogs: Any errors in the log?\n- Yes -> Follow the runbook for that error.\n- No -> Open a ticket with details."
          )
        )
        .run();
      break;
    case "video": {
      const src = await promptDialog({
        title: "Insert video",
        label: "Video URL",
        type: "url",
        placeholder: "YouTube, Vimeo, Loom, or a video file",
        confirmLabel: "Insert",
        validate: (v) => (videoEmbedUrl(v.trim()) ? undefined : VIDEO_URL_ERROR),
      });
      if (src?.trim()) {
        editor.chain().focus().insertContent({ type: "videoEmbed", attrs: { src: src.trim() } }).run();
      }
      break;
    }
    case "embed": {
      const r = await formDialog({
        title: "Embed a web page",
        fields: [
          { key: "src", label: "Page URL", type: "url", placeholder: "https://…" },
          { key: "height", label: "Height in pixels", type: "number", initial: "420", min: 100, max: 2000, required: false },
        ],
        confirmLabel: "Embed",
      });
      if (r?.src.trim()) {
        editor
          .chain()
          .focus()
          .insertContent({ type: "siteEmbed", attrs: { src: r.src.trim(), height: r.height.trim() || "420" } })
          .run();
      }
      break;
    }
  }
}

// Formatting captured by the format painter: the marks (with attrs) plus the
// block's alignment.
interface PaintedFormat {
  marks: { type: string; attrs: Record<string, any> }[];
  align: string | null;
}

function Toolbar({
  editor,
  emailBlocks,
  tagMenu,
  onPickImage,
  onUploadFile,
}: {
  editor: Editor;
  emailBlocks: boolean;
  tagMenu?: { tag: string; label: string }[];
  onPickImage?: (file: File) => void;
  /** Async uploader resolving to a serving URL — powers video upload. */
  onUploadFile?: (file: File) => Promise<string | null>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [videoDialogOpen, setVideoDialogOpen] = useState(false);
  const [painted, setPainted] = useState<PaintedFormat | null>(null);
  // Image-size drag in progress: the live percentage, plus the image's
  // document position so it can be re-selected when the drag ends. Keeps the
  // controls mounted and the pointer capture intact for the whole gesture.
  const [imgDrag, setImgDrag] = useState<number | null>(null);
  const imgPosRef = useRef<number | null>(null);

  // Format painter: after copying, the next text selection receives the
  // copied formatting and the painter switches itself off. Debounced so a
  // drag- or shift-selection applies once it settles, not on the first
  // selectionUpdate of the gesture.
  useEffect(() => {
    if (!painted) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const apply = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const sel = editor.state.selection;
        if (sel.empty) return;
        const chain = editor.chain().focus().unsetAllMarks();
        for (const m of painted.marks) chain.setMark(m.type, m.attrs);
        if (painted.align) chain.setTextAlign(painted.align);
        chain.run();
        setPainted(null);
      }, 300);
    };
    editor.on("selectionUpdate", apply);
    return () => {
      if (timer) clearTimeout(timer);
      editor.off("selectionUpdate", apply);
    };
  }, [editor, painted]);

  // Link popover: anchored under the toolbar's Link button. Btn renders a
  // bare <button> without forwarding refs, so a `relative` wrapper span is
  // the anchor and the trigger for outside-click and focus-return.
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const linkBtn = useRef<HTMLElement>(null);

  const openLink = () => {
    const prev = editor.getAttributes("link").href as string | undefined;
    setLinkUrl(prev || "https://");
    setLinkOpen(true);
  };
  const closeLink = () => setLinkOpen(false);
  const removeLink = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkOpen(false);
  };
  const applyLink = () => {
    const href = linkUrl.trim();
    if (!href) {
      removeLink();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    setLinkOpen(false);
  };

  function copyFormat() {
    if (painted) {
      setPainted(null); // second click cancels
      editor.commands.focus();
      return;
    }
    // Marks to copy: pending input marks first, then the caret position, then
    // (for a range selection) the first character inside the range.
    const { state } = editor;
    const { empty, from } = state.selection;
    let copied = state.storedMarks ?? state.selection.$head.marks();
    if (copied.length === 0 && !empty) {
      copied = state.doc.resolve(Math.min(from + 1, state.doc.content.size)).marks();
    }
    const marks = copied.map((m) => ({ type: m.type.name, attrs: { ...m.attrs } }));
    const align =
      (editor.getAttributes("paragraph").textAlign as string | undefined) ||
      (editor.getAttributes("heading").textAlign as string | undefined) ||
      null;
    setPainted({ marks, align: align && align !== "left" ? align : null });
    // Hand focus straight back so the user can select the target text.
    editor.commands.focus();
  }

  function changeIndent(dir: 1 | -1) {
    if (editor.isActive("listItem")) {
      if (dir === 1) editor.chain().focus().sinkListItem("listItem").run();
      else editor.chain().focus().liftListItem("listItem").run();
      return;
    }
    const type = editor.isActive("heading") ? "heading" : "paragraph";
    const cur = Number(editor.getAttributes(type).indent) || 0;
    const next = Math.max(0, Math.min(INDENT_MAX, cur + dir));
    editor.chain().focus().updateAttributes(type, { indent: next }).run();
  }

  function clearFormatting() {
    editor
      .chain()
      .focus()
      .clearNodes()
      .unsetAllMarks()
      .unsetTextAlign()
      .updateAttributes("paragraph", { indent: 0 })
      .run();
  }

  async function insertButton() {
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

  const hasContext =
    editor.isActive("heading") ||
    editor.isActive("colorPanel") ||
    editor.isActive("table") ||
    editor.isActive("image") ||
    imgDrag !== null ||
    editor.isActive("emailButton") ||
    editor.isActive("spacerBlock");
  const align = (editor.getAttributes("paragraph").textAlign ||
    editor.getAttributes("heading").textAlign ||
    "left") as string;

  return (
    // Sticky: the toolbar rides along while scrolling long content, pinned to
    // the top of the app's scroll container — or just below whatever the host
    // has pinned above it (the document editor's sticky Cancel/Save row sets
    // --rte-sticky-top to its own height). Defaults to 0 for every other host.
    <div
      style={{ top: "var(--rte-sticky-top, 0px)" }}
      className="sticky z-20 rounded-t-xl border-b border-slate-100 bg-surface"
    >
      {/* Row one: every tool that applies anywhere. Its height depends on
          the width of the card, never on where the caret is. */}
      <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5">
      <Btn onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive("bold")} label="Bold">
        <BoldIcon className={TB_ICON} />
      </Btn>
      <Btn onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive("italic")} label="Italic">
        <ItalicIcon className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        active={editor.isActive("underline")}
        label="Underline"
      >
        <UnderlineIcon className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => editor.chain().focus().toggleStrike().run()}
        active={editor.isActive("strike")}
        label="Strikethrough"
      >
        <Strikethrough className={TB_ICON} />
      </Btn>
      <Btn onClick={copyFormat} active={!!painted} label={painted ? "Select text to apply the copied formatting (click again to cancel)" : "Format painter — copy this formatting, then select text to apply it"}>
        <Paintbrush className={TB_ICON} />
      </Btn>
      <select
        value={(editor.getAttributes("textStyle").fontFamily as string) || ""}
        onChange={(e) => {
          const v = e.target.value;
          if (v) editor.chain().focus().setFontFamily(v).run();
          else editor.chain().focus().unsetFontFamily().run();
        }}
        data-tt="Font — email-safe choices that render everywhere"
        data-tt-pos="bottom"
        aria-label="Font"
        className="mx-0.5 h-8 rounded-md border border-slate-200 bg-surface px-1 text-xs text-slate-600 outline-hidden hover:bg-slate-50"
      >
        {FONTS.map((f) => (
          <option key={f.label} value={f.value ?? ""}>
            {f.label}
          </option>
        ))}
      </select>
      <Btn onClick={clearFormatting} label="Clear formatting">
        <RemoveFormatting className={TB_ICON} />
      </Btn>
      <Divider />
      <Btn
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        active={editor.isActive("heading", { level: 1 })}
        label="Heading 1"
      >
        <Heading1 className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        active={editor.isActive("heading", { level: 2 })}
        label="Heading 2"
      >
        <Heading2 className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        active={editor.isActive("heading", { level: 3 })}
        label="Heading 3"
      >
        <Heading3 className={TB_ICON} />
      </Btn>
      <Divider />
      <Btn
        onClick={() => editor.chain().focus().setTextAlign("left").run()}
        active={align === "left"}
        label="Align left"
      >
        <AlignLeft className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => editor.chain().focus().setTextAlign("center").run()}
        active={align === "center"}
        label="Align center"
      >
        <AlignCenter className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => editor.chain().focus().setTextAlign("right").run()}
        active={align === "right"}
        label="Align right"
      >
        <AlignRight className={TB_ICON} />
      </Btn>
      <Btn onClick={() => changeIndent(1)} label="Increase indent (nests list items)">
        <IndentIncrease className={TB_ICON} />
      </Btn>
      <Btn onClick={() => changeIndent(-1)} label="Decrease indent">
        <IndentDecrease className={TB_ICON} />
      </Btn>
      <Divider />
      <Btn
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        active={editor.isActive("bulletList")}
        label="Bulleted list"
      >
        <ListIcon className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        active={editor.isActive("orderedList")}
        label="Numbered list"
      >
        <ListOrdered className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        active={editor.isActive("blockquote")}
        label="Quote"
      >
        <TextQuote className={TB_ICON} />
      </Btn>
      <Btn onClick={() => editor.chain().focus().setHorizontalRule().run()} label="Divider line">
        <Minus className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() =>
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        }
        active={editor.isActive("table")}
        label="Insert table (3×3 — add or remove rows and columns once inside)"
      >
        <TableIcon className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => {
          if (editor.isActive("colorPanel")) editor.chain().focus().lift("colorPanel").run();
          else editor.chain().focus().wrapIn("colorPanel").run();
        }}
        active={editor.isActive("colorPanel")}
        label="Color panel — put content on a colored background (click again to remove)"
      >
        <PaintBucket className={TB_ICON} />
      </Btn>
      <Divider />
      <span ref={linkBtn} className="relative inline-flex">
        <Btn onClick={openLink} active={editor.isActive("link")} expanded={linkOpen} label="Link">
          <LinkIcon className={TB_ICON} />
        </Btn>
        <Popover open={linkOpen} onClose={closeLink} triggerRef={linkBtn} label="Link" align="end" width="w-80" padding="p-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyLink();
            }}
            className="space-y-2"
          >
            <TextInput
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              aria-label="Link URL"
              placeholder="https://"
              autoComplete="off"
              spellCheck={false}
              autoFocus
              data-autofocus=""
            />
            <div className="flex items-center justify-end gap-1.5">
              <button type="button" onClick={closeLink} className={buttonClass("ghost", "sm")}>
                Cancel
              </button>
              {editor.isActive("link") && (
                <button type="button" onClick={removeLink} className={buttonClass("ghost", "sm")}>
                  Remove
                </button>
              )}
              <button type="submit" className={buttonClass("primary", "sm")}>
                Apply
              </button>
            </div>
          </form>
        </Popover>
      </span>
      {onPickImage && (
        <>
          <Btn onClick={() => fileRef.current?.click()} label="Insert image (or paste / drag one in)">
            <ImagePlus className={TB_ICON} />
          </Btn>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onPickImage(file);
              e.target.value = "";
            }}
          />
        </>
      )}
      {emailBlocks && (
        <>
          <Btn onClick={insertButton} active={editor.isActive("emailButton")} label="Button — a call-to-action link styled as a button">
            <MousePointerSquareDashed className={TB_ICON} />
          </Btn>
          <Btn
            onClick={() => editor.chain().focus().insertContent({ type: "spacerBlock" }).run()}
            active={editor.isActive("spacerBlock")}
            label="Spacer — vertical breathing room between sections"
          >
            <UnfoldVertical className={TB_ICON} />
          </Btn>
        </>
      )}
      <Btn onClick={() => editor.chain().focus().toggleCode().run()} active={editor.isActive("code")} label="Inline code">
        <CodeIcon className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        active={editor.isActive("codeBlock") && editor.getAttributes("codeBlock").language !== "email"}
        label="Code block"
      >
        <SquareCode className={TB_ICON} />
      </Btn>
      <Btn
        onClick={() => {
          if (editor.isActive("codeBlock", { language: "email" })) {
            editor.chain().focus().toggleCodeBlock().run();
            return;
          }
          editor
            .chain()
            .focus()
            .insertContent({
              type: "codeBlock",
              attrs: { language: "email" },
              content: [{ type: "text", text: EMAIL_STARTER }],
            })
            .run();
        }}
        active={editor.isActive("codeBlock", { language: "email" })}
        label="Email template — a copy-paste email block with Subject/To fields"
      >
        <Mail className={TB_ICON} />
      </Btn>
      <Divider />
      {RICH_BLOCK_BUTTONS.map(({ kind, label, Icon }) => (
        <Btn
          key={kind}
          onClick={() =>
            kind === "video" ? setVideoDialogOpen(true) : void insertRichBlock(editor, kind)
          }
          label={label}
        >
          <Icon className={TB_ICON} />
        </Btn>
      ))}
      <VideoInsertDialog
        open={videoDialogOpen}
        onClose={() => setVideoDialogOpen(false)}
        onInsert={(attrs) =>
          editor.chain().focus().insertContent({ type: "videoEmbed", attrs }).run()
        }
        onUploadVideo={onUploadFile}
      />
      {tagMenu && tagMenu.length > 0 && (
        <>
          <Divider />
          <select
            value=""
            onChange={(e) => {
              const tag = e.target.value;
              if (tag) editor.chain().focus().insertContent(`{{${tag}}}`).run();
            }}
            data-tt="Insert a dynamic tag — replaced with the real value when each email is sent"
            data-tt-wrap=""
            aria-label="Insert tag"
            className="mx-0.5 h-8 rounded-md border border-slate-200 bg-surface px-1 text-xs text-slate-600 outline-hidden hover:bg-slate-50"
          >
            <option value="">Insert tag…</option>
            {tagMenu.map((t) => (
              <option key={t.tag} value={t.tag}>
                {t.label}
              </option>
            ))}
          </select>
        </>
      )}
      </div>
      {/* Row two (1.9.1): the tools for whatever the caret is in — a
          heading, a panel, a table, an image. Always present at one height,
          so the text under the toolbar never shifts as the caret moves;
          when nothing has tools it says what would. Dividers separate the
          groups when two apply at once (a heading inside a table). */}
      <div
        aria-label="Tools for the current block"
        className="flex h-9 items-center gap-0.5 overflow-x-auto border-t border-slate-100 px-2 [&>[data-divider]:first-child]:hidden"
      >
      {!hasContext && (
        <span className="truncate text-xs text-slate-500">
          Heading, table, image and panel tools appear here when the caret is in one.
        </span>
      )}
      {editor.isActive("heading") && (
        <>
          <Divider />
          <span className="inline-flex items-center gap-0.5 px-1 text-xs font-medium text-slate-500">
            <Highlighter className="h-3.5 w-3.5" /> Highlight
          </span>
          {HEADING_COLORS.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() =>
                editor.chain().focus().updateAttributes("heading", { bgColor: c.value }).run()
              }
              data-tt={c.value ? `${c.label} heading highlight` : "No highlight"}
              aria-label={c.value ? `${c.label} heading highlight` : "Remove heading highlight"}
              className={`mx-0.5 h-5 w-5 rounded-md border ${
                (editor.getAttributes("heading").bgColor ?? null) === c.value
                  ? "border-compass-500 ring-2 ring-compass-200"
                  : "border-slate-300"
              }`}
              style={
                c.value
                  ? { backgroundColor: c.swatch }
                  : {
                      background:
                        "linear-gradient(to top right, transparent 45%, #ef4444 47%, #ef4444 53%, transparent 55%)",
                    }
              }
            />
          ))}
        </>
      )}
      {editor.isActive("colorPanel") && (
        <>
          <Divider />
          <span className="inline-flex items-center gap-0.5 px-1 text-xs font-medium text-slate-500">
            <PaintBucket className="h-3.5 w-3.5" /> Panel
          </span>
          {PANEL_COLORS.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() =>
                editor.chain().focus().updateAttributes("colorPanel", { bg: c.value }).run()
              }
              data-tt={`${c.label} panel background`}
              aria-label={`${c.label} panel background`}
              className={`mx-0.5 h-5 w-5 rounded-md border ${
                editor.getAttributes("colorPanel").bg === c.value
                  ? "border-compass-500 ring-2 ring-compass-200"
                  : "border-slate-300"
              }`}
              style={{ backgroundColor: c.value }}
            />
          ))}
          <span className="px-1 text-xs font-medium text-slate-500">Text</span>
          {[
            { label: "Auto", value: null },
            { label: "Dark", value: "#0f172a" },
            { label: "White", value: "#ffffff" },
          ].map((t) => (
            <Btn
              key={t.label}
              onClick={() =>
                editor.chain().focus().updateAttributes("colorPanel", { textColor: t.value }).run()
              }
              active={(editor.getAttributes("colorPanel").textColor ?? null) === t.value}
              label={
                t.value
                  ? `${t.label} text on this panel`
                  : "Automatic text color (picked to stay readable on the background)"
              }
            >
              <span className="text-xs">{t.label}</span>
            </Btn>
          ))}
          <Btn
            onClick={() => editor.chain().focus().lift("colorPanel").run()}
            label="Remove the panel (keep its content)"
          >
            <SquareX className={TB_ICON} />
          </Btn>
        </>
      )}
      {editor.isActive("table") && (
        <>
          <Divider />
          <Btn onClick={() => editor.chain().focus().addRowAfter().run()} label="Add a row below">
            <Rows3 className={TB_ICON} />
          </Btn>
          <Btn onClick={() => editor.chain().focus().deleteRow().run()} label="Delete this row">
            <span className="text-xs font-semibold">−R</span>
          </Btn>
          <Btn onClick={() => editor.chain().focus().addColumnAfter().run()} label="Add a column to the right">
            <Columns3 className={TB_ICON} />
          </Btn>
          <Btn onClick={() => editor.chain().focus().deleteColumn().run()} label="Delete this column">
            <span className="text-xs font-semibold">−C</span>
          </Btn>
          <Btn
            onClick={() =>
              editor
                .chain()
                .focus()
                .updateAttributes("table", { transparent: !editor.getAttributes("table").transparent })
                .run()
            }
            active={Boolean(editor.getAttributes("table").transparent)}
            label="Transparent table — no borders or shading, for side-by-side layouts"
          >
            <Grid2x2X className={TB_ICON} />
          </Btn>
          <Btn onClick={() => editor.chain().focus().deleteTable().run()} label="Delete the whole table">
            <Trash2 className={TB_ICON} />
          </Btn>
        </>
      )}
      {(editor.isActive("image") || imgDrag !== null) && (
        <>
          <Divider />
          <Btn
            onClick={async () => {
              const prev = (editor.getAttributes("image").alt as string) ?? "";
              const alt = await promptDialog({
                title: "Describe this image",
                body: "Alt text is read aloud by screen readers and shown if the image can't load.",
                label: "Alt text",
                initial: prev,
                required: false,
                confirmLabel: "Save",
              });
              if (alt === null) return;
              editor.chain().focus().updateAttributes("image", { alt: alt.trim() }).run();
            }}
            active={Boolean(editor.getAttributes("image").alt)}
            label="Alt text — describe the image for accessibility"
          >
            Alt
          </Btn>
          <span className="px-1 text-xs font-medium text-slate-500">Size</span>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={imgDrag ?? imageWidthPct(editor.getAttributes("image").title)}
            onPointerDown={() => {
              // Remember which image node the drag belongs to.
              imgPosRef.current =
                (editor.state.selection as any).node?.type?.name === "image"
                  ? editor.state.selection.from
                  : null;
              setImgDrag(imageWidthPct(editor.getAttributes("image").title));
            }}
            onFocus={() => {
              // Keyboard adjustments need the position too.
              if (imgPosRef.current === null) {
                imgPosRef.current =
                  (editor.state.selection as any).node?.type?.name === "image"
                    ? editor.state.selection.from
                    : null;
              }
            }}
            onChange={(e) => {
              // Live preview WITHOUT stealing focus from the slider (a focus()
              // here breaks the drag), addressed by document position — the
              // node selection doesn't survive the first attrs update.
              const pct = Number(e.target.value);
              setImgDrag(pct);
              const title = pct >= 100 ? null : `w=${pct}%`;
              const pos = imgPosRef.current;
              const node = pos !== null ? editor.state.doc.nodeAt(pos) : null;
              if (node?.type.name === "image") {
                editor.view.dispatch(
                  editor.state.tr.setNodeMarkup(pos!, undefined, { ...node.attrs, title })
                );
              } else {
                editor.chain().updateAttributes("image", { title }).run();
              }
            }}
            onPointerUp={() => {
              const pos = imgPosRef.current;
              const chain = editor.chain().focus();
              if (pos !== null) chain.setNodeSelection(pos);
              chain.run();
              setImgDrag(null);
              imgPosRef.current = null;
            }}
            data-tt="Image display width — drag to resize"
            aria-label="Image display width"
            className="h-1.5 w-28 cursor-pointer accent-compass-600"
          />
          <span className="w-10 px-1 text-xs tabular-nums text-slate-500">
            {imgDrag ?? imageWidthPct(editor.getAttributes("image").title)}%
          </span>
        </>
      )}
      {editor.isActive("emailButton") && (
        <>
          <Divider />
          <Btn
            onClick={async () => {
              const attrs = editor.getAttributes("emailButton");
              const r = await formDialog({
                title: "Edit button",
                fields: [
                  { key: "label", label: "Button label", initial: String(attrs.label ?? "") },
                  { key: "href", label: "Link URL", type: "url", initial: String(attrs.href ?? "https://") },
                ],
                confirmLabel: "Save",
              });
              if (r === null) return;
              editor
                .chain()
                .focus()
                .updateAttributes("emailButton", { label: r.label.trim() || "Open", href: r.href.trim() })
                .run();
            }}
            label="Edit the button's label and link"
          >
            Edit button
          </Btn>
        </>
      )}
      {editor.isActive("spacerBlock") && (
        <>
          <Divider />
          <span className="px-1 text-xs font-medium text-slate-500">Spacer size</span>
          {SPACER_SIZES.map((s) => (
            <Btn
              key={s.label}
              onClick={() => editor.chain().focus().updateAttributes("spacerBlock", { size: s.size }).run()}
              active={Number(editor.getAttributes("spacerBlock").size) === s.size}
              label={`${s.size}px tall`}
            >
              {s.label}
            </Btn>
          ))}
        </>
      )}
      </div>
    </div>
  );
}

function Btn({
  onClick,
  active,
  expanded,
  label,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  /** Set when the button opens a popover; drives aria-expanded. */
  expanded?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      data-tt={label}
      // Below the control, like the font select beside it, so no bubble lands
      // on the sticky Save row; long labels wrap instead of becoming a 450px
      // pill. One tooltip — the hand-rolled span this used to carry made two.
      data-tt-pos="bottom"
      data-tt-wrap={label.length > 32 ? "" : undefined}
      aria-label={label}
      aria-pressed={active}
      className={`flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm font-medium transition ${
        active ? "bg-compass-100 text-compass-700" : "text-slate-500 hover:bg-slate-100"
      }`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span data-divider className="mx-1 h-5 w-px bg-slate-200" aria-hidden />;
}
