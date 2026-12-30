"use client";

// Send a diagnostics report to support (1.31.0): the address is filled in,
// what happened is asked, and the file can be read first. When this
// workspace can't send email, the file and an email of your own are the way.

import { useState } from "react";
import { Download, Send } from "lucide-react";
import { Button, buttonClass } from "@/components/Button";
import { Field, FormError, Textarea, TextInput } from "@/components/form";
import { CardTitle } from "@/components/Heading";
import { Modal } from "@/components/Modal";
import { toast } from "@/components/Toasts";
import { summaryLine, type CheckSummary } from "@/lib/diag/shared";

export interface SendTarget {
  id: string;
  summary: CheckSummary;
}

export function SendReport({ report, supportEmail, myEmail, onClose, onSent }: { report: SendTarget; supportEmail: string; myEmail: string; onClose: () => void; onSent: () => void }) {
  const [to, setTo] = useState(supportEmail);
  const [replyTo, setReplyTo] = useState(myEmail);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [text, setText] = useState<string | null>(null);
  const file = `/api/admin/diagnostics/reports/${report.id}`;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${file}/send`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to, reply_to: replyTo, note }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return setError({ text: body.error ?? "The report could not be sent.", field: body.field });
      toast("ok", `Report ${report.id} sent to ${to}.`);
      onSent();
      onClose();
    } catch {
      setError({ text: "The server could not be reached. Download the report and send it from your own email." });
    } finally {
      setBusy(false);
    }
  }

  async function read() {
    if (text !== null) return;
    const res = await fetch(`${file}?view=1`).catch(() => null);
    setText(res?.ok ? await res.text() : "The report could not be opened.");
  }

  const general = error && !error.field;
  return (
    <Modal open onClose={onClose} labelledBy="send-report-title" closeOnBackdrop={false} className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-xl">
      <form onSubmit={send}>
        <CardTitle id="send-report-title">Send to support</CardTitle>
        <p className="mb-4 mt-1 text-sm text-slate-500">
          Report {report.id}: {summaryLine(report.summary)}.
        </p>
        <div className="space-y-4">
          <Field label="What is going wrong?" help="What you did, what you expected, and when it started.">
            <Textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} data-autofocus />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Send to" error={error?.field === "to" ? error.text : undefined}>
              <TextInput type="email" value={to} onChange={(e) => setTo(e.target.value)} required />
            </Field>
            <Field label="Answer me at" error={error?.field === "reply_to" ? error.text : undefined}>
              <TextInput type="email" value={replyTo} onChange={(e) => setReplyTo(e.target.value)} required />
            </Field>
          </div>
          <details className="rounded-lg border border-slate-200" onToggle={(e) => e.currentTarget.open && void read()}>
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700">See what is in the file</summary>
            <div className="border-t border-slate-100 px-3 py-2">
              <p className="text-sm text-slate-500">This site&rsquo;s address and license number, check results, versions, server and database figures, errors, which settings are on, and counts of everything stored and done. No document or ticket text, no names of people, no passwords.</p>
              <pre tabIndex={0} aria-label="The report's text" className="mt-2 max-h-64 overflow-auto rounded-md bg-slate-50 p-2 font-mono text-xs text-slate-700">{text ?? "Loading…"}</pre>
            </div>
          </details>
          {general && (
            <FormError>
              {error.text} Download the report and send it from your own email instead.
            </FormError>
          )}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <a href={file} download className={buttonClass("ghost", "md", "mr-auto")}>
            <Download className="h-4 w-4" aria-hidden /> Download
          </a>
          <Button variant="secondary" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy} icon={<Send />}>
            Send report
          </Button>
        </div>
      </form>
    </Modal>
  );
}
