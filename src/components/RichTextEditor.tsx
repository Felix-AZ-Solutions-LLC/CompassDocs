"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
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
import { Editor, Node, Extension, mergeAttributes, getHTMLFromFragment } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { Markdown, type MarkdownStorage } from "tiptap-markdown";
import { TaskItem } from "@tiptap/extension-list";
import { EDITOR_BLOCK_EXTENSIONS, PreviewCodeBlock } from "./EditorBlocks";
import { VideoInsertDialog } from "./VideoInsertDialog";
import { DropVeil, FileChips } from "./files/FileChips";
import { useFileIntake } from "./files/use-file-intake";
import { EditorToolbar, INDENT_MAX } from "./editor/EditorToolbar";
import { richInsertItems, type InsertItem } from "./editor/insert-items";
import { MIXED_LISTS } from "./editor/mixed-lists";
import { pasteAsFormatting } from "./editor/paste-markdown";
import { FILE_PLACED, placeFile } from "./editor/place-file";
import { SlashMenu } from "./editor/SlashMenu";
import { useTextFiles, type TextFiles, type TextTarget } from "./editor/use-text-files";
import { dropLocalPictures, pastedPicture } from "@/lib/clipboard-picture";
import { carriesFiles, filesFromPaste, isPicture } from "@/lib/incoming-files";

// Tiptap 3 types extension storage per extension; tiptap-markdown predates
// that and doesn't declare its own.
declare module "@tiptap/core" {
  interface Storage {
    markdown: MarkdownStorage;
  }
}

// Indent steps are stored as a small integer and rendered as margin-left, so
// the value survives the HTML round-trip through Markdown.
const INDENT_STEP_PX = 32;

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

// --- Color panel -----------------------------------------------------------------
// A colored container block (like the code/email blocks, but free-form): any
// content on a background color. Text color follows the background's
// luminance automatically unless the author overrides it.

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
        // Before the link mark's own rule, which takes any link: a saved newsletter opened again keeps its button.
        priority: 60,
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
      bulletList: false,
      orderedList: false,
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
    ...MIXED_LISTS,
    TaskItem.configure({ nested: true }),
    MdParagraph,
    // All six: a document may have been written in Markdown, and a level the
    // editor doesn't know came back from it as plain text (1.37.0). The
    // toolbar offers three.
    MdHeading.configure({ levels: [1, 2, 3, 4, 5, 6] }),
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

/**
 * What the rich editor would write for this Markdown if someone edited it
 * here. Two texts can only be compared part by part when both went through
 * it (1.29.4, "Two people, one page"): it writes `*` lists as `-`, and so on.
 */
export function asEditorWrites(markdown: string): string {
  const editor = new Editor({ element: null, extensions: richTextExtensions(), content: markdown });
  try {
    return editor.storage.markdown.getMarkdown();
  } finally {
    editor.destroy();
  }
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
  files,
  onUploadImage,
  onUploadVideo,
  emailBlocks = false,
  tagMenu,
  docLinks = false,
  sheet,
}: {
  value: string;
  onChange: (markdown: string) => void;
  /** Files dropped, pasted or picked into the text (1.29.4), kept by the host: it outlives this editor. */
  files?: TextFiles;
  /** Pictures only, for a host that keeps no other files: resolves to the serving URL (null on failure). */
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Upload a video file from the Video dialog. */
  onUploadVideo?: (file: File) => Promise<string | null>;
  /** Offer the newsletter blocks (button, spacer). */
  emailBlocks?: boolean;
  /** Dynamic {{tag}} placeholders, offered in Insert and by "/". */
  tagMenu?: { tag: string; label: string }[];
  /** [[ document-link autocomplete (backlinks feature, admin-gated). */
  docLinks?: boolean;
  /** Lays the text on the sheet its readers see (1.38.0), under the formatting
   *  row, in their width, spacing and text size. The document editor gives
   *  it; the newsletter and template editors do not, and have a box. */
  sheet?: (text: React.ReactNode) => React.ReactNode;
}) {
  const uploadRef = useRef(onUploadImage);
  uploadRef.current = onUploadImage;
  // A host with pictures only: the same chips and places, over its own upload.
  const pictures = useTextFiles({
    check: (f) => (isPicture(f.type) ? null : `Only pictures can go in here. “${f.name}” isn't one.`),
    send: async (file) => {
      const url = await uploadRef.current?.(file);
      return url ? { ok: true, value: { url, name: file.name, picture: true } } : { ok: false, error: `Couldn't add “${file.name}”.`, again: true };
    },
  });
  const taken = files ?? (onUploadImage ? pictures : null);
  // Keep the latest in a ref: the editor is created once.
  const takenRef = useRef(taken);
  takenRef.current = taken;
  /** Where files were dropped, for the zone's own drop handler, which runs right after ProseMirror's. */
  const dropAt = useRef<number | null>(null);
  /** The drop under way moves something of this text, whatever the browser put beside it. */
  const moving = useRef(false);
  const self = useRef<Editor | null>(null);
  /** The text this editor shows, as the host knows it. */
  const shown = useRef(value);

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
        "aria-label": "Text",
        // Reuse the app's document styling so editing looks like the rendered doc.
        class: `doc-prose focus:outline-hidden ${sheet ? "min-h-[22rem]" : "min-h-[26.25rem] px-5 py-4"}`,
      },
      // Cells from Excel and text from Word come with a picture of themselves:
      // there the text is pasted (lib/clipboard-picture). Screenshots and
      // copied files go in as files; Markdown turns into formatting.
      transformPastedHTML: dropLocalPictures,
      handlePaste: (view, event) => {
        const own = filesFromPaste(event.clipboardData);
        const picture = own.length ? null : pastedPicture(event.clipboardData);
        const list = picture ? [picture] : own;
        if (list.length && takenRef.current) {
          event.preventDefault();
          takenRef.current.add(list, view.state.selection.to);
          return true;
        }
        return !!self.current && pasteAsFormatting(self.current, event.clipboardData);
      },
      handleDrop: (view, event) => {
        // A block or picture dragged inside the text is moved, never uploaded again.
        if (view.dragging) {
          moving.current = true;
          setTimeout(() => (moving.current = false));
          return false;
        }
        if (!carriesFiles(event.dataTransfer)) return false;
        dropAt.current = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null;
        // Without a place for files the browser would open them instead of the page.
        event.preventDefault();
        return true;
      },
    },
    onUpdate: ({ editor }) => {
      shown.current = editor.storage.markdown.getMarkdown();
      onChange(shown.current);
    },
  });

  self.current = editor;

  // Files land in this editor while it is on screen, at the place they were
  // dropped: every waiting place moves along with what is typed.
  const takes = !!taken;
  useEffect(() => {
    const t = takenRef.current;
    if (!editor || !takes || !t) return;
    const target: TextTarget = { insert: (at, file, order) => placeFile(editor, at, file, order) };
    const follow = ({ transaction: tr }: { transaction: { docChanged: boolean; mapping: { map: (p: number, assoc?: number) => number }; getMeta: (k: string) => unknown } }) => {
      if (!tr.docChanged) return;
      const placed = tr.getMeta(FILE_PLACED) as number | undefined;
      // Several files at one place keep their order, whichever is up first.
      t.move(target, (at, order) => tr.mapping.map(at, placed !== undefined && order < placed ? -1 : 1));
    };
    const unbind = t.bind(target);
    editor.on("transaction", follow);
    return () => {
      editor.off("transaction", follow);
      unbind();
    };
  }, [editor, takes]);

  const intake = useFileIntake({
    onFiles: (list) => {
      const at = dropAt.current;
      dropAt.current = null;
      if (!moving.current) taken?.add(list, at);
    },
    onFolders: () => taken?.files.addFolders(),
    disabled: !taken,
  });

  // Reflect external changes to `value` (mode switch, AI proofread "Apply")
  // without clobbering the cursor while the user is typing here.
  useEffect(() => {
    // The text it was opened with is in it already, whatever its style: putting it in again would be a step to undo.
    if (!editor || value === shown.current) return;
    shown.current = value;
    const current = editor.storage.markdown.getMarkdown();
    if (value !== current) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor]);

  const items = useMemo(() => richInsertItems({ files: takes, newsletter: emailBlocks, tags: tagMenu }), [takes, emailBlocks, tagMenu]);
  const [videoOpen, setVideoOpen] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const insert = useCallback(
    (item: InsertItem) => {
      if (editor) item.run?.({ editor, openVideo: () => setVideoOpen(true), pickFiles: () => picker.current?.click() });
    },
    [editor]
  );

  const framed = (text: React.ReactNode) => (sheet ? sheet(<article className="doc-read">{text}</article>) : text);

  // The sheet stays the same one while the editor loads: its title may have the focus already.
  return (
    <div className="relative" {...(editor ? intake.zone : {})}>
      {editor && (
        <EditorToolbar
          editor={editor}
          items={items}
          onInsert={insert}
          onPickFiles={taken ? () => picker.current?.click() : undefined}
          slashHint
          className={sheet ? "mb-3 rounded-b-lg border border-t-0 border-slate-200" : "rounded-t-xl border-b border-slate-100"}
        />
      )}
      {editor && taken && (
        <>
          <input
            ref={picker}
            type="file"
            multiple
            accept={files ? undefined : "image/*"}
            className="hidden"
            onChange={(e) => {
              taken.add(Array.from(e.target.files ?? []), editor.state.selection.to);
              e.target.value = "";
            }}
          />
          <FileChips files={taken.files} label="Files going into the text" className={sheet ? "mb-3 rounded-lg border border-slate-200 bg-surface px-4 py-2" : "border-b border-slate-100 px-5 py-2"} />
        </>
      )}
      <DropVeil over={intake.over} label="Drop where it should go" outline />
      {framed(editor ? <EditorContent editor={editor} /> : <div className={`min-h-[22rem] text-sm text-slate-500 ${sheet ? "" : "px-5 py-4"}`}>Loading editor…</div>)}
      {editor && (
        <>
          <SlashMenu editor={editor} items={items} onPick={insert} />
          {docLinks && <DocLinkSuggest editor={editor} />}
          <VideoInsertDialog
            open={videoOpen}
            onClose={() => setVideoOpen(false)}
            onInsert={(attrs) => editor.chain().focus().insertContent({ type: "videoEmbed", attrs }).run()}
            onUploadVideo={onUploadVideo ?? onUploadImage}
          />
        </>
      )}
    </div>
  );
}
