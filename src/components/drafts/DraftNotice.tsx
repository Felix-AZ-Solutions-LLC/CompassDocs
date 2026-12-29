"use client";

// What the draft keeper says (use-draft; STYLEGUIDE §Kept drafts):
//
//   DraftNotice  the quiet line on return, "We kept what you wrote at 10:42.
//                Restore / Discard"; an amber notice when a newer version was
//                saved since; "We put back what you wrote at 10:42." where the
//                text came back by itself.
//   DraftKept    "Kept on this device 10 s ago", beside a Save button.
//
// Both render nothing while there is nothing to say.

import { useEffect, useMemo, useState, type ReactNode, type RefObject } from "react";
import { History } from "lucide-react";
import { useAppSettings } from "@/components/SettingsProvider";
import { formatDate, formatDateTime, formatTime } from "@/lib/format";
import type { DraftKeeper, DraftOffer } from "./use-draft";
import { useDraftOwner } from "./DraftOwner";

/** "at 10:42", or "on Dec 28, 2026, 10:42" when it was not today. */
function useWhen(): (at: number) => string {
  const { clock } = useDraftOwner();
  const app = useAppSettings();
  return useMemo(() => {
    const zone = clock === "browser" ? Intl.DateTimeFormat().resolvedOptions().timeZone : app.timezone;
    const settings = { ...app, timezone: zone };
    return (at) => {
      const iso = new Date(at).toISOString();
      return formatDate(iso, settings) === formatDate(new Date().toISOString(), settings) ? `at ${formatTime(iso, settings)}` : `on ${formatDateTime(iso, settings)}`;
    };
  }, [clock, app]);
}

const filesAgain = (o: DraftOffer) => (o.files ? ` ${o.files === 1 ? "The file" : `The ${o.files} files`} you had attached must be attached again.` : "");

function Act({ onClick, focusRef, children }: { onClick: () => void; focusRef?: RefObject<HTMLElement | null>; children: ReactNode }) {
  return (
    <button
      type="button"
      className="link py-1 font-medium"
      onClick={() => {
        onClick();
        // The line goes with its buttons: the focus goes to what it was about.
        if (focusRef) requestAnimationFrame(() => focusRef.current?.focus());
      }}
    >
      {children}
    </button>
  );
}

export function DraftNotice({
  draft,
  latest,
  onStartOver,
  focusRef,
  className = "",
}: {
  draft: DraftKeeper;
  /** Where the newer saved version can be read ("See the newer version", in a new tab). */
  latest?: string;
  /** Text that came back by itself can be emptied again. */
  onStartOver?: () => void;
  /** Where the focus goes once the line is answered. */
  focusRef?: RefObject<HTMLElement | null>;
  className?: string;
}) {
  const when = useWhen();
  const { offer, restored } = draft;
  const seeLatest = latest && (
    <a href={latest} target="_blank" rel="noreferrer" className="link py-1 font-medium">
      See the newer version<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );

  if (offer?.stale) {
    return (
      <div role="status" data-testid="draft-offer" className={`notice-warn rounded-lg border px-3 py-2 text-sm print:hidden ${className}`.trim()}>
        <p>
          We kept what you wrote {when(offer.at)}, but a newer version has been saved since. If you restore your text and save it, it replaces that version.
          {filesAgain(offer)}
        </p>
        <div className="mt-1 flex flex-wrap gap-x-4">
          <Act onClick={draft.restore} focusRef={focusRef}>
            Restore
          </Act>
          <Act onClick={draft.discard} focusRef={focusRef}>
            Discard
          </Act>
          {seeLatest}
        </div>
      </div>
    );
  }
  if (offer) {
    return (
      <div role="status" data-testid="draft-offer" className={`flex flex-wrap items-center gap-x-3 text-sm text-slate-500 print:hidden ${className}`.trim()}>
        <span className="inline-flex items-start gap-1.5 py-1">
          <History className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            We kept what you wrote {when(offer.at)}.{filesAgain(offer)}
          </span>
        </span>
        <Act onClick={draft.restore} focusRef={focusRef}>
          Restore
        </Act>
        <Act onClick={draft.discard} focusRef={focusRef}>
          Discard
        </Act>
      </div>
    );
  }
  if (restored?.stale) {
    return (
      <div role="status" data-testid="draft-older" className={`notice-warn rounded-lg border px-3 py-2 text-sm print:hidden ${className}`.trim()}>
        <p>
          This is what you wrote {when(restored.at)}. A newer version has been saved since: saving this replaces it. {seeLatest}
        </p>
      </div>
    );
  }
  if (restored && (onStartOver || restored.files > 0)) {
    return (
      <div role="status" data-testid="draft-restored" className={`flex flex-wrap items-center gap-x-3 text-sm text-slate-500 print:hidden ${className}`.trim()}>
        <span className="py-1">
          We put back what you wrote {when(restored.at)}.{filesAgain(restored)}
        </span>
        {onStartOver && (
          <Act onClick={onStartOver} focusRef={focusRef}>
            Start over
          </Act>
        )}
      </div>
    );
  }
  return null;
}

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${Math.floor(s / 5) * 5} s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

/** Not a live region: it changes every few seconds, and "Unsaved changes" beside it already speaks. */
export function DraftKept({ draft, className = "" }: { draft: DraftKeeper; className?: string }) {
  const { keptAt, failed } = draft;
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (keptAt === null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(t);
  }, [keptAt]);
  if (failed) return <span className={`text-xs ink-warn ${className}`.trim()}>Not kept on this device: its storage is full or blocked</span>;
  if (keptAt === null) return null;
  return (
    <span data-testid="draft-kept-at" className={`text-xs tabular-nums text-slate-500 ${className}`.trim()}>
      Kept on this device {ago(Math.max(0, now - keptAt))}
    </span>
  );
}

/** The leave prompt for a page with a draft keeper: honest about what happens to the text. */
export function keptLeavePrompt(draft: Pick<DraftKeeper, "failed">): string {
  return draft.failed
    ? "You have unsaved changes. Discard them and leave?"
    : "You have unsaved changes. Leave without saving? What you wrote stays on this device, and you can restore it when you come back.";
}
