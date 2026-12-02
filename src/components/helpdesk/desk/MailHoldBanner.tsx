"use client";

// 1.25.0 (lib/mail-outbox deskHold): when the desk's Microsoft 365 refuses
// every reply (its sign-in, a 403, the connection removed), replies are not
// sent another way: they wait in the outbox. The desk says so in a red strip
// under its top bar for every agent, and a ticket with a waiting reply says
// so above its conversation (STYLEGUIDE §Helpdesk: the desk, "Replies that
// wait for Microsoft 365"):
//
//   "Replies are waiting: Microsoft 365 refused … (n waiting)"
//   Fix (a link to Desk settings → Email → Microsoft 365, for whoever may
//   open it) and Retry all (every waiting reply goes now, each once).
//
// Never dismissible: it is the desk's state, and it goes away by itself (the
// strip reads it again every minute and after Retry all).

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { RotateCw, TriangleAlert, Wrench } from "lucide-react";
import { Button, buttonClass } from "@/components/Button";
import { toast } from "@/components/Toasts";

export interface DeskMailHoldView {
  hold: { reason: string; code: string; since: string; retry_at: string | null; waiting: number } | null;
  can_fix: boolean;
}

const URL_ = "/api/helpdesk/mail-hold";
const FIX_HREF = "/desk/settings/email#microsoft-365";

// One copy for the strip and the ticket's banner.
let current: DeskMailHoldView | null = null;
const listeners = new Set<() => void>();
const set = (v: DeskMailHoldView | null) => {
  current = v;
  listeners.forEach((l) => l());
};

async function load(): Promise<void> {
  const res = await fetch(URL_).catch(() => null);
  if (!res?.ok) return;
  const v = (await res.json().catch(() => null)) as DeskMailHoldView | null;
  if (v) set(v);
}

function useMailHold(initial: DeskMailHoldView | null = null): DeskMailHoldView | null {
  if (current === null && initial) current = initial;
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => current,
    () => initial
  );
}

function useRetryAll(): [boolean, () => Promise<void>] {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async () => {
    setBusy(true);
    const res = await fetch(URL_, { method: "POST" }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) {
      toast("error", data?.error || "Couldn't retry the waiting replies.");
      return;
    }
    if (current) set({ ...current, hold: data.hold ?? null });
    toast("ok", data.retried === 1 ? "Sending the waiting reply now." : `Sending the ${data.retried ?? 0} waiting replies now.`);
  }, []);
  return [busy, run];
}

const plural = (n: number) => (n === 1 ? "1 reply is" : `${n} replies are`);

/** The desk's strip, under the top bar. `initial`: what the layout read (null: nothing held, or not an agent). */
export function DeskMailHoldBanner({ initial }: { initial: DeskMailHoldView | null }) {
  const v = useMailHold(initial);
  const [busy, retry] = useRetryAll();
  useEffect(() => {
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!v?.hold) return null;
  return (
    <div role="alert" aria-label="Replies are waiting" data-testid="desk-mail-hold" className="notice-error flex shrink-0 flex-wrap items-start gap-x-3 gap-y-2 border-b px-4 py-2 text-sm print:hidden">
      <p className="flex min-w-0 flex-1 basis-80 items-start gap-2">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <b className="font-semibold">Replies are waiting:</b> {v.hold.reason} {plural(v.hold.waiting)} held in the outbox; nothing was sent another way.
        </span>
      </p>
      <HoldActions canFix={v.can_fix} busy={busy} onRetry={() => void retry()} />
    </div>
  );
}

function HoldActions({ canFix, busy, onRetry }: { canFix: boolean; busy: boolean; onRetry: () => void }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      {canFix && (
        <Link href={FIX_HREF} className={buttonClass("secondary", "sm")}>
          <Wrench aria-hidden />
          Fix
        </Link>
      )}
      <Button variant="secondary" size="sm" icon={<RotateCw />} busy={busy} onClick={onRetry} data-tt="Each waiting reply is sent once">
        Retry all
      </Button>
    </div>
  );
}

/** Above a ticket's conversation, when a reply of this ticket waits for the desk's Microsoft 365. */
export function TicketMailHoldBanner({ held, reason }: { held: number; reason: string }) {
  const v = useMailHold(null);
  const [busy, retry] = useRetryAll();
  useEffect(() => {
    if (held > 0 && !current) void load();
  }, [held]);
  // Gone once the hold is lifted (Retry all, or fixed meanwhile), before the ticket reads its messages again.
  if (held <= 0 || (v && !v.hold)) return null;
  return (
    <div role="alert" data-testid="ticket-mail-hold" className="notice-error mb-3 flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-sm print:hidden">
      <p className="flex min-w-0 flex-1 basis-64 items-start gap-2">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <b className="font-semibold">Replies are waiting:</b> {v?.hold?.reason || reason} {held === 1 ? "A reply on this ticket waits" : `${held} replies on this ticket wait`} in the
          outbox and {held === 1 ? "goes" : "go"} out once it is fixed.
        </span>
      </p>
      <HoldActions canFix={v?.can_fix === true} busy={busy} onRetry={() => void retry()} />
    </div>
  );
}
