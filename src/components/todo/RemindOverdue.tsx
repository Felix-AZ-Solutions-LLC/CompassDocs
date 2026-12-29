"use client";

// "Remind everyone overdue" (1.29.10): one button for a lead's own people or,
// on the program pages, for everyone. It asks first: how many people it
// would remind, who is left out and why, from the same rules the server
// sends by (lib/remind-overdue).

import { useId, useState } from "react";
import { BellRing, Send } from "lucide-react";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { FormError } from "@/components/form";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { useFormatDate } from "@/components/SettingsProvider";
import type { RemindKind, RemindPreview, RemindScope } from "@/lib/remind-overdue";

const OF: Record<RemindKind, string> = { policy: "policies", training: "training" };
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const LOAD_FAILED = "Couldn't look up who is overdue.";
const SEND_FAILED = "Couldn't send the reminders.";
/** Names shown before "and 12 more". */
const SHOWN = 8;

async function ask<T>(res: Promise<Response>, fallback: string): Promise<T> {
  const r = await res;
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw new Error(d?.error || fallback);
  return d as T;
}

export function RemindOverdue({
  kinds,
  scope,
  onSent,
  size = "md",
}: {
  /** What this person may remind about here, each by its own rule. */
  kinds: RemindKind[];
  scope: RemindScope;
  onSent?: () => void;
  size?: "sm" | "md";
}) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ kind: RemindKind; preview: RemindPreview }[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!kinds.length) return null;

  async function start() {
    setOpen(true);
    setFound(null);
    setError("");
    try {
      setFound(
        await Promise.all(
          kinds.map(async (kind) => ({ kind, preview: await ask<RemindPreview>(fetch(`/api/todo/remind-overdue?kind=${kind}&scope=${scope}`), LOAD_FAILED) }))
        )
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : LOAD_FAILED);
    }
  }

  const going = (found ?? []).filter((f) => f.preview.items > 0);
  const names = new Set(going.flatMap((f) => f.preview.people.map((p) => p.name)));
  const total = going.reduce((n, f) => n + f.preview.people.length, 0);
  const leftOut = (found ?? []).some((f) => f.preview.left_out.length > 0);

  async function send() {
    if (busy || !going.length) return;
    setBusy(true);
    setError("");
    let sent = 0;
    try {
      for (const { kind } of going) {
        const r = await ask<{ people: number }>(
          fetch("/api/todo/remind-overdue", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, scope }) }),
          SEND_FAILED
        );
        sent += r.people;
      }
      setOpen(false);
      toast("ok", sent ? `Reminders are on their way: ${going.length === 1 ? people(sent) : `${sent} reminders`}.` : "Someone reminded them a moment ago, so nothing was sent.");
    } catch (e) {
      setError(e instanceof Error ? e.message : SEND_FAILED);
    }
    setBusy(false);
    onSent?.();
  }

  return (
    <>
      <Button variant="secondary" size={size} icon={<BellRing />} onClick={() => void start()} data-tt="Shows who gets one before anything is sent" className="print:hidden">
        Remind everyone overdue
      </Button>
      <Modal open={open} onClose={() => !busy && setOpen(false)} labelledBy={titleId} className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl border border-slate-200 bg-surface p-5 shadow-modal">
        <h2 id={titleId} className="text-base font-semibold text-slate-900">
          Remind everyone overdue
        </h2>
        <div className="mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto text-sm text-slate-600" role="status">
          {!found && !error && <LoadingRow className="py-6" />}
          {found && going.length === 0 && (
            <p>{leftOut ? "Everyone overdue was reminded lately, so nobody gets another one now." : scope === "team" ? "Nobody on your team is overdue." : "Nobody is overdue."}</p>
          )}
          {going.map(({ kind, preview: p }) => (
            <section key={kind}>
              <h3 className="font-semibold text-slate-800">
                {people(p.people.length)} about {OF[kind]}
              </h3>
              <ul className="mt-1 space-y-0.5">
                {p.people.slice(0, SHOWN).map((x, i) => (
                  <li key={i} className="break-words">
                    <span className="font-medium text-slate-700">{x.name}</span>: {x.titles.slice(0, 3).join(", ")}
                    {x.titles.length > 3 && ` and ${x.titles.length - 3} more`}
                  </li>
                ))}
                {p.people.length > SHOWN && <li>and {p.people.length - SHOWN} more</li>}
              </ul>
            </section>
          ))}
          {leftOut && <LeftOut found={found!} />}
          {found && scope === "team" && kinds.includes("policy") && <p className="text-xs text-slate-500">Only policies you can open yourself are counted.</p>}
        </div>
        <FormError>{error}</FormError>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            {found && !going.length ? "Close" : "Cancel"}
          </Button>
          {error && !found ? (
            <Button onClick={() => void start()}>Try again</Button>
          ) : (
            going.length > 0 && (
              <Button icon={<Send />} busy={busy} onClick={() => void send()} data-autofocus>
                {names.size === total ? `Remind ${people(total)}` : `Send ${total} reminders`}
              </Button>
            )
          )}
        </div>
      </Modal>
    </>
  );
}

function LeftOut({ found }: { found: { kind: RemindKind; preview: RemindPreview }[] }) {
  const fmt = useFormatDate();
  const rows = found.flatMap((f) => f.preview.left_out);
  return (
    <section>
      <h3 className="font-semibold text-slate-800">Left out</h3>
      <ul className="mt-1 space-y-0.5">
        {rows.slice(0, SHOWN).map((r, i) => (
          <li key={i} className="break-words">
            <span className="font-medium text-slate-700">{r.name}</span>, {r.title}: {r.why.charAt(0).toLowerCase() + r.why.slice(1)}
            {r.again_at && ` (again from ${fmt.date(r.again_at)})`}
          </li>
        ))}
        {rows.length > SHOWN && <li>and {rows.length - SHOWN} more</li>}
      </ul>
    </section>
  );
}
