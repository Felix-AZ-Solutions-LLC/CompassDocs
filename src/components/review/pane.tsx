"use client";

// What the three panes of the review queue share: the card with its heading,
// the box a long text scrolls in, the reviewer's own words, and the call that
// sends a decision once.

import { useRef, useState, type ReactNode, type RefObject } from "react";
import { DraftNotice } from "@/components/drafts/DraftNotice";
import { useDraft } from "@/components/drafts/use-draft";
import { Field, Textarea } from "@/components/form";
import { toast } from "@/components/Toasts";
import { REVIEW_NOTE_MAX, type ReviewKey } from "@/lib/review-shared";

export interface PaneActions {
  /** Decided: this one leaves the queue and the next one opens. */
  onDone: () => void;
  /** It is not what was shown any more: read it again. */
  onChanged: () => void;
  /** Its heading, which takes the focus when it opens after a decision. */
  headingRef: RefObject<HTMLHeadingElement | null>;
}

export function PaneCard({ label, chips, headingRef, about, children }: { label: string; chips?: ReactNode; headingRef: PaneActions["headingRef"]; about: ReactNode; children: ReactNode }) {
  return (
    // Named by its title, so a screen reader (and a test) finds it without reading its classes.
    <article aria-label={label} className="space-y-4 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <div>
        {chips && <div className="mb-1.5 flex flex-wrap items-center gap-2">{chips}</div>}
        <h2 ref={headingRef} tabIndex={-1} className="break-words text-lg font-semibold text-slate-900 outline-hidden">
          {label}
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">{about}</p>
      </div>
      {children}
    </article>
  );
}

/** The change or the document: a box of its own beside the list, so the buttons after it stay in reach; as long as it is on a phone. */
export function TextBox({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="rounded-lg border border-slate-200 lg:max-h-[55vh] lg:overflow-auto">
      {children}
    </div>
  );
}

/** The reviewer's words, kept until they are sent (STYLEGUIDE §Kept drafts). */
export function useNote(item: ReviewKey) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const draft = useDraft({ thing: `review:${item}`, value: { note }, dirty: note.trim() !== "", onRestore: (d) => setNote(d.note) });
  return {
    note: note.trim(),
    draft,
    /** False, with the reason under the field and the focus in it, while there is nothing to send. */
    need(why: string): boolean {
      if (note.trim()) return true;
      setError(why);
      ref.current?.focus();
      return false;
    },
    field: (label: string, help: ReactNode, placeholder?: string) => (
      <div>
        <DraftNotice draft={draft} focusRef={ref} className="mb-2" />
        <Field label={label} help={help} error={error}>
          <Textarea
            ref={ref}
            rows={3}
            maxLength={REVIEW_NOTE_MAX}
            value={note}
            placeholder={placeholder}
            onChange={(e) => {
              setNote(e.target.value);
              setError("");
            }}
          />
        </Field>
      </div>
    ),
  };
}

/** One answer at a time: a second press while one is on its way does nothing. */
export function useDecision({ onDone, onChanged }: Pick<PaneActions, "onDone" | "onChanged">) {
  const [busy, setBusy] = useState("");
  const going = useRef(false);
  /** The answer when it went through or asks for something more (428); null when the person was told why it did not. */
  async function send(which: string, url: string, method: "PATCH" | "POST", body: unknown): Promise<Response | null> {
    if (going.current) return null;
    going.current = true;
    setBusy(which);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (res.ok || res.status === 428) return res;
      const said = (await res.json().catch(() => null)) as { error?: string; changed?: boolean; decided?: boolean } | null;
      if (said?.changed) {
        onChanged();
        return null;
      }
      // The API explains why (lost rights, a space that is gone, a short reason): show that.
      toast("error", said?.error || "Couldn't send that. Try again.");
      if (said?.decided || res.status === 404) onDone();
      return null;
    } catch {
      toast("error", "Couldn't reach the server. Nothing was decided; try again.");
      return null;
    } finally {
      going.current = false;
      setBusy("");
    }
  }
  return { busy, send };
}
