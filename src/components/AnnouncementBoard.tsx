"use client";

// Dashboard block for organization announcements. Every user sees the active
// ones that are for them; the ✕ dismisses one for that user only, and it
// stays in News (1.29.11).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type { AnnouncementLevel } from "@/lib/announcements-shared";
import { NoticeCard } from "./news/NoticeCard";
import { toast } from "./Toasts";
import { toastUndo } from "./toast-undo";

export interface AnnouncementView {
  id: number;
  title: string;
  body: string;
  level: AnnouncementLevel;
  author_name: string;
  posted_at: string;
  edited_at?: string | null;
  /** Someone's mention, for this person alone: plain words, and not in News. */
  personal?: boolean;
  /** Optional in-app link ("/doc/12#comments") rendered as a button. */
  link?: string;
}

export function AnnouncementBoard({ initial }: { initial: AnnouncementView[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  async function dismiss(a: AnnouncementView) {
    const order = items.map((x) => x.id);
    const putBack = () =>
      setItems((prev) =>
        prev.some((x) => x.id === a.id) ? prev : [...prev, a].sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id))
      );
    setItems((prev) => prev.filter((x) => x.id !== a.id));
    const url = `/api/announcements/${a.id}/dismiss`;
    const res = await fetch(url, { method: "POST" }).catch(() => null);
    if (!res?.ok) {
      putBack();
      toast("error", "Couldn't dismiss the announcement.");
      return;
    }
    // Re-render server components so the sidebar's unread badge follows.
    router.refresh();
    toastUndo(`"${a.title}" is off your dashboard.${a.personal ? "" : " It stays in News."}`, () => fetch(url, { method: "DELETE" }), {
      done: "Back on your dashboard.",
      fallback: "Couldn't put the announcement back.",
      after: (ok) => (ok ? putBack() : undefined),
    });
  }

  if (items.length === 0) return null;
  return (
    <div className="mb-6 space-y-3">
      {items.map((a) => (
        <NoticeCard
          key={a.id}
          title={a.title}
          body={a.body}
          level={a.level}
          author={a.author_name}
          at={a.posted_at}
          edited={a.edited_at}
          plain={a.personal}
          href={a.personal ? undefined : `/news/${a.id}`}
          action={
            <button
              onClick={() => dismiss(a)}
              data-tt="Dismiss for me"
              aria-label="Dismiss announcement"
              className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-white/60 hover:text-slate-600 dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          }
        >
          {a.link && (
            <a
              href={a.link}
              className="mt-2 inline-block rounded-lg border border-compass-200 bg-white/70 px-3 py-1 text-xs font-semibold text-compass-700 hover:bg-surface dark:border-compass-100 dark:bg-white/10 dark:text-compass-300"
            >
              View document →
            </a>
          )}
        </NoticeCard>
      ))}
    </div>
  );
}
