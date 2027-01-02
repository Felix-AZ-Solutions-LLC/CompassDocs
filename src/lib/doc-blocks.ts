// Rich document blocks, authored as Markdown directives and fences.
//
// This module is pure (no fs/db) and is imported by both the server-rendered
// Markdown view and client block components.
//
// Directive syntax (remark-directive):
//   :::note … :::            (also tip / warning / danger / info)
//   :::note[Custom title]
//   > [!WARNING]                             → the same callouts, as GitHub writes them (calloutInQuote)
//   :::details[Section title] … :::          → accordion
//   ::::tabs  :::tab[Windows] … :::  ::::    → tab group
//   ::video[Caption]{src="https://youtu.be/…"}
//   ::embed{src="https://status.example.com" height="500"}
//   ::page-break   ::page-break[Section name]   → the sheet ends, a new one begins (lib/page-breaks)
//
// The plugin rewrites directives into plain <div className="md-…"> elements
// (with data-* attributes) that survive the sanitizer; MarkdownView maps those
// classes to interactive components.

import { visit } from "unist-util-visit";

const CALLOUTS = new Set(["note", "tip", "warning", "danger", "info"]);

/** GitHub's five alerts: our callout, and the word it has there where ours has another. */
const ALERTS: Record<string, { kind: string; title: string }> = {
  note: { kind: "note", title: "" },
  tip: { kind: "tip", title: "" },
  important: { kind: "info", title: "Important" },
  warning: { kind: "warning", title: "" },
  caution: { kind: "danger", title: "Caution" },
};

/** The callout a quote is when "[!WARNING]" is all of its first line, and the text after that line. The page and the editor (EditorBlocks) both ask here. */
export function calloutInQuote(text: string): { kind: string; title: string; rest: string } | null {
  const m = /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\r?\n|$)/i.exec(text);
  return m && { ...ALERTS[m[1].toLowerCase()], rest: text.slice(m[0].length) };
}

/** Text content of a directive's label (the `[…]` part), if present. */
function directiveLabel(node: any): string {
  const first = node.children?.[0];
  if (!first || !first.data?.directiveLabel) return "";
  return (first.children ?? [])
    .map((c: any) => c.value ?? "")
    .join("")
    .trim();
}

const PAGE_BREAK = "page-break";

/** All of a node's words, formatting aside. */
function wordsOf(node: any): string {
  return node.value ?? (node.children ?? []).map(wordsOf).join("");
}

/** A page break counts at the top of a document only: in a callout, a tab or a list it is nothing. */
function dropNestedBreaks(node: any, top = true): void {
  if (!Array.isArray(node.children)) return;
  if (!top) node.children = node.children.filter((c: any) => !(c.type === "leafDirective" && String(c.name).toLowerCase() === PAGE_BREAK));
  for (const c of node.children) dropNestedBreaks(c, false);
}

function dropLabel(node: any): void {
  if (node.children?.[0]?.data?.directiveLabel) node.children.shift();
}

function asDiv(node: any, className: string, data: Record<string, string> = {}): void {
  node.data = node.data ?? {};
  node.data.hName = "div";
  node.data.hProperties = {
    className: className.split(" "),
    ...Object.fromEntries(
      Object.entries(data)
        .filter(([, v]) => v)
        .map(([k, v]) => [`data-${k}`, v])
    ),
  };
}

/**
 * An inline or one-line directive nobody meant as one, back as the text the
 * author wrote. The parser takes any ":name" for one, digits included, so
 * "11:45", "server:8080", "key:value" and a line of "::1" all arrive here,
 * and a directive node without a renderer draws as nothing: until 1.28.0
 * those lost everything after the colon. A label keeps its formatting.
 */
function literalNodes(node: any, src: string): any[] {
  const from = node.position?.start?.offset;
  const to = node.position?.end?.offset;
  const kids: any[] = node.children ?? [];
  const colons = node.type === "leafDirective" ? "::" : ":";
  if (typeof from !== "number" || typeof to !== "number" || !src) return [{ type: "text", value: `${colons}${node.name ?? ""}` }, ...kids];
  const text = (a: number, b: number) => ({ type: "text", value: src.slice(a, b) });
  const first = kids[0]?.position?.start?.offset;
  const last = kids[kids.length - 1]?.position?.end?.offset;
  if (typeof first !== "number" || typeof last !== "number") return [text(from, to)];
  return [text(from, first), ...kids, text(last, to)];
}

/** Side-by-side text nodes joined, so "11" + ":45" is one word again. */
function joinText(nodes: any[]): any[] {
  const out: any[] = [];
  for (const n of nodes) {
    const prev = out[out.length - 1];
    if (n.type === "text" && prev?.type === "text") {
      out[out.length - 1] = {
        ...prev,
        value: prev.value + n.value,
        ...(prev.position && n.position ? { position: { start: prev.position.start, end: n.position.end } } : { position: undefined }),
      };
    } else out.push(n);
  }
  return out;
}

/** Whether an inline or one-line directive is one of ours; everything else is text. */
function isOurs(node: any): boolean {
  const name = String(node.name || "").toLowerCase();
  if (name === PAGE_BREAK) return node.type === "leafDirective";
  if (name !== "video" && name !== "embed") return false;
  // On its own line it is a block even without an address (it says so there); inside a sentence, "audio:video" is words.
  return node.type === "leafDirective" || !!node.attributes?.src;
}

function restoreText(parent: any, src: string): void {
  if (!Array.isArray(parent.children)) return;
  let changed = false;
  const next: any[] = [];
  for (const child of parent.children) {
    restoreText(child, src);
    if ((child.type === "textDirective" || child.type === "leafDirective") && !isOurs(child)) {
      changed = true;
      const literal = literalNodes(child, src);
      if (child.type === "leafDirective") next.push({ type: "paragraph", children: joinText(literal), position: child.position });
      else next.push(...literal);
    } else next.push(child);
  }
  if (changed) parent.children = joinText(next);
}

/** A quote that is one of GitHub's alerts, as our callout. */
function quoteAsCallout(quote: any): void {
  const line = quote.children?.[0];
  const first = line?.type === "paragraph" ? line.children[0] : undefined;
  const alert = first?.type === "text" ? calloutInQuote(first.value) : null;
  if (!alert) return;
  if (alert.rest) first.value = alert.rest;
  else {
    // "[!NOTE]**bold**" is no first line of its own.
    if (line.children.length > 1 && line.children[1].type !== "break" && !/\n$/.test(first.value)) return;
    line.children.splice(0, line.children[1]?.type === "break" ? 2 : 1);
    if (line.children.length === 0) quote.children.shift();
  }
  asDiv(quote, `md-callout md-callout-${alert.kind}`, { title: alert.title });
}

/** Remark plugin: turn supported directives into md-* divs. Any other inline
 * or one-line directive is its literal text ("11:45"); an unknown container
 * keeps its contents. */
export function remarkDocBlocks() {
  return (tree: any, file?: any) => {
    restoreText(tree, file ? String(file) : "");
    dropNestedBreaks(tree);
    visit(tree, (node: any) => {
      if (node.type === "blockquote") return quoteAsCallout(node);
      const isContainer = node.type === "containerDirective";
      const isLeaf = node.type === "leafDirective" || node.type === "textDirective";
      if (!isContainer && !isLeaf) return;
      const name = String(node.name || "").toLowerCase();
      const attrs = node.attributes ?? {};
      const label = directiveLabel(node);

      if (name === "compliance" && isContainer) {
        dropLabel(node);
        asDiv(node, "md-compliance", { title: label || attrs.title || "Compliance confirmation" });
      } else if (name === "quiz" && isContainer) {
        dropLabel(node);
        asDiv(node, "md-quiz", { title: label || attrs.title || "Quiz" });
      } else if (CALLOUTS.has(name) && isContainer) {
        dropLabel(node);
        asDiv(node, `md-callout md-callout-${name}`, { title: label || attrs.title || "" });
      } else if (name === "details" && isContainer) {
        dropLabel(node);
        asDiv(node, "md-details", { title: label || attrs.title || "Details" });
      } else if (name === "tabs" && isContainer) {
        dropLabel(node);
        asDiv(node, "md-tabs");
      } else if (name === "tab" && isContainer) {
        dropLabel(node);
        asDiv(node, "md-tab", { title: label || attrs.title || "Tab" });
      } else if (name === "video") {
        dropLabel(node);
        asDiv(node, "md-video", {
          src: attrs.src || "",
          title: label || attrs.title || "",
          poster: attrs.poster || "",
        });
      } else if (name === "embed") {
        dropLabel(node);
        asDiv(node, "md-embed", {
          src: attrs.src || "",
          height: attrs.height || "",
          title: label || attrs.title || "",
        });
      } else if (name === PAGE_BREAK && isLeaf) {
        const title = wordsOf(node).replace(/\s+/g, " ").trim();
        node.children = [];
        asDiv(node, "md-page-break", { title });
      }
    });
  };
}

// --- Video URL handling -------------------------------------------------------

/** Map a pasted video URL to an embeddable iframe URL, or a direct file URL.
 * Returns null for anything unsupported (rendered as a plain link instead). */
export function videoEmbedUrl(
  raw: string
): { kind: "iframe" | "file"; url: string } | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    // Uploaded attachments are app-relative (/api/attachments/…).
    if (raw.startsWith("/")) return { kind: "file", url: raw };
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "");
  if (host === "youtube.com" || host === "m.youtube.com") {
    const id = u.searchParams.get("v");
    if (id) return { kind: "iframe", url: `https://www.youtube-nocookie.com/embed/${id}` };
    const shorts = /^\/(shorts|embed)\/([\w-]+)/.exec(u.pathname);
    if (shorts) return { kind: "iframe", url: `https://www.youtube-nocookie.com/embed/${shorts[2]}` };
  }
  if (host === "youtu.be") {
    const id = u.pathname.slice(1).split("/")[0];
    if (id) return { kind: "iframe", url: `https://www.youtube-nocookie.com/embed/${id}` };
  }
  if (host === "vimeo.com") {
    const id = /^\/(\d+)/.exec(u.pathname)?.[1];
    if (id) return { kind: "iframe", url: `https://player.vimeo.com/video/${id}` };
  }
  if (host === "loom.com") {
    const id = /^\/share\/([\w]+)/.exec(u.pathname)?.[1];
    if (id) return { kind: "iframe", url: `https://www.loom.com/embed/${id}` };
  }
  // SharePoint / Microsoft Stream (on SharePoint): their /:v: share links and
  // stream.aspx pages both accept ?embed= players; simplest robust form is the
  // "embed.aspx" transform Microsoft documents for Stream-on-SharePoint.
  if (host.endsWith(".sharepoint.com") || host === "sharepoint.com") {
    if (u.pathname.includes("/stream.aspx") || u.pathname.includes("/:v:")) {
      const embedded = new URL(u.href);
      embedded.searchParams.set("embed", '{"af":true,"ust":true}');
      return { kind: "iframe", url: embedded.href };
    }
  }
  if (host === "web.microsoftstream.com") {
    const id = /^\/video\/([\w-]+)/.exec(u.pathname)?.[1];
    if (id) return { kind: "iframe", url: `https://web.microsoftstream.com/embed/video/${id}` };
  }
  if (host === "drive.google.com") {
    const id = /^\/file\/d\/([\w-]+)/.exec(u.pathname)?.[1];
    if (id) return { kind: "iframe", url: `https://drive.google.com/file/d/${id}/preview` };
  }
  if (host === "wistia.com" || host.endsWith(".wistia.com")) {
    const id = /\/medias\/([\w]+)/.exec(u.pathname)?.[1];
    if (id) return { kind: "iframe", url: `https://fast.wistia.net/embed/iframe/${id}` };
  }
  if (host === "dailymotion.com") {
    const id = /^\/video\/([\w]+)/.exec(u.pathname)?.[1];
    if (id) return { kind: "iframe", url: `https://www.dailymotion.com/embed/video/${id}` };
  }
  if (host === "dai.ly") {
    const id = u.pathname.slice(1).split("/")[0];
    if (id) return { kind: "iframe", url: `https://www.dailymotion.com/embed/video/${id}` };
  }
  if (/\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(u.pathname)) return { kind: "file", url: raw };
  // Uploaded video attachments are linked as /api/attachments/N with no
  // extension — recognize our own absolute URLs too.
  if (u.pathname.startsWith("/api/attachments/")) return { kind: "file", url: u.pathname };
  return null;
}

// --- Decision trees -----------------------------------------------------------
//
// ```decision
// start: Is the service responding?
// - Yes -> logs
// - No -> ping
// ping: Can you ping the host?
// - Yes -> Restart the web service, then re-check.
// - No -> Escalate to the network team.
// logs: Any errors in the application log?
// - Yes -> Follow the runbook for that error code.
// - No -> Capture a HAR file and open a ticket.
// ```
// A choice's target is another node id when one matches; otherwise the text
// after `->` is a terminal outcome.

export interface DecisionChoice {
  label: string;
  /** Node id to jump to, or null when `outcome` is terminal. */
  next: string | null;
  outcome: string | null;
}
export interface DecisionNode {
  id: string;
  question: string;
  choices: DecisionChoice[];
}
export interface DecisionTreeData {
  start: string;
  nodes: Record<string, DecisionNode>;
  error?: string;
}

export function parseDecisionTree(source: string): DecisionTreeData {
  const nodes: Record<string, DecisionNode> = {};
  let current: DecisionNode | null = null;
  let first = "";
  const pending: Array<{ node: string; idx: number; target: string }> = [];

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const choice = /^[-*]\s+(.+?)\s*->\s*(.+)$/.exec(line);
    if (choice && current) {
      current.choices.push({ label: choice[1].trim(), next: null, outcome: null });
      pending.push({ node: current.id, idx: current.choices.length - 1, target: choice[2].trim() });
      continue;
    }
    const q = /^([\w-]+)\s*:\s*(.+)$/.exec(line);
    if (q) {
      current = { id: q[1], question: q[2].trim(), choices: [] };
      nodes[current.id] = current;
      if (!first) first = current.id;
      continue;
    }
    // Continuation line: append to the current question.
    if (current && current.choices.length === 0) current.question += " " + line;
  }

  for (const p of pending) {
    const c = nodes[p.node].choices[p.idx];
    if (nodes[p.target]) c.next = p.target;
    else c.outcome = p.target;
  }

  if (!first) return { start: "", nodes: {}, error: "No questions found." };
  const bad = Object.values(nodes).find((n) => n.choices.length === 0);
  if (bad) {
    return { start: first, nodes, error: `"${bad.id}" has no choices — add "- Answer -> target" lines.` };
  }
  return { start: first, nodes };
}
