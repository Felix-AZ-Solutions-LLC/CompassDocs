"use client";

// Merge tickets (1.19.1, agent V2; mock-up #2). One dialog on the house
// Modal, opened from the queue's bulk bar ("Merge…", two or more selected)
// or from a ticket's "…" menu ("Merge into another ticket…", which first
// finds the other ticket). The agent picks the ticket to keep from stacked
// radio cards (the oldest is chosen first); a "What happens" card says
// what the server will do; "Tell the requesters" previews the note they
// get. The primary says what it does ("Merge into #1049"). The server's
// refusals (a workflow, another team, an earlier merge) show under the
// cards with the ticket each one is about.

import { useEffect, useMemo, useState } from "react";
import { GitMerge, TriangleAlert } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { EYEBROW_TEXT } from "@/components/Heading";
import { FormError } from "@/components/form";
import { toast } from "@/components/Toasts";
import { HD_STATUS_LABEL } from "@/lib/helpdesk/types";
import { crossRequesterWarning, listNames, listNumbers, mergedNote, MERGE_MAX, type CrossRequesterWarning } from "@/lib/helpdesk/merge-shared";
import { compactDue } from "../ui";
import { TicketFinder, type FoundTicket } from "../TicketFinder";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";

export type MergeCandidate = FoundTicket;

interface Refusal {
  number: number;
  reason: string;
}

export function MergeDialog({
  open,
  onClose,
  tickets,
  findOther,
  onMerged,
}: {
  open: boolean;
  onClose: () => void;
  /** The tickets to merge (the bulk bar's selection), or the one ticket the "…" menu was opened on. */
  tickets: MergeCandidate[];
  /** From a ticket: find the other ticket first. */
  findOther?: boolean;
  onMerged: (keep: number, merged: number[]) => void;
}) {
  const [picked, setPicked] = useState<MergeCandidate | null>(null);
  // Oldest first, as the conversations will read once merged.
  const all = useMemo(
    () =>
      (picked ? [picked, ...tickets.filter((t) => t.number !== picked.number)] : [...tickets]).sort(
        (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.number - b.number
      ),
    [tickets, picked]
  );
  const oldest = useMemo(
    () => (all.length ? all.reduce((a, b) => (Date.parse(a.created_at) <= Date.parse(b.created_at) ? a : b)).number : null),
    [all]
  );
  const [keep, setKeep] = useState<number | null>(null);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refusals, setRefusals] = useState<Refusal[]>([]);

  useEffect(() => {
    if (!open) return;
    setPicked(null);
    setNotify(true);
    setError("");
    setRefusals([]);
    setBusy(false);
  }, [open]);
  // From a ticket the found one is kept by default; from the queue, the oldest.
  useEffect(() => setKeep(findOther && picked ? picked.number : oldest), [oldest, picked, findOther]);

  const keepT = all.find((t) => t.number === keep) ?? null;
  const others = all.filter((t) => t.number !== keep);
  const ccNames = [...new Set(others.filter((t) => t.requester_name && (t.requester_id === null || t.requester_id !== keepT?.requester_id)).map((t) => t.requester_name))];
  const ready = !!keepT && others.length > 0 && others.length <= MERGE_MAX;

  // 1.20.27 (security review app H2): tickets from different people. Worked
  // out here at once from what the queue knows, then confirmed by the
  // server, which also compares email addresses (a preview changes nothing).
  const othersKey = others.map((t) => t.number).join(",");
  const localCross = useMemo(
    // The queue has no addresses: a requester without an account is told apart by name until the server answers.
    () => (keepT && others.length ? crossRequesterWarning(asParty(keepT), others.map(asParty)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keepT?.number, othersKey]
  );
  const [serverCross, setServerCross] = useState<{ key: string; warning: CrossRequesterWarning | null } | null>(null);
  const crossKey = `${keepT?.number ?? ""}|${othersKey}`;
  const cross = serverCross && serverCross.key === crossKey ? serverCross.warning : localCross;
  useEffect(() => {
    if (!open || !ready || !keepT) return;
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      fetch("/api/helpdesk/tickets/merge", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ keep: keepT.number, merge: othersKey.split(",").map(Number), preview: true }),
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && "cross_requester" in d) setServerCross({ key: crossKey, warning: d.cross_requester ?? null });
        })
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ready, crossKey]);

  async function submit() {
    if (!ready || !keepT || busy) return;
    setBusy(true);
    setError("");
    setRefusals([]);
    try {
      // A plain fetch: a refusal carries one reason per ticket (refusals[]).
      const res = await fetch("/api/helpdesk/tickets/merge", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ keep: keepT.number, merge: others.map((t) => t.number), notify }),
      });
      const r = (await res.json().catch(() => ({}))) as { keep?: number; merged?: number[]; already?: boolean; error?: string; refusals?: Refusal[] };
      if (!res.ok) {
        setError(r.error || "Couldn't merge the tickets.");
        setRefusals(Array.isArray(r.refusals) ? r.refusals : []);
        return;
      }
      const kept = r.keep ?? keepT.number;
      toast("ok", r.already ? `Already merged into #${kept}.` : `Merged ${listNumbers(r.merged ?? [])} into #${kept}.`);
      onMerged(kept, r.merged ?? []);
    } catch {
      setError("Couldn't merge the tickets. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const title = findOther && !picked ? `Merge #${tickets[0]?.number} into another ticket` : `Merge ${all.length} tickets`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="merge-title"
      describedBy="merge-lede"
      className="max-h-[calc(100vh-2rem)] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal"
    >
      <h2 id="merge-title" className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <GitMerge className="h-4.5 w-4.5 text-slate-700" aria-hidden />
        {title}
      </h2>
      <p id="merge-lede" className="mt-1 text-sm text-slate-600">
        Pick the ticket to keep. The others close as merged, with a link to it, and their messages, attachments and people move across.
      </p>

      {findOther && <TicketFinder
          label="The other ticket"
          help="Tickets in your queues; closed ones can't be merged into."
          empty="No open ticket matches that."
          chosen="With"
          exclude={tickets.map((t) => t.number)}
          accept={(t) => t.status !== "closed" && !t.in_workflow}
          picked={picked}
          onPick={setPicked}
        />}

      {all.length > 1 && (
        <div
          role="radiogroup"
          aria-label="The ticket to keep"
          className="mt-4 space-y-2"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
        >
          {all.map((t) => {
            const checked = t.number === keep;
            const id = `merge-keep-${t.number}`;
            const sla = t.sla_state === "breached" && t.due_label ? `SLA ${compactDue(t.due_label).toLowerCase()}` : "";
            const facts = [t.requester_name, HD_STATUS_LABEL[t.status], t.number === oldest && all.length > 1 ? "oldest" : "", sla].filter(Boolean);
            return (
              <label
                key={t.number}
                className={`flex cursor-pointer gap-3 rounded-lg border p-3 transition ${
                  checked ? "border-compass-300 dark:border-compass-500 bg-compass-50/60" : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="merge-keep"
                  checked={checked}
                  onChange={() => setKeep(t.number)}
                  aria-labelledby={`${id}-l`}
                  aria-describedby={`${id}-d`}
                  data-autofocus={checked ? "" : undefined}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-compass-600"
                />
                <span className="min-w-0">
                  <span id={`${id}-l`} className="block text-sm font-medium text-slate-800">
                    {ticketRef(t)} {t.subject}
                  </span>
                  <span id={`${id}-d`} className="mt-0.5 block text-xs text-slate-500">
                    {facts.join(" · ")}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      )}

      {ready && keepT && cross && (
        <div className="notice-warn mt-4 rounded-lg border px-3 py-2 text-sm" data-testid="merge-cross-requester">
          <p className="flex items-start gap-2 font-medium">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{cross.text}</span>
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-10 text-xs">
            {cross.requesters.map((r) => (
              <li key={`${r.name}|${r.email}|${r.numbers.join(",")}`}>
                {r.name}
                {r.email.includes("@") && r.email !== r.name ? ` (${r.email})` : ""}: {listNumbers(r.numbers)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {ready && keepT && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-canvas px-4 py-3">
          <h3 className={EYEBROW_TEXT}>What happens</h3>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">
            <li>{ticketRef(keepT)} keeps its number, SLA and assignee; the conversations appear in it in time order.</li>
            {ccNames.length > 0 && (
              <li>
                {listNames(ccNames)} {ccNames.length === 1 ? "is" : "are"} added as {ccNames.length === 1 ? "a CC" : "CCs"} on {ticketRef(keepT)}.
              </li>
            )}
            <li>
              {listNumbers(others.map((t) => t.number))} close{others.length === 1 ? "s" : ""} as <b className="font-semibold">Merged into {ticketRef(keepT)}</b>.
            </li>
          </ul>
        </div>
      )}

      {ready && keepT && (
        <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-compass-600" />
          <span>
            Tell the requesters, with a link to {ticketRef(keepT)}
            <span className="mt-0.5 block text-xs text-slate-500">&ldquo;{mergedNote(keepT.number)}&rdquo;</span>
          </span>
        </label>
      )}

      <FormError className="mt-3">
        {error && (
          <>
            {error}
            {refusals.length > 1 && (
              <ul className="mt-1 list-disc pl-5">
                {refusals.map((r) => (
                  <li key={r.number}>{r.reason}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </FormError>

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button icon={<GitMerge />} busy={busy} disabled={!ready} onClick={() => void submit()}>
          {keepT && ready ? `Merge into ${ticketRef(keepT)}` : "Merge"}
        </Button>
      </div>
    </Modal>
  );
}

/** A queue row as the merge warning compares it: an account by its id, anyone else by name (the queue carries no addresses). */
function asParty(t: MergeCandidate) {
  return { number: t.number, requester_id: t.requester_id, requester_name: t.requester_name, requester_email: t.requester_id ? null : t.requester_name.trim().toLowerCase() || null };
}
