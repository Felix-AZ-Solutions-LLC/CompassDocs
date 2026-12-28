// The largest file a ticket takes, set in Desk settings → Attachments: one
// number for files people attach and files that arrive by email. And how a
// file too big for one request is sent (lib/helpdesk/attachment-parts).
// Client-safe.

export const HD_ATTACHMENT_MB = { min: 1, max: 500, usual: 50 } as const;

/** Above this a file goes up in parts: a request over 10 MB is cut short on its way to a route, and proxies cap theirs too. */
export const HD_PART_BYTES = 8 * 1024 * 1024;

export function attachmentMbProblem(v: unknown): string {
  const n = typeof v === "number" ? v : NaN;
  return Number.isInteger(n) && n >= HD_ATTACHMENT_MB.min && n <= HD_ATTACHMENT_MB.max
    ? ""
    : `The largest file is a whole number from ${HD_ATTACHMENT_MB.min} to ${HD_ATTACHMENT_MB.max} MB.`;
}
