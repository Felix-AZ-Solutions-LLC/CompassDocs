"use client";

// "This is sorted" (1.29.7), under the reply box of an open request in Get
// help and in the customer portal: one button, no question first, because
// Undo puts everything back (lib/helpdesk/sorted). For a quarter of an hour
// the row then says so and offers Undo, after a reload too. The caller makes
// the call and refreshes the page; this only draws and waits.

import { useState } from "react";
import { CircleCheckBig, Undo2 } from "lucide-react";
import { Button } from "@/components/Button";
import { FormError } from "@/components/form";

export function SortedRow({
  canSort,
  canUndo,
  inWorkflow = false,
  act,
  className = "",
}: {
  canSort: boolean;
  canUndo: boolean;
  /** Steps are still under way: they stop. */
  inWorkflow?: boolean;
  /** Make the change (`back`: take it back) and show the result; the sentence when it was refused. */
  act: (back: boolean) => Promise<string | null>;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  if (!canSort && !canUndo) return null;
  async function go() {
    setBusy(true);
    setError("");
    setSaid("");
    const refused = await act(canUndo);
    setError(refused ?? "");
    if (refused === null) setSaid(canUndo ? "Your request is open again." : "Marked as sorted.");
    setBusy(false);
  }
  return (
    <div className={`print:hidden ${className}`.trim()} data-testid="sorted-row">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-600">
        {canUndo ? (
          <p className="flex min-w-0 items-center gap-2">
            <CircleCheckBig className="ink-ok h-4 w-4 shrink-0" aria-hidden /> You marked this as sorted.
          </p>
        ) : (
          <p className="min-w-0">{inWorkflow ? "Don't need it any more? The steps still under way will stop." : "Working now, or don't need it any more?"}</p>
        )}
        <Button variant="secondary" size="sm" busy={busy} onClick={() => void go()} icon={canUndo ? <Undo2 /> : <CircleCheckBig />}>
          {canUndo ? "Undo" : "This is sorted"}
        </Button>
      </div>
      <p className="sr-only" role="status">
        {said}
      </p>
      <FormError className="mt-2">{error}</FormError>
    </div>
  );
}
