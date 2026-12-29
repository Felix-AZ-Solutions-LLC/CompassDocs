"use client";

// The newsletter workspace list: every piece the user can see, grouped by
// where it sits in the editorial workflow, plus the "New newsletter" entry
// point (creates an empty draft and jumps into the editor).

import { chipClass } from "@/components/Chip";
import { Button } from "@/components/Button";
import { NewsTabs } from "@/components/news/NewsTabs";
import { useNewNewsletter } from "@/components/news/WriteNews";
import Link from "next/link";
import { Plus, Mail, CalendarClock, Newspaper } from "lucide-react";
import { EmptyState } from "./form";
import { PageHeader } from "@/components/PageHeader";
import { useFormatDate } from "./SettingsProvider";

export interface NewsletterRow {
  id: number;
  subject: string;
  author_name: string;
  status: string;
  audience: string;
  sent_count: number;
  updated_at: string;
  sent_at: string | null;
  scheduled_at: string | null;
}

export const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: {
    label: "Draft",
    cls: "bg-slate-100 text-slate-600",
  },
  in_review: {
    label: "In review",
    cls: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
  },
  changes_requested: {
    label: "Changes requested",
    cls: "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300",
  },
  approved: {
    label: "Approved",
    cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  },
  sent: {
    label: "Sent",
    cls: "bg-compass-100 text-compass-700",
  },
};

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? STATUS_META.draft;
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${meta.cls}`}>
      {meta.label}
    </span>
  );
}

const SECTIONS: { status: string; title: string }[] = [
  { status: "in_review", title: "In review" },
  { status: "changes_requested", title: "Changes requested" },
  { status: "approved", title: "Approved — ready to send" },
  { status: "draft", title: "Drafts" },
  { status: "sent", title: "Sent" },
];

export function NewsletterList({ initial, announcements }: { initial: NewsletterRow[]; /** Shows the Announcements tab. */ announcements: boolean }) {
  const fmt = useFormatDate();
  const { create, creating } = useNewNewsletter();

  const anyRows = initial.length > 0;

  return (
    <div>
      <PageHeader
        icon={<Newspaper />}
        title="Newsletters"
        subtitle="Write one in the document editor, have it approved, and send it as an email. The people it goes to can read it again in News."
        actions={
          <Button icon={<Plus />} busy={creating} onClick={() => void create()}>
            New newsletter
          </Button>
        }
        className="mb-5"
      />
      <NewsTabs announcements={announcements} newsletters />
      <div className="space-y-6">

      {!anyRows && (
        <EmptyState
          icon={<Mail />}
          title="Nothing here yet"
          body="Drafts, scheduled issues, and everything you've sent appear here."
          action={{
            label: "Start your first newsletter",
            onClick: () => void create(),
            icon: <Plus />,
          }}
        />
      )}

      {SECTIONS.map(({ status, title }) => {
        const rows = initial.filter((r) => r.status === status);
        if (rows.length === 0) return null;
        return (
          <div key={status} className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
            <h2 className="mb-3 font-semibold text-slate-900">{title}</h2>
            <ul className="divide-y divide-slate-100">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/newsletter/${r.id}`}
                    className="flex items-center gap-3 py-2.5 text-sm hover:bg-slate-50 -mx-2 px-2 rounded-md"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-800">
                        {r.subject || <span className="italic text-slate-500">Untitled</span>}
                      </p>
                      <p className="text-xs text-slate-500">
                        {r.author_name} ·{" "}
                        {fmt.dateTime(r.sent_at || r.updated_at)}
                        {r.status === "sent" && r.audience ? ` · ${r.audience}` : ""}
                      </p>
                    </div>
                    {r.status === "sent" && (
                      <span className={chipClass("neutral", "md", "shrink-0")}>
                        {r.sent_count} sent
                      </span>
                    )}
                    {r.status === "approved" && r.scheduled_at && (
                      <span className={chipClass("ok", "md", "shrink-0")}>
                        <CalendarClock className="h-3 w-3" />
                        {fmt.dateTime(r.scheduled_at)}
                      </span>
                    )}
                    <StatusBadge status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      </div>
    </div>
  );
}
