"use client";

// The bell in the sidebar's tray: a dot while something is unread (the number
// is in the panel it opens, and in its name for a screen reader), a dropdown
// of recent notifications, and mark-read plumbing. Polls the unread count once a minute; the full list
// loads on open so the common case (no clicks) costs one tiny request. The
// dropdown's footer leads to the full inbox (/notifications, with history)
// and to notification preferences; rows are NotificationRow, shared with
// the inbox page.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { Popover } from "./Popover";
import { LoadingRow } from "./Spinner";
import { announceWaitingFiles } from "@/lib/file-requests-shared";
import { NotificationRow, type NotificationItem } from "./NotificationRow";

/** A button in the sidebar's tray: finger-sized everywhere. Its white ink is `.nav-rail`'s. */
export const TRAY_BUTTON = "relative grid h-10 w-11 place-items-center rounded-xl transition";

export function NotificationsBell({ initialUnread }: { initialUnread: number }) {
  const [unread, setUnread] = useState(initialUnread);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications");
      if (!res.ok) return;
      const data = await res.json();
      setItems(data.items);
      setUnread(data.unread);
      announceWaitingFiles(data.file_requests);
    } catch {
      // Network hiccup — the next poll will catch up.
    }
  }, []);

  // Badge poll: keep the count fresh without keeping the list warm.
  useEffect(() => {
    const t = setInterval(refresh, 60_000);
    return () => clearInterval(t);
  }, [refresh]);

  // The list loads on open; Popover owns outside-click, Escape (through the
  // overlay stack) and focus return to the bell.
  useEffect(() => {
    if (!open) return;
    void refresh();
  }, [open, refresh]);

  async function markRead(id: number) {
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "read", id }),
      });
      if (res.ok) setUnread((await res.json()).unread);
    } catch {
      // Non-fatal; the row just stays unread.
    }
  }

  async function markAllRead() {
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "read_all" }),
      });
      if (res.ok) {
        setUnread((await res.json()).unread);
        setItems((prev) =>
          prev ? prev.map((i) => ({ ...i, read_at: i.read_at || new Date().toISOString() })) : prev
        );
      }
    } catch {
      // Non-fatal.
    }
  }

  function openItem(item: NotificationItem, elsewhere: boolean) {
    if (!elsewhere) setOpen(false);
    setItems((prev) =>
      prev
        ? prev.map((i) => (i.id === item.id ? { ...i, read_at: i.read_at || "now" } : i))
        : prev
    );
    if (!item.read_at) void markRead(item.id);
  }

  return (
    <div className="relative">
      <button
        ref={btnRef}
        onClick={() => setOpen((v) => !v)}
        data-tt="Notifications"
        data-tt-pos="right"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={TRAY_BUTTON}
      >
        <Bell className="h-4.5 w-4.5" aria-hidden />
        {unread > 0 && <span className="nav-dot" data-testid="unread-dot" aria-hidden />}
      </button>

      <Popover
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={btnRef}
        role="dialog"
        label="Notifications"
        align="start"
        side="top"
        width="w-80"
        padding="p-0"
        className="overflow-hidden rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
          <span className="text-sm font-semibold text-slate-900">
            Notifications
            {unread > 0 && <span className="font-normal text-slate-500"> · {unread} unread</span>}
          </span>
          {unread > 0 && (
            <button
              onClick={markAllRead}
              className="flex items-center gap-1 text-xs font-medium text-compass-600 hover:text-compass-700"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Mark all read
            </button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {items === null && (
            <LoadingRow className="px-3 py-6" />
          )}
          {items !== null && items.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-slate-500">
              You're all caught up.
            </p>
          )}
          {items?.map((item) => (
            <NotificationRow key={item.id} item={item} onOpen={openItem} dense />
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-xs">
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="font-medium text-compass-600 hover:text-compass-700"
          >
            See all notifications
          </Link>
          <Link
            href="/account/notifications"
            onClick={() => setOpen(false)}
            className="text-slate-500 hover:text-slate-700"
          >
            Preferences
          </Link>
        </div>
      </Popover>
    </div>
  );
}
