"use client";

// The desk's bell: the same notifications as the CompassDocs sidebar bell
// (one /api/notifications, one NotificationRow), anchored for a top bar's
// right-hand side (the sidebar bell hangs from its left edge, which would
// run off the screen here). Its footer adds "Notification settings" for the
// desk's own push and email choices (/desk/settings/notifications). While this
// browser gets no push, the panel offers it with one button; one that had it
// on gets it back by itself when the desk opens (./pwa/push restorePush).

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellRing, CheckCheck } from "lucide-react";
import { Popover } from "@/components/Popover";
import { LoadingRow } from "@/components/Spinner";
import { SectionEmpty } from "@/components/form";
import { Button, iconButtonClass } from "@/components/Button";
import { toast } from "@/components/Toasts";
import { NotificationRow, type NotificationItem } from "@/components/NotificationRow";
import { announceWaitingFiles } from "@/lib/file-requests-shared";
import { useDeskMe } from "./me";
import { restorePush, subscribeHere, type PushHere } from "./pwa/push";

export function DeskBell({ initialUnread }: { initialUnread: number }) {
  const [unread, setUnread] = useState(initialUnread);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const me = useDeskMe();
  const [push, setPush] = useState<PushHere | null>(null);
  const [turningOn, setTurningOn] = useState(false);

  useEffect(() => {
    if (!me.agent) return;
    let live = true;
    restorePush(me.id)
      .then((s) => live && setPush(s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [me.id, me.agent]);

  async function turnOnPush() {
    setTurningOn(true);
    try {
      const answer = await Notification.requestPermission();
      if (answer === "granted") {
        await subscribeHere(me.id);
        setPush("on");
        toast("ok", "Notifications are on for this device.");
      } else if (answer === "denied") setPush("blocked");
    } catch {
      // The settings page says why, for this browser, with the way out.
      setOpen(false);
      router.push("/desk/settings/notifications");
    } finally {
      setTurningOn(false);
    }
  }

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications");
      if (!res.ok) return;
      const data = await res.json();
      setItems(data.items);
      setUnread(data.unread);
      announceWaitingFiles(data.file_requests);
    } catch {
      // A network hiccup: the next poll catches up.
    }
  }, []);

  useEffect(() => {
    const t = setInterval(refresh, 60_000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);

  async function post(body: unknown) {
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) setUnread((await res.json()).unread);
    } catch {
      // Non-fatal: the row stays unread.
    }
  }

  function openItem(item: NotificationItem) {
    setOpen(false);
    setItems((prev) => (prev ? prev.map((i) => (i.id === item.id ? { ...i, read_at: i.read_at || "now" } : i)) : prev));
    if (!item.read_at) void post({ action: "read", id: item.id });
    if (item.link) router.push(item.link);
  }

  return (
    <div className="relative">
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-tt="Notifications"
        data-tt-pos="bottom"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={iconButtonClass("quiet", "md", "relative")}
      >
        <Bell aria-hidden />
        {unread > 0 && (
          // 1.20.27: on the button's corner with a surface ring, not over the bell ("99+" hid the whole
          // icon); "9+" under sm, where the top bar is tight.
          <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-compass-600 px-1 text-3xs font-semibold leading-none text-white ring-2 ring-surface">
            <span className="sm:hidden">{unread > 9 ? "9+" : unread}</span>
            <span className="max-sm:hidden">{unread > 99 ? "99+" : unread}</span>
          </span>
        )}
      </button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={btn}
        role="dialog"
        label="Notifications"
        align="end"
        width="w-[min(22rem,calc(100vw-1rem))]"
        padding="p-0"
        className="mt-2 overflow-hidden rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
          <span className="text-sm font-semibold text-slate-900">Notifications</span>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => {
                void post({ action: "read_all" });
                setItems((prev) => (prev ? prev.map((i) => ({ ...i, read_at: i.read_at || new Date().toISOString() })) : prev));
              }}
              className="flex items-center gap-1 text-xs font-medium text-compass-600 hover:text-compass-700"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Mark all read
            </button>
          )}
        </div>
        {(push === "off" || push === "blocked") && (
          <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600" data-testid="push-offer">
            <BellRing className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
            <span className="min-w-0 flex-1">
              {push === "off" ? "This device doesn't show desk notifications." : "Your browser is blocking desk notifications."}
            </span>
            {push === "off" ? (
              <Button size="sm" busy={turningOn} onClick={turnOnPush}>
                Turn on
              </Button>
            ) : (
              <Link href="/desk/settings/notifications" onClick={() => setOpen(false)} className="shrink-0 font-medium text-compass-600 hover:text-compass-700">
                How to allow
              </Link>
            )}
          </div>
        )}
        <div className="max-h-96 overflow-y-auto">
          {items === null && <LoadingRow className="px-3 py-6" />}
          {items !== null && items.length === 0 && (
            <SectionEmpty className="px-3 py-6 text-center">You&apos;re all caught up.</SectionEmpty>
          )}
          {items?.map((item) => <NotificationRow key={item.id} item={item} onOpen={openItem} dense />)}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-3 py-2 text-xs">
          <Link href="/notifications" target="_blank" onClick={() => setOpen(false)} className="font-medium text-compass-600 hover:text-compass-700">
            See all notifications
          </Link>
          <Link href="/desk/settings/notifications" onClick={() => setOpen(false)} className="text-slate-500 hover:text-slate-700">
            Notification settings
          </Link>
        </div>
      </Popover>
    </div>
  );
}
