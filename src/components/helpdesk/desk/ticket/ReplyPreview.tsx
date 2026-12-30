"use client";

// Preview in the reply box (1.29.8): what the customer gets. The email is the
// server's own render of the mail this reply would send (POST …/reply-preview),
// in the frame the email templates use; the files that go with it are named
// under it. An internal note, and a ticket whose requester has no address,
// show the text as the ticket shows it.

import { useEffect, useId, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { EmailPreview } from "@/components/email-templates/EmailPreview";
import { MarkdownView } from "@/components/MarkdownView";
import { Modal } from "@/components/Modal";
import type { HdAttachment } from "@/lib/helpdesk/types";
import { sendJson } from "../api";

export function ReplyPreview({ number, body, files, internal, onClose }: { number: number; body: string; files: HdAttachment[]; internal: boolean; onClose: () => void }) {
  const titleId = useId();
  const [mail, setMail] = useState<{ to: string | null; subject: string; html: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (internal) return;
    let live = true;
    sendJson<{ to: string | null; subject: string; html: string }>(`/api/helpdesk/tickets/${number}/reply-preview`, "POST", { body }, "Couldn't make the preview.").then(
      (r) => live && setMail(r),
      (e: Error) => live && setError(e.message)
    );
    return () => {
      live = false;
    };
  }, [number, body, internal]);
  const plain = internal || (mail !== null && !mail.to);
  return (
    <Modal open onClose={onClose} labelledBy={titleId} className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-surface shadow-modal">
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold text-slate-900">
            Preview
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {internal
              ? "Your note, as other agents read it. The customer never sees it."
              : plain
                ? "The requester has no email address on this ticket, so nothing is emailed. This is your reply as the ticket shows it."
                : `The email your reply sends${mail?.to ? ` to ${mail.to}` : ""}. Nothing has been sent yet.`}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" data-tt="Close" data-tt-align="end" className={iconButtonClass("quiet", "sm", "-mr-1 -mt-1")}>
          <X aria-hidden />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto p-5" data-testid="reply-preview" tabIndex={0} role="group" aria-labelledby={titleId}>
        {plain ? (
          <div className="rounded-lg border border-slate-200 px-4 py-3">
            <MarkdownView content={body} headingOffset={2} />
          </div>
        ) : (
          <EmailPreview subject={mail?.subject ?? null} html={mail?.html ?? null} loading={false} error={error} heading="Email" label="The email your reply sends" />
        )}
        {files.length > 0 && (
          <div className="mt-3 text-sm text-slate-600">
            <p>{plain ? "With it:" : "With it, on the ticket. Files aren't added to the email itself:"}</p>
            <ul className="mt-1 flex flex-wrap gap-2">
              {files.map((f) => (
                <li key={f.id} className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700">
                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                  <span className="truncate">{f.name}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
