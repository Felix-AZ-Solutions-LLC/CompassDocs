"use client";

// 1.20.32: where an agent's reply's email stands (STYLEGUIDE §Helpdesk: the
// desk, "A reply's email"). A reply is accepted at once and its email sent
// moments later from the outbox (lib/mail-outbox). 1.25.0: every email goes
// through the outbox, so every agent reply has this line, whatever it went
// through:
//
//   sending    in the outbox, under two minutes                (Clock)
//   queued     still waiting after two minutes, and why        (Clock)
//   held       the desk's Microsoft 365 refused every reply    (CirclePause, ink-warn)
//   sent       to whom, through what, when                     (MailCheck)
//   failed     why                                             (TriangleAlert, red)
//   uncertain  Microsoft didn't answer: it may have gone       (CircleHelp, ink-warn)
//   discarded  an administrator discarded it                   (Ban)
//
// Bounce handling: a copy that went out and came back (`state.bounce`,
// lib/helpdesk/bounce-record) reads, in place of "Sent to …":
//
//   bounced    "Bounced: The address doesn't exist. (cara@…)"  (MailX, red)
//   delayed    "Delayed: … the mail server is still trying."   (MailClock, ink-warn)
//
// The mail server's own line is a stranger's text: it is rendered as text,
// folded in a closed <details> ("What the mail server said").
//
// Send again: on a failed or uncertain copy a secondary button (an uncertain
// one asks first: it may arrive twice); on a sent one a quiet icon button
// that always asks first (it arrives twice). Agents only; never printed.

import { useState } from "react";
import { Ban, CircleHelp, CirclePause, Clock, MailCheck, MailClock, MailX, RotateCw, TriangleAlert } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import { RelativeTime } from "@/components/RelativeTime";
import { toast } from "@/components/Toasts";
import { bounceWords, type MessageMailState } from "@/lib/mail-outbox-shared";

/** How the email went, in words: "by SMTP", "through Microsoft 365", "through Microsoft 365 as the help mailbox". */
function via(s: MessageMailState): string {
  if (s.route === "desk" || s.transport === "graph") return "through Microsoft 365 as the help mailbox";
  if (s.transport === "m365") return "through Microsoft 365";
  if (s.transport === "acs") return "through Azure Communication Services";
  if (s.transport === "smtp") return "by SMTP";
  return "";
}

export function MailStateLine({ ticketNumber, messageId, state }: { ticketNumber: number; messageId: number; state: MessageMailState }) {
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(false);
  const all = state.to.split(",").map((x) => x.trim()).filter(Boolean);
  const to = all[0] || "the requester";
  const more = all.length > 1 ? ` and ${all.length - 1} more` : "";
  const how = via(state);
  // It went out and came back, or is delayed (the state is still "sent").
  const bounce = state.bounce ?? null;
  const bounced = bounce?.kind === "failed";
  const cameBackFor = bounce?.rcpt.join(", ") || to;

  async function sendAgain() {
    if (bounce || state.state === "uncertain" || state.state === "sent") {
      const ok = await confirmDialog({
        title: "Send the email again?",
        body: bounced
          ? `The email to ${cameBackFor} came back: ${bounce.reason} Sending it again goes to the same address, so it may come back again.`
          : bounce
            ? `The mail server is still trying to deliver the first copy to ${cameBackFor}. Sending it again may deliver a second copy.`
            : state.state === "sent"
            ? `It was sent to ${to}${more}${how ? ` ${how}` : ""}. Sending it again delivers a second copy.`
            : `Microsoft didn't answer when it was sent, so ${to} may have it already. Sending again may deliver a second copy.`,
        confirmLabel: "Send again",
      });
      if (ok !== true) return;
    }
    setBusy(true);
    const res = await fetch(`/api/helpdesk/tickets/${ticketNumber}/messages/${messageId}/resend`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sent: state.state === "sent" }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) {
      toast("error", data?.error || "Couldn't send it again.");
      return;
    }
    setAgain(true);
    toast("ok", "Queued to send again.");
  }

  if (again) {
    return (
      <p className="mt-1.5 flex items-center gap-1.5 pl-9 text-xs text-slate-500 print:hidden" role="status" data-testid="message-mail-state" data-state="queued">
        <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
        Queued to send again to {to}
        {more}.
      </p>
    );
  }

  if (bounce) {
    const BounceIcon = bounced ? MailX : MailClock;
    return (
      <div className="mt-1.5 pl-9 print:hidden" data-testid="message-mail-state" data-state={bounced ? "bounced" : "delayed"}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="flex min-w-0 items-start gap-1.5 text-xs text-slate-500 [overflow-wrap:anywhere]" role={bounced ? "alert" : undefined}>
            <BounceIcon className={`mt-px h-3.5 w-3.5 shrink-0 ${bounced ? "text-red-600" : "ink-warn"}`} aria-hidden />
            <span className={bounced ? "text-red-600" : "ink-warn"}>
              {bounceWords(bounce)}
              {bounce.at ? (
                <>
                  {" · "}
                  <RelativeTime value={bounce.at} />
                </>
              ) : null}
            </span>
          </p>
          {state.can_resend && bounced && (
            <Button variant="secondary" size="sm" icon={<RotateCw />} busy={busy} onClick={() => void sendAgain()}>
              Send again
            </Button>
          )}
          {state.can_resend && !bounced && (
            <button
              type="button"
              className={iconButtonClass("quiet", "sm", "-my-1 shrink-0")}
              disabled={busy}
              onClick={() => void sendAgain()}
              data-tt="Send again"
              aria-label={`Send this reply's email to ${cameBackFor} again`}
            >
              <RotateCw aria-hidden />
            </button>
          )}
        </div>
        {bounce.detail && (
          <details className="mt-1 text-xs text-slate-500" data-testid="message-mail-bounce-detail">
            <summary className="cursor-pointer font-medium">What the mail server said</summary>
            {/* A stranger's text: rendered as text, never as markup. */}
            <p className="mt-0.5 [overflow-wrap:anywhere]">{bounce.detail}</p>
          </details>
        )}
      </div>
    );
  }

  const st = state.state;
  const line =
    st === "failed" ? (
      <span className="text-red-600">
        Not sent to {to}
        {more}: {state.reason || "the email service refused it."}
      </span>
    ) : st === "uncertain" ? (
      <span className="ink-warn">
        May not have reached {to}
        {more}: Microsoft didn&apos;t answer, so it may have gone out.
      </span>
    ) : st === "discarded" ? (
      <span>
        Not sent to {to}
        {more}: an administrator discarded it.
      </span>
    ) : st === "held" ? (
      <span className="ink-warn">
        Waiting to send to {to}
        {more}: {state.reason || "Microsoft 365 is refusing replies."} It goes out once that is fixed.
      </span>
    ) : st === "sent" ? (
      <span>
        Sent to {to}
        {more}
        {how ? ` ${how}` : ""}
        {state.sent_at ? (
          <>
            {" · "}
            <RelativeTime value={state.sent_at} />
          </>
        ) : null}
        {state.note ? <span className="block">{state.note}</span> : null}
      </span>
    ) : st === "sending" ? (
      <span>
        Sending to {to}
        {more}
        {how ? ` ${how}` : ""}…
      </span>
    ) : (
      <span>
        Waiting to send to {to}
        {more}. {state.reason || "It goes out shortly."}
      </span>
    );
  const Icon = st === "failed" ? TriangleAlert : st === "uncertain" ? CircleHelp : st === "discarded" ? Ban : st === "held" ? CirclePause : st === "sent" ? MailCheck : Clock;
  const iconTone = st === "failed" ? "text-red-600" : st === "uncertain" || st === "held" ? "ink-warn" : "text-slate-400";

  return (
    <div className={`mt-1.5 flex gap-x-3 gap-y-1 pl-9 print:hidden ${st === "sent" ? "items-start" : "flex-wrap items-center"}`} data-testid="message-mail-state" data-state={st}>
      <p className="flex min-w-0 items-start gap-1.5 text-xs text-slate-500 [overflow-wrap:anywhere]" role={st === "failed" || st === "uncertain" ? "alert" : undefined}>
        <Icon className={`mt-px h-3.5 w-3.5 shrink-0 ${iconTone}`} aria-hidden />
        {line}
      </p>
      {state.can_resend && (st === "failed" || st === "uncertain") && (
        <Button variant="secondary" size="sm" icon={<RotateCw />} busy={busy} onClick={() => void sendAgain()}>
          Send again
        </Button>
      )}
      {/* On a sent line the quiet icon sits beside the words, never wrapped under them. */}
      {state.can_resend && st === "sent" && (
        <button
          type="button"
          className={iconButtonClass("quiet", "sm", "-my-1 shrink-0")}
          disabled={busy}
          onClick={() => void sendAgain()}
          data-tt="Send again"
          aria-label={`Send this reply's email to ${to} again`}
        >
          <RotateCw aria-hidden />
        </button>
      )}
    </div>
  );
}
