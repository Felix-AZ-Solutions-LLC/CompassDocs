"use client";

// Settings → System → Diagnostics. The quick checks come with the page;
// Run full check (1.31.0, lib/diag) asks everything, keeps the answer as a
// report and offers it to support. Problems first, then every group.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, RefreshCw, Send } from "lucide-react";
import { Button, buttonClass, iconButtonClass } from "@/components/Button";
import { Card } from "@/components/Card";
import { Chip } from "@/components/Chip";
import { CopyButton } from "@/components/CopyButton";
import { FormError, SectionEmpty } from "@/components/form";
import { RelativeTime } from "@/components/RelativeTime";
import { CheckRows, type Row } from "@/components/diagnostics/CheckRows";
import { SendReport, type SendTarget } from "@/components/diagnostics/SendReport";
import { browserFacts } from "@/components/diagnostics/browser-checks";
import { CHECK_GROUPS, summaryLine, type CheckSummary, type FullCheck, type ReportListItem } from "@/lib/diag/shared";
import type { RecentEvent } from "@/lib/diag/journal";
import type { DiagnosticCheck } from "@/lib/diagnostics";

interface Result {
  id: string;
  created_at: string;
  took_ms: number;
  summary: CheckSummary;
  checks: FullCheck[];
}

function SummaryChips({ s }: { s: CheckSummary }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {s.fail > 0 && <Chip tone="error">{s.fail} failing</Chip>}
      {s.warn > 0 && <Chip tone="warn">{s.warn} to look at</Chip>}
      <Chip tone="ok">{s.pass} OK</Chip>
      {s.off > 0 && <Chip>{s.off} not set up</Chip>}
    </span>
  );
}

function FullResult({ result }: { result: Result }) {
  const wrong = result.checks.filter((c) => c.status === "fail" || c.status === "warn").sort((a, b) => Number(b.status === "fail") - Number(a.status === "fail"));
  return (
    <div className="space-y-4">
      {wrong.length ? <CheckRows rows={wrong} withGroup /> : <p className="notice-ok rounded-lg border px-3 py-2 text-sm">No check found a problem.</p>}
      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {CHECK_GROUPS.map((g) => {
          const rows = result.checks.filter((c) => c.group === g);
          if (!rows.length) return null;
          const bad = rows.filter((r) => r.status === "fail" || r.status === "warn").length;
          return (
            <details key={g}>
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700">
                {g} <span className="font-normal text-slate-500">{bad ? `${bad} of ${rows.length} to look at` : `${rows.length} checked`}</span>
              </summary>
              <div className="border-t border-slate-100 px-3">
                <CheckRows rows={rows} />
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}

export function DiagnosticsPanel({
  initial,
  errors,
  reports,
  supportEmail,
  myEmail,
  command,
}: {
  initial: DiagnosticCheck[];
  errors: RecentEvent[];
  reports: ReportListItem[];
  supportEmail: string;
  myEmail: string;
  /** The same check from the server's own command line; null in CompassDocs Cloud. */
  command: string | null;
}) {
  const router = useRouter();
  const [result, setResult] = useState<Result | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState<SendTarget | null>(null);

  async function run() {
    setRunning(true);
    setError("");
    try {
      const browser = await browserFacts().catch(() => null);
      const res = await fetch("/api/admin/diagnostics/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ browser }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "The check could not be run.");
      setResult(body.report);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check could not be run.");
    } finally {
      setRunning(false);
    }
  }

  const file = (id: string) => `/api/admin/diagnostics/reports/${id}`;
  return (
    <div className="space-y-4">
      <Card
        title="Diagnostics"
        description="Run the full check to look at the server, database, files, email, sign-in, background work, helpdesk, integrations and this browser. The result becomes a report you can send to support."
        actions={
          <Button onClick={run} busy={running} icon={<RefreshCw />}>
            {running ? "Checking…" : result ? "Run again" : "Run full check"}
          </Button>
        }
      >
        <FormError className="mb-3">{error}</FormError>
        <p className="sr-only" role="status">
          {running ? "Checking" : result ? summaryLine(result.summary) : ""}
        </p>
        {result ? (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <span className="font-mono text-xs">{result.id}</span>
                <SummaryChips s={result.summary} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a href={file(result.id)} download className={buttonClass("secondary", "sm")}>
                  <Download className="h-3.5 w-3.5" aria-hidden /> Download
                </a>
                <Button size="sm" icon={<Send />} onClick={() => setSending(result)}>
                  Send to support
                </Button>
              </div>
            </div>
            <FullResult result={result} />
          </>
        ) : (
          <CheckRows rows={initial.map((c): Row => ({ ...c, status: c.status }))} />
        )}
      </Card>

      <Card title="Recent errors" description="What the server and people's browsers ran into in the last 7 days, counted. Kept 30 days, without names.">
        {errors.length ? (
          <ul className="divide-y divide-slate-100">
            {errors.map((e) => (
              <li key={e.fingerprint} className="py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Chip tone={e.level === "error" ? "error" : "warn"}>{e.level === "error" ? "Error" : "Warning"}</Chip>
                  <span>
                    {e.source === "browser" ? "Browser" : "Server"}
                    {e.tag ? `, ${e.tag}` : ""}
                  </span>
                  <span>{e.count === 1 ? "Once" : `${e.count.toLocaleString("en-US")} times`}</span>
                  <RelativeTime value={e.last_at} />
                </div>
                {e.stack ? (
                  <details className="mt-1">
                    <summary className="cursor-pointer wrap-break-word text-sm text-slate-700">{e.message}</summary>
                    <pre tabIndex={0} aria-label="Where it happened" className="mt-1 max-h-48 overflow-auto rounded-md bg-slate-50 p-2 font-mono text-xs text-slate-600">
                      {e.stack}
                    </pre>
                  </details>
                ) : (
                  <p className="mt-1 wrap-break-word text-sm text-slate-700">{e.message}</p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <SectionEmpty>No errors in the last 7 days.</SectionEmpty>
        )}
      </Card>

      {reports.length > 0 && (
        <Card title="Reports" description="The last ten are kept.">
          <ul className="divide-y divide-slate-100">
            {reports.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono text-xs text-slate-700">{r.id}</span>
                    <SummaryChips s={r.summary} />
                  </div>
                  <p className="mt-0.5 wrap-break-word text-sm text-slate-500">
                    <RelativeTime value={r.created_at} />
                    {r.by && `, by ${r.by}`}
                    {r.sent_to && (
                      <>
                        . Sent to {r.sent_to} <RelativeTime value={r.sent_at!} />
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <a href={file(r.id)} download className={iconButtonClass()} data-tt="Download" aria-label={`Download report ${r.id}`}>
                    <Download aria-hidden />
                  </a>
                  <button type="button" className={iconButtonClass()} data-tt="Send to support" aria-label={`Send report ${r.id} to support`} onClick={() => setSending(r)}>
                    <Send aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {command && (
        <Card title="If CompassDocs won't start" description="Run this on the server, in the folder with your docker-compose file. It checks the settings, the database, the key, the folders and the network, and prints what is wrong. Add --json for a file you can send.">
          <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3">
            <code className="min-w-0 flex-1 wrap-break-word font-mono text-xs text-slate-700">{command}</code>
            <CopyButton text={command} iconOnly />
          </div>
        </Card>
      )}

      {sending && <SendReport report={sending} supportEmail={supportEmail} myEmail={myEmail} onClose={() => setSending(null)} onSent={() => router.refresh()} />}
    </div>
  );
}
