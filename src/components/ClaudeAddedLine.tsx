"use client";

// "Added by Claude for Ana, 5 minutes ago · Undo" under a file in the
// Attachments panel (1.29.1). Undo takes the file and exactly what it put in
// the page back out, for a day; Delete on the row is always there.

import { RelativeTime } from "./RelativeTime";
import { useAction } from "@/lib/use-action";

export interface ClaudeAddedInfo {
  /** The person it was added for; "" when that is the reader. */
  name: string;
  at: string;
  undo: boolean;
}

export function ClaudeAddedLine({ id, filename, info, canUndo }: { id: number; filename: string; info: ClaudeAddedInfo; canUndo: boolean }) {
  const { run, isBusy } = useAction();
  const busy = isBusy(`undo-${id}`);
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-slate-500">
      <span>
        Added by Claude for {info.name || "you"}, <RelativeTime value={info.at} />
      </span>
      {canUndo && info.undo && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(`undo-${id}`, () => fetch(`/api/attachments/${id}/undo`, { method: "POST" }), { ok: `${filename} was taken off the page.`, fallback: "Couldn't undo that." })}
          className="link font-medium disabled:opacity-60"
        >
          {busy ? "Undoing…" : "Undo"}
          <span className="sr-only"> adding {filename}</span>
        </button>
      )}
    </div>
  );
}
