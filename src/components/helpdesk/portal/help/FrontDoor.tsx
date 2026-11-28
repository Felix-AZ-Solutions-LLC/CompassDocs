// The Help Center's front door (1.23.0, design sheet Direction C). Server-safe
// pieces of the home and the pages around it; everything they show came
// through lib/helpdesk/help-centre (publicArticleScope) or the admin's own
// settings (contact, status, notices).
//
//   Hero           full width, the workspace accent (.hc-hero), an optional
//                  image under a fixed scrim; the eyebrow, the heading, the
//                  big search (with Ask when the assistant is on) and the
//                  status line.
//   StatusPill     the state in words with a dot and an icon (never a color
//                  alone), "checked 1 min ago" when read from a status page,
//                  linking to the status page.
//   NoticeBanners  live announcements and maintenance (notice-info, a
//                  maintenance or incident one notice-warn).
//   StartHere      cards (full library) or one list of every article with its
//                  summary (1–15 articles).
//   TopicGrid      the categories with their lucide icon and line.
//   TalkToUs       the assistant (only while it answers), a request (and the
//                  email), the phone with "Open now".
//   CardGrid       the grid that never puts one card in three columns.

import Link from "next/link";
import { ArrowRight, BookOpen, ChevronRight, CircleCheck, CircleX, Mail, Megaphone, Phone, Sparkles, TriangleAlert, Wrench } from "lucide-react";
import { chipClass } from "@/components/Chip";
import { articleCount, categoryHref, type HelpSuggestion } from "@/lib/helpdesk/help-centre-shared";
import { gridColumns, type StatusLine, type StatusState } from "@/lib/helpdesk/help-front-shared";
import { HelpSearch } from "./HelpSearch";
import { ArticleLink } from "./HelpBits";
import { topicIcon } from "./topic-icon";
import { CheckedAgo } from "./FrontDoorClient";

/** Grid classes for `n` cards, at most `max` across: one card takes the row, two take half each. */
const COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 min-[30rem]:grid-cols-2 lg:grid-cols-4",
};
/** Topics: two across from the smallest phone (they are short), then as COLS. */
const TOPIC_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-2 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
};
export function cardGridClass(n: number, max = 3): string {
  return `grid gap-3.5 ${COLS[gridColumns(n, max)]}`;
}

export function SectionHeading({ id, children, action }: { id: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id={id} className="flex items-center gap-2 text-lg font-semibold text-slate-900">
        {children}
      </h2>
      {action}
    </div>
  );
}

// --- The hero ------------------------------------------------------------------------------------

const STATUS_ICON: Record<StatusState, typeof CircleCheck> = { operational: CircleCheck, degraded: TriangleAlert, outage: CircleX, maintenance: Wrench };
const STATUS_DOT: Record<StatusState, string> = {
  operational: "bg-emerald-400",
  degraded: "bg-amber-300",
  outage: "bg-red-400",
  maintenance: "bg-sky-300",
};

/** The status line in words (a dot and an icon only repeat them), linking to the status page when there is one. */
export function StatusPill({ status, size = "md" }: { status: StatusLine; size?: "sm" | "md" }) {
  const Icon = STATUS_ICON[status.state];
  const body = (
    <>
      <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[status.state]}`} />
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0">
        {status.text}
        {status.checkedAt && (
          <>
            <span aria-hidden> · </span>
            <CheckedAgo at={status.checkedAt} />
          </>
        )}
      </span>
      {status.href && <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />}
    </>
  );
  const cls = `hc-hero-pill inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-left ${size === "sm" ? "text-xs" : "text-sm"}`;
  return (
    <p className="mt-3.5 flex justify-center print:hidden" data-testid="hc-status" data-state={status.state}>
      {status.href ? (
        <a href={status.href} className={cls} rel="noopener" target="_blank">
          {body}
          <span className="sr-only"> (status page, opens in a new tab)</span>
        </a>
      ) : (
        <span className={cls}>{body}</span>
      )}
    </p>
  );
}

export function Hero({
  eyebrow,
  heading,
  imageUrl,
  ask,
  status,
}: {
  eyebrow: string;
  heading: string;
  /** The uploaded hero image's address, or null for the accent alone. */
  imageUrl: string | null;
  /** The assistant answers: the search carries an Ask button. */
  ask: boolean;
  status: StatusLine | null;
}) {
  return (
    <section
      aria-labelledby="hc-greeting"
      data-help-section="band"
      {...(imageUrl ? { "data-image": "" } : {})}
      style={imageUrl ? ({ "--hc-hero-image": `url("${imageUrl}")` } as React.CSSProperties) : undefined}
      className="hc-hero -mx-4 px-4 pb-8 pt-7 text-center sm:-mx-6 sm:px-6 sm:pb-9 sm:pt-10 print:px-0 print:pb-4 print:pt-0"
    >
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center">
        {eyebrow && (
          <p className="text-xs font-semibold uppercase tracking-wider sm:text-[0.8rem] print:text-slate-500" data-testid="hc-eyebrow">
            {eyebrow}
          </p>
        )}
        <h1 id="hc-greeting" className={`break-words text-2xl font-bold text-white sm:text-[2rem] sm:leading-tight print:text-slate-900 ${eyebrow ? "mt-1.5" : ""}`}>
          {heading}
        </h1>
        <HelpSearch className="mt-5 print:hidden" hero ask={ask} />
        {status && <StatusPill status={status} />}
      </div>
    </section>
  );
}

// --- Notices --------------------------------------------------------------------------------------

export interface NoticeView {
  id: number;
  kind: "info" | "maintenance" | "incident";
  title: string;
  body: string;
  link: string;
}

export function NoticeBanners({ notices, className = "" }: { notices: NoticeView[]; className?: string }) {
  if (!notices.length) return null;
  return (
    <div className={`flex flex-col gap-2.5 ${className}`.trim()} data-help-section="notices">
      {notices.map((n) => {
        const Icon = n.kind === "maintenance" ? Wrench : n.kind === "incident" ? TriangleAlert : Megaphone;
        const kindWord = n.kind === "maintenance" ? "Maintenance" : n.kind === "incident" ? "Incident" : "Announcement";
        return (
          <section
            key={n.id}
            aria-label={`${kindWord}: ${n.title}`}
            className={`${n.kind === "info" ? "notice-info" : "notice-warn"} flex items-start gap-3 rounded-xl border px-4 py-3 text-sm`}
            data-notice={n.id}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${n.kind === "info" ? "text-compass-600" : ""}`} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">
                <span className="sr-only">{kindWord}: </span>
                {n.title}
              </p>
              {n.body && <p className="mt-0.5 whitespace-pre-line">{n.body}</p>}
            </div>
            {n.link && (
              <a href={n.link} className="shrink-0 font-medium text-compass-700 hover:underline print:hidden" {...(n.link.startsWith("/") ? {} : { target: "_blank", rel: "noopener" })}>
                Details<span className="sr-only"> about {n.title}</span>
              </a>
            )}
          </section>
        );
      })}
    </div>
  );
}

// --- Start here ----------------------------------------------------------------------------------

/** A topic chip on an article card: the category, in the accent tint. */
function TopicChip({ name }: { name: string }) {
  return <span className={chipClass("accent", "sm", "max-w-full self-start truncate")}>{name}</span>;
}

export function StartHere({ articles, mode }: { articles: HelpSuggestion[]; mode: "cards" | "list" }) {
  if (!articles.length) return null;
  return (
    <section aria-labelledby="hc-start" data-help-section="start" data-mode={mode}>
      <SectionHeading id="hc-start">Start here</SectionHeading>
      {mode === "list" ? (
        <ul className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs" aria-label="Start here">
          {articles.map((a) => (
            <li key={a.id} className="border-b border-slate-100 last:border-b-0">
              <ArticleLink href={a.href} className="flex items-start gap-2.5 px-4 py-3.5 transition hover:bg-slate-50 sm:px-5">
                <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-compass-600" aria-hidden />
                <span className="min-w-0">
                  <span className="block break-words font-semibold text-slate-900">{a.title}</span>
                  <span className="mt-0.5 line-clamp-2 block text-sm text-slate-500">
                    <span className="font-medium text-slate-600">{a.category}</span>
                    {a.summary && " · "}
                    {a.summary}
                  </span>
                </span>
              </ArticleLink>
            </li>
          ))}
        </ul>
      ) : (
        <ul className={cardGridClass(articles.length)}>
          {articles.map((a) => (
            <li key={a.id} className="min-w-0">
              <ArticleLink href={a.href} className="flex h-full flex-col gap-1.5 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs transition hover:border-compass-300 hover:bg-slate-50">
                <TopicChip name={a.category} />
                <span className="break-words text-[0.95rem] font-semibold text-slate-900">{a.title}</span>
                {a.summary && <span className="line-clamp-2 text-sm text-slate-500">{a.summary}</span>}
              </ArticleLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// --- Topics ------------------------------------------------------------------------------------

export interface TopicView {
  key: string;
  name: string;
  count: number;
  icon: string;
  description: string;
}

export function TopicGrid({ topics }: { topics: TopicView[] }) {
  if (topics.length < 2) return null;
  const described = topics.some((t) => t.description);
  return (
    <nav aria-labelledby="hc-topics" data-help-section="topics">
      <SectionHeading id="hc-topics">Topics</SectionHeading>
      {/* Two across on a phone (the line waits for sm), up to four from lg; never one card in a wide grid. */}
      <ul className={`grid gap-2.5 sm:gap-3.5 ${TOPIC_COLS[gridColumns(topics.length, 4)]}`}>
        {topics.map((t) => {
          const Icon = topicIcon(t.icon);
          return (
            <li key={t.key} className="min-w-0">
              <Link
                href={categoryHref(t.key)}
                className={`flex h-full rounded-xl border border-slate-200 bg-surface shadow-xs transition hover:border-compass-300 hover:bg-slate-50 ${described ? "flex-col gap-2 p-3 sm:p-4" : "items-center gap-2.5 p-3"}`}
              >
                <span className={`grid shrink-0 place-items-center rounded-lg bg-compass-50 text-compass-700 ${described ? "h-8 w-8 sm:h-10 sm:w-10" : "h-8 w-8"}`}>
                  <Icon className={described ? "h-4 w-4 sm:h-5 sm:w-5" : "h-4 w-4"} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block break-words text-sm font-semibold text-slate-900">{t.name}</span>
                  {described && t.description && <span className="mt-0.5 line-clamp-2 hidden text-sm text-slate-500 sm:block">{t.description}</span>}
                  <span className="mt-0.5 block text-xs text-slate-500">{articleCount(t.count)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// --- Talk to us -----------------------------------------------------------------------------------

export interface TalkToUsProps {
  /** The assistant answers now (on, not paused): its card leads. */
  assistant: boolean;
  canRaise: boolean;
  contact: {
    email: string;
    phone: string;
    tel: string;
    hours: string;
    urgent: string;
    reply_time: string;
    open: { open: boolean; label: string; next: string } | null;
  };
  /** A phone-width list of rows instead of cards (the article rail). */
  compact?: boolean;
}

/** "Talk to us": nothing when there is nothing to offer. */
export function TalkToUs({ assistant, canRaise, contact, compact = false }: TalkToUsProps) {
  // `line`: the body as plain words, for a row that is itself a link (a link never holds another).
  const items: { key: string; icon: typeof Mail; title: React.ReactNode; body: React.ReactNode; line?: string; action?: React.ReactNode; href?: string }[] = [];
  if (assistant) {
    items.push({
      key: "assistant",
      icon: Sparkles,
      title: "Ask the assistant",
      body: "Answers in seconds from our public articles, with a link to each source.",
      href: "/support/search?ask=1",
      action: "Ask a question",
    });
  }
  if (canRaise || contact.email) {
    items.push({
      key: "request",
      icon: Mail,
      title: canRaise ? "Raise a request" : "Email us",
      body: (
        <>
          {contact.email && (
            <>
              {canRaise ? "Or email " : ""}
              <a href={`mailto:${contact.email}`} className="font-medium text-compass-700 hover:underline">
                {contact.email}
              </a>
              {canRaise ? "." : ""}{" "}
            </>
          )}
          {contact.reply_time || (canRaise && !contact.email ? "We'll get back to you by email." : "")}
        </>
      ),
      line: [contact.email && `Or email ${contact.email}.`, contact.reply_time].filter(Boolean).join(" ") || undefined,
      href: canRaise ? "/support/new" : undefined,
      action: canRaise ? "New request" : undefined,
    });
  }
  if (contact.phone) {
    items.push({
      key: "phone",
      icon: Phone,
      title: (
        <span className="flex flex-wrap items-center gap-2">
          Call us
          {contact.open && (
            <span className={chipClass(contact.open.open ? "ok" : "neutral", "sm")} data-testid="hc-open-now">
              {contact.open.label}
            </span>
          )}
        </span>
      ),
      body: (
        <>
          <a href={contact.tel} className="font-medium text-compass-700 hover:underline">
            {contact.phone}
          </a>
          {contact.hours && ` · ${contact.hours}`}
          {contact.open && !contact.open.open && contact.open.next && <span className="block">{contact.open.next}.</span>}
          {contact.urgent && <span className="block">{contact.urgent}</span>}
        </>
      ),
    });
  }
  if (!items.length) return null;

  if (compact) {
    return (
      <section aria-labelledby="hc-talk-rail" data-help-section="talk" className="rounded-xl border border-slate-200 bg-surface shadow-xs print:hidden">
        <h2 id="hc-talk-rail" className="px-4 pb-1 pt-3.5 text-sm font-semibold text-slate-900">
          Talk to us
        </h2>
        <ul>
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <li key={it.key} className="flex items-start gap-2.5 border-t border-slate-100 px-4 py-2.5 first:border-t-0 text-sm">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-compass-50 text-compass-700">
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  {it.href ? (
                    <Link href={it.href} className="block font-semibold text-slate-900 hover:text-compass-700">
                      {it.title}
                    </Link>
                  ) : (
                    <span className="block font-semibold text-slate-900">{it.title}</span>
                  )}
                  <span className="mt-0.5 block text-xs text-slate-500">{it.body}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  return (
    <section aria-labelledby="hc-talk" data-help-section="talk" className="print:hidden">
      <SectionHeading id="hc-talk">Talk to us</SectionHeading>
      {/* A phone: one card of rows (icon, title, chevron), as the request tiles become. */}
      <ul className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs sm:hidden" aria-label="Ways to reach us">
        {items.map((it) => {
          const Icon = it.icon;
          const inner = (
            <>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-compass-50 text-compass-700">
                <Icon className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900">{it.title}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{it.href ? (it.line ?? it.body) : it.body}</span>
              </span>
              {it.href && <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
            </>
          );
          return (
            <li key={it.key} className="border-b border-slate-100 last:border-b-0">
              {it.href ? (
                <Link href={it.href} className="flex items-center gap-3 px-3.5 py-3 hover:bg-slate-50">
                  {inner}
                </Link>
              ) : (
                <div className="flex items-center gap-3 px-3.5 py-3">{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
      <ul className={`${cardGridClass(items.length)} max-sm:hidden`}>
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <li key={it.key} className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs" data-talk={it.key}>
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-compass-50 text-compass-700">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <h3 className="font-semibold text-slate-900">{it.title}</h3>
              <p className="text-sm text-slate-500">{it.body}</p>
              {it.href && it.action && (
                <Link href={it.href} className="mt-auto inline-flex items-center gap-1 self-start pt-1 text-sm font-medium text-compass-700 hover:underline">
                  {it.action}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
