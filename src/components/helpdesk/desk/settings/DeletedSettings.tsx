"use client";

// "Recently deleted" under a list of desk settings (1.29.14; STYLEGUIDE
// §Desk settings, "Deleting a setting"): the macros, rules, request types,
// workflows or canned responses deleted in the last 30 days that this person
// may put back, closed until it is wanted and absent when there are none.
// And the notice after deleting one, with Undo.

import { useEffect, useState } from "react";
import { ChevronRight, Undo2 } from "lucide-react";
import { Button } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { RelativeTime } from "@/components/RelativeTime";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { DELETED_SETTING_DAYS, DELETED_SETTING_WORDS, type DeletedSetting, type DeletedSettingKind } from "@/lib/helpdesk/deleted-settings-shared";
import { getJson, listOf, sendJson } from "../api";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Deleted, with Undo: it comes back exactly as it was. `after` reloads the list. */
export function toastDeletedSetting(kind: DeletedSettingKind, title: string, kept: number | undefined, after: () => void): void {
  const text = `${title} is deleted. You can put it back for ${DELETED_SETTING_DAYS} days.`;
  if (!kept) {
    toast("ok", `${cap(DELETED_SETTING_WORDS[kind].one)} deleted.`);
    return;
  }
  toastUndo(text, () => fetch(`/api/helpdesk/admin/deleted/${kept}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo: true }) }), {
    done: `${title} is back, as it was.`,
    fallback: "Couldn't put it back. It's under Recently deleted.",
    after,
    refresh: false,
  });
}

export function DeletedSettings({ kind, when, onBack, className = "mt-6" }: { kind: DeletedSettingKind; /** The list above: read again when it changes. */ when: unknown; onBack: (id: number) => void; className?: string }) {
  const [rows, setRows] = useState<DeletedSetting[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [again, setAgain] = useState(0);
  const loaded = when !== null;
  useEffect(() => {
    if (!loaded) return;
    let on = true;
    // A list that can't be read is left out: the settings above it work without it.
    getJson(`/api/helpdesk/admin/deleted?kind=${kind}`)
      .then((d) => on && setRows(listOf<DeletedSetting>(d, "deleted")))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [kind, when, loaded, again]);

  async function putBack(r: DeletedSetting) {
    setBusy(r.id);
    try {
      const d = await sendJson<{ id: number; off?: boolean; slug?: string }>(`/api/helpdesk/admin/deleted/${r.id}`, "POST", {}, "Couldn't put it back.");
      toast("ok", [`${r.title} is back.`, d.off ? "It's switched off: turn it on when you're ready." : "", d.slug ? "Its address changed, because another has the old one now." : ""].filter(Boolean).join(" "));
      onBack(d.id);
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setBusy(null);
      setAgain((n) => n + 1);
    }
  }

  if (rows.length === 0) return null;
  const words = DELETED_SETTING_WORDS[kind];
  return (
    <details className={`group ${className}`}>
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md text-sm font-medium text-slate-600 hover:text-slate-900 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
        Recently deleted ({rows.length})
      </summary>
      <p className="mb-2 mt-1 text-xs text-slate-500">Deleted {words.many} are kept for {DELETED_SETTING_DAYS} days. They do nothing meanwhile.</p>
      <ul role="list" aria-label={`Recently deleted ${words.many}`} className={`${CARD_CLASS} divide-y divide-slate-100`}>
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
            <div className="min-w-0 flex-1 basis-32">
              <p className="text-sm font-medium text-slate-800 [overflow-wrap:anywhere]">{r.title}</p>
              <p className="text-xs text-slate-500">
                <RelativeTime value={r.deleted_at} />
                {r.deleted_by_name && ` by ${r.deleted_by_name}`} · {r.days_left} {r.days_left === 1 ? "day" : "days"} left
              </p>
            </div>
            <Button variant="secondary" size="sm" icon={<Undo2 />} busy={busy === r.id} onClick={() => putBack(r)}>
              Put back<span className="sr-only"> {r.title}</span>
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
