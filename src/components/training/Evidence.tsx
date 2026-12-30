"use client";

// Training › Evidence: point-in-time snapshots and the one-click audit package.

import { useCallback, useEffect, useState } from "react";
import { Camera, Download, Package } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { SectionEmpty } from "@/components/form";
import { Spinner } from "@/components/Spinner";
import { onError, onNotice, useFmtDay } from "./shared";

interface SnapshotMeta {
  id: number;
  taken_at: string;
  kind: string;
  period: string;
  taken_by: string;
  sha256: string;
}

export function TrainingEvidence() {
  const fmtDay = useFmtDay();
  const [snapshots, setSnapshots] = useState<SnapshotMeta[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const d = await fetch("/api/training/snapshots").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (d) setSnapshots(d.snapshots);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function take() {
    setBusy(true);
    const res = await fetch("/api/training/snapshots", { method: "POST" });
    const d = (await res.json().catch(() => ({}))) as { error?: string; sha256?: string };
    if (!res.ok) onError(d.error || "Could not take the snapshot.");
    else onNotice(`Snapshot stored — SHA-256 ${String(d.sha256 ?? "").slice(0, 12)}…`);
    setBusy(false);
    await load();
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <Camera className="h-4 w-4 text-compass-600" /> Evidence
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            A snapshot is taken automatically every month; each stores the exact records with a
            SHA-256 an auditor can verify. The audit package bundles everything as one ZIP.
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <button
            onClick={() => void take()}
            disabled={busy}
            className={buttonClass("secondary")}
          >
            {busy ? <Spinner /> : <Camera className="h-4 w-4" />}
            Take snapshot now
          </button>
          <a
            href="/api/training/audit-package"
            className={buttonClass("primary")}
          >
            <Package className="h-4 w-4" /> Audit package (ZIP)
          </a>
        </div>
      </div>
      {snapshots?.length === 0 && <SectionEmpty className="mt-3">No snapshots yet. The first one is taken at the end of the month.</SectionEmpty>}
      {snapshots && snapshots.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-100">
          {snapshots.slice(0, 8).map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-sm">
              <span
                className={`rounded-full px-2 py-0.5 text-2xs font-medium ${
                  s.kind === "monthly" ? "bg-compass-50 text-compass-700" : "bg-slate-100 text-slate-500"
                }`}
              >
                {s.kind === "monthly" ? s.period : "manual"}
              </span>
              <span className="text-xs text-slate-500">{fmtDay(s.taken_at)}</span>
              {s.taken_by && s.taken_by !== "scheduled" && (
                <span className="text-xs text-slate-500">by {s.taken_by}</span>
              )}
              <code className="min-w-0 flex-1 truncate text-right text-2xs text-slate-500" title={s.sha256}>
                {s.sha256.slice(0, 16)}…
              </code>
              <a
                href={`/api/training/snapshots/${s.id}`}
                data-tt="Download snapshot JSON"
                aria-label={`Download snapshot ${s.id}`}
                className="inline-flex items-center rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
              </a>
            </li>
          ))}
          {snapshots.length > 8 && (
            <li className="px-3 py-1.5 text-xs text-slate-500">
              {snapshots.length - 8} older snapshots are included in the audit package.
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

