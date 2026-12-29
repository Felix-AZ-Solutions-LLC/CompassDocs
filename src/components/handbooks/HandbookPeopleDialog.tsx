"use client";

// Who still has to confirm a handbook, and who has (1.29.9): the names behind
// its "64% confirmed" bar, from the list and from the editor. Everything here
// is the route's answer (GET /api/handbooks/[id]/people, lib/handbook-people):
// whose names this viewer gets (everyone, or the people they lead), who they
// may remind now, and whether there is a CSV.

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { BellRing, Download, Search } from "lucide-react";
import { Button, buttonClass } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import { FormError, SectionEmpty, TextInput } from "@/components/form";
import { Modal } from "@/components/Modal";
import { Segmented } from "@/components/Segmented";
import { useFormatDate } from "@/components/SettingsProvider";
import { LoadingRow, busyClass } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import type { HandbookPeople, HandbookPerson } from "@/lib/handbook-people";
import { peopleLabel } from "@/lib/handbook-shared";

type Show = "waiting" | "confirmed";

export function HandbookPeopleDialog({
  handbook,
  onClose,
  onReminded,
}: {
  /** null while closed. */
  handbook: { id: number; title: string } | null;
  onClose: () => void;
  onReminded?: () => void;
}) {
  const titleId = useId();
  return (
    <Modal
      open={handbook !== null}
      onClose={onClose}
      labelledBy={titleId}
      className="flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-modal"
    >
      {handbook && <People key={handbook.id} handbook={handbook} titleId={titleId} onClose={onClose} onReminded={onReminded} />}
    </Modal>
  );
}

function People({ handbook, titleId, onClose, onReminded }: { handbook: { id: number; title: string }; titleId: string; onClose: () => void; onReminded?: () => void }) {
  const url = `/api/handbooks/${handbook.id}/people`;
  const [show, setShow] = useState<Show>("waiting");
  const [q, setQ] = useState("");
  const [data, setData] = useState<HandbookPeople | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | "all" | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    try {
      const res = await fetch(`${url}?${new URLSearchParams({ show, q })}`);
      const body = (await res.json().catch(() => ({}))) as HandbookPeople & { error?: string };
      if (mine !== latest.current) return;
      if (res.ok) {
        setData(body);
        setError("");
      } else setError(body.error || "Couldn't load the people.");
    } catch {
      if (mine === latest.current) setError("Couldn't load the people.");
    }
    if (mine === latest.current) setLoading(false);
  }, [url, show, q]);

  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  async function remind(person: HandbookPerson | null) {
    if (busy !== null || !data) return;
    if (!person) {
      const ok = await confirmDialog({
        title: `Remind ${peopleLabel(data.waiting)}?`,
        body: "Everyone who still has to confirm it gets a note by bell and email, as each has chosen. People reminded too recently are left out.",
        confirmLabel: "Remind them",
      });
      if (ok !== true) return;
    }
    setBusy(person?.id ?? "all");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(person ? { user_ids: [person.id] } : {}),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; reminded?: number };
      if (!res.ok) toast("error", body.error || "Couldn't send the reminder.");
      else if (person) toast("ok", `Reminded ${person.name}.`);
      else toast("ok", body.reminded ? `Reminding ${peopleLabel(body.reminded)}.` : "Everyone was reminded recently already.");
      onReminded?.();
      await load();
    } catch {
      toast("error", "Couldn't send the reminder.");
    }
    setBusy(null);
  }

  return (
    <>
      <div className="border-b border-slate-100 px-5 pt-5 pb-4">
        <h2 id={titleId} className="text-lg font-semibold [overflow-wrap:anywhere] text-slate-900">
          Who has to confirm {handbook.title}
        </h2>
        {data?.scope === "team" && <p className="mt-0.5 text-sm text-slate-500">The people in your groups.</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Segmented<Show>
            size="sm"
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { value: "waiting", label: data ? `Still to confirm · ${data.waiting}` : "Still to confirm" },
              { value: "confirmed", label: data ? `Confirmed · ${data.confirmed}` : "Confirmed" },
            ]}
          />
          <div className="relative min-w-40 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <TextInput type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder="Find a person…" aria-label="Find a person" className="pl-9" />
          </div>
        </div>
      </div>

      <div className={`min-h-32 flex-1 overflow-y-auto ${busyClass(loading && data !== null)}`} aria-busy={loading}>
        <FormError className="m-4">{error}</FormError>
        {data === null ? (
          !error && <LoadingRow className="py-6">Loading…</LoadingRow>
        ) : data.rows.length === 0 ? (
          <SectionEmpty className="px-5 py-6">
            {q.trim() ? "Nobody matches your search." : show === "waiting" ? "Everyone has confirmed it." : "Nobody has confirmed it yet."}
          </SectionEmpty>
        ) : (
          <ul aria-label={show === "waiting" ? "Still to confirm" : "Confirmed"} className="divide-y divide-slate-100">
            {data.rows.map((p) => (
              <PersonRow key={p.id} p={p} remind={data.can.remind && show === "waiting" ? () => void remind(p) : undefined} busy={busy === p.id} />
            ))}
          </ul>
        )}
        {data && data.total > data.rows.length && (
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            The first {data.rows.length} of {data.total.toLocaleString("en-US")}. Search to find someone else.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3">
        {data?.can.remind && data.waiting > 0 && (
          <Button size="sm" icon={<BellRing />} busy={busy === "all"} disabled={busy !== null} onClick={() => void remind(null)}>
            Remind everyone waiting
          </Button>
        )}
        {data?.can.csv && (
          <a href={`${url}?format=csv`} download className={buttonClass("secondary", "sm")}>
            <Download className="h-3.5 w-3.5" aria-hidden /> Download CSV
          </a>
        )}
        <Button variant="secondary" size="sm" onClick={onClose} className="ml-auto">
          Close
        </Button>
      </div>
    </>
  );
}

function PersonRow({ p, remind, busy }: { p: HandbookPerson; remind?: () => void; busy: boolean }) {
  const fmt = useFormatDate();
  const line = p.confirmed_at
    ? `Confirmed ${fmt.date(p.confirmed_at)}`
    : [p.earlier_at && `Confirmed an earlier edition on ${fmt.date(p.earlier_at)}`, p.reminded_at && `Reminded ${fmt.date(p.reminded_at)}`].filter(Boolean).join(" · ") || p.email || p.username;
  return (
    <li className="flex items-center gap-3 px-5 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-800">{p.name}</span>
        <span className="block truncate text-xs text-slate-500">{line}</span>
      </span>
      {remind && (
        // Not `disabled`: that would drop the focus of the button that was just
        // pressed, and its tooltip is the reason.
        <Button
          variant="secondary"
          size="sm"
          aria-disabled={!p.may_remind || busy || undefined}
          data-tt={p.why_not ?? undefined}
          data-tt-wrap={p.why_not ? "" : undefined}
          onClick={() => p.may_remind && !busy && remind()}
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
        >
          Remind
          <span className="sr-only">
            {" "}
            {p.name}
            {p.why_not && `. ${p.why_not}`}
          </span>
        </Button>
      )}
    </li>
  );
}
