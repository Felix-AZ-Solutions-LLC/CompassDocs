"use client";

// One check per row (1.31.0): what it is, how it went, and the way out.

import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleMinus, XCircle } from "lucide-react";
import { Chip, type ChipTone } from "@/components/Chip";
import { useCanOpenSettings } from "@/components/SettingsLink";
import type { DiagnosticCheck } from "@/lib/diagnostics";
import type { FullStatus } from "@/lib/diag/shared";

export type Row = Pick<DiagnosticCheck, "key" | "label" | "detail" | "fix"> & { status: FullStatus; group?: string };

const LOOK: Record<FullStatus, { icon: React.ReactNode; tone: ChipTone; word: string }> = {
  pass: { icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden />, tone: "ok", word: "OK" },
  warn: { icon: <AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden />, tone: "warn", word: "Attention" },
  fail: { icon: <XCircle className="h-4 w-4 text-red-600" aria-hidden />, tone: "error", word: "Failing" },
  off: { icon: <CircleMinus className="h-4 w-4 text-slate-400" aria-hidden />, tone: "neutral", word: "Not set up" },
};

/** The way out of a row: a link to the page that fixes it, or plain text when the viewer (a delegated role) cannot open that section. */
function FixLink({ fix }: { fix: NonNullable<DiagnosticCheck["fix"]> }) {
  const can = useCanOpenSettings(fix.href);
  return can ? (
    <Link href={fix.href} className="link text-sm font-medium">
      {fix.label}
    </Link>
  ) : (
    <span className="text-sm font-medium text-slate-500">{fix.label}</span>
  );
}

export function CheckRows({ rows, withGroup = false }: { rows: readonly Row[]; withGroup?: boolean }) {
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((c) => (
        <li key={c.key} className="flex items-start gap-3 py-2.5">
          <span className="mt-0.5 shrink-0">{LOOK[c.status].icon}</span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-slate-800">{c.label}</span>
              <Chip tone={LOOK[c.status].tone}>{LOOK[c.status].word}</Chip>
              {withGroup && c.group && <span className="text-xs text-slate-500">{c.group}</span>}
            </div>
            <p className="mt-0.5 wrap-break-word text-sm text-slate-500">
              {c.detail}
              {c.fix && c.status !== "pass" && (
                <>
                  {" "}
                  <FixLink fix={c.fix} />
                </>
              )}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
