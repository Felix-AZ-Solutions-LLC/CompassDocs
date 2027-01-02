import ReactMarkdown from "react-markdown";
import Link from "next/link";
import remarkGfm from "remark-gfm";
import remarkDirective from "remark-directive";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import type { Components } from "react-markdown";
import { MD_SANITIZE_SCHEMA, rehypeFilterStyles } from "@/lib/md-html";
import { remarkDocBlocks } from "@/lib/doc-blocks";
import { remarkDropTitle } from "@/lib/drop-title";
import { rehypeChecklist } from "@/lib/checklist-steps";
import { rehypeReadingMarks } from "@/lib/md-marks";
import { rehypePages } from "@/lib/md-pages";
import { rehypeWordMarks, type WordMarks } from "@/lib/md-words";
import { rehypeCitations } from "@/lib/md-citations";
import { modelOutputUrl, rehypeRewriteUrls, type UrlRewrite } from "@/lib/md-url-rewrite";
import { CodeBlock } from "./CodeBlock";
import { EmailTemplate } from "./EmailTemplate";
import { DocImage } from "./DocImage";
import { externalHost } from "@/lib/external-host";
import { DocLink } from "./DocLink";
import {
  MermaidBlock,
  PlantUmlBlock,
  DocTabs,
  DecisionTreeBlock,
} from "./DocBlocks";
import { DocTh, FilterTable } from "./DocTable";
import { DocHeading, type HeadingTag } from "./DocHeading";
import { ReadingAnchors } from "./ReadingAnchors";
import { FoundWords } from "./FoundWords";
import { ChecklistBox, ChecklistProgress } from "./Checklist";
import { Callout, DocDetails, PageBreakMark, VideoBlock, SiteEmbed } from "./DocBlocksStatic";
import type { ReactNode } from "react";

/**
 * The inline-only schema (1.12.0): what a confirmation statement may carry.
 * One sentence with emphasis, code and a link, and nothing that embeds,
 * loads or asks: the md-* directive divs (an embed's iframe, a video) are
 * unwrapped to nothing, images and task-list inputs are dropped, and so
 * are headings, tables and inline styles. `a` keeps the default attributes,
 * so `href` stays under the default protocols (a javascript: link is
 * dropped here as it is in the document view).
 */
export const MD_INLINE_SANITIZE_SCHEMA: typeof defaultSchema = {
  ...defaultSchema,
  tagNames: ["p", "em", "strong", "a", "code", "br"],
  attributes: { a: defaultSchema.attributes?.a ?? [] },
};

/**
 * How a shifted heading keeps the look of the level it was written at: the
 * `.doc-prose h1/h2/h3` rules of globals.css, restated. Those rules are
 * unlayered, so a plain utility loses to them on the tag the heading lands
 * on (an authored h1 drawn by `.doc-prose h3`): the box and type are
 * !important; the ink is not, so the heading-highlight and panel rules
 * still win it.
 * Keep in step with globals.css.
 */
const SHIFTED_LOOK: Record<number, string> = {
  1: "mt-8! mb-4! first:mt-0! text-2xl! font-bold! text-slate-900",
  2: "mt-8! mb-3! border-b! border-slate-100! pb-1! text-xl! font-semibold! text-slate-900",
  3: "mt-6! mb-2! text-lg! font-semibold! text-slate-900",
  4: "mt-5! mb-1.5! text-base! font-bold! text-slate-900",
  5: "mt-4! mb-1! text-base! font-semibold! text-slate-800",
  6: "mt-4! mb-1! text-sm! font-semibold! text-slate-600",
};
/** A level-1 heading landing on h2, whose prose rule rules a line under it. */
const SHIFTED_FLAT = "border-b-0! pb-0!";
/** The heading-highlight rule (globals.css) covers h1-h3 only; past h3 it is restated. */
const SHIFTED_HIGHLIGHT =
  "[&[style*=background-color]]:rounded-lg [&[style*=background-color]]:px-[0.55em] [&[style*=background-color]]:py-[0.3em] [&[style*=background-color]]:text-[#0f172a]";

/**
 * Re-tags every heading `offset` levels down (h1 → h3 for 2), capped at h6,
 * records the level it was written at as data-md-level, and dresses it in
 * that level's look (SHIFTED_LOOK). Runs after the sanitizer, so the
 * attribute and the classes are ours, never the author's.
 */
function rehypeHeadingOffset(offset: number) {
  return (tree: any) => {
    const walk = (node: any) => {
      for (const child of node?.children ?? []) {
        if (child?.type !== "element") continue;
        const m = /^h([1-6])$/.exec(child.tagName);
        if (m) {
          const level = Number(m[1]);
          const tag = Math.min(6, level + offset);
          const look = [SHIFTED_LOOK[level] ?? "", tag === 2 ? SHIFTED_FLAT : "", tag > 3 ? SHIFTED_HIGHLIGHT : ""];
          const had = child.properties?.className;
          child.tagName = `h${tag}`;
          child.properties = {
            ...child.properties,
            dataMdLevel: level,
            className: [...(Array.isArray(had) ? had : had ? [String(had)] : []), ...look.join(" ").split(" ").filter(Boolean)],
          };
        }
        walk(child);
      }
    };
    walk(tree);
  };
}

/** Whether a heading cell holds a link: its words can't be a button then (DocTh). */
function holdsLink(node: any): boolean {
  return (node?.children ?? []).some((c: any) => c?.tagName === "a" || holdsLink(c));
}

/** Tab titles for a md-tabs group, read from the hast children. */
function tabTitles(node: any): string[] {
  const titles: string[] = [];
  for (const child of node?.children ?? []) {
    if (
      child?.type === "element" &&
      Array.isArray(child.properties?.className) &&
      child.properties.className.includes("md-tab")
    ) {
      titles.push(String(child.properties.dataTitle ?? "Tab"));
    }
  }
  return titles;
}

/** A short mark that changes with the text. */
function textKey(content: string): string {
  let h = 5381;
  for (let i = 0; i < content.length; i++) h = ((h * 33) ^ content.charCodeAt(i)) | 0;
  return `${content.length}.${h}`;
}

export function MarkdownView({
  content,
  docKey,
  slideBreaks,
  dropTitle,
  inline,
  headingOffset = 0,
  rewriteUrl,
  modelOutput,
  citations,
  checklistProgress = true,
  reading = false,
  wordMarks,
  pageBreaks = "line",
  sheet,
}: {
  content: string;
  docKey?: string;
  /**
   * Inline-only rendering (1.12.0): the confirmation statement on the
   * read confirmation card. The sanitizer keeps p, em, strong, a, code and
   * br and nothing else (MD_INLINE_SANITIZE_SCHEMA), and only the link
   * component is mapped, so a statement can carry emphasis and a link but
   * never a directive, an image, an embed or a task list.
   */
  inline?: boolean;
  /**
   * The document's title, when the surface already shows it as a masthead:
   * a leading `# Title` that repeats it is dropped from the body (1.9.2,
   * lib/drop-title). Only the three reading surfaces pass it.
   */
  dropTitle?: string;
  /**
   * Levels to shift the body's headings down by, for a host whose own title
   * already holds a place in the outline (STYLEGUIDE §Reading measure,
   * "Heading offset"): the handbook reader and print pass 2 under a policy's
   * h2, so the body's h1 is an h3 and the page keeps one h1. The look stays
   * the level the author wrote; only the tag moves. Default 0.
   */
  headingOffset?: number;
  /**
   * How `---` thematic breaks render. Training decks split slides on them, so
   * the editor preview shows a labeled indicator ("indicator") while the
   * published document hides them entirely ("hidden"). Default: a normal rule.
   */
  slideBreaks?: "indicator" | "hidden";
  /**
   * Every address in the rendered body passes through this, after the
   * sanitiser (lib/md-url-rewrite): null drops it. The customer portal's
   * help centre (1.19.4) uses it so no link or file points into the app.
   */
  rewriteUrl?: UrlRewrite;
  /**
   * The body was written by a model (an Ask answer, Claude in the desk),
   * so nothing in it may load from another site by itself (security review,
   * input F4; a prompt-injected answer could send what the model read out
   * in an address):
   *   - images, videos and embeds are kept only from this workspace's own
   *     origin (lib/md-url-rewrite modelOutputUrl, unless `rewriteUrl` is
   *     given);
   *   - a link to another site is a plain link, without the site-icon chip
   *     (the chip asks /api/favicon to fetch that site on first sight);
   *   - ```mermaid and ```plantuml fences show as code: Mermaid loads an
   *     image shape's address in the browser, and PlantUML text is sent to
   *     the diagram server.
   * Links stay links: a person decides to follow them.
   */
  modelOutput?: boolean;
  /** The documents an answer's [Doc 1], [Doc 2] stand for, in that order: each becomes a small number that leads there (lib/md-citations). */
  citations?: { href: string; title: string }[];
  /**
   * "3 of 8 done" above the first checklist (1.29.3), where `docKey` makes
   * its boxes tickable. Off where a list is shown in pieces or on a slide: a
   * comparison, a training deck, a printed handbook.
   */
  checklistProgress?: boolean;
  /**
   * This is the text the page is for, in its `article` (1.36.0): each heading
   * has a link to copy, a #heading in the address is gone to also where it is
   * in a hidden tab or a closed accordion, and a search result opens at its
   * words (components/FoundWords). Off everywhere a text is only shown: a
   * preview, a comparison, an answer, a printed page. The address of its own
   * page instead of `true`: a text read beside the page's (components/doc/
   * OpenBeside). Its headings copy that address, and the page's #part and its
   * found words stay the page's.
   */
  reading?: boolean | string;
  /** In a comparison: which words of this text are not in the other one (lib/md-words). */
  wordMarks?: WordMarks;
  /**
   * How a page break shows where the text is one piece (1.38.0): "line", a
   * line with the new section's name under it and a new page on paper, or
   * "mark", a labelled line, where somebody has to see the break itself (a
   * comparison).
   */
  pageBreaks?: "line" | "mark";
  /**
   * Draws each part of the text on a sheet of its own (1.38.0): called for
   * every part, in order, and what it answers stands where the part was. One
   * part when there is no break. The text is still one text: its headings,
   * checklists, footnotes and search marks run on from sheet to sheet.
   */
  sheet?: (part: { index: number; last: boolean; text: ReactNode }) => ReactNode;
}) {
  // External links become favicon chips; internal links stay plain. Email
  // CTA buttons keep their own styling. The one component inline mode maps.
  const a: Components["a"] = ({ href, children, className, node }) => {
    const cited = citations?.[Number(node?.properties?.dataCite) - 1];
    if (cited) {
      return (
        <Link href={cited.href} data-tt={cited.title} className="mx-px rounded-sm bg-compass-50 px-1 font-semibold text-compass-ink-strong! no-underline! hover:underline!">
          <span aria-hidden>{children}</span>
          <span className="sr-only">
            Source {children}: {cited.title}
          </span>
        </Link>
      );
    }
    if (className?.includes("email-btn")) {
      // 1.20.18 (security review): a button to another site opens in a new tab with no way back to this page
      // (rel="noopener noreferrer"), as every other outside link here does.
      const outside = !!externalHost(href);
      return (
        <a href={href} className={className} {...(outside ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          {children}
        </a>
      );
    }
    if (modelOutput && externalHost(href)) {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      );
    }
    return <DocLink href={href}>{children}</DocLink>;
  };
  const urlRule = rewriteUrl ?? (modelOutput ? modelOutputUrl : undefined);

  if (inline) {
    // The same parse (so a directive is recognised and then dropped, not
    // shown as its literal text), a narrower allowlist, no block components.
    return (
      <div className="doc-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkDirective, remarkDocBlocks]}
        rehypePlugins={[rehypeRaw, [rehypeSanitize, MD_INLINE_SANITIZE_SCHEMA]]}
        components={{ a }}
      >
        {content}
      </ReactMarkdown>
      </div>
    );
  }

  // A heading with the link to it, in the page being read.
  const beside = typeof reading === "string" ? { address: reading, offset: headingOffset } : undefined;
  const heading = (as: HeadingTag) =>
    reading
      ? { [as]: ({ node: _, ...props }: any) => <DocHeading as={as} beside={beside} {...props} /> }
      : {};

  const text = (
      <ReactMarkdown
        remarkPlugins={[
          remarkGfm,
          remarkDirective,
          remarkDocBlocks,
          ...(dropTitle ? [remarkDropTitle(dropTitle)] : []),
        ]}
        // The rich editor stores a little inline HTML (underline, alignment,
        // indent, buttons, spacers). Raw HTML is reified, sanitized against an
        // allowlist schema, and inline styles filtered to safe properties.
        rehypePlugins={[
          rehypeRaw,
          [rehypeSanitize, MD_SANITIZE_SCHEMA],
          rehypeFilterStyles,
          ...(urlRule ? [[rehypeRewriteUrls, urlRule] as [typeof rehypeRewriteUrls, UrlRewrite]] : []),
          ...(sheet || pageBreaks === "line" ? [[rehypePages, sheet ? "sheets" : "line", slideBreaks === "hidden"] as [typeof rehypePages, "sheets" | "line", boolean]] : []),
          ...(citations?.length ? [[rehypeCitations, citations.length] as [typeof rehypeCitations, number]] : []),
          rehypeReadingMarks,
          ...(wordMarks ? [[rehypeWordMarks, wordMarks] as [typeof rehypeWordMarks, WordMarks]] : []),
          // Last: nothing the author wrote can pass for the step marks it adds.
          ...(docKey ? [rehypeChecklist] : []),
          ...(headingOffset > 0 ? [[rehypeHeadingOffset, headingOffset] as [typeof rehypeHeadingOffset, number]] : []),
        ]}
        components={{
          // Slide breaks (training decks): indicator in the editor preview,
          // invisible on the published page, a plain rule everywhere else.
          hr() {
            if (slideBreaks === "hidden") return null;
            if (slideBreaks === "indicator") {
              return (
                <div
                  aria-hidden
                  className="my-5 flex select-none items-center gap-3 text-2xs font-semibold uppercase tracking-widest text-compass-600"
                >
                  <span className="h-0 flex-1 border-t-2 border-dashed border-compass-300" />
                  Slide break
                  <span className="h-0 flex-1 border-t-2 border-dashed border-compass-300" />
                </div>
              );
            }
            return <hr />;
          },
          // Images open in the viewer and honor the "w=NN%" title width token.
          img({ node, src, alt, title }) {
            return <DocImage src={String(src ?? "")} alt={alt} title={title ?? undefined} linked={Boolean(node?.properties?.dataLinked)} />;
          },
          a,
          ...heading("h1"),
          ...heading("h2"),
          ...heading("h3"),
          ...heading("h4"),
          ...heading("h5"),
          ...heading("h6"),
          // Rich document blocks arrive as md-* divs from the directive plugin.
          div(props: any) {
            const { node, className, children } = props;
            const cls: string = className || "";
            if (docKey && typeof props["data-steps"] === "string") {
              return <ChecklistProgress doc={docKey} steps={props["data-steps"]} quiet={!checklistProgress} />;
            }
            if (cls.includes("md-callout")) {
              const kind = /md-callout-(\w+)/.exec(cls)?.[1] || "note";
              return (
                <Callout kind={kind} title={props["data-title"]}>
                  {children}
                </Callout>
              );
            }
            if (cls.includes("md-compliance")) {
              return (
                <Callout kind="info" title={props["data-title"] || "Compliance confirmation"}>
                  {children}
                </Callout>
              );
            }
            if (cls.includes("md-quiz")) {
              // Training scaffolding: invisible on published deck pages; a
              // labeled callout in the editor preview and everywhere else so
              // authors can see (and proofread) the questions.
              if (slideBreaks === "hidden") return null;
              return (
                <Callout
                  kind="note"
                  title={`${props["data-title"] || "Quiz"} — graded in the training player`}
                >
                  {children}
                </Callout>
              );
            }
            if (cls.includes("md-details")) {
              return <DocDetails title={props["data-title"] || "Details"}>{children}</DocDetails>;
            }
            if (cls.includes("md-tabs")) {
              return <DocTabs titles={tabTitles(node)}>{children}</DocTabs>;
            }
            if (cls.includes("md-tab")) {
              // The name is for paper, where the panels stand one under the other.
              return (
                <div className="md-tab" data-title={props["data-title"] || "Tab"}>
                  {children}
                </div>
              );
            }
            if (cls.includes("md-video")) {
              return (
                <VideoBlock
                  src={props["data-src"] || ""}
                  title={props["data-title"]}
                  poster={props["data-poster"]}
                />
              );
            }
            if (cls.includes("md-embed")) {
              return (
                <SiteEmbed
                  src={props["data-src"] || ""}
                  height={props["data-height"]}
                  title={props["data-title"]}
                />
              );
            }
            if (cls.includes("md-page-break")) {
              // Any other one is raw HTML somebody wrote: a break is made by its own line of text.
              if (pageBreaks === "mark") return <PageBreakMark name={props["data-title"]} />;
              return props["data-part"] ? <div className="md-page-break" /> : null;
            }
            // A color panel's colors and a spacer's height are in its style (rehypeFilterStyles kept only the safe ones).
            return (
              <div className={className} style={props.style}>
                {children}
              </div>
            );
          },
          section({ node, children, ...rest }: any) {
            const at = node?.properties?.dataPart;
            if (at === undefined || !sheet) return <section {...rest}>{children}</section>;
            return sheet({
              index: Number(at),
              last: Number(at) === Number(node.properties.dataParts) - 1,
              text: <div className="doc-prose">{children}</div>,
            });
          },
          // GFM task-list checkboxes become interactive when we know which
          // document we're rendering (progress saved per device, per doc).
          input(props: any) {
            if (props.type === "checkbox" && docKey && props["data-step"]) {
              return <ChecklistBox doc={docKey} step={props["data-step"]} name={props["data-step-name"] ?? ""} />;
            }
            return <input type={props.type} disabled={props.disabled} defaultChecked={props.checked} />;
          },
          // Tables can be sorted, and filtered from ten rows; a borderless one is a layout, not a list.
          table({ node, children }) {
            const rows = node?.properties?.dataRows;
            if (rows === undefined) return <table className="nl-borderless doc-wide">{children}</table>;
            return <FilterTable rows={Number(rows)}>{children}</FilterTable>;
          },
          th({ node, ...props }) {
            const col = node?.properties?.dataCol;
            return <DocTh {...props} col={col === undefined ? undefined : Number(col)} linked={holdsLink(node)} />;
          },
          // Fenced blocks (```lang) route through CodeBlock for the header bar,
          // Copy button, and run-block styling; diagram and decision fences get
          // their own renderers; inline code stays as-is.
          pre({ children }) {
            const child: any = Array.isArray(children) ? children[0] : children;
            if (child?.type === "code" || child?.props?.node?.tagName === "code") {
              const cls: string = child.props?.className || "";
              const lang = /language-([\w-]+)/.exec(cls)?.[1] || "";
              const code = String(child.props?.children ?? "");
              // ```email blocks get the letter-style template card instead.
              if (lang === "email") return <EmailTemplate raw={code} />;
              if (lang === "mermaid" && !modelOutput) return <MermaidBlock code={code} />;
              if ((lang === "plantuml" || lang === "puml") && !modelOutput) return <PlantUmlBlock code={code} />;
              if (lang === "decision") return <DecisionTreeBlock code={code} />;
              return <CodeBlock language={lang} code={code} />;
            }
            return <pre>{children}</pre>;
          },
        }}
      >
        {content}
      </ReactMarkdown>
  );
  const body = sheet ? text : <div className="doc-prose">{text}</div>;
  if (!reading || beside) return body;
  return (
    <>
      {/* Which text it is, never the text itself: what the browser gets has nothing the page doesn't show (an author's
          comments, the address of a page this reader can't open). */}
      <ReadingAnchors text={textKey(content)} />
      <FoundWords text={textKey(content)} />
      {body}
    </>
  );
}
