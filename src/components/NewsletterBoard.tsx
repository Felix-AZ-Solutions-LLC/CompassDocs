"use client";

// Dashboard block for recently sent newsletters: the people one went to see it
// for a few days or until they dismiss it (per-user, like announcements). It
// stays in News.

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Mail, X } from "lucide-react";
import { useFormatDate } from "./SettingsProvider";
import { toast } from "./Toasts";
import { toastUndo } from "./toast-undo";

export interface NewsletterCard {
  id: number;
  subject: string;
  author_name: string;
  sent_at: string;
}

export function NewsletterBoard({ initial }: { initial: NewsletterCard[] }) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [items, setItems] = useState(initial);

  async function dismiss(n: NewsletterCard) {
    const before = items;
    const url = `/api/newsletter/${n.id}/dismiss`;
    const putBack = () => setItems((prev) => before.filter((x) => x.id === n.id || prev.some((p) => p.id === x.id)));
    setItems((prev) => prev.filter((x) => x.id !== n.id));
    const res = await fetch(url, { method: "POST" }).catch(() => null);
    if (!res?.ok) {
      putBack();
      toast("error", "Couldn't dismiss the newsletter.");
      return;
    }
    // Re-render server components so the sidebar's unread badge follows.
    router.refresh();
    toastUndo(`"${n.subject}" is off your dashboard. It stays in News.`, () => fetch(url, { method: "DELETE" }), {
      done: "Back on your dashboard.",
      fallback: "Couldn't put the newsletter back.",
      after: (ok) => (ok ? putBack() : undefined),
    });
  }

  if (items.length === 0) return null;
  return (
    <div className="mb-6 space-y-3">
      {items.map((n) => (
        <div
          key={n.id}
          className="rounded-xl border border-compass-200 bg-compass-50/70 p-4 dark:border-compass-100 dark:bg-compass-50/60"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0">
              <Mail className="h-4 w-4 text-compass-600 dark:text-compass-400" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-compass-600/80 dark:text-compass-400/90">
                Newsletter
              </p>
              <Link
                href={`/newsletter/${n.id}`}
                className="font-semibold text-compass-900 hover:underline dark:text-compass-300"
              >
                {n.subject}
              </Link>
              <p className="mt-1 text-xs text-slate-500">
                {n.author_name} · {fmt.date(n.sent_at)} ·{" "}
                <Link href={`/newsletter/${n.id}`} className="underline hover:no-underline">
                  read it here
                </Link>
              </p>
            </div>
            <button
              onClick={() => dismiss(n)}
              data-tt="Dismiss for me"
              aria-label="Dismiss newsletter"
              className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-white/60 hover:text-slate-600 dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
