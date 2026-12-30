"use client";

// An announcement as people see it (1.29.11): one card for the dashboard, the
// News page, its own page and the writer's preview, so what is previewed is
// what is shown.

import type { ReactNode } from "react";
import Link from "next/link";
import { Megaphone, Siren, TriangleAlert } from "lucide-react";
import { LightMarkdown } from "@/components/LightMarkdown";
import { useFormatDate } from "@/components/SettingsProvider";
import type { AnnouncementLevel } from "@/lib/announcements-shared";

// Amber/red are literal Tailwind colors (they don't follow the CSS-variable
// theme like slate/compass do), and compass-900 stays dark in dark mode — so
// every piece needs an explicit dark: counterpart to stay legible.
const STYLE = {
  info: {
    box: "border-compass-200 bg-compass-50/70 dark:border-compass-100 dark:bg-compass-50/60",
    title: "text-compass-900 dark:text-compass-300",
    body: "text-compass-900/80 dark:text-compass-ink-strong",
    icon: <Megaphone className="h-4 w-4 text-compass-600 dark:text-compass-400" />,
  },
  warning: {
    box: "border-amber-300 bg-amber-50 dark:border-amber-700/60 dark:bg-amber-950/40",
    title: "text-amber-900 dark:text-amber-200",
    body: "text-amber-900/80 dark:text-amber-100/70",
    icon: <TriangleAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
  },
  critical: {
    box: "border-red-300 bg-red-50 dark:border-red-800/70 dark:bg-red-950/40",
    title: "text-red-900 dark:text-red-200",
    body: "text-red-900/80 dark:text-red-100/70",
    icon: <Siren className="h-4 w-4 text-red-600 dark:text-red-400" />,
  },
} as const;

/** Said to people who don't see the color. */
const SPOKEN: Record<AnnouncementLevel, string> = { info: "", warning: "Warning: ", critical: "Critical: " };

export interface NoticeCardProps {
  /** Left out where the page's own title says it. */
  title?: string;
  body: string;
  level: AnnouncementLevel;
  author: string;
  /** When it was posted; null in a preview of one that isn't yet. */
  at: string | null;
  edited?: string | null;
  /** The chosen groups it is for. */
  groups?: string[];
  /** The body is plain words, not Markdown (someone's mention). */
  plain?: boolean;
  /** Its own page. */
  href?: string;
  /** Under the text: a button to the document it is about. */
  children?: ReactNode;
  /** Top right: Dismiss. */
  action?: ReactNode;
}

export function NoticeCard({ title, body, level, author, at, edited, groups = [], plain = false, href, children, action }: NoticeCardProps) {
  const fmt = useFormatDate();
  const s = STYLE[level] ?? STYLE.info;
  const meta = [groups.join(", "), author, at && fmt.date(at)].filter(Boolean).join(" · ");
  return (
    <div className={`rounded-xl border p-4 ${s.box}`} data-testid="notice">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0" aria-hidden>
          {s.icon}
        </span>
        <div className="min-w-0 flex-1">
          {SPOKEN[level] && !title && <span className="sr-only">{SPOKEN[level]}</span>}
          {title && (
            <p className={`mb-1 font-semibold [overflow-wrap:anywhere] ${s.title}`}>
              {SPOKEN[level] && <span className="sr-only">{SPOKEN[level]}</span>}
              {href ? (
                <Link href={href} className="hover:underline">
                  {title}
                </Link>
              ) : (
                title
              )}
            </p>
          )}
          {plain ? <p className={`whitespace-pre-line text-sm ${s.body}`}>{body}</p> : <LightMarkdown className={`text-sm ${s.body}`}>{body}</LightMarkdown>}
          {children}
          <p className="mt-2 text-xs text-slate-500">
            {meta}
            {edited && (
              <>
                {" · "}
                <span data-tt={fmt.dateTime(edited)}>edited</span>
              </>
            )}
          </p>
        </div>
        {action}
      </div>
    </div>
  );
}
