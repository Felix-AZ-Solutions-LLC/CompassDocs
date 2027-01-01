// /support/requests/[number]: one of the contact's own requests (Helpdesk
// 1.19.1): status, the answers they gave, the public conversation (agents
// by first name and team; never internal notes, held replies or system
// lines) and the reply box. Someone else's number is a 404. A request an
// agent joined with another (merged) says so and links to the one kept,
// where its conversation now is. 1.19.2 (agent W5, lib/helpdesk/portal-csat):
// a solved request asks "How did we do?" (?rate=&t= from the email's rating
// links preselects an answer), and the kept request lists the contact's
// requests that were joined with it. 1.29.7: a reply shows when it comes
// (PortalLive), and the customer can say "This is sorted".

import { notFound, redirect } from "next/navigation";
import { ChevronLeft, Circle, CircleCheckBig, CircleDot, GitMerge } from "lucide-react";
import Link from "next/link";
import { chipClass } from "@/components/Chip";
import { EYEBROW_TEXT } from "@/components/Heading";
import { contactRequestDetail, contactTicket, currentPortalContact, getPortalSettings, portalOpen } from "@/lib/helpdesk/portal";
import { isPortalRating, portalJoinedNotices, portalSurveyState } from "@/lib/helpdesk/portal-csat";
import { PortalSurvey } from "@/components/helpdesk/portal/PortalSurvey";
import { PortalJoinedNotice } from "@/components/helpdesk/portal/PortalJoinedNotice";
import { RequestMessage } from "@/components/helpdesk/help/RequestMessage";
import { PortalReply } from "@/components/helpdesk/portal/PortalReply";
import { PortalLive, PortalSorted } from "@/components/helpdesk/portal/PortalLive";
import { portalFormLimits } from "@/lib/helpdesk/portal-uploads";
import { KeepReplyPlace } from "@/components/helpdesk/help/live-request";
import { messageAnchor } from "@/components/helpdesk/help/message-anchor";
import { PortalTime } from "@/components/helpdesk/portal/PortalTime";
import { PortalScheduledChip } from "@/components/helpdesk/help/ScheduledChip";

export const dynamic = "force-dynamic";
export const metadata = { title: "Request" };

export default async function PortalRequest({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const settings = await getPortalSettings();
  if (!(await portalOpen(settings))) notFound();
  const raw = (await params).number;
  const contact = await currentPortalContact(settings);
  if (!contact) redirect(`/support?next=/support/requests/${/^\d{1,10}$/.test(raw) ? raw : ""}`);
  const n = /^\d{1,10}$/.test(raw) ? Number(raw) : 0;
  const r = n ? await contactRequestDetail(contact, n) : null;
  if (!r) notFound();
  const limits = await portalFormLimits(settings);
  const ticket = await contactTicket(contact.id, n);
  const survey = ticket ? await portalSurveyState(contact, ticket.id) : { can_rate: false, rated: null };
  const joined = ticket ? await portalJoinedNotices(contact.id, ticket.id) : [];
  const sp = await searchParams;
  const preset = isPortalRating(sp.rate) ? sp.rate : null;
  const token = typeof sp.t === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(sp.t) ? sp.t : undefined;
  return (
    <div className="mx-auto mt-6 w-full max-w-3xl [overflow-anchor:none] sm:mt-8">
      <Link href="/support/requests" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-compass-700 print:hidden">
        <ChevronLeft className="h-4 w-4" aria-hidden /> Your requests
      </Link>
      <div className="mt-2 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-slate-500">
            #{r.number}
            {r.request_type_title && ` · ${r.request_type_title}`} · raised <PortalTime value={r.created_at} />
          </p>
          <h1 className="mt-0.5 break-words text-2xl font-bold text-slate-900">{r.subject}</h1>
        </div>
        {r.scheduled && r.status === "on_hold" ? (
          <PortalScheduledChip scheduled={r.scheduled} className="min-w-0 shrink-0 max-sm:max-w-[45%]" />
        ) : (
          <span className={chipClass(r.tone, "md", "shrink-0")}>{r.status_label}</span>
        )}
      </div>

      {(survey.can_rate || survey.rated) && (
        <div className="mt-4 print:hidden">
          <PortalSurvey number={r.number} state={survey} preset={preset} token={token} />
        </div>
      )}
      {joined.length > 0 && (
        <div className="mt-3 space-y-3">
          {joined.map((j) => (
            <PortalJoinedNotice key={j.number} number={j.number} at={j.at} />
          ))}
        </div>
      )}

      {/* 1.41.0: how far along it is, by the workflow's stages: counts only, never a step. */}
      {!!r.stages?.length && (
        <section aria-label="Progress" className="mt-4 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs" data-testid="portal-progress">
          <ol className="space-y-2.5">
            {r.stages.map((g) => (
              <li key={g.key} className="flex items-center gap-2.5 text-sm">
                {g.state === "done" ? (
                  <CircleCheckBig className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                ) : g.state === "active" ? (
                  <CircleDot className="h-4 w-4 shrink-0 text-compass-600" aria-hidden />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                )}
                <span className={`min-w-0 flex-1 break-words ${g.state === "active" ? "font-semibold text-slate-900" : "text-slate-700"}`}>
                  {g.title}
                  <span className="sr-only">{g.state === "done" ? ", done" : g.state === "active" ? ", in progress" : g.state === "declined" ? ", declined" : ", to come"}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-slate-500">{g.state === "declined" ? "Declined" : `${g.done} of ${g.of} done`}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {r.answers.length > 0 && (
        <dl className="mt-4 grid gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-surface p-4 text-sm shadow-xs sm:grid-cols-2">
          {r.answers.map((a, i) => (
            <div key={i} className="min-w-0">
              <dt className="text-xs text-slate-500">{a.label}</dt>
              <dd className="whitespace-pre-line break-words text-slate-800">{a.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* Public custom fields the desk filled in (1.20.6, lib/helpdesk/custom-fields): read-only, only those with a value. */}
      {r.details.length > 0 && (
        <section aria-labelledby="portal-details" className="mt-4 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs" data-testid="portal-request-details">
          <h2 id="portal-details" className={EYEBROW_TEXT}>
            Details
          </h2>
          <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {r.details.map((d, i) => (
              <div key={i} className="min-w-0">
                <dt className="text-xs text-slate-500">{d.label}</dt>
                <dd className="whitespace-pre-line break-words text-slate-800">{d.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <h2 className="sr-only">Conversation</h2>
      <ol className="mt-4 space-y-3">
        {r.messages.map((m) => (
          <li
            key={m.id}
            id={messageAnchor(m.id)}
            className={`rounded-xl border border-slate-200 bg-surface p-4 shadow-xs ${m.mine ? "" : "border-l-3 border-l-compass-500"}`}
          >
            <RequestMessage
              id={m.id}
              body={m.body}
              original={m.original}
              author={m.author}
              files={m.attachments}
              where="portal"
              header={
                <p className="text-xs text-slate-500">
                  <span className="font-semibold text-slate-800">{m.author}</span>
                  {m.team && ` · ${m.team}`} · <PortalTime value={m.created_at} />
                </p>
              }
            />
          </li>
        ))}
      </ol>
      <PortalLive number={r.number} version={r.version} messages={r.messages.map((m) => ({ id: m.id, mine: m.mine, author: m.author }))} />

      {r.joined_into && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm text-slate-800 shadow-xs">
          <GitMerge className="mt-0.5 h-4 w-4 shrink-0 text-compass-600" aria-hidden />
          <p>
            This request was joined with #{r.joined_into} so one person can help with both. Its conversation is there, and so are replies.{" "}
            <Link href={`/support/requests/${r.joined_into}`} className="link font-medium">
              Open #{r.joined_into}
            </Link>
          </p>
        </div>
      )}

      <KeepReplyPlace watch={r.version} className="mt-5 print:hidden">
        {r.joined_into ? null : r.can_reply ? (
          <PortalReply number={r.number} limits={limits} solved={r.status === "solved"} />
        ) : (
          <p className="rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm text-slate-500">
            This request is closed. <Link href="/support/new" className="link font-medium">Raise a new one</Link> if you still need help.
          </p>
        )}
        <PortalSorted number={r.number} canSort={r.can_sort} canUndo={r.sorted_undo} />
      </KeepReplyPlace>
    </div>
  );
}
