// What an SMTP server's refusal means (1.20.5, moved here from
// lib/helpdesk/email in 1.25.0 so the outbox's SMTP sends read it too).
// Pure: no database, no server-only imports.

const SENDER_POLICY =
  /sender (?:address |identity |domain )?(?:rejected|denied|refused|not (?:allowed|authori[sz]ed|permitted|verified|owned))|not owned by|send(?:ing)?[ -]?as\b|sendasden|on behalf of|(?:from|sender) (?:address|header|domain|identity|email)|(?:address|domain|identity|sender) (?:is )?not verified|unverified (?:sender|address|domain)|not (?:allowed|authori[sz]ed|permitted) to (?:send|use)|\b5\.7\.60\b|\b5\.2\.252\b/i;

/**
 * Whether a failed send is the mail provider permanently refusing the sender
 * itself: a 5xx answer to MAIL FROM or to DATA, or a 5xx at any step whose
 * text is a sender-policy refusal ("Sender address rejected: not owned by
 * user", "not allowed to send as", "The from address does not match a
 * verified Sender Identity", 5.7.60, SendAsDenied; Postfix reports the
 * sender at RCPT TO). A timeout, a dropped connection, a 4xx "try again" or
 * a refused recipient is not: nothing is known about the address then, and
 * the mail may already have been accepted.
 */
export function isSenderRejection(e: unknown): boolean {
  const err = (e ?? {}) as { responseCode?: unknown; response?: unknown; command?: unknown; message?: unknown };
  const response = typeof err.response === "string" ? err.response : "";
  const message = typeof err.message === "string" ? err.message : "";
  const code =
    typeof err.responseCode === "number"
      ? err.responseCode
      : Number(response.match(/^\s*(\d{3})(?=[ -]|$)/)?.[1] ?? message.match(/(?:^|:\s*)([45]\d{2})[ -]/)?.[1] ?? 0);
  if (!(code >= 500 && code <= 599)) return false;
  const command = typeof err.command === "string" ? err.command.trim().toUpperCase() : "";
  if (command === "MAIL FROM" || command === "DATA") return true;
  return SENDER_POLICY.test(`${response} ${message}`.slice(0, 2000));
}

/** What a mail provider said when it refused a mail, in one line. */
export function smtpErrorLine(e: unknown): string {
  const err = e as { response?: unknown; message?: unknown };
  const text = typeof err?.response === "string" && err.response ? err.response : e instanceof Error ? e.message : String(e);
  return text.replace(/\s+/g, " ").trim().slice(0, 500);
}
