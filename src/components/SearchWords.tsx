"use client";

// "Words that mean the same" (1.29.6): the workspace's own everyday words for
// search, Ctrl K and Ask. One box, a line for each group: nothing to learn,
// and a list from a spreadsheet pastes in as it is.

import { useState } from "react";
import { Field, Textarea } from "@/components/form";
import { SaveRow } from "@/components/SaveRow";
import { useAction } from "@/lib/use-action";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { lonelyLines, WORDS_LIMITS } from "@/lib/everyday-words";

export function SearchWords({ initial }: { initial: string }) {
  const [words, setWords] = useState(initial);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(words);
  useLeaveGuard(dirty, hasUnsavedChanges);
  const { run, busy } = useAction();
  const alone = lonelyLines(words);

  async function save() {
    const sent = words;
    const ok = await run(
      "save",
      () => fetch("/api/admin/search-words", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ words: sent }) }),
      { fallback: "Couldn't save the words. Try again in a moment.", refresh: false }
    );
    if (ok) markClean(sent);
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs sm:p-5">
      <p className="mb-3 text-sm text-slate-600">
        A search for one finds documents that use another. CompassDocs already knows the common ones (vacation and time off, wifi and wireless). Add what your people call things here: product names, abbreviations, forms.
      </p>
      <Field label="One group on each line, words separated by commas" help={alone.length ? undefined : "Used in search, Ctrl K and Ask, for people who are signed in. A public site uses only the common words."}>
        <Textarea
          rows={6}
          value={words}
          maxLength={WORDS_LIMITS.text}
          placeholder={"TPS report, weekly summary\nERP, NetSuite, accounting system"}
          onChange={(e) => {
            markDirty();
            setWords(e.target.value);
          }}
        />
      </Field>
      {alone.length > 0 && (
        <p className="ink-warn mt-1 text-xs" role="status">
          {alone.length === 1 ? `“${alone[0].slice(0, 60)}” is alone on its line` : `${alone.length} lines have only one word`}. Add a comma and what else it is called.
        </p>
      )}
      <SaveRow dirty={dirty} busy={busy} onSave={save} />
    </div>
  );
}
