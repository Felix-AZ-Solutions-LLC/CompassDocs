"use client";

// Take it back (STYLEGUIDE §Feedback, "Undo on the notice"): the one way a
// notice offers Undo. The change is made, the notice says so, and Undo runs
// the reverse call through the same API, once, then says in plain words
// whether it worked and refreshes the page.
//
//   toastUndo("Moved to the Trash.", () => fetch(`/api/trash/${id}`, { method: "POST" }), {
//     done: "Restored.",
//     fallback: "Couldn't restore the document. Look in Settings → Trash.",
//   });
//
// Offer it only where the reverse is exact. A password reset, a delete with
// no Trash and anything already sent have no Undo. What waits a few seconds
// before it is sent has (toastWaiting, 1.29.8).

import { toast } from "./Toasts";

/**
 * How long an Undo notice stays: long enough to read it, press F8 and Enter
 * (WCAG 2.2.1 asks for 20 seconds). The clock stops while the pointer or
 * the keyboard focus is on the notice.
 */
export const UNDO_TTL_MS = 20_000;

export const UNDO_FALLBACK = "Couldn't undo that. Nothing was changed.";

/**
 * What the reverse call may answer: a Response (its own `error` is shown
 * when it refuses), an outcome with its sentence, or nothing (or a bare
 * true/false) when the function has already told the person itself (the
 * compliance actions).
 */
export type UndoAnswer = Response | { ok: boolean; text?: string } | boolean | void;

export interface UndoOptions {
  /** Said when it worked. Default "Undone." */
  done?: string;
  /** Said when it did not, and the server gave no reason of its own. */
  fallback?: string;
  /** Runs after either outcome, before the page refresh: reload a list held in state, go back to the page. */
  after?: (ok: boolean) => void | Promise<void>;
  /** Refresh the page after it (default true). */
  refresh?: boolean;
}

export interface UndoOutcome {
  ok: boolean;
  /** The notice to show; undefined when the reverse call told the person itself. */
  text?: string;
}

/** Run the reverse call and put its outcome in words. Never throws. */
export async function settleUndo(undo: () => Promise<UndoAnswer> | UndoAnswer, opts: UndoOptions = {}): Promise<UndoOutcome> {
  const done = opts.done ?? "Undone.";
  const fallback = opts.fallback ?? UNDO_FALLBACK;
  try {
    const answer = await undo();
    if (answer === undefined || answer === null) return { ok: true };
    if (typeof answer === "boolean") return { ok: answer };
    if (answer instanceof Response) {
      if (answer.ok) return { ok: true, text: done };
      const body = (await answer.json().catch(() => null)) as { error?: unknown } | null;
      return { ok: false, text: typeof body?.error === "string" && body.error ? body.error : fallback };
    }
    return { ok: answer.ok, text: answer.text || (answer.ok ? done : fallback) };
  } catch {
    // No answer (offline, a dropped connection): the change stands.
    return { ok: false, text: fallback };
  }
}

/** Tell what happened, with Undo on the notice. */
export function toastUndo(text: string, undo: () => Promise<UndoAnswer> | UndoAnswer, opts: UndoOptions = {}): void {
  let used = false;
  toast("ok", text, {
    ttl: UNDO_TTL_MS,
    action: {
      label: "Undo",
      busyLabel: "Undoing…",
      onClick: async ({ refresh }) => {
        if (used) return;
        used = true;
        const outcome = await settleUndo(undo, opts);
        if (outcome.text) toast(outcome.ok ? "ok" : "error", outcome.text);
        await opts.after?.(outcome.ok);
        if (opts.refresh !== false) refresh();
      },
    },
  });
}

/**
 * 1.29.8: something that goes out by itself when `ms` is over (a reply on its
 * way to a customer), with Undo until then. The notice counts, and unlike
 * other notices neither the pointer nor the focus stops its clock: the
 * server's is running.
 */
export function toastWaiting(doing: string, ms: number, undo: () => Promise<UndoAnswer>): void {
  let used = false;
  toast("ok", doing, {
    ttl: ms,
    countdownMs: ms,
    action: {
      label: "Undo",
      busyLabel: "Undoing…",
      onClick: async () => {
        if (used) return;
        used = true;
        const outcome = await settleUndo(undo);
        if (outcome.text) toast(outcome.ok ? "ok" : "error", outcome.text);
      },
    },
  });
}
