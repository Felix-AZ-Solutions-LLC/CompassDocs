"use client";

import { useState } from "react";
import { buttonClass } from "@/components/Button";
import { controlClass } from "@/components/form";
import { Check, Lightbulb } from "lucide-react";

export function SuggestBox({ documentId }: { documentId: number }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setState("saving");
    setError("");
    try {
      const res = await fetch("/api/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: documentId, body }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to submit.");
      setState("done");
      setBody("");
    } catch (e: any) {
      setError(e.message);
      setState("idle");
    }
  }

  if (state === "done") {
    return (
      <div className="notice-ok w-full rounded-xl border px-4 py-3 text-sm">
        <span className="inline-flex items-center gap-1.5">
          <Check className="h-4 w-4" aria-hidden /> Thanks — your suggestion was sent to the review queue.
        </span>{" "}
        <button className="font-medium underline" onClick={() => setState("idle")}>
          Suggest another
        </button>
      </div>
    );
  }

  return (
    <div className={open ? "w-full" : undefined}>
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className={buttonClass("secondary")}
        >
          <Lightbulb className="h-4 w-4 text-amber-500" /> Suggest an edit
        </button>
      ) : (
        <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-surface p-4">
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Suggest an improvement
          </label>
          <p className="mb-2 text-xs text-slate-500">
            Describe what should change. An approver will review it.
          </p>
          {error && <div className="mb-2 text-sm text-red-600">{error}</div>}
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            autoFocus
            rows={3}
            placeholder="e.g. Step 4 is out of date — the canary now bakes for 15 minutes, not 10."
            className={controlClass(false)}
          />
          <div className="mt-2 flex items-center gap-2">
            <button
              type="submit"
              disabled={state === "saving"}
              className={buttonClass("primary")}
            >
              {state === "saving" ? "Sending…" : "Send suggestion"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-100"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
