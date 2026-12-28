"use client";

// One message as its requester reads it, in Get help and in the customer
// portal: the text as Markdown, as the desk shows it, and an email they sent
// themselves as they sent it (the desk's in-place view, ../desk/ticket/
// InlineEmail, from lib/helpdesk/email-html-own's routes), with the same
// "Plain text" / "Formatted" switch. `header` is the caller's line of who
// and when.

import type { ReactNode } from "react";
import { MarkdownView } from "@/components/MarkdownView";
import { listedFiles } from "@/lib/helpdesk/conversation-shared";
import { OWN_EMAIL_BASE, PORTAL_EMAIL_BASE } from "@/lib/helpdesk/email-html-shared";
import type { HdAttachment } from "@/lib/helpdesk/types";
import { useInlineEmail } from "../desk/ticket/InlineEmail";
import { AttachmentLinks } from "./attachments";

export function RequestMessage({ id, body, original, author, files, header, where, className = "" }: {
  id: number;
  body: string;
  /** Their own email, with a formatted version. */
  original: boolean;
  author: string;
  files: HdAttachment[];
  header: ReactNode;
  where: "help" | "portal";
  /** The body's own spacing under the header. */
  className?: string;
}) {
  const email = useInlineEmail({
    id,
    enabled: original,
    author,
    tinted: false,
    base: where === "portal" ? PORTAL_EMAIL_BASE : OWN_EMAIL_BASE,
    // A line break someone typed stays one, as it did when this was plain text.
    text: body ? (
      <div className="min-w-0 [&_.doc-prose]:text-sm! [&_.doc-prose]:leading-relaxed! [&_.doc-prose_:is(p,li)]:whitespace-pre-line [&_.doc-prose_p]:my-1.5">
        <MarkdownView content={body} headingOffset={2} />
      </div>
    ) : null,
  });
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {header}
        {email.controls}
      </div>
      <div className={`mt-1 min-w-0 break-words text-slate-700 ${className}`}>
        {email.body}
        <AttachmentLinks files={listedFiles(files ?? [], email.formatted)} base={where === "portal" ? "/support/api/files" : undefined} />
      </div>
    </>
  );
}
