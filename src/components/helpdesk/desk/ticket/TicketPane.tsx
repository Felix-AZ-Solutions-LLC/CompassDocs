"use client";

// The open ticket (the split view's right pane, /desk/tickets/[number]):
// its meta line and subject, the status menu and Solve, the conversation
// with the composer (1.20.28: on top, newest first, unless the agent chose
// oldest first) and the side column. Loads GET
// /api/helpdesk/tickets/[number]; every change is a PATCH or a message
// POST followed by a reload of the ticket, the list and the counts.
//
// Keys (single-key shortcuts): r reply, n internal note, l log contact, e solve,
// a assign to me, Shift+O pop the reply out (1.20.18).

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownUp, ArrowLeft, ChevronDown, ChevronUp, CircleCheck, Inbox, PanelTop, PhoneCall, ShieldOff, Trash2, TriangleAlert } from "lucide-react";
import { MenuItem, MenuSeparator } from "@/components/Popover";
import { MoreMenu } from "@/components/MoreMenu";
import { useRouter } from "next/navigation";
import { Button, buttonClass, iconButtonClass } from "@/components/Button";
import type { HdAfterSolve } from "@/lib/helpdesk/notify-prefs-shared";
import { chipClass } from "@/components/Chip";
import { EmptyState } from "@/components/form";
import { LoadingRow } from "@/components/Spinner";
import { PageHeader } from "@/components/PageHeader";
import { RelativeTime } from "@/components/RelativeTime";
import { toast } from "@/components/Toasts";
import {
  HD_IN_WORKFLOW_LABEL,
  HD_WORKFLOW_STOPPED_LABEL,
  HD_STATUSES,
  HD_STATUS_LABEL,
  type HdMacro,
  type HdStatus,
  type HdTicketDetail,
  type HdTicketPatch,
} from "@/lib/helpdesk/types";
import { DeskLink } from "../DeskLink";
import { ApiError, getJson, itemOf, sendJson } from "../api";
import { useDeskKeys, useSingleKeyOn } from "../hotkeys";
import { useCan, useDeskMe } from "../me";
import { PickMenu } from "../PickMenu";
import { useQueue } from "../queue/QueueLayout";
import { STATUS_TONE, statusChip } from "../ui";
import { Composer, type ComposerHandle } from "./Composer";
import { chooseAfterSolve, useAfterSolve, usePlace } from "./after-solve";
import { KeepBox } from "./KeepBox";
import { PendingSends } from "./PendingSends";
import { SEND_SETTLED, announceWait, type Wait } from "./undo-send";
import { TicketPresence } from "../presence/TicketPresence";
import { latestMessageId } from "../presence/presence";
import { ClaudeDraftCard } from "./ClaudeDraftCard";
import { useClaudeTicket } from "../claude/ClaudeDesk";
import { Conversation } from "./Conversation";
// 1.20.28: the conversation's order, the agent's desk preference.
import { chooseTicketOrder, useTicketOrder } from "./ticket-order";
import { HD_CONTACT_CHIP, latestContact } from "@/lib/helpdesk/contact-shared";
import { HD_TICKET_ORDERS, HD_TICKET_ORDER_HINT, HD_TICKET_ORDER_LABEL, type HdTicketOrder } from "@/lib/helpdesk/conversation-shared";
import { FollowButton, TicketCcRow, useTicketPeople } from "./TicketPeople";
import { SidePanel } from "./SidePanel";
// 1.20.3: who asked, as a strip under the header (it was the side panel's Requester card).
import { RequesterStrip } from "./RequesterStrip";
import { contactsKey } from "@/components/helpdesk/contacts/api";
import { VipChip } from "@/components/helpdesk/contacts/VipChip";
import { AutomatedChip } from "../intake/AutomatedChip";
import { OutsideCustomerChip, isPortalTicket } from "../OutsideCustomerChip";
import { BlockedRunBanner } from "../workflow-multi/BlockedRunBanner";
import { TaskOutcomeBar, isTaskTicket, openTaskOutcome } from "../workflow-multi/TaskOutcome";
import { askOpenSteps } from "../workflow-multi/open-steps";
import { requestViewHref } from "../workflow-multi/RequestPanels";
import { REPLY_HASH, TaskRequester } from "../workflow-multi/TaskRequester";
// 1.41.0: the steps of a request on a tab of their own.
import { StepsPane } from "../steps/StepsPane";
import { TicketTabs, useTicketTab } from "../steps/TicketViews";
import { useSteps } from "../steps/useSteps";
import { GitMerge } from "lucide-react";
import { MergeDialog, type MergeCandidate } from "../merge/MergeDialog";
import { MergedComposerLock, MergedNotice } from "../merge/MergeCards";
import { askTimeOnSolve } from "../time/TimeCard";
import { IncidentBanner } from "../incidents/IncidentBanner";
import { ParkedChip } from "../calendar/ParkedChip";
import { IncidentPanel } from "../incidents/IncidentPanel";
import { useIncidentMenu } from "../incidents/IncidentActions";
// 1.19.4 (area C6): Share with an agent…, Copy link, Print or save as PDF… and Ctrl/Cmd+P.
import { useShareMenu } from "../share/ShareActions";
import { addMacroChecklists, revealChecklists, TicketChecklists } from "../checklists/TicketChecklists";
import { askMaintenanceOnSolve, logMaintenanceAfterSolve, SolveMaintenanceHost, type MaintenancePlan } from "../assets/SolveMaintenance";
import { isChecklistBlock } from "@/lib/helpdesk/checklists-shared";
// 1.20.5: "Before you solve" (lib/helpdesk/solve-requirements): the dialog a requirement set opens before a solve.
import { isSolveRequirementBlock } from "@/lib/helpdesk/solve-requirements-shared";
import { askBeforeYouSolve, BeforeYouSolveHost, type SolveExtras } from "../solve/BeforeYouSolve";
import { BinnedTicketPane } from "../recycle-bin/BinnedTicketPane";
// 1.20.18: the reply in a window of its own (../popout).
import { popoutAllowed, useReplyElsewhere } from "../popout/useReplyPopout";
import { ReplyElsewhere } from "../popout/ReplyElsewhere";
import { clearHandoff, readDraft, writeDraft, type PopoutMode } from "../popout/reply-popout";
import { DeleteTicketsDialog } from "../recycle-bin/DeleteTicketsDialog";
// 1.29.8: tabs in the installed app.
import { openTicketTab, useTicketTabTitle, useTicketTabsOn } from "../tabs/TicketTabs";
// 1.20.21: Start a workflow from the desk (lib/helpdesk/workflow-start).
import { useStartWorkflowMenu } from "../workflow-start/StartWorkflow";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";
import { refOf, rememberRefs } from "@/lib/helpdesk/ref-memory";

const PILL_TONE: Record<string, string> = {
  info: "bg-sky-100 text-sky-700 hover:bg-sky-200 dark:bg-sky-500/15 dark:text-sky-300",
  accent: "bg-compass-50 text-compass-700 hover:bg-compass-100",
  warn: "bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-500/15 dark:text-amber-300",
  neutral: "bg-slate-100 text-slate-700 hover:bg-slate-200",
  ok: "bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300",
};

export function TicketPane({ number }: { number: number }) {
  const me = useDeskMe();
  // 1.20.28: newest first with the reply box on top (the default) or oldest first (./ticket-order).
  const order = useTicketOrder();
  const newest = order === "newest";
  const can$ = useCan();
  const router = useRouter();
  const { places, total: listTotal, refresh: refreshQueue, qs, title } = useQueue();
  const [d, setD] = useState<HdTicketDetail | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const composer = useRef<ComposerHandle>(null);
  const box = useRef<HTMLDivElement>(null);
  // 1.41.0: a request with a workflow, or one of its steps, has tabs: the conversation, the steps, and (narrow) the details.
  const [asked, goTab, tabHref] = useTicketTab();
  const hasSteps = !!d && d.ticket.number === number && (!!d.workflow || (isTaskTicket(d) && !d.parent?.deleted));
  const tab = hasSteps ? asked : "conversation";
  const steps = useSteps(number, hasSteps, d);
  /** The reply box, from whichever tab. */
  const toReply = (mode: "public" | "internal" | "contact") => {
    if (tab === "conversation") return composer.current?.focus(mode);
    goTab("conversation");
    setTimeout(() => composer.current?.focus(mode), 50);
  };
  // CCs and followers (1.19.1, agent V3).
  const people = useTicketPeople(number);
  // 1.20.18: the reply popped out into its own window. Sent there: reload here and start empty
  // (the desk window's toast says so, ../popout useReplyPopoutToasts).
  const elsewhere = useReplyElsewhere(number, me.id, {
    onSent: () => {
      void load(true);
      refreshQueue();
      people.reload();
    },
    // The pop-out applied a macro's other changes after sending.
    onChanged: () => {
      void load(true);
      refreshQueue();
    },
    // 1.20.18 (security review): the pop-out closed while its send was on its way. If the ticket's newest message of
    // that kind by this agent is exactly the unsent text, it went out: say so, and give nothing back to send twice.
    checkSent: async (mode: PopoutMode) => {
      const draft = readDraft(me.id, number, mode).trim();
      if (!draft) return false;
      const fresh = await getJson<HdTicketDetail>(`/api/helpdesk/tickets/${number}`, "Couldn't load that ticket.");
      setD(fresh);
      const mine = fresh.messages.filter((m) => m.author_id === me.id && m.kind === mode);
      const last = mine[mine.length - 1];
      if (!last || last.body.trim() !== draft) return false;
      writeDraft(me.id, number, mode, "");
      clearHandoff(me.id, number);
      toast("ok", mode === "public" ? "This reply was sent." : "This note was added.");
      refreshQueue();
      return true;
    },
  });

  const load = useCallback(
    (quiet = false) =>
      getJson<HdTicketDetail>(`/api/helpdesk/tickets/${number}`, "Couldn't load that ticket.")
        .then((r) => {
          rememberRefs([r.ticket, r.parent, ...r.children]);
          setD(r);
          setError(null);
        })
        .catch((e: unknown) => {
          if (!quiet) setError({ status: e instanceof ApiError ? e.status : 0, message: (e as Error).message });
        }),
    [number]
  );

  useEffect(() => {
    setD(null);
    setError(null);
    void load();
    const t = setInterval(() => document.visibilityState === "visible" && load(true), 45_000);
    return () => clearInterval(t);
  }, [load]);

  // 1.29.8 (./after-solve): the ticket's place in the list it was opened from, and where a solve leaves the agent.
  const place = usePlace(places, number, qs);
  const afterSolve = useAfterSolve();
  /** Solved: on to the next ticket or the list, if that is their choice. Says whether it moved. */
  const moveOn = useRef<() => boolean>(() => false);
  moveOn.current = () => {
    if (afterSolve === "stay") return false;
    const next = afterSolve === "next" ? place?.next ?? place?.prev ?? null : null;
    router.push(next ? `/desk/tickets/${next}${qs}` : `/desk${qs}`);
    return true;
  };

  // 1.29.8: a reply or a solve of this ticket went out, or was taken back (./undo-send).
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<{ number: number }>).detail.number !== number) return;
      void load(true);
    };
    window.addEventListener(SEND_SETTLED, on);
    return () => window.removeEventListener(SEND_SETTLED, on);
  }, [number, load]);

  // Returns whether the change went through (1.20.0: Claude's Apply cards read it).
  const patch = useCallback(
    async (p: HdTicketPatch & { via?: "claude_desk" }, ok?: string): Promise<boolean> => {
      // 1.40.0: a request whose workflow has steps still open (workflow-multi/open-steps); keeping it open changes nothing.
      if (!(await askOpenSteps(d?.workflow, p.status))) return false;
      // 1.19.3: a linked asset may log a maintenance record once solved (lib/helpdesk/assets); cancelling keeps it open.
      let maintenance: MaintenancePlan | null = null;
      if (p.status === "solved") {
        const plan = await askMaintenanceOnSolve(number, d?.ticket.subject ?? "");
        if (plan === false) return false;
        maintenance = plan;
      }
      // A team that records time asks for it before a solve (1.19.1, agent V8); cancelling keeps it open.
      if (p.status === "solved" && !(await askTimeOnSolve(number, me.id))) return false;
      // 1.20.5: a "Before you solve" requirement set asks for what the ticket still needs; cancelling keeps it open.
      // What the dialog collects goes in this same PATCH, so it is saved only if the ticket is solved.
      const withExtras = (extra: SolveExtras | null) => (extra ? { ...p, ...extra.solve_fields, solve_answers: extra.solve_answers } : p);
      // 1.29.8: Solve can be taken back for a few seconds (lib/helpdesk/undo-send); not one Claude's card applies, nor
      // one with a maintenance record, which this page writes as soon as the ticket is solved.
      const undo = p.status === "solved" && !p.via && !maintenance;
      let body: typeof p & { solve_answers?: unknown; undo?: boolean } = p;
      if (p.status === "solved") {
        const extra = await askBeforeYouSolve(number, { applies: d?.before_solve === true, subject: d?.ticket.subject });
        if (extra === false) return false;
        body = withExtras(extra);
      }
      setBusy(true);
      try {
        let r: unknown;
        try {
          r = await sendJson(`/api/helpdesk/tickets/${number}`, "PATCH", undo ? { ...body, undo } : body, "Couldn't update the ticket.");
        } catch (e) {
          // A set switched on since this ticket was loaded: the server said what it needs, so ask now and try once more.
          if (!(e instanceof ApiError && p.status === "solved" && body === p && isSolveRequirementBlock(e.message))) throw e;
          setBusy(false);
          const extra = await askBeforeYouSolve(number, { force: true, subject: d?.ticket.subject });
          if (extra === false) return false;
          if (!extra) throw e;
          setBusy(true);
          r = await sendJson(`/api/helpdesk/tickets/${number}`, "PATCH", { ...withExtras(extra), ...(undo ? { undo } : {}) }, "Couldn't update the ticket.");
        }
        const wait = (r as { pending?: Wait } | null)?.pending;
        if (wait) {
          announceWait(wait, { uid: me.id, number, what: "solve", go: (href) => router.push(`${href}${qs}`) });
          if (!moveOn.current()) await load(true);
          return true;
        }
        // The route may answer with the detail, the ticket, or nothing useful.
        const t = itemOf<Partial<HdTicketDetail>>(r, "detail");
        if (t && "ticket" in t && t.messages) setD(t as HdTicketDetail);
        else await load(true);
        if (ok) toast("ok", ok);
        if (maintenance) void logMaintenanceAfterSolve(number, maintenance);
        refreshQueue();
        if (p.status === "solved" && !p.via) moveOn.current();
        return true;
      } catch (e) {
        // A workflow task with required hand-off fields is solved through Mark done (agent M).
        // 1.19.2: required checklist items first (agent W3): say so and show them.
        if (e instanceof ApiError && isChecklistBlock(e.message)) {
          toast("error", e.message);
          goTab("conversation");
          revealChecklists(number);
        } else if (e instanceof ApiError && e.status === 409 && p.status === "solved" && d?.parent) openTaskOutcome(number);
        else toast("error", (e as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [number, load, refreshQueue, d?.parent, d?.workflow, d?.ticket.subject, d?.before_solve, me.id, router, qs, goTab]
  );

  // 1.40.0: opened by "Ask the requester" on one of its steps (workflow-multi/TaskRequester): the cursor goes to the reply, once.
  const loaded = d?.ticket.number === number;
  useEffect(() => {
    if (!loaded || window.location.hash !== REPLY_HASH) return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    requestAnimationFrame(() => composer.current?.focus("public"));
  }, [loaded, number]);

  // Claude in the desk (1.20.0): the panel works on this ticket while it is open here.
  useClaudeTicket(
    d && d.can_work
      ? {
          number: d.ticket.number,
          subject: d.ticket.subject,
          // 1.20.18: while the reply is in another window, Claude's draft goes there.
          fill: (text, mode, replace) => (elsewhere.away ? elsewhere.fill(text, mode, replace) : composer.current?.fill(text, mode, replace)),
          apply: (p) => patch(p as HdTicketPatch & { via?: "claude_desk" }),
          reload: () => void load(true),
        }
      : null
  );

  async function afterSend({ macro, status, review, warning }: { macro: HdMacro | null; status: HdStatus | null; review?: boolean; warning?: string }) {
    if (macro) {
      const p: HdTicketPatch = {};
      if (macro.actions.priority) p.priority = macro.actions.priority;
      if (macro.actions.team_id) p.team_id = macro.actions.team_id;
      if (macro.actions.tags_add?.length && d) p.tags = Array.from(new Set([...d.ticket.tags, ...macro.actions.tags_add]));
      if (Object.keys(p).length) await patch(p);
      // 1.43.0: and its checklists.
      if (macro.actions.checklist_ids?.length) await addMacroChecklists(number, macro.id);
    }
    refreshQueue();
    if (status === "solved" && !review && !warning && moveOn.current()) return;
    await load(true);
  }

  const t = d?.ticket;
  // 1.29.8: its tab in the installed app (../tabs) shows the subject.
  useTicketTabTitle(number, t?.subject, t?.step_ref);
  const can = !!d?.can_work;
  const closed = t?.status === "solved" || t?.status === "closed";
  // A merged ticket is read-only: no composer, no status menu (1.19.1; the routes refuse too).
  const merged = !!t?.merged_into;
  // 1.30.0 Log contact: a person is waiting, and this agent may add notes and answer (the route checks the same).
  const canLog = !!t && t.automated !== 1 && can$("tickets.internal_note") && (can$("tickets.reply_public") || can$("tickets.reply_needs_review"));

  useDeskKeys(
    {
      // 1.20.18: while the reply is in another window, r and n (and Shift+O) bring that window forward.
      r: () => (elsewhere.away ? elsewhere.show() : toReply("public")),
      n: () => (elsewhere.away ? elsewhere.show() : toReply("internal")),
      l: () => canLog && (elsewhere.away ? elsewhere.show() : toReply("contact")),
      O: (e) => {
        // Shift+O only: Caps Lock and o is not the shortcut.
        if (merged || !e.shiftKey) return;
        if (elsewhere.away) elsewhere.show();
        else if (popoutAllowed()) composer.current?.popOut();
      },
      e: () => t && !closed && can$("tickets.change_status") && patch({ status: "solved" }, `${ticketRef(t)} solved.`),
      "[": () => place?.prev && router.push(`/desk/tickets/${place.prev}${qs}`),
      "]": () => place?.next && router.push(`/desk/tickets/${place.next}${qs}`),
      a: () => t && can$("tickets.assign_self") && t.assignee_id !== me.id && patch({ assignee_id: me.id }, "Assigned to you."),
    },
    can
  );

  const back = (
    <DeskLink href={`/desk${qs}`} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 lg:hidden">
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {title}
    </DeskLink>
  );

  // 1.19.4 (C7): a ticket in the recycle bin answers 410; it opens read-only with the bin's banner (mock-up v3).
  if (error?.status === 410) return <BinnedTicketPane number={number} back={{ href: `/desk${qs}`, label: title }} restoredHref={`/desk/tickets/${number}${qs}`} onRestored={() => { refreshQueue(); void load(); }} />;
  if (error) {
    return (
      <div className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
        {back}
        <PageHeader className="sr-only" title={`Ticket ${refOf(number)}`} />
        <EmptyState
          icon={error.status === 404 ? <Inbox /> : error.status === 403 ? <ShieldOff /> : <TriangleAlert />}
          title={error.status === 404 ? `There's no ticket ${refOf(number)}` : error.status === 403 ? "This ticket belongs to another team" : "Couldn't load this ticket"}
          body={
            error.status === 404
              ? "It may have been deleted, or the number is wrong."
              : error.status === 403
                ? "You can open tickets of the teams you're in and tickets assigned to you."
                : error.message
          }
          action={error.status === 404 || error.status === 403 ? { href: `/desk${qs}`, label: "Back to the queue" } : { onClick: () => void load(), label: "Try again" }}
        />
      </div>
    );
  }

  if (!d || !t) {
    return (
      <div className="min-w-0 flex-1 p-6" aria-busy>
        <PageHeader className="sr-only" title={`Ticket ${refOf(number)}`} />
        <LoadingRow className="py-16" />
      </div>
    );
  }

  // 1.40.0: a workflow step's own ticket has nobody to reply to (unless someone was added to it): notes only, and its request's requester above.
  const noReply = isTaskTicket(d) && !t.requester_id && !t.requester_email;
  // 1.39.3: a reply on its way out waits where it will land, so the box doesn't move when it goes: under the box when the
  // newest is on top, above it when the oldest is (and KeepBox makes up the difference).
  const waiting = can && d.pending_sends ? <PendingSends list={d.pending_sends} onChanged={() => void load(true).then(refreshQueue)} /> : null;
  // The reply area: Claude's draft, then the composer (or what stands in its place). On paper it is left out.
  const reply = (
    <div className={`flex min-w-0 flex-col gap-3 print:hidden ${newest ? "" : "order-last"}`} data-testid="ticket-reply-area">
      {!newest && waiting}
      {can && !merged && !elsewhere.away && <ClaudeDraftCard number={t.number} onUse={(body, files) => composer.current?.fill(body, "public", null, files)} />}
      {can && merged ? (
        <MergedComposerLock d={d} />
      ) : can && elsewhere.away ? (
        // 1.20.18: the reply is open in another window: one quiet line here, never a second box to send from.
        <ReplyElsewhere
          state={elsewhere.state}
          onShow={elsewhere.show}
          onBringBack={elsewhere.bringBack}
          onTakeBack={elsewhere.takeBackAnyway}
          onKeepWaiting={elsewhere.keepWaiting}
        />
      ) : can && noReply && !can$("tickets.internal_note") ? null : can ? (
        <>
          {!noReply && !t.requester_id && !t.requester_email && t.automated !== 1 && t.requester_name && (
            <p className="notice-info mb-2 rounded-lg border px-3 py-2 text-sm" data-testid="no-address">
              {t.requester_name} left no email address, so a reply isn&apos;t emailed to anyone.
            </p>
          )}
          <div ref={box} data-testid="reply-box-place">
            <Composer
              // 1.20.18: one composer per ticket, so a reply handed back from a pop-out is picked up on arrival.
              key={t.number}
              ref={composer}
              number={t.number}
              subject={t.subject}
              requesterName={t.requester_name}
              ccCount={people.people?.ccs.length ?? 0}
              agentName={me.name}
              suggestions={d.suggested_articles}
              onSent={afterSend}
              forReview={!can$("tickets.reply_public")}
              allowNotes={can$("tickets.internal_note")}
              allowPublic={!noReply}
              askFirst={(s) => askOpenSteps(d.workflow, s)}
              allowContact={canLog && !noReply}
              defaultMode={t.automated === 1 || noReply ? "internal" : "public"}
              automated={t.automated === 1}
              latestMessageId={latestMessageId(d.messages)}
              onNewer={() => void load(true)}
              beforeSolve={d.before_solve === true}
              handoff={elsewhere.pendingAck ? "peek" : "take"}
              onPopOut={elsewhere.popOut}
            />
          </div>
        </>
      ) : (
        <p className="notice-warn rounded-lg border px-3 py-2 text-sm">You can read this ticket but not work it: it belongs to a team you're not in.</p>
      )}
      {newest && waiting}
    </div>
  );

  const chip = statusChip(t);
  const stopped = t.workflow_state === "blocked";
  const reached = latestContact(d.messages);
  // Agent O's contact cards: the requester's card says whether they are VIP.
  const vip = (d.requester as typeof d.requester & { card?: { vip?: { vip: boolean; reason: string } } }).card?.vip;
  const statusOptions = HD_STATUSES.filter((s) => s !== "closed" || t.status === "closed").map((s) => ({ value: s, label: HD_STATUS_LABEL[s] }));

  // 1.20.12 (STYLEGUIDE §Helpdesk: the desk, "Desk panes own their scroll"): with the side column
  // beside the conversation (@2xl), the header and the requester strip stay put and the two
  // columns each scroll on their own, to their own end; the article itself then has nothing to
  // scroll. Narrower (one column, a phone) the article is the pane's one scroll, as before.
  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <article
        aria-labelledby="ticket-subject"
        // A click on text in a scroll area focuses it (not the page's <main>), so Page Down, Space
        // and the arrows scroll the area under the pointer; the same on the two columns below.
        tabIndex={-1}
        className="@container flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto px-4 pt-4 outline-none sm:px-6 sm:pt-5 print:block print:overflow-visible"
      >
        {back}
        <PageHeader className="sr-only" title={`Ticket ${ticketRef(t)}: ${t.subject}`} />
        {/* A major incident's own ticket, or one linked to it (1.19.2, agent W1). */}
        {can && <IncidentBanner number={t.number} refreshKey={t.updated_at} />}
        {/* 1.20.27: the subject block grows from 22rem, so on a desk pane the actions keep their row
            beside it and on a phone they wrap under it (Solve and More were pushed off a 390px screen). */}
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1 basis-[min(100%,22rem)]">
            <p className="text-xs text-slate-500">
              {ticketRef(t)}
              {place?.at && place.of > 1 && (
                <span data-testid="ticket-place">
                  {" "}· {place.at} of {Math.max(place.of, listTotal ?? 0)}
                </span>
              )}
              {t.import_ref && typeof t.source_ref?.import_label === "string" && <span data-testid="import-ref"> · {t.source_ref.import_label}</span>}
              {t.team_name && ` · ${t.team_name}`} ·{" "}
              <span className="whitespace-nowrap">
                opened <RelativeTime value={t.created_at} />
              </span>{" "}
              {noReply ? `for ${d.step?.requester_name || t.requester_name || "a request"}` : `by ${t.requester_name || t.requester_email}`}
              {/* 1.20.2: the help address it came in on, while more than one is listed (lib/helpdesk/mailboxes). */}
              {d.mailboxes && t.mailbox_address && <span data-testid="ticket-address"> · to {t.mailbox_address}</span>}
              {d.parent && (
                <>
                  {" "}·{" "}
                  {d.step ? `Step ${d.step.n} of ${d.step.of} of` : "step of"}{" "}
                  {/* 1.19.4 (C7): a request in the recycle bin is never named. */}
                  {d.parent.deleted ? (
                    "a deleted ticket"
                  ) : (
                    <DeskLink href={d.step && !d.step.can_work_request ? requestViewHref(d.parent.number, t.number) : `/desk/tickets/${d.parent.number}${qs}`} className="link">
                      {ticketRef(d.parent)} {d.parent.subject}
                    </DeskLink>
                  )}
                </>
              )}
            </p>
            <h2 id="ticket-subject" className="mt-1 text-xl font-bold text-slate-900">
              {t.subject}
            </h2>
            {/* 1.20.27: the workflow state sits with the subject's other chips, not beside the status pill as a second status. */}
            {t.in_workflow && !closed && (
              <span className="mt-1.5 inline-flex">
                <span className={chipClass(stopped ? "warn" : "accent")}>{stopped ? HD_WORKFLOW_STOPPED_LABEL : HD_IN_WORKFLOW_LABEL}</span>
              </span>
            )}
            {/* 1.20.34: parked until its event (lib/helpdesk/desk-calendar-park): the chip, with Wake now and Change prep window beside it. */}
            {t.parked_until && t.status === "on_hold" && (
              <ParkedChip
                number={t.number}
                parkedUntil={t.parked_until}
                until={t.park_reason === "until"}
                event={d.event}
                canChange={can && can$("tickets.change_status") && !merged}
                onChanged={() => void load(true).then(refreshQueue)}
              />
            )}
            {/* 1.30.0: the latest answer was given outside the ticket (lib/helpdesk/contact-log). */}
            {!closed && reached?.contact && (
              <span className="mt-1.5 inline-flex" data-testid="contact-chip">
                <span className={chipClass("accent")}>
                  <PhoneCall className="h-3.5 w-3.5" aria-hidden /> {HD_CONTACT_CHIP[reached.contact]}
                </span>
              </span>
            )}
            {can && <TicketPresence number={t.number} className="mt-1.5" />}
            {vip?.vip &&<VipChip size="md" reason={vip.reason} className="mt-1.5" />}
            {(t.automated === 1 || t.source === "alert") && (
              <span className="mt-1.5 inline-flex">
                <AutomatedChip size="md" ticket={t} />
              </span>
            )}
            {isPortalTicket(t) && (
              <span className="mt-1.5 inline-flex">
                <OutsideCustomerChip size="md" ticket={t} />
              </span>
            )}
            <TicketCcRow
              number={t.number}
              state={people}
              meId={me.id}
              requesterId={t.requester_id}
              canEdit={can && !closed && (can$("tickets.reply_public") || can$("tickets.reply_needs_review"))}
            />
          </div>
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            {place && (place.of > 1 || !place.at) && (
              <span className="inline-flex print:hidden" role="group" aria-label="Tickets in this list">
                <StepLink to={place.prev} qs={qs} label="Previous ticket" hotkey="[">
                  <ChevronUp aria-hidden />
                </StepLink>
                <StepLink to={place.next} qs={qs} label="Next ticket" hotkey="]">
                  <ChevronDown aria-hidden />
                </StepLink>
              </span>
            )}
            {can && can$("tickets.change_status") && !merged ? (
              <PickMenu
                label="Status"
                value={t.status}
                options={statusOptions}
                // Hang right from the pill: with Follow in the header the actions wrap at 1280px,
                // and an end-aligned menu then reached under the queue column (1.19.1).
                align="start"
                onPick={(s) => patch({ status: s }, `Status set to ${HD_STATUS_LABEL[s]}.`)}
                trigger={(p) => (
                  <button
                    {...p}
                    type="button"
                    disabled={busy}
                    data-tt="Status"
                    aria-label={`Status: ${HD_STATUS_LABEL[t.status]}`}
                    className={`inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-medium transition disabled:opacity-60 ${PILL_TONE[STATUS_TONE[t.status]]}`}
                  >
                    {HD_STATUS_LABEL[t.status]}
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                  </button>
                )}
              />
            ) : (
              <span className={chipClass(chip.tone)}>{chip.label}</span>
            )}
            {can && <FollowButton number={t.number} state={people} />}
            {can && !closed && can$("tickets.change_status") && (
              <span className="inline-flex">
                <Button icon={<CircleCheck />} busy={busy} onClick={() => patch({ status: "solved" }, `${ticketRef(t)} solved.`)} className="rounded-r-none">
                  Solve
                </Button>
                <PickMenu
                  label="After solving"
                  value={afterSolve}
                  options={AFTER_SOLVE}
                  align="end"
                  onPick={chooseAfterSolve}
                  trigger={(p) => (
                    <button {...p} type="button" aria-label="After solving" data-tt="After solving" data-tt-align="end" className={buttonClass("primary", "md", "rounded-l-none border-l border-white/30 px-1.5")}>
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                />
              </span>
            )}
            {/* 1.19.2: the menu also carries the major incident actions (agent W1), so it decides itself whether to show. */}
            {can && (
              <TicketMoreMenu
                ticket={t}
                number={t.number}
                href={`/desk/tickets/${t.number}${qs}`}
                canDelete={can$("tickets.delete")}
                mergeFrom={canMergeFrom(t, can$) ? t : null}
                onMerged={(keep) => { void load(true); refreshQueue(); if (keep !== t.number) router.push(`/desk/tickets/${keep}${qs}`); }}
                onDeleted={() => { refreshQueue(); router.push(`/desk${qs}`); }}
                onRestored={() => { refreshQueue(); router.push(`/desk/tickets/${t.number}${qs}`); }}
                onShared={() => { void load(true); people.reload(); }}
                onWorkflowStarted={() => { void load(true); refreshQueue(); }}
              />
            )}
          </div>
        </div>

        {/* The requester strip (1.20.3): full pane width, above the conversation and the side column. */}
        {noReply && d.step ? (
          <TaskRequester number={t.number} step={d.step} />
        ) : (
        <RequesterStrip
          number={t.number}
          canWork={can}
          refreshKey={contactsKey(d)}
          onReply={can && !merged ? () => (elsewhere.away ? elsewhere.show() : toReply("public")) : undefined}
          onRequesterChanged={can && !merged && !t.deleted_at ? () => void load(true).then(() => { refreshQueue(); people.reload(); }) : undefined}
        />
        )}

        {hasSteps && <TicketTabs tab={tab} go={goTab} href={tabHref} done={steps.view?.done ?? 0} of={steps.view?.of ?? 0} />}
        {tab === "steps" && (
          <div data-testid="ticket-steps-pane" tabIndex={-1} className="mt-3 min-w-0 pb-5 outline-none @2xl:-mx-6 @2xl:min-h-80 @2xl:flex-1 @2xl:overflow-y-auto @2xl:overscroll-contain @2xl:px-6 print:m-0 print:overflow-visible print:p-0">
            <StepsPane number={number} steps={steps} onChanged={() => void load(true).then(refreshQueue)} banner={<BlockedRunBanner detail={d} onChanged={() => void load(true).then(refreshQueue)} />} />
          </div>
        )}

        {/* One column: the grid is plain flow inside the article's scroll. Two (@2xl): it takes the
            height the header leaves (never less than 20rem; a short window then scrolls the article a
            little), each column is its own scroll reaching the pane's edge (the scrollbar at the edge,
            the padding inside), and overscroll-contain keeps a wheel at one column's end from moving
            anything else. pt-1 keeps a focus ring on the first card inside the clip. */}
        <div className={`mt-3 ${tab === "steps" ? "hidden" : "grid"} shrink-0 grid-cols-1 items-start gap-4 pb-4 sm:pb-5 @2xl:min-h-80 @2xl:flex-1 @2xl:grid-cols-[minmax(0,1fr)_15.5rem] @2xl:grid-rows-[minmax(0,1fr)] @2xl:items-stretch @2xl:gap-0 @2xl:pb-0 @5xl:grid-cols-[minmax(0,1fr)_18.5rem] print:pb-0`}>
          <div
            data-testid="ticket-conversation-pane"
            tabIndex={-1}
            className={`relative outline-none ${tab === "details" ? "hidden @2xl:flex print:flex" : "flex"} min-w-0 flex-col gap-3 pt-1 @2xl:-ml-6 @2xl:min-h-0 @2xl:overflow-x-hidden @2xl:overflow-y-auto @2xl:overscroll-contain @2xl:pb-5 @2xl:pl-6 @2xl:pr-4 print:m-0 print:overflow-visible print:p-0`}
          >
            <BlockedRunBanner detail={d} onChanged={() => void load(true).then(refreshQueue)} />
            <TaskOutcomeBar detail={d} onChanged={() => void load(true).then(refreshQueue)} />
            <MergedNotice d={d} />
            {/* A major incident's updates and linked tickets (1.19.2, agent W1). */}
            {can && <IncidentPanel number={t.number} refreshKey={t.updated_at} onChanged={() => void load(true).then(refreshQueue)} />}
            {/* Checklists (1.19.2, agent W3); refreshed as the timeline moves. */}
            {can && <TicketChecklists number={t.number} refreshKey={d.messages.length} onChanged={() => void load(true)} />}
            {/* 1.20.28: each agent's order (lib/helpdesk/conversation-shared): newest first with the reply box on top
                (the default), or oldest first with it at the bottom. The reply box is the same element either way. */}
            <ConversationOrder order={order} />
            {/* One reply area in one place in the page, whichever the order: switching never remounts the composer (its
                text, files, macro, note mode, reply lock and Claude's draft stay). Oldest first moves it to the end
                with CSS order alone; the page order is the default's (newest first). */}
            <KeepBox box={box} watch={newest ? "" : `${d.messages.length}:${d.messages[d.messages.length - 1]?.id ?? 0}:${(d.pending_sends ?? []).map((p) => `${p.id}${p.state}`).join()}`}>
              {reply}
            </KeepBox>
            <Conversation
              key={t.number}
              order={order}
              messages={d.messages}
              requesterId={t.requester_id}
              requesterEmail={t.requester_email}
              requesterName={t.requester_name}
              meId={me.id}
              ticketNumber={t.number}
              origins={d.merge?.message_origins}
              originals={can}
            />
          </div>
          <div
            data-testid="ticket-side-pane"
            tabIndex={-1}
            className={`relative outline-none min-w-0 ${hasSteps && tab === "conversation" ? "hidden @2xl:block print:block" : ""} @2xl:-mr-6 @2xl:min-h-0 @2xl:overflow-x-hidden @2xl:overflow-y-auto @2xl:overscroll-contain @2xl:pb-5 @2xl:pl-2 @2xl:pr-6 @2xl:pt-1 print:m-0 print:overflow-visible print:p-0`}
          >
            <SidePanel
              d={d}
              onPatch={patch}
              onInsertArticle={(title, url) => composer.current?.insertLink(title, url)}
              onReply={() => (elsewhere.away ? elsewhere.show() : toReply("public"))}
              onReload={() => void load(true)}
            />
          </div>
        </div>
        {/* The solve flow's "Log a maintenance record" dialog (1.19.3, assets/SolveMaintenance). */}
        <SolveMaintenanceHost />
        {/* The solve flow's "Before you solve" dialog (1.20.5, solve/BeforeYouSolve). */}
        <BeforeYouSolveHost onChanged={() => void load(true)} />
      </article>
    </div>
  );
}

/**
 * 1.20.28: the conversation's Order (STYLEGUIDE §Helpdesk: the desk, "Order and fold"): a quiet picker at the column's
 * right, like the queue's Sort. The choice is the agent's desk preference, so it follows them across devices.
 */
function ConversationOrder({ order }: { order: HdTicketOrder }) {
  return (
    <div className="-mb-1 flex justify-end print:hidden">
      <PickMenu
        label="Order"
        value={order}
        options={HD_TICKET_ORDERS.map((o) => ({ value: o, label: HD_TICKET_ORDER_LABEL[o], hint: HD_TICKET_ORDER_HINT[o] }))}
        onPick={chooseTicketOrder}
        trigger={(p) => (
          <button
            {...p}
            type="button"
            aria-label={`Order: ${HD_TICKET_ORDER_LABEL[order]}`}
            data-testid="conversation-order"
            className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 pointer-coarse:h-9 pointer-coarse:px-2"
          >
            <ArrowDownUp className="h-3.5 w-3.5" aria-hidden />
            <span>Order:</span>
            <span className="text-slate-700">{HD_TICKET_ORDER_LABEL[order]}</span>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      />
    </div>
  );
}

/** "Merge into another ticket…" (1.19.1): tickets.merge, and not already merged, closed, or part of a running workflow. */
function canMergeFrom(t: HdTicketDetail["ticket"], can$: (cap: string) => boolean): boolean {
  return can$("tickets.merge") && !t.merged_into && t.status !== "closed" && !t.in_workflow && !t.parent_ticket_id;
}

function TicketMoreMenu({
  ticket,
  number,
  href,
  onDeleted,
  canDelete = true,
  mergeFrom = null,
  onMerged,
  onShared,
  onRestored,
  onWorkflowStarted,
}: {
  ticket: HdTicketDetail["ticket"];
  number: number;
  /** Its address with the list it was opened from. */
  href: string;
  onDeleted: () => void;
  canDelete?: boolean;
  mergeFrom?: MergeCandidate | null;
  onMerged?: (keep: number) => void;
  /** 1.19.4 (C6): after a share, reload the timeline and the followers. */
  onShared?: () => void;
  /** 1.19.4 (C7): the delete toast's Undo put it back. */
  onRestored?: () => void;
  /** 1.20.21: a workflow was started from this ticket (on it, or on a new request linked to it). */
  onWorkflowStarted?: () => void;
}) {
  const [merging, setMerging] = useState(false);
  const incident = useIncidentMenu(ticket);
  const share = useShareMenu(ticket, { onShared });
  // 1.20.21: "Start a workflow…" (../workflow-start), workflows.start on an open ticket that is not a task.
  const workflow = useStartWorkflowMenu(ticket, { onStarted: onWorkflowStarted });
  // 1.19.4 (C7): "Delete ticket…" moves it to the recycle bin (../recycle-bin DeleteTicketsDialog, mock-up v1).
  const [deleting, setDeleting] = useState(false);
  const tabs = useTicketTabsOn();
  if (!share.any && !canDelete && !mergeFrom && !incident.any && !workflow.any && !tabs) return null;
  return (
    <div>
      <MoreMenu name={`ticket ${refOf(number)}`} variant="bordered" size="md" width="w-64">
        {(close) => (
          <>
            {/* 1.19.4 order (mock-up u1): share, copy link, print (C6) | incidents | start a workflow (1.20.21) | merge | delete (C7). */}
            {tabs && (
              <MenuItem icon={<PanelTop />} onClick={() => { close(); openTicketTab(href, ticket.subject, ticket.step_ref); }}>
                Open in a new tab
              </MenuItem>
            )}
            {share.items(close)}
            {(incident.any || workflow.any || mergeFrom || canDelete) && <MenuSeparator />}
            {incident.items(close)}
            {incident.any && (workflow.any || mergeFrom || canDelete) && <MenuSeparator />}
            {workflow.items(close)}
            {workflow.any && (mergeFrom || canDelete) && <MenuSeparator />}
            {mergeFrom && (
              <MenuItem icon={<GitMerge />} onClick={() => { close(); setMerging(true); }}>
                Merge into another ticket…
              </MenuItem>
            )}
            {mergeFrom && canDelete && <MenuSeparator />}
            {canDelete && (
              <MenuItem danger icon={<Trash2 />} onClick={() => { close(); setDeleting(true); }}>
                Delete ticket…
              </MenuItem>
            )}
          </>
        )}
      </MoreMenu>
      {mergeFrom && (
        <MergeDialog
          open={merging}
          onClose={() => setMerging(false)}
          tickets={[mergeFrom]}
          findOther
          onMerged={(keep) => { setMerging(false); onMerged?.(keep); }}
        />
      )}
      {incident.dialogs}
      {workflow.dialogs}
      {canDelete && (
        <DeleteTicketsDialog
          open={deleting}
          tickets={[{ number, subject: ticket.subject }]}
          onClose={() => setDeleting(false)}
          onDeleted={() => onDeleted()}
          onRestored={() => onRestored?.()}
        />
      )}
      {share.dialogs}
    </div>
  );
}

const AFTER_SOLVE: { value: HdAfterSolve; label: string }[] = [
  { value: "stay", label: "Stay on the ticket" },
  { value: "next", label: "Open the next ticket" },
  { value: "list", label: "Go back to the list" },
];

/** Previous or Next in the list the ticket was opened from (1.29.8); at an end it stays in place, off. */
function StepLink({ to, qs, label, hotkey, children }: { to: number | null; qs: string; label: string; hotkey: string; children: React.ReactNode }) {
  const keys = useSingleKeyOn();
  const cls = iconButtonClass("quiet", "md");
  if (to === null) {
    return (
      <button type="button" disabled aria-label={label} className={cls}>
        {children}
      </button>
    );
  }
  return (
    <DeskLink href={`/desk/tickets/${to}${qs}`} aria-label={label} aria-keyshortcuts={keys ? hotkey : undefined} data-tt={keys ? `${label} (${hotkey})` : label} className={cls}>
      {children}
    </DeskLink>
  );
}
