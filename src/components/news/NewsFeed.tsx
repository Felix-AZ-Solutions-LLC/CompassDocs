"use client";

// The News feed (1.29.11): announcements and newsletters in one list, newest
// first. The kind, the words and the page are in the address and the server
// answers them (STYLEGUIDE §Lists keep their place). A warning or a critical
// notice keeps its card; the others are rows.

import { useCallback, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Megaphone, Newspaper } from "lucide-react";
import { SectionEmpty } from "@/components/form";
import { ListFilter } from "@/components/ListFilter";
import { Pager } from "@/components/Pager";
import { Segmented } from "@/components/Segmented";
import { useFormatDate } from "@/components/SettingsProvider";
import { NEWS_KINDS, NEWS_PAGE, type NewsItem } from "@/lib/news-shared";
import { oneOf, text, useListParam, whole } from "@/lib/use-list-state";
import { NoticeCard } from "./NoticeCard";

export function NewsFeed({ items, total, page }: { items: NewsItem[]; total: number; page: number }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const go = useCallback((href: string) => start(() => router.replace(href, { scroll: false })), [router]);
  const [kind, setKind] = useListParam("kind", oneOf(NEWS_KINDS, "all"), { go, clears: ["page"] });
  const [q, setQ] = useListParam("q", text(), { go, clears: ["page"] });
  const [, setPage] = useListParam("page", whole(), { go });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Show"
          value={kind}
          onChange={setKind}
          options={[
            { value: "all", label: "All" },
            { value: "notices", label: "Notices" },
            { value: "newsletters", label: "Newsletters" },
          ]}
        />
        <ListFilter value={q} onChange={setQ} label="Search news" placeholder="Search news…" shown={total} total={total} noun="items" className="flex-1" />
      </div>
      {items.length === 0 ? (
        <SectionEmpty className="px-4 py-6">{q ? "No news matches your search." : kind === "newsletters" ? "No newsletters yet." : "No notices yet."}</SectionEmpty>
      ) : (
        <ul className="space-y-3" aria-busy={busy} data-testid="news-feed">
          {items.map((n) => (
            <li key={`${n.kind}${n.id}`}>
              {n.kind === "notice" && n.level !== "info" ? (
                <NoticeCard title={n.title} body={n.body} level={n.level} author={n.author_name} at={n.at} edited={n.edited_at} groups={n.groups} href={`/news/${n.id}`} />
              ) : (
                <NewsRow n={n} />
              )}
            </li>
          ))}
        </ul>
      )}
      {total > NEWS_PAGE && <Pager page={page} limit={NEWS_PAGE} total={total} onPage={setPage} busy={busy} />}
    </div>
  );
}

function NewsRow({ n }: { n: NewsItem }) {
  const fmt = useFormatDate();
  const letter = n.kind === "newsletter";
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-compass-50 text-compass-600 [&>svg]:h-5 [&>svg]:w-5" aria-hidden>
        {letter ? <Newspaper /> : <Megaphone />}
      </span>
      <div className="min-w-0 flex-1">
        <Link href={letter ? `/newsletter/${n.id}` : `/news/${n.id}`} className="font-semibold text-slate-900 [overflow-wrap:anywhere] hover:text-compass-700 hover:underline">
          {n.title || "Untitled"}
        </Link>
        {n.body && <p className="mt-0.5 line-clamp-2 text-sm text-slate-600 [overflow-wrap:anywhere]">{n.body}</p>}
        <p className="mt-1 text-xs text-slate-500">
          {[letter && "Newsletter", n.groups.join(", "), n.author_name, fmt.date(n.at)].filter(Boolean).join(" · ")}
          {n.edited_at && (
            <>
              {" · "}
              <span data-tt={fmt.dateTime(n.edited_at)}>edited</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
