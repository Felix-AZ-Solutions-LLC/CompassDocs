"use client";

// Shared toast notifications: fixed bottom-right, auto-dismiss, ok/error
// styling — the one way action feedback is shown app-wide (STYLEGUIDE.md
// "Feedback"). A single <ToastHost /> mounts in the app layout; any client
// component calls toast("ok" | "error", text) — no prop plumbing, and
// multiple panels on one page can't stack competing containers.
//
// Two live regions are always in the DOM — a polite status region for
// successes and an assertive alert region for errors — so the first toast
// is an *update* readers hear, not a region that appears with its text
// already inside (which most screen readers skip). Timers pause while the
// pointer or the keyboard focus is on a toast; errors stay longer.
//
// The host is the "Notices" region, last in the page. F8 moves focus to the
// newest notice that has a button (F8 again, or using the button, goes back
// to where the person was), so Undo is reachable without tabbing through
// the page. Undo itself is toastUndo() in ./toast-undo.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { Spinner } from "./Spinner";

export interface ToastAction {
  label: string;
  /** Said on the button while a promise from onClick is pending ("Undoing…"). */
  busyLabel?: string;
  /** The notice stays, its button off, until the answer; `refresh` re-reads the page wherever the person has gone since. */
  onClick: (ctx: { refresh: () => void }) => void | Promise<void>;
}

export interface Toast {
  id: number;
  kind: "ok" | "error";
  text: string;
  /** One button ("Undo") — the toast stays a little longer when it has one. */
  action?: ToastAction;
  ttl?: number;
  /** 1.29.8: something happens by itself when this runs out (toastWaiting): shown as "… in 8 seconds", and nothing holds it up. */
  countdownMs?: number;
}

let toastSeq = 1;
const EVENT = "cdc:toast";
const TTL: Record<Toast["kind"], number> = { ok: 7000, error: 12000 };

/** Show a toast from anywhere client-side. */
export function toast(
  kind: "ok" | "error",
  text: string,
  opts: { action?: ToastAction; ttl?: number; countdownMs?: number } = {}
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(EVENT, { detail: { id: toastSeq++, kind, text, action: opts.action, ttl: opts.ttl, countdownMs: opts.countdownMs } })
  );
}

/** Mounted once in the (app) layout. */
export function ToastHost() {
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, { handle: ReturnType<typeof setTimeout>; due: number; left: number; paused?: boolean }>());
  const host = useRef<HTMLDivElement>(null);
  // Where the keyboard was before it came to a notice: it goes back there.
  const cameFrom = useRef<HTMLElement | null>(null);

  const goBack = useCallback(() => {
    const el = cameFrom.current;
    cameFrom.current = null;
    if (el?.isConnected && !el.closest("[inert]")) el.focus();
    else document.getElementById("main")?.focus({ preventScroll: true });
  }, []);

  function dismiss(id: number) {
    const t = timers.current.get(id);
    if (t) clearTimeout(t.handle);
    timers.current.delete(id);
    // The button being used goes with its notice: never leave focus on nothing.
    if (host.current?.querySelector(`[data-toast="${id}"]`)?.contains(document.activeElement)) goBack();
    setToasts((ts) => ts.filter((x) => x.id !== id));
  }
  function arm(id: number, ms: number) {
    const handle = setTimeout(() => dismiss(id), ms);
    timers.current.set(id, { handle, due: Date.now() + ms, left: ms });
  }
  function pause(id: number) {
    const t = timers.current.get(id);
    if (!t || t.paused || toasts.some((x) => x.id === id && x.countdownMs)) return;
    clearTimeout(t.handle);
    t.paused = true;
    t.left = Math.max(1000, t.due - Date.now());
  }
  function resume(id: number) {
    const t = timers.current.get(id);
    if (t?.paused) arm(id, t.left);
  }

  // F8 is the notices' key. It types nothing, so it works from a text field
  // too; under a dialog the page behind is inert and the key does nothing.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "F8" || e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const el = host.current;
      if (!el || el.closest("[inert]")) return;
      if (el.contains(document.activeElement)) {
        e.preventDefault();
        goBack();
        return;
      }
      const actions = el.querySelectorAll<HTMLElement>("[data-toast-action]");
      const any = el.querySelectorAll<HTMLElement>("[data-toast] button");
      const target = actions[actions.length - 1] ?? any[any.length - 1];
      if (!target) return;
      e.preventDefault();
      target.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBack]);

  useEffect(() => {
    const onToast = (e: Event) => {
      const t = (e as CustomEvent<Toast>).detail;
      setToasts((ts) => [...ts.slice(-3), t]);
      arm(t.id, t.ttl ?? (t.action ? 10000 : TTL[t.kind]));
    };
    window.addEventListener(EVENT, onToast);
    const map = timers.current;
    return () => {
      window.removeEventListener(EVENT, onToast);
      map.forEach((t) => clearTimeout(t.handle));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ok = toasts.filter((t) => t.kind === "ok");
  const errors = toasts.filter((t) => t.kind === "error");

  return (
    <div
      ref={host}
      role="region"
      aria-label="Notices"
      onFocusCapture={(e) => {
        const from = e.relatedTarget as HTMLElement | null;
        if (!from || !e.currentTarget.contains(from)) cameFrom.current = from;
      }}
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2 print:hidden"
    >
      <div role="status" aria-live="polite" aria-atomic="false" className="contents">
        {ok.map((t) => (
          <ToastCard key={t.id} t={t} onDismiss={dismiss} onPause={pause} onResume={resume} refresh={() => router.refresh()} />
        ))}
      </div>
      <div role="alert" aria-live="assertive" aria-atomic="false" className="contents">
        {errors.map((t) => (
          <ToastCard key={t.id} t={t} onDismiss={dismiss} onPause={pause} onResume={resume} refresh={() => router.refresh()} />
        ))}
      </div>
    </div>
  );
}

function ToastCard({
  t,
  onDismiss,
  onPause,
  onResume,
  refresh,
}: {
  t: Toast;
  onDismiss: (id: number) => void;
  onPause: (id: number) => void;
  onResume: (id: number) => void;
  refresh: () => void;
}) {
  const ok = t.kind === "ok";
  const [busy, setBusy] = useState(false);
  // The clock runs only while neither the pointer, the keyboard focus nor a
  // pending action holds the notice.
  const holds = useRef(new Set<"pointer" | "focus" | "busy">());
  function hold(by: "pointer" | "focus" | "busy") {
    holds.current.add(by);
    onPause(t.id);
  }
  function release(by: "pointer" | "focus" | "busy") {
    holds.current.delete(by);
    if (holds.current.size === 0) onResume(t.id);
  }
  async function act() {
    if (busy) return;
    const pending = t.action!.onClick({ refresh });
    if (pending instanceof Promise) {
      setBusy(true);
      hold("busy");
      await pending.catch(() => {});
    }
    onDismiss(t.id);
  }
  return (
    <div
      data-toast={t.id}
      onMouseEnter={() => hold("pointer")}
      onMouseLeave={() => release("pointer")}
      onFocus={() => hold("focus")}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) release("focus");
      }}
      className={`pointer-events-auto flex items-start gap-2 rounded-lg border py-2 pl-3 pr-1.5 text-sm shadow-float ${
        ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/70 dark:text-emerald-200"
          : "border-red-200 bg-red-50 text-red-700 dark:border-red-800/60 dark:bg-red-950/70 dark:text-red-200"
      }`}
    >
      {ok ? (
        <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      ) : (
        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      )}
      <span className="min-w-0 flex-1 py-0.5">{t.countdownMs ? <Countdown text={t.text} ms={t.countdownMs} /> : t.text}</span>
      {t.action && (
        <>
          <span className="sr-only">Press F8 to go to this notice.</span>
          {/* aria-disabled, not disabled: a disabled button would drop the focus it holds. */}
          <button
            type="button"
            data-toast-action=""
            aria-keyshortcuts="F8"
            aria-disabled={busy || undefined}
            onClick={() => void act()}
            className="-my-0.5 inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-semibold underline-offset-2 transition hover:bg-black/5 hover:underline aria-disabled:cursor-default aria-disabled:opacity-60 dark:hover:bg-white/10 pointer-coarse:h-9"
          >
            {busy && <Spinner size="sm" />}
            {busy ? (t.action.busyLabel ?? t.action.label) : t.action.label}
          </button>
        </>
      )}
      <button
        type="button"
        onClick={() => onDismiss(t.id)}
        aria-label="Dismiss"
        data-tt="Dismiss"
        className="-my-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md opacity-70 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

/** "Sending in 8 seconds", counting; a screen reader hears it once, with how long there is. */
function Countdown({ text, ms }: { text: string; ms: number }) {
  const [until] = useState(() => Date.now() + ms);
  const [left, setLeft] = useState(ms);
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, until - Date.now())), 250);
    return () => clearInterval(t);
  }, [until]);
  const say = (n: number) => `${text} in ${n} ${n === 1 ? "second" : "seconds"}`;
  return (
    <>
      <span className="sr-only">{say(Math.round(ms / 1000))}.</span>
      <span aria-hidden className="tabular-nums">
        {say(Math.max(1, Math.ceil(left / 1000)))}
      </span>
    </>
  );
}
