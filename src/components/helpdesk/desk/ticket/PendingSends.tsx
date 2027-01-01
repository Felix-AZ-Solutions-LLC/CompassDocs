"use client";

// Beside the reply box, where the reply will land (1.29.8, lib/helpdesk/undo-send; 1.39.3 under it with the newest first): a reply on its way
// out, anyone's, with Undo on your own; and your own that didn't go out,
// with the reason, to put back in the box or let go of.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Send } from "lucide-react";
import { Button } from "@/components/Button";
import { toast } from "@/components/Toasts";
import type { HdPendingSend } from "@/lib/helpdesk/undo-send-shared";
import { sendJson } from "../api";
import { useDeskMe } from "../me";
import { takeBack } from "./undo-send";

/** 1.30.0: Log contact is "logged", not sent. */
const WHAT = { public: "reply", internal: "note", solve: "solve" } as const;

export function PendingSends({ list, onChanged }: { list: HdPendingSend[]; onChanged: () => void }) {
  const me = useDeskMe();
  const router = useRouter();
  const [busy, setBusy] = useState(0);
  // It has gone by then: read the ticket again.
  const next = list.filter((p) => p.state !== "failed").map((p) => p.ms_left);
  const wait = next.length ? Math.min(...next) + 1500 : null;
  useEffect(() => {
    if (wait === null) return;
    const t = setTimeout(onChanged, wait);
    return () => clearTimeout(t);
    // A new answer from the server is a new list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);

  async function run(p: HdPendingSend, put: boolean) {
    setBusy(p.id);
    try {
      if (put) await takeBack(me.id, p.id, null, (href) => router.push(href));
      else await sendJson(`/api/helpdesk/pending-sends/${p.id}`, "DELETE", undefined, "Couldn't discard it.");
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setBusy(0);
      onChanged();
    }
  }

  return (
    <ul aria-label="On their way" className="space-y-2" data-testid="pending-sends">
      {list.map((p) => {
        const mine = p.user_id === me.id;
        const failed = p.state === "failed";
        const solve = p.kind === "solve";
        const title = p.contact
          ? failed
            ? "Your contact wasn't logged."
            : `${mine ? "Your" : `${p.name}'s`} contact is about to be logged.`
          : failed
          ? solve
            ? "This ticket wasn't solved."
            : `Your ${WHAT[p.kind]} wasn't sent.`
          : solve
            ? mine
              ? "You're solving this ticket."
              : `${p.name} is solving this ticket.`
            : `${mine ? "Your" : `${p.name}'s`} ${WHAT[p.kind]} is about to go out.`;
        return (
          <li key={p.id} className={`rounded-xl border px-3 py-2 text-sm ${failed ? "notice-error" : "border-slate-200 bg-slate-50 text-slate-600"}`} data-state={p.state}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {failed ? <CircleAlert className="h-4 w-4 shrink-0" aria-hidden /> : <Send className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
              <p className="min-w-0 flex-1">
                <span className="font-semibold">{title}</span> {failed && p.error}
              </p>
              {mine && !failed && p.state === "waiting" && (
                <Button variant="secondary" size="sm" busy={busy === p.id} onClick={() => void run(p, true)}>
                  Undo
                </Button>
              )}
              {mine && failed && !solve && (
                <Button variant="secondary" size="sm" busy={busy === p.id} onClick={() => void run(p, true)}>
                  Put it back in the box
                </Button>
              )}
              {mine && failed && (
                <Button variant="ghost" size="sm" disabled={busy === p.id} onClick={() => void run(p, false)}>
                  {solve ? "Dismiss" : "Discard"}
                </Button>
              )}
            </div>
            {p.body && <p className="mt-1 line-clamp-2 whitespace-pre-line break-words pl-7 text-slate-600">{p.body}</p>}
          </li>
        );
      })}
    </ul>
  );
}
