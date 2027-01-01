// Presentation-only rich-document blocks (no client interactivity needed):
// callouts, accordions, video embeds, and website embeds. Kept separate from
// DocBlocks.tsx so these stay server-rendered — including on the public site.

import {
  StickyNote,
  Info,
  Lightbulb,
  TriangleAlert,
  OctagonAlert,
  Film,
  SquareSplitVertical,
} from "lucide-react";
import { videoEmbedUrl } from "@/lib/doc-blocks";
import { VideoPlayer } from "./VideoPlayer";
import { OpenOnPaper } from "./OpenOnPaper";

// --- Callouts -----------------------------------------------------------------

export const CALLOUT_STYLE: Record<
  string,
  {
    Icon: React.ComponentType<{ className?: string }>;
    box: string;
    title: string;
    defaultTitle: string;
  }
> = {
  note: {
    Icon: StickyNote,
    box: "border-slate-300 bg-slate-50",
    title: "text-slate-700",
    defaultTitle: "Note",
  },
  info: {
    Icon: Info,
    box: "border-sky-300 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/40",
    title: "text-sky-800 dark:text-sky-200",
    defaultTitle: "Info",
  },
  tip: {
    Icon: Lightbulb,
    box: "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40",
    title: "text-emerald-800 dark:text-emerald-200",
    defaultTitle: "Tip",
  },
  warning: {
    Icon: TriangleAlert,
    box: "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40",
    title: "text-amber-800 dark:text-amber-200",
    defaultTitle: "Warning",
  },
  danger: {
    Icon: OctagonAlert,
    box: "border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40",
    title: "text-red-800 dark:text-red-200",
    defaultTitle: "Danger",
  },
};

export function Callout({
  kind,
  title,
  children,
}: {
  kind: string;
  title?: string;
  children: React.ReactNode;
}) {
  const s = CALLOUT_STYLE[kind] ?? CALLOUT_STYLE.note;
  return (
    <div className={`md-callout-box my-4 rounded-lg border-l-4 border px-4 py-3 ${s.box}`}>
      <div className={`mb-1 flex items-center gap-1.5 text-sm font-semibold ${s.title}`}>
        <s.Icon className="h-4 w-4 shrink-0" aria-hidden /> {title || s.defaultTitle}
      </div>
      <div className="[&>*:first-child]:mt-0 [&>*:last-child]:mb-0 text-[0.95em]">{children}</div>
    </div>
  );
}

// --- Accordion ----------------------------------------------------------------

export function DocDetails({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="md-details-box my-3 rounded-lg border border-slate-200 bg-surface [&[open]>summary]:border-b [&[open]>summary]:border-slate-100">
      <summary className="cursor-pointer select-none px-4 py-2.5 text-sm font-semibold text-slate-700 hover:text-compass-700 marker:text-compass-500">
        {title}
      </summary>
      <div className="px-4 py-1 [&>*:first-child]:mt-2 [&>*:last-child]:mb-3">{children}</div>
      <OpenOnPaper />
    </details>
  );
}

// --- Page breaks --------------------------------------------------------------

/** A page break to be seen as one (1.38.0): in a comparison, where the sheet can't end. */
export function PageBreakMark({ name }: { name?: string }) {
  return (
    <div className="my-3 flex items-center gap-3 text-xs font-medium text-slate-500">
      <span className="h-0 flex-1 border-t-2 border-dashed border-slate-300" aria-hidden />
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <SquareSplitVertical className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 break-words">Page break{name ? `: ${name}` : ""}</span>
      </span>
      <span className="h-0 flex-1 border-t-2 border-dashed border-slate-300" aria-hidden />
    </div>
  );
}

// --- Video embeds -------------------------------------------------------------

export function VideoBlock({
  src,
  title,
  poster,
}: {
  src: string;
  title?: string;
  poster?: string;
}) {
  const embed = videoEmbedUrl(src);
  if (!embed) {
    return (
      <p className="my-3 flex items-center gap-1.5 text-sm text-slate-500">
        <Film className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        <a href={src} className="text-compass-600 underline" rel="noreferrer noopener">
          {title || src}
        </a>{" "}
        <span className="text-slate-500">
          (unsupported video URL — use YouTube, Vimeo, Loom, SharePoint/Stream, Google Drive,
          Wistia, Dailymotion, or an uploaded file)
        </span>
      </p>
    );
  }
  // Playback + theater mode are interactive — handled by the client half.
  return <VideoPlayer embed={embed} title={title} poster={poster} />;
}

// --- Website embeds -----------------------------------------------------------

export function SiteEmbed({ src, height, title }: { src: string; height?: string; title?: string }) {
  let ok = false;
  try {
    const u = new URL(src);
    ok = u.protocol === "https:";
  } catch {
    ok = false;
  }
  if (!ok) {
    return (
      <p className="my-3 flex items-center gap-1.5 text-sm ink-warn">
        <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden /> Embeds need a full{" "}
        <code>https://</code> URL.
      </p>
    );
  }
  const h = Math.min(Math.max(Number(height) || 420, 160), 1200);
  return (
    <figure className="doc-wide my-4">
      <iframe
        src={src}
        title={title || "Embedded page"}
        loading="lazy"
        height={h}
        sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        referrerPolicy="strict-origin-when-cross-origin"
        className="w-full rounded-lg border border-slate-200 bg-white"
        style={{ height: h }}
      />
      <figcaption className="mt-1 flex items-center justify-between text-xs text-slate-500">
        <span>{title || ""}</span>
        <a href={src} target="_blank" rel="noreferrer noopener" className="hover:text-compass-600 print:hidden">
          Open in new tab ↗
        </a>
      </figcaption>
    </figure>
  );
}
