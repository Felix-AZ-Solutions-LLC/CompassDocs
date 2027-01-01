"use client";

// Settings → Notifications → Email → Outbox (1.20.32, lib/mail-outbox): the
// workspace's email through Microsoft 365 waits here and goes out paced
// under Exchange's limits, urgent mail first. Shown while Microsoft 365 is
// chosen, or while anything is left in it (after a switch to SMTP).
//
//   counts    waiting (and how many are urgent), sent in the last hour, and
//             the day's recipients against Microsoft's 10,000.
//   pause     Microsoft asked to slow down: a notice-warn with when it ends.
//             A refusal that every message would get: a notice-error with
//             Microsoft's reason, when it tries again by itself, and Try now.
//   problems  the failed and uncertain messages (subject, recipients, when,
//             why) with Retry and Discard. Retry on an uncertain one, and
//             Discard, ask first. Both are audited.
//
// The card reads the outbox again every 15 seconds while it is open.
//
// 1.21.5: email through Azure Communication Services waits here too
// (`paced`): the third count is the hour's sends against the hourly limit
// (ACS has no daily recipient cap), and the sentences name ACS.
//
// 1.25.0: every email goes through the outbox, SMTP and the desk's own
// Microsoft 365 included, so the card shows on every method. A Segmented
// switches between the Queue (the above) and Sent (OutboxSent): every email,
// newest first, searchable by recipient, subject and ticket (#1047), with
// its status, transport, From and error; Retry on one that failed or may not
// have gone out, Resend (asks first: it arrives twice) on one that was sent.
// Helpdesk replies held for the desk's Microsoft 365 are a notice-error with
// Retry all.
//
// Bounce handling (lib/helpdesk/bounce-record): an email that was sent and
// came back shows a Bounced chip (Delayed while the server is still trying)
// in place of Sent, with the plain reason and who it came back for; the mail
// server's own line is text, folded in a closed <details>. "Bounced" in the
// status filter lists them. Resend stays. One closing line says which
// bounces the desk can't see.

import { useEffect, useState } from "react";
import { oneOf, text, useListParam, whole } from "@/lib/use-list-state";
import { CircleHelp, Clock, Hourglass, Inbox, RefreshCw, RotateCw, Search, Send, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Button, buttonClass } from "@/components/Button";
import { Card } from "@/components/Card";
import { Chip } from "@/components/Chip";
import { confirmDialog } from "@/components/Dialog";
import { SectionEmpty, Select, TextInput } from "@/components/form";
import { Segmented } from "@/components/Segmented";
import { SubHeading } from "@/components/Heading";
import { RelativeTime } from "@/components/RelativeTime";
import { useFormatDate } from "@/components/SettingsProvider";
import { toast } from "@/components/Toasts";
import {
  MAIL_OUTBOX_KEEP_DAYS,
  PRIORITY,
  PRIORITY_LABEL,
  bounceWords,
  kindLabel,
  transportLabel,
  untilWords,
  type OutboxList,
  type OutboxListQuery,
  type OutboxListRow,
  type OutboxProblem,
  type OutboxView,
  type OutboxWaiting,
} from "@/lib/mail-outbox-shared";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";

const URL_ = "/api/admin/mail/outbox";
const n = (x: number) => x.toLocaleString("en-US");

async function act(body: Record<string, unknown>): Promise<{ ok: boolean; data: any }> {
  const res = await fetch(URL_, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const data = res ? await res.json().catch(() => ({})) : {};
  return { ok: Boolean(res?.ok), data };
}

export function MailOutbox({ initial, paced }: { initial: OutboxView | null; paced: boolean }) {
  const [v, setV] = useState<OutboxView | null>(initial);
  const [busy, setBusy] = useState<string>("");
  const [tab, setTab] = useListParam("outbox", oneOf(["queue", "sent"], "queue"), { clears: ["q", "status", "rows"] });
  const [now, setNow] = useState(() => Date.now());
  const fmt = useFormatDate();

  useEffect(() => {
    // No outbox from the server: the viewer may not read the mail settings (integration.smtp_read). Nothing to show or poll.
    if (!initial) return;
    let alive = true;
    const load = async () => {
      const res = await fetch(URL_).catch(() => null);
      if (res?.status === 403) {
        alive = false;
        clearInterval(t);
        return;
      }
      const fresh = res?.ok ? ((await res.json().catch(() => null)) as OutboxView | null) : null;
      if (alive && fresh) setV(fresh);
      if (alive) setNow(Date.now());
    };
    const t = setInterval(() => void load(), 15_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [initial, paced]);

  // 1.25.0: on every method (SMTP goes through the outbox too).
  if (!v) return null;
  const acs = v.method === "acs";
  const smtp = v.method === "smtp";

  async function run(key: string, body: Record<string, unknown>, done: string) {
    setBusy(key);
    const r = await act(body);
    setBusy("");
    if (!r.ok) {
      toast("error", r.data?.error || "That didn't work.");
      return;
    }
    if (r.data?.outbox) setV(r.data.outbox);
    setNow(Date.now());
    toast("ok", done);
  }

  async function retry(p: OutboxProblem) {
    if (p.status === "uncertain") {
      const ok = await confirmDialog({
        title: "Send it again?",
        body: acs
          ? "Azure Communication Services didn't say whether it went out, so it may have already. Sending again may deliver a second copy."
          : "Microsoft didn't answer when it was sent, so it may have gone out already. Check the sending mailbox's Sent Items first: sending again may deliver a second copy.",
        confirmLabel: "Send again",
      });
      if (ok !== true) return;
    }
    await run(`retry-${p.id}`, { action: "retry", id: p.id }, "Queued to send again.");
  }

  async function discard(p: OutboxProblem) {
    const ok = await confirmDialog({
      title: "Discard this email?",
      body: `"${p.subject || "(no subject)"}" to ${p.recipients} is never sent, and its content is deleted. The audit log keeps that you discarded it.`,
      confirmLabel: "Discard",
      danger: true,
    });
    if (ok !== true) return;
    await run(`discard-${p.id}`, { action: "discard", id: p.id }, "Discarded.");
  }

  async function discardWaiting(w: OutboxWaiting) {
    const ok = await confirmDialog({
      title: "Discard this email?",
      body: `"${w.subject || "(no subject)"}" to ${w.recipients} is never sent, and its content is deleted. The audit log keeps that you discarded it.`,
      confirmLabel: "Discard",
      danger: true,
    });
    if (ok !== true) return;
    await run(`discard-${w.id}`, { action: "discard", id: w.id }, "Discarded.");
  }

  async function discardAll() {
    if (!v) return;
    const ok = await confirmDialog({
      title: `Discard ${v.queued === 1 ? "the email" : `all ${n(v.queued)} emails`} waiting?`,
      body: "None of them is sent, and their content is deleted. One being sent this very moment still goes. The audit log keeps that you discarded them, and how many.",
      confirmLabel: "Discard all waiting",
      danger: true,
    });
    if (ok !== true) return;
    setBusy("discard-all");
    const r = await act({ action: "discard_waiting" });
    setBusy("");
    if (!r.ok) {
      toast("error", r.data?.error || "That didn't work.");
      return;
    }
    if (r.data?.outbox) setV(r.data.outbox);
    toast("ok", `Discarded ${n(r.data?.discarded ?? 0)} waiting ${r.data?.discarded === 1 ? "email" : "emails"}.`);
  }

  const pausedUntil = v.paused?.until ? Date.parse(v.paused.until) : null;
  const dayOver = v.day_recipients >= v.daily_cap;

  return (
    <Card
      id="outbox"
      className="mt-6 scroll-mt-6"
      icon={<Inbox />}
      title="Outbox"
      description={
        acs
          ? `Email waits here and goes out at about ${v.per_minute} a minute and ${v.per_hour ?? "?"} an hour, with sign-in links and helpdesk replies first. Nothing is dropped when the email service asks to slow down.`
          : v.m365
          ? `Email through Microsoft 365 waits here and goes out at about ${v.per_minute} a minute, spread over the minute, with sign-in links and helpdesk replies first. Nothing is dropped when Microsoft asks to slow down.`
          : "Every email passes through here and goes out by SMTP within seconds. Sent lists what went out, and anything that didn't can be retried."
      }
      actions={
        v.desk_hold ? (
          <Chip tone="error" size="sm">
            Replies waiting
          </Chip>
        ) : v.paused ? (
          <Chip tone={v.paused.kind === "refusal" ? "error" : "warn"} size="sm">
            Paused
          </Chip>
        ) : v.problems_total ? (
          <Chip tone="warn" size="sm">
            Needs attention
          </Chip>
        ) : (
          <Chip tone="ok" size="sm">
            Sending
          </Chip>
        )
      }
    >
      <div data-testid="mail-outbox" data-method={v.method}>
        <div className="mb-4 print:hidden">
          <Segmented<"queue" | "sent">
            label="Outbox view"
            options={[
              { value: "queue", label: "Queue" },
              { value: "sent", label: "Sent" },
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>
        {v.desk_hold && (
          <div className="notice-error mb-3 rounded-lg border px-3 py-2 text-sm" data-testid="outbox-desk-hold" role="alert">
            <p className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <strong className="font-semibold">Helpdesk replies are waiting:</strong> {v.desk_hold.reason}
              </span>
            </p>
            <p className="mt-1 pl-6 text-xs">
              {v.desk_hold.waiting === 1 ? "1 reply waits" : `${n(v.desk_hold.waiting)} replies wait`} for the desk&apos;s Microsoft 365 connection; none was sent another way. They go once it is
              fixed under Desk settings, Email, Microsoft 365, or now with Retry all.
            </p>
            <div className="mt-2 flex flex-wrap gap-2 pl-6">
              <Link href="/desk/settings/email#microsoft-365" className={buttonClass("secondary", "sm")}>
                Fix
              </Link>
              <Button variant="secondary" size="sm" icon={<RotateCw />} busy={busy === "desk-retry"} onClick={() => void run("desk-retry", { action: "desk_retry" }, "Sending the waiting replies now.")}>
                Retry all
              </Button>
            </div>
          </div>
        )}
        {tab === "sent" ? (
          <OutboxSent />
        ) : (
        <div aria-live="polite">
        <dl className={`grid gap-3 ${smtp ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
          <div className="rounded-lg border border-slate-200 bg-canvas px-3 py-2">
            <dt className="text-xs text-slate-500">Waiting</dt>
            <dd className="text-lg font-semibold tabular-nums text-slate-900" data-testid="outbox-queued">
              {n(v.queued)}
            </dd>
            {v.queued_urgent > 0 && <dd className="text-xs text-slate-500">{n(v.queued_urgent)} urgent</dd>}
          </div>
          <div className="rounded-lg border border-slate-200 bg-canvas px-3 py-2">
            <dt className="text-xs text-slate-500">Sent in the last hour</dt>
            <dd className="text-lg font-semibold tabular-nums text-slate-900" data-testid="outbox-sent-hour">
              {n(v.sent_last_hour)}
            </dd>
          </div>
          {smtp ? null : acs ? (
            <div className="rounded-lg border border-slate-200 bg-canvas px-3 py-2">
              <dt className="text-xs text-slate-500">Hourly limit</dt>
              <dd className="text-lg font-semibold tabular-nums text-slate-900" data-testid="outbox-hour">
                {n(v.per_hour ?? 0)}
              </dd>
              <dd className="text-xs text-slate-500">Emails in any hour, and {n(v.per_minute)} in any minute.</dd>
            </div>
          ) : (
          <div className="rounded-lg border border-slate-200 bg-canvas px-3 py-2">
            <dt className="text-xs text-slate-500">Recipients in the last 24 hours</dt>
            <dd className={`text-lg font-semibold tabular-nums ${dayOver ? "ink-warn" : "text-slate-900"}`} data-testid="outbox-day">
              {n(v.day_recipients)} <span className="text-sm font-normal text-slate-500">of {n(v.daily_limit)}</span>
            </dd>
            <dd className="text-xs text-slate-500">
              {dayOver ? `Over ${n(v.daily_cap)}: ordinary mail waits until older sends age out; urgent mail still goes.` : `Ordinary mail stops at ${n(v.daily_cap)}, leaving room for urgent mail.`}
            </dd>
          </div>
          )}
        </dl>

        {v.paused && v.paused.kind === "rate" && (
          <p className="notice-warn mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm" data-testid="outbox-paused" role="status">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              <strong className="font-semibold">Paused{pausedUntil ? ` until ${fmt.dateTime(v.paused.until)} (${untilWords(pausedUntil, now)})` : ""}.</strong>{" "}
              {acs ? "The email service asked to slow down." : "Microsoft 365 asked this mailbox to slow down."} Waiting email goes out after that, in order; none is lost.
            </span>
          </p>
        )}
        {v.paused && v.paused.kind === "refusal" && (
          <div className="notice-error mt-3 rounded-lg border px-3 py-2 text-sm" data-testid="outbox-paused" role="alert">
            <p className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                <strong className="font-semibold">Paused:</strong> {v.paused.reason}
              </span>
            </p>
            <p className="mt-1 pl-6 text-xs">
              {acs ? "Waiting email goes out once this is fixed; press Try now after a change." : "Waiting email goes out once this is fixed: save the settings above or press Check connection."}
              {pausedUntil ? ` It tries again by itself ${untilWords(pausedUntil, now)}.` : ""}
            </p>
            <div className="mt-2 pl-6">
              <Button variant="secondary" size="sm" icon={<RefreshCw />} busy={busy === "resume"} onClick={() => void run("resume", { action: "resume" }, "Trying again now.")}>
                Try now
              </Button>
            </div>
          </div>
        )}

        {v.queued > 0 && (
          <div className="mt-5" data-testid="outbox-waiting">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SubHeading icon={<Hourglass />} className="mb-0">
                Waiting ({n(v.queued)})
              </SubHeading>
              <Button variant="danger" size="sm" icon={<Trash2 />} busy={busy === "discard-all"} onClick={() => void discardAll()}>
                Discard all waiting
              </Button>
            </div>
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200" aria-label="Email waiting to go out">
              {v.waiting.map((w) => (
                <li key={w.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-3 py-2.5" data-testid="outbox-waiting-row">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-slate-900">{w.subject || "(no subject)"}</span>
                      <Chip tone={w.priority === PRIORITY.urgent ? "accent" : "neutral"} size="sm">
                        {w.status === "sending" ? "Sending" : PRIORITY_LABEL[w.priority]}
                      </Chip>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {kindLabel(w.kind)} to <span className="[overflow-wrap:anywhere]">{w.recipients}</span> · queued <RelativeTime value={w.queued_at} />
                    </p>
                    {w.reason && <p className="ink-warn mt-0.5 text-xs">{w.reason}</p>}
                  </div>
                  {w.status === "queued" && (
                    <Button variant="danger" size="sm" icon={<Trash2 />} busy={busy === `discard-${w.id}`} data-tt="Never send it" onClick={() => void discardWaiting(w)}>
                      Discard
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {v.queued > v.waiting.length && <p className="mt-2 text-xs text-slate-500">Showing the first {n(v.waiting.length)} of {n(v.queued)}, in the order they go out.</p>}
          </div>
        )}

        <div className="mt-5">
          <SubHeading icon={<TriangleAlert />}>Didn&apos;t go out{v.problems_total ? ` (${n(v.problems_total)})` : ""}</SubHeading>
          {v.problems.length === 0 ? (
            <SectionEmpty>Nothing failed. An email Microsoft refuses, or one that may not have gone out, waits here for you to retry or discard.</SectionEmpty>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200" aria-label="Email that didn't go out" data-testid="outbox-problems">
              {v.problems.map((p) => (
                <li key={p.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-3 py-2.5" data-testid="outbox-problem" data-status={p.status}>
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-slate-900">{p.subject || "(no subject)"}</span>
                      {p.status === "failed" ? (
                        <Chip tone="error" size="sm">
                          Failed
                        </Chip>
                      ) : (
                        <Chip tone="warn" size="sm">
                          <CircleHelp className="h-3 w-3" aria-hidden /> May have gone out
                        </Chip>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {kindLabel(p.kind)} to <span className="[overflow-wrap:anywhere]">{p.recipients}</span> · queued <RelativeTime value={p.created_at} />
                    </p>
                    <p className={`mt-0.5 text-xs ${p.status === "failed" ? "text-red-600" : "ink-warn"}`}>{p.reason}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {p.can_retry && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<RotateCw />}
                        busy={busy === `retry-${p.id}`}
                        data-tt={p.status === "uncertain" ? "It may arrive twice" : "Send it again"}
                        onClick={() => void retry(p)}
                      >
                        Retry
                      </Button>
                    )}
                    <Button variant="danger" size="sm" icon={<Trash2 />} busy={busy === `discard-${p.id}`} data-tt="Never send it" onClick={() => void discard(p)}>
                      Discard
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {v.problems_total > v.problems.length && <p className="mt-2 text-xs text-slate-500">Showing the latest {v.problems.length}.</p>}
          <p className="mt-2 text-xs text-slate-500">
            A sent email&apos;s content is kept {MAIL_SENT_BODY_KEEP_DAYS} days so it can be sent again (a sign-in link&apos;s is deleted at once); what was sent, to whom and when is kept{" "}
            {MAIL_OUTBOX_KEEP_DAYS} days. One that didn&apos;t go out keeps its content until it is retried or discarded.
          </p>
        </div>
        </div>
        )}
      </div>
    </Card>
  );
}

/** Kept in step with lib/mail-outbox MAIL_SENT_BODY_KEEP_DAYS (server-only there). */
const MAIL_SENT_BODY_KEEP_DAYS = 7;

const STATUS_CHIP: Record<OutboxListRow["status"], { tone: "ok" | "warn" | "error" | "neutral"; label: string }> = {
  sent: { tone: "ok", label: "Sent" },
  failed: { tone: "error", label: "Failed" },
  uncertain: { tone: "warn", label: "May have gone out" },
  held: { tone: "error", label: "Held" },
  queued: { tone: "neutral", label: "Waiting" },
  sending: { tone: "neutral", label: "Sending" },
  accepted: { tone: "neutral", label: "Sending" },
  discarded: { tone: "neutral", label: "Discarded" },
};

/** An email that was sent and came back (or is delayed) says so in place of "Sent". */
const BOUNCE_CHIP: Record<"failed" | "delayed", { tone: "warn" | "error"; label: string }> = {
  failed: { tone: "error", label: "Bounced" },
  delayed: { tone: "warn", label: "Delayed" },
};

/** Which bounces the desk sees, and which it can't. */
const BOUNCES_SEEN =
  "An email is marked Bounced only when its bounce comes back to an address the desk reads (a help address by the inbound webhook, or a connected Microsoft 365 mailbox): a bounce that goes to the workspace's own Microsoft 365 sending mailbox or to a \"Bounces go to\" address the desk doesn't read isn't seen, and neither is a delivery report from Azure Communication Services.";

const SENT_STATUSES = ["all", "sent", "bounced", "problems", "waiting"] as const satisfies readonly NonNullable<OutboxListQuery["status"]>[];
const SENT_STATUS = oneOf(SENT_STATUSES, "all");
/** Rows a page, and the most Back loads again. */
const PAGE = 50;
const MAX_BACK = 500;

/**
 * 1.25.0: the Outbox's Sent tab: every email, newest first, 50 at a time.
 * The search box takes a recipient, a subject or a ticket ("#1047"); the
 * status filter narrows it. Retry and Resend act at once and toast; Resend
 * asks first (the recipient gets it twice), as Retry does on an email that
 * may have gone out.
 */
function OutboxSent() {
  const [q, setQ] = useListParam("q", text(), { clears: ["rows"] });
  const [status, setStatus] = useListParam("status", SENT_STATUS, { clears: ["rows"] });
  // How many rows were on screen (Show more), so Back shows as many.
  const [rows, setRows] = useListParam("rows", whole(PAGE, MAX_BACK));
  const [list, setList] = useState<OutboxList | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function fetchPage(before?: number): Promise<OutboxList | null> {
    const p = new URLSearchParams({ list: "1", q: q.trim(), status });
    if (before) p.set("before", String(before));
    const res = await fetch(`${URL_}?${p}`).catch(() => null);
    if (!res?.ok) {
      setError("Couldn't load the sent email.");
      return null;
    }
    setError("");
    return (await res.json().catch(() => null)) as OutboxList | null;
  }

  /** The newest email, as many rows as were on screen. */
  async function fetchRows(): Promise<OutboxList | null> {
    let all = await fetchPage();
    while (all?.next_before && all.rows.length < rows) {
      const next = await fetchPage(all.next_before);
      if (!next) break;
      all = { rows: [...all.rows, ...next.rows], more: next.more, next_before: next.next_before };
    }
    return all;
  }

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const page = await fetchRows();
      if (!alive) return;
      setList(page);
      setLoading(false);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // fetchRows reads q and status, which are the dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, status]);

  async function more() {
    if (!list?.next_before) return;
    setBusy("more");
    const page = await fetchPage(list.next_before);
    setBusy("");
    if (!page) return;
    setList({ rows: [...list.rows, ...page.rows], more: page.more, next_before: page.next_before });
    setRows(Math.min(list.rows.length + page.rows.length, MAX_BACK));
  }

  async function onAction(row: OutboxListRow, action: "retry" | "resend") {
    if (action === "resend" || row.status === "uncertain") {
      const ok = await confirmDialog({
        title: action === "resend" ? "Send this email again?" : "Send it again?",
        body:
          action === "resend"
            ? `"${row.subject || "(no subject)"}" went out to ${row.recipients}. Sending it again delivers a second copy, as a new email in this list.`
            : "It may have gone out already, so sending it again may deliver a second copy.",
        confirmLabel: "Send again",
      });
      if (ok !== true) return;
    }
    setBusy(`${action}-${row.id}`);
    const r = await act({ action, id: row.id });
    setBusy("");
    if (!r.ok) {
      toast("error", r.data?.error || "That didn't work.");
      return;
    }
    toast("ok", action === "resend" ? "Queued to send again as a new email." : "Queued to send again.");
    const page = await fetchRows();
    if (page) setList(page);
  }

  return (
    <div data-testid="outbox-sent">
      <div className="flex flex-wrap items-end gap-2">
        <label className="relative min-w-0 flex-1 basis-64">
          <span className="sr-only">Search sent email</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <TextInput type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Recipient, subject or #ticket" className="pl-8" data-testid="outbox-search" />
        </label>
        <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Show" className="w-auto" data-testid="outbox-status">
          <option value="all">Every email</option>
          <option value="sent">Sent</option>
          <option value="bounced">Bounced</option>
          <option value="problems">Didn&apos;t go out</option>
          <option value="waiting">Waiting</option>
        </Select>
      </div>
      <FormErrorLine error={error} />
      {list === null ? (
        <p className="mt-3 text-xs text-slate-500">{loading ? "Loading…" : ""}</p>
      ) : list.rows.length === 0 ? (
        <SectionEmpty className="mt-3">
          {status === "bounced" && !q.trim()
            ? "No email has bounced. One that was sent and came back to the desk is listed here, with why."
            : q.trim() || status !== "all" ? "No email matches. Try a recipient's address, a word of the subject, or a ticket number such as #1047." : "Nothing has been sent yet. Every email CompassDocs sends is listed here, with how it went."}
        </SectionEmpty>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200" aria-label="Sent email" data-testid="outbox-sent-list">
          {list.rows.map((r) => {
            // Sent, and it came back (or is delayed): the chip says so in place of "Sent".
            const chip = r.bounce ? BOUNCE_CHIP[r.bounce.kind] : STATUS_CHIP[r.status];
            return (
              <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-3 py-2.5" data-testid="outbox-sent-row" data-status={r.status} data-bounce={r.bounce?.kind}>
                <div className="min-w-0 flex-1 basis-64">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 truncate text-sm font-medium text-slate-900">{r.subject || "(no subject)"}</span>
                    <Chip tone={chip.tone} size="sm">
                      {r.status === "uncertain" ? <CircleHelp className="h-3 w-3" aria-hidden /> : null}
                      {chip.label}
                    </Chip>
                    <Chip tone="neutral" size="sm">
                      {transportLabel(r.transport, r.route)}
                    </Chip>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 [overflow-wrap:anywhere]">
                    {kindLabel(r.kind)} to {r.recipients}
                    {r.from ? <> · from {r.from}</> : null}
                    {r.ticket_number ? (
                      <>
                        {" · "}
                        <Link href={`/desk/tickets/${r.ticket_number}`} className="link">
                          {ticketRef({ number: r.ticket_number, step_ref: r.ticket_ref })}
                        </Link>
                      </>
                    ) : null}
                    {" · "}
                    <RelativeTime value={r.sent_at ?? r.created_at} />
                    {r.attempts > 1 ? <> · {r.attempts} tries</> : null}
                  </p>
                  {r.error && <p className={`mt-0.5 text-xs [overflow-wrap:anywhere] ${r.status === "failed" || r.status === "held" ? "text-red-600" : "ink-warn"}`}>{r.error}</p>}
                  {r.bounce && (
                    <>
                      <p className={`mt-0.5 text-xs [overflow-wrap:anywhere] ${r.bounce.kind === "failed" ? "text-red-600" : "ink-warn"}`} data-testid="outbox-bounce">
                        {bounceWords(r.bounce)}
                        {r.bounce.at ? (
                          <>
                            {" · "}
                            <RelativeTime value={r.bounce.at} />
                          </>
                        ) : null}
                      </p>
                      {r.bounce.detail && (
                        <details className="mt-0.5 text-xs text-slate-500">
                          <summary className="cursor-pointer font-medium">What the mail server said</summary>
                          {/* A stranger's text: rendered as text, never as markup. */}
                          <p className="mt-0.5 [overflow-wrap:anywhere]">{r.bounce.detail}</p>
                        </details>
                      )}
                    </>
                  )}
                  {r.note && <p className="mt-0.5 text-xs text-slate-500 [overflow-wrap:anywhere]">{r.note}</p>}
                  {r.message_id && <p className="mt-0.5 font-mono text-2xs text-slate-500 [overflow-wrap:anywhere]">{r.message_id}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {r.can_retry && (
                    <Button variant="secondary" size="sm" icon={<RotateCw />} busy={busy === `retry-${r.id}`} data-tt={r.status === "uncertain" ? "It may arrive twice" : "Send it again"} onClick={() => void onAction(r, "retry")}>
                      Retry
                    </Button>
                  )}
                  {r.can_resend && (
                    <Button variant="secondary" size="sm" icon={<Send />} busy={busy === `resend-${r.id}`} data-tt="It arrives a second time" onClick={() => void onAction(r, "resend")}>
                      Resend
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {list?.more && (
        <div className="mt-2">
          <Button variant="secondary" size="sm" busy={busy === "more"} onClick={() => void more()}>
            Show older
          </Button>
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500" data-testid="outbox-bounce-help">
        {BOUNCES_SEEN}
      </p>
    </div>
  );
}

function FormErrorLine({ error }: { error: string }) {
  return error ? (
    <p className="mt-2 text-xs text-red-600" role="alert">
      {error}
    </p>
  ) : null;
}
