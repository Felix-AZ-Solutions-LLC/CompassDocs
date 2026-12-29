"use client";

// Undo for documents changed in place (moved, tagged, set to draft…): the
// server signed what each one was (lib/undo-token) and puts exactly that
// back, without a new notice to anyone.

import { pagesChanged } from "./nav/nav-place";

/** Send the token back, and say how many documents returned. */
export async function undoDocuments(token: string): Promise<{ ok: boolean; text?: string }> {
  const res = await fetch("/api/documents/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "undo", token }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    restored?: number;
    skipped?: { title: string; reason: string }[];
    at_top?: number;
  };
  if (!res.ok) return { ok: false, text: data.error };
  pagesChanged();
  return undoneText(data.restored ?? 0, data.skipped ?? [], data.at_top ?? 0);
}

export function undoneText(restored: number, skipped: { title: string; reason: string }[], atTop = 0): { ok: boolean; text: string } {
  const left = skipped.length
    ? `${skipped.length} left as ${skipped.length === 1 ? "it is" : "they are"}: ${skipped
        .slice(0, 3)
        .map((s) => `${s.title} (${s.reason})`)
        .join(", ")}${skipped.length > 3 ? ", …" : ""}.`
    : "";
  if (restored === 0) return { ok: false, text: `Nothing was undone.${left ? ` ${left}` : ""}` };
  const nested = atTop ? ` ${atTop} sub-page${atTop === 1 ? "" : "s"} couldn't be nested again.` : "";
  return { ok: true, text: `Undone on ${restored} document${restored === 1 ? "" : "s"}.${left ? ` ${left}` : ""}${nested}` };
}
