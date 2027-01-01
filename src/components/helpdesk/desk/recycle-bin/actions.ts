"use client";

// The recycle bin's client actions (1.19.4, area C7): one POST
// /api/helpdesk/recycle-bin per bin, restore or purge, the "moved to the
// recycle bin · Undo" toast (mock-up v3), and an event the Views nav count
// and the bin view listen for, so every place that shows the bin stays in
// step after a delete anywhere in the desk.

import { toastUndo } from "@/components/toast-undo";
import type { HdBinResult } from "@/lib/helpdesk/recycle-bin-shared";
import { sendJson } from "../api";
import { refOf } from "@/lib/helpdesk/ref-memory";

export const BIN_CHANGED = "hd:recycle-bin-changed";

/** Tell the nav count and the bin view that the bin changed. */
export function binChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(BIN_CHANGED));
}

export type BinAction = "preview" | "bin" | "restore" | "purge";

export async function binRequest(action: BinAction, numbers: number[]): Promise<HdBinResult[]> {
  const fallback =
    action === "restore" ? "Couldn't restore the tickets." : action === "purge" ? "Couldn't delete the tickets for good." : action === "bin" ? "Couldn't delete the tickets." : "Couldn't check the tickets.";
  const r = await sendJson<{ results: HdBinResult[] }>("/api/helpdesk/recycle-bin", "POST", { action, numbers }, fallback);
  if (action !== "preview") binChanged();
  return r.results;
}

/** "1 ticket" / "3 tickets", or "#1047" for a single number. */
export function ticketsPhrase(numbers: number[]): string {
  return numbers.length === 1 ? refOf(numbers[0]) : `${numbers.length} tickets`;
}

/**
 * After a delete: "2 tickets moved to the recycle bin." with Undo, which
 * restores them through the same API (STYLEGUIDE §Feedback: reversible
 * actions tell and offer Undo). `after` runs after the undo too.
 */
export function movedToast(numbers: number[], after: () => void, skipped = 0): void {
  if (!numbers.length) return;
  const lead = numbers.length === 1 ? `${refOf(numbers[0])} moved to the recycle bin.` : `${numbers.length} tickets moved to the recycle bin.`;
  toastUndo(
    skipped ? `${lead} ${skipped} stayed.` : lead,
    async () => {
      try {
        const res = await binRequest("restore", numbers);
        const back = res.filter((r) => r.ok).length;
        after();
        return back === numbers.length
          ? { ok: true, text: numbers.length === 1 ? `${refOf(numbers[0])} restored.` : `${back} tickets restored.` }
          : { ok: false, text: `${back} of ${numbers.length} restored. ${res.find((r) => !r.ok)?.error ?? ""}`.trim() };
      } catch (e) {
        return { ok: false, text: (e as Error).message };
      }
    },
    { refresh: false }
  );
}
