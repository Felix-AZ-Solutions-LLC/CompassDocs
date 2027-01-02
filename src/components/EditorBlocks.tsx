"use client";

// Rich-block support for the WYSIWYG editor: callouts, accordions, and tabs
// become editable containers; video/website embeds become preview cards; and
// mermaid/plantuml/decision code fences get a live preview while typing.
// Everything round-trips through the same Markdown directives that
// MarkdownView renders (see src/lib/doc-blocks.ts) — the stored format never
// changes.

import { useEffect, useState } from "react";
import { Node, Extension, nodePasteRule } from "@tiptap/core";
import CodeBlock from "@tiptap/extension-code-block";
import {
  NodeViewWrapper,
  NodeViewContent,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import mdContainer from "markdown-it-container";
import { Pencil, Trash2 } from "lucide-react";
import { MermaidBlock, PlantUmlBlock, DecisionTreeBlock } from "./DocBlocks";
import { VideoBlock, SiteEmbed, CALLOUT_STYLE } from "./DocBlocksStatic";
import { promptDialog, formDialog } from "@/components/Dialog";
import { PageBreakNode, TrainingBlockNode, pageBlockRules, trainingColons } from "./editor/page-blocks";
import { calloutInQuote, videoEmbedUrl } from "@/lib/doc-blocks";

const CALLOUT_KINDS = ["note", "info", "tip", "warning", "danger"] as const;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** `[Title]` from a container info string like `tip[Title]`. */
function infoTitle(info: string): string {
  return /\[(.*)\]\s*$/.exec(info.trim())?.[1] ?? "";
}

/** key="value" pairs from a directive attribute list. */
function parseDirectiveAttrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of raw.matchAll(/([\w-]+)="([^"]*)"/g)) out[m[1]] = m[2];
  return out;
}

// --- Markdown parsing (markdown-it) -------------------------------------------
// tiptap-markdown renders Markdown to HTML via markdown-it, then ProseMirror
// parses that HTML. These rules emit the same md-* divs the doc view uses, so
// the nodes' parseHTML rules below pick them up.

function registerContainer(md: any, name: string, open: (title: string) => string) {
  md.use(mdContainer, name, {
    validate: (params: string) => new RegExp(`^${name}(\\[.*\\])?\\s*$`).test(params.trim()),
    render: (tokens: any[], idx: number) =>
      tokens[idx].nesting === 1 ? open(infoTitle(tokens[idx].info)) : "</div>\n",
  });
}

function markdownItSetup(md: any) {
  for (const kind of CALLOUT_KINDS) {
    registerContainer(
      md,
      kind,
      (title) => `<div class="md-callout md-callout-${kind}" data-title="${esc(title)}">\n`
    );
  }
  registerContainer(md, "details", (title) => `<div class="md-details" data-title="${esc(title)}">\n`);
  registerContainer(md, "tabs", () => `<div class="md-tabs">\n`);
  registerContainer(md, "tab", (title) => `<div class="md-tab" data-title="${esc(title)}">\n`);

  pageBlockRules(md);

  // GitHub's "> [!WARNING]": the callout it is on the page, and saved as one (lib/doc-blocks).
  md.core.ruler.after("block", "cd_alerts", (state: any) => {
    const tokens: any[] = state.tokens;
    for (let i = 0; i + 2 < tokens.length; i++) {
      const alert = tokens[i].type === "blockquote_open" && tokens[i + 2].type === "inline" ? calloutInQuote(tokens[i + 2].content) : null;
      if (!alert) continue;
      const end = tokens.findIndex((t, k) => k > i && t.type === "blockquote_close" && t.level === tokens[i].level);
      const html = (at: number, content: string) => Object.assign(tokens[at], { type: "html_block", tag: "", nesting: 0, content });
      html(i, `<div class="md-callout md-callout-${alert.kind}" data-title="${esc(alert.title)}">\n`);
      html(end, "</div>\n");
      if (alert.rest) tokens[i + 2].content = alert.rest;
      else tokens.splice(i + 1, 3);
    }
  });

  // Leaf directives: ::video{...} / ::embed{...} on their own line.
  md.block.ruler.before(
    "paragraph",
    "cd_leaf_directive",
    (state: any, startLine: number, _endLine: number, silent: boolean) => {
      const pos = state.bMarks[startLine] + state.tShift[startLine];
      const line = state.src.slice(pos, state.eMarks[startLine]);
      const m = /^::(video|embed)(?:\[(.*?)\])?\{(.*)\}\s*$/.exec(line);
      if (!m) return false;
      if (silent) return true;
      const attrs = parseDirectiveAttrs(m[3]);
      const token = state.push("html_block", "", 0);
      token.content =
        `<div class="md-${m[1]}" data-src="${esc(attrs.src ?? "")}"` +
        ` data-title="${esc(m[2] ?? attrs.title ?? "")}"` +
        (m[1] === "embed" ? ` data-height="${esc(attrs.height ?? "")}"` : ` data-poster="${esc(attrs.poster ?? "")}"`) +
        `></div>\n`;
      token.map = [startLine, startLine + 1];
      state.line = startLine + 1;
      return true;
    }
  );
}

/** Carrier for the markdown-it rules (registered once, not per node). */
export const RichBlocksMarkdown = Extension.create({
  name: "richBlocksMarkdown",
  addStorage() {
    return {
      markdown: {
        parse: {
          setup(md: any) {
            markdownItSetup(md);
          },
        },
      },
    };
  },
});

// --- Serialization helpers ----------------------------------------------------

const CONTAINERS = new Set(["calloutBlock", "detailsBlock", "tabPanel", "tabsBlock"]);

/** How many ::: blocks stand inside each other in a node, itself not counted. */
function nestedContainers(node: any): number {
  let deepest = 0;
  node.forEach((child: any) => {
    const own = CONTAINERS.has(child.type.name) ? 1 : child.type.name === "trainingBlock" ? trainingColons(String(child.attrs.source ?? "")) - 2 : 0;
    deepest = Math.max(deepest, nestedContainers(child) + own);
  });
  return deepest;
}

/**
 * A ::: block, its name and title after the colons. The first line of as many
 * colons ends a block, so one that holds others is written with more of them
 * than the one inside (1.35.1): with three for both, a callout's end closed
 * the accordion around it, and every save left one more ":::" on the page.
 */
function serializeContainer(state: any, node: any, name: string) {
  const colons = ":".repeat(3 + nestedContainers(node));
  state.write(colons + name);
  state.ensureNewLine();
  state.renderContent(node);
  state.ensureNewLine();
  state.write(colons);
  state.closeBlock(node);
}

// --- Callouts -----------------------------------------------------------------

function CalloutNodeView({ node, updateAttributes }: NodeViewProps) {
  const kind = String(node.attrs.kind);
  const v = CALLOUT_STYLE[kind] ?? CALLOUT_STYLE.note;
  return (
    <NodeViewWrapper className={`my-4 rounded-lg border border-l-4 px-4 py-3 ${v.box}`}>
      <div contentEditable={false} className="mb-1 flex items-center gap-1.5 text-sm">
        <v.Icon className={`h-4 w-4 shrink-0 ${v.title}`} aria-hidden />
        <label>
          <span className="sr-only">Kind of callout</span>
          <select
            value={kind}
            onChange={(e) => updateAttributes({ kind: e.target.value })}
            className="rounded-sm border border-transparent bg-transparent text-xs font-semibold text-slate-600 hover:border-slate-300"
          >
            {CALLOUT_KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <input
          value={String(node.attrs.title ?? "")}
          onChange={(e) => updateAttributes({ title: e.target.value })}
          placeholder="Title (optional)"
          className="min-w-0 flex-1 rounded-sm border border-transparent bg-transparent text-sm font-semibold outline-hidden placeholder:font-normal placeholder:text-slate-400 hover:border-slate-300 focus:border-slate-300"
        />
      </div>
      <NodeViewContent className="text-[0.95em] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0" />
    </NodeViewWrapper>
  );
}

export const CalloutBlock = Node.create({
  name: "calloutBlock",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return { kind: { default: "note" }, title: { default: "" } };
  },
  parseHTML() {
    return [
      {
        tag: "div.md-callout",
        getAttrs: (el) => ({
          kind: /md-callout-(\w+)/.exec((el as HTMLElement).className)?.[1] ?? "note",
          title: (el as HTMLElement).getAttribute("data-title") ?? "",
        }),
      },
    ];
  },
  renderHTML({ node }) {
    return [
      "div",
      { class: `md-callout md-callout-${node.attrs.kind}`, "data-title": node.attrs.title },
      0,
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView);
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const title = String(node.attrs.title ?? "").trim();
          serializeContainer(
            state,
            node,
            `${node.attrs.kind}${title ? `[${title}]` : ""}`
          );
        },
        parse: {},
      },
    };
  },
});

// --- Accordion ----------------------------------------------------------------

function DetailsNodeView({ node, updateAttributes }: NodeViewProps) {
  return (
    <NodeViewWrapper className="my-3 rounded-lg border border-slate-200">
      <div
        contentEditable={false}
        className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50 px-3 py-1.5"
      >
        <span className="text-xs text-slate-500">▸ accordion</span>
        <input
          value={String(node.attrs.title ?? "")}
          onChange={(e) => updateAttributes({ title: e.target.value })}
          placeholder="Section title"
          className="min-w-0 flex-1 rounded-sm border border-transparent bg-transparent text-sm font-semibold outline-hidden placeholder:font-normal placeholder:text-slate-400 hover:border-slate-300 focus:border-slate-300"
        />
      </div>
      <NodeViewContent className="px-3 py-1 [&>*:first-child]:mt-2 [&>*:last-child]:mb-2" />
    </NodeViewWrapper>
  );
}

export const DetailsBlock = Node.create({
  name: "detailsBlock",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return { title: { default: "Details" } };
  },
  parseHTML() {
    return [
      {
        tag: "div.md-details",
        getAttrs: (el) => ({ title: (el as HTMLElement).getAttribute("data-title") || "Details" }),
      },
    ];
  },
  renderHTML({ node }) {
    return ["div", { class: "md-details", "data-title": node.attrs.title }, 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(DetailsNodeView);
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const title = String(node.attrs.title ?? "").trim() || "Details";
          serializeContainer(state, node, `details[${title}]`);
        },
        parse: {},
      },
    };
  },
});

// --- Tabs ---------------------------------------------------------------------
// Edited as stacked, titled panels (each panel fully editable); the reader's
// view renders them as real tabs.

function TabsNodeView(_props: NodeViewProps) {
  return (
    <NodeViewWrapper className="my-4 rounded-lg border border-compass-200 dark:border-compass-800">
      <div
        contentEditable={false}
        className="rounded-t-lg border-b border-compass-100 bg-compass-50 px-3 py-1 text-xs font-semibold text-compass-600"
      >
        Tab group — each panel below becomes a tab
      </div>
      <NodeViewContent className="p-2" />
    </NodeViewWrapper>
  );
}

function TabPanelNodeView({ node, updateAttributes }: NodeViewProps) {
  return (
    <NodeViewWrapper className="mb-2 rounded-md border border-slate-200 last:mb-0">
      <div
        contentEditable={false}
        className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50 px-2.5 py-1"
      >
        <span className="text-2xs font-semibold uppercase tracking-wider text-slate-500">tab</span>
        <input
          value={String(node.attrs.title ?? "")}
          onChange={(e) => updateAttributes({ title: e.target.value })}
          placeholder="Tab title"
          className="min-w-0 flex-1 rounded-sm border border-transparent bg-transparent text-sm font-medium outline-hidden placeholder:text-slate-400 hover:border-slate-300 focus:border-slate-300"
        />
      </div>
      <NodeViewContent className="px-2.5 py-1 [&>*:first-child]:mt-1.5 [&>*:last-child]:mb-1.5" />
    </NodeViewWrapper>
  );
}

export const TabPanel = Node.create({
  name: "tabPanel",
  content: "block+",
  defining: true,
  addAttributes() {
    return { title: { default: "Tab" } };
  },
  parseHTML() {
    return [
      {
        tag: "div.md-tab",
        getAttrs: (el) => ({ title: (el as HTMLElement).getAttribute("data-title") || "Tab" }),
      },
    ];
  },
  renderHTML({ node }) {
    return ["div", { class: "md-tab", "data-title": node.attrs.title }, 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(TabPanelNodeView);
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const title = String(node.attrs.title ?? "").trim() || "Tab";
          serializeContainer(state, node, `tab[${title}]`);
        },
        parse: {},
      },
    };
  },
});

export const TabsBlock = Node.create({
  name: "tabsBlock",
  group: "block",
  content: "tabPanel+",
  defining: true,
  isolating: true,
  parseHTML() {
    return [{ tag: "div.md-tabs" }];
  },
  renderHTML() {
    return ["div", { class: "md-tabs" }, 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(TabsNodeView);
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          serializeContainer(state, node, "tabs");
        },
        parse: {},
      },
    };
  },
});

// --- Video / website embed cards ---------------------------------------------

function EmbedCardControls({
  label,
  onEdit,
  onDelete,
}: {
  label: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="mb-1 flex items-center justify-between">
      <span className="text-2xs font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      <span className="flex gap-1">
        <button
          type="button"
          onClick={onEdit}
          data-tt="Change URL" aria-label="Change URL"
          className="rounded-sm border border-slate-200 p-1 text-slate-400 hover:text-slate-600"
        >
          <Pencil className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          data-tt="Remove" aria-label="Remove"
          className="rounded-sm border border-slate-200 p-1 text-slate-400 hover:text-red-500"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </span>
    </div>
  );
}

function VideoNodeView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  return (
    <NodeViewWrapper
      contentEditable={false}
      className="my-3 rounded-lg border border-slate-200 p-2 [&_figure]:my-0"
    >
      <EmbedCardControls
        label="video"
        onEdit={async () => {
          const src = await promptDialog({
            title: "Edit video",
            label: "Video URL",
            type: "url",
            initial: String(node.attrs.src ?? ""),
            confirmLabel: "Save",
            validate: (v) =>
              videoEmbedUrl(v.trim())
                ? undefined
                : "Unsupported URL. Use YouTube, Vimeo, Loom, SharePoint/Stream, Google Drive, Wistia, Dailymotion, or a direct video file.",
          });
          if (src !== null) updateAttributes({ src: src.trim() });
        }}
        onDelete={deleteNode}
      />
      <VideoBlock
        src={String(node.attrs.src ?? "")}
        title={String(node.attrs.title ?? "") || undefined}
        poster={String(node.attrs.poster ?? "") || undefined}
      />
    </NodeViewWrapper>
  );
}

// Lone provider links pasted on their own line auto-convert to a video block.
const VIDEO_PASTE_RE =
  /^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?[^\s]*v=[\w-]+|youtu\.be\/[\w-]+|vimeo\.com\/\d+|(?:www\.)?loom\.com\/share\/\w+|[\w-]+\.wistia\.com\/medias\/\w+|dailymotion\.com\/video\/\w+|dai\.ly\/\w+|web\.microsoftstream\.com\/video\/[\w-]+)[^\s]*$/g;

export const VideoEmbedNode = Node.create({
  name: "videoEmbed",
  group: "block",
  atom: true,
  addAttributes() {
    return { src: { default: "" }, title: { default: "" }, poster: { default: "" } };
  },
  addPasteRules() {
    return [
      nodePasteRule({
        find: VIDEO_PASTE_RE,
        type: this.type,
        getAttributes: (match) => ({ src: match[0] }),
      }),
    ];
  },
  parseHTML() {
    return [
      {
        tag: "div.md-video",
        getAttrs: (el) => ({
          src: (el as HTMLElement).getAttribute("data-src") ?? "",
          title: (el as HTMLElement).getAttribute("data-title") ?? "",
          poster: (el as HTMLElement).getAttribute("data-poster") ?? "",
        }),
      },
    ];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        class: "md-video",
        "data-src": node.attrs.src,
        "data-title": node.attrs.title,
        "data-poster": node.attrs.poster,
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(VideoNodeView);
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const title = String(node.attrs.title ?? "").trim();
          const poster = String(node.attrs.poster ?? "").trim();
          state.write(
            `::video${title ? `[${title}]` : ""}{src="${node.attrs.src}"${poster ? ` poster="${poster}"` : ""}}`
          );
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});

function EmbedNodeView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  return (
    <NodeViewWrapper
      contentEditable={false}
      className="my-3 rounded-lg border border-slate-200 p-2 [&_figure]:my-0 [&_iframe]:pointer-events-none"
    >
      <EmbedCardControls
        label="website embed"
        onEdit={async () => {
          const r = await formDialog({
            title: "Edit embed",
            fields: [
              { key: "src", label: "Page URL", type: "url", initial: String(node.attrs.src ?? "") },
              {
                key: "height",
                label: "Height in pixels",
                type: "number",
                initial: String(node.attrs.height || "420"),
                min: 100,
                max: 2000,
                required: false,
              },
            ],
            confirmLabel: "Save",
          });
          if (r === null) return;
          updateAttributes({ src: r.src.trim(), height: r.height.trim() });
        }}
        onDelete={deleteNode}
      />
      <SiteEmbed
        src={String(node.attrs.src ?? "")}
        height={String(node.attrs.height ?? "")}
        title={String(node.attrs.title ?? "") || undefined}
      />
    </NodeViewWrapper>
  );
}

export const SiteEmbedNode = Node.create({
  name: "siteEmbed",
  group: "block",
  atom: true,
  addAttributes() {
    return { src: { default: "" }, height: { default: "" }, title: { default: "" } };
  },
  parseHTML() {
    return [
      {
        tag: "div.md-embed",
        getAttrs: (el) => ({
          src: (el as HTMLElement).getAttribute("data-src") ?? "",
          height: (el as HTMLElement).getAttribute("data-height") ?? "",
          title: (el as HTMLElement).getAttribute("data-title") ?? "",
        }),
      },
    ];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        class: "md-embed",
        "data-src": node.attrs.src,
        "data-height": node.attrs.height,
        "data-title": node.attrs.title,
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(EmbedNodeView);
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const parts = [`src="${node.attrs.src}"`];
          if (node.attrs.height) parts.push(`height="${node.attrs.height}"`);
          state.write(`::embed{${parts.join(" ")}}`);
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});

// --- Code blocks with live diagram preview ------------------------------------

const PREVIEW_LANGS = new Set(["mermaid", "plantuml", "puml", "decision"]);

function CodeBlockView({ node }: NodeViewProps) {
  const lang = String(node.attrs.language ?? "");
  const code = node.textContent;
  // Debounce so diagrams re-render calmly while typing.
  const [preview, setPreview] = useState(code);
  useEffect(() => {
    const t = setTimeout(() => setPreview(code), 600);
    return () => clearTimeout(t);
  }, [code]);

  return (
    <NodeViewWrapper className="my-3">
      <pre className={lang ? `language-${lang}` : undefined}>
        <NodeViewContent as={"code" as any} className={lang ? `language-${lang}` : undefined} />
      </pre>
      {PREVIEW_LANGS.has(lang) && preview.trim() && (
        <div contentEditable={false} className="-mt-2 rounded-b-lg border border-t-0 border-slate-200 px-2 pb-1 [&>div]:my-2">
          <div className="pt-1 text-3xs font-semibold uppercase tracking-wider text-slate-500">
            Live preview
          </div>
          {lang === "decision" ? (
            <DecisionTreeBlock code={preview} />
          ) : lang === "mermaid" ? (
            <MermaidBlock code={preview} />
          ) : (
            <PlantUmlBlock code={preview} />
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const PreviewCodeBlock = CodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },
});

export const EDITOR_BLOCK_EXTENSIONS = [
  RichBlocksMarkdown,
  CalloutBlock,
  DetailsBlock,
  TabsBlock,
  TabPanel,
  VideoEmbedNode,
  SiteEmbedNode,
  PageBreakNode,
  TrainingBlockNode,
];
