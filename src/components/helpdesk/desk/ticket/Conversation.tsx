"use client";

// A ticket's conversation in the desk: public messages as cards (an agent's
// reply carries the accent edge), internal notes in the amber note card with
// the "Internal note" chip (never shown to the requester), and system events
// (assignments, rules, workflow steps) as one muted line.
// Bodies are Markdown through the house MarkdownView (sanitised).
// 1.20.8: with `originals`, a message whose email had an HTML part carries
// the quiet "View original" control (./OriginalEmail); the text body stays
// what the card shows.
// 1.20.11: with `originals`, such a message shows its email formatted in
// place of the text body (./InlineEmail), with a "Plain text" / "Formatted"
// switch and "Open in a window" (the 1.20.8 dialog, where Print is). Other
// messages, and every other caller, are as before.
// 1.20.28 (lib/helpdesk/conversation-shared): field changes are activity
// lines like the status and CC lines (an automation's with a bot and its
// rule's name), an automation's own note is a compact note card, files are a
// list under their message (a picture the formatted email draws itself is
// left out of it), and `order="newest"` (the ticket pane's default) shows the
// newest first with older history folded behind "Show N earlier messages".
// Every other caller keeps oldest first, unfolded.
// 1.40.0: a run of checklist ticks by one person is one line that opens to
// name the items (conversation-shared foldTicks).

import { Component, createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Bot,
  CalendarCheck,
  Handshake,
  Hourglass,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Flag,
  FolderTree,
  Forward,
  History,
  Languages,
  ListChecks,
  Lock,
  Mail,
  MessageCircle,
  Paperclip,
  PencilLine,
  PhoneCall,
  RotateCw,
  SlidersHorizontal,
  UserMinus,
  UserPlus,
  UserRoundCheck,
  UserRoundPen,
  UserRoundX,
  Users,
  Voicemail,
  type LucideIcon,
} from "lucide-react";
import { isShareLine } from "@/lib/helpdesk/share-shared";
import {
  activityIcon,
  automationRule,
  fileKind,
  foldLabel,
  foldTicks,
  foldedIds,
  isActivityLine,
  ruleBehind,
  isChangeLine,
  isPicture,
  isTickRun,
  listedFiles,
  plainChangeText,
  splitChangeLine,
  tickOf,
  workflowRuns,
  type HdActivityIcon,
  type HdFileTone,
  type HdTickRun,
  type HdTicketOrder,
} from "@/lib/helpdesk/conversation-shared";
import { ReviewStateChip } from "../roles/role-ui";
import { ContactHoverCard } from "@/components/helpdesk/contacts/ContactHoverCard";
import type { HdReviewState } from "@/lib/helpdesk/roles-shared";
import { chipClass } from "@/components/Chip";
import { DownloadFile, FileLink } from "@/components/files/FileLink";
import { PictureViewer } from "@/components/files/PictureViewer";
import { isPictureName } from "@/lib/file-kinds";
import { previewHref } from "@/lib/file-preview-shared";
import { MarkdownView } from "@/components/MarkdownView";
import { RelativeTime } from "@/components/RelativeTime";
import { initialsOf } from "@/components/UserAvatar";
import type { HdAttachment, HdMessage } from "@/lib/helpdesk/types";
import { contactLine, type HdContactWay } from "@/lib/helpdesk/contact-shared";
import { bytesLabel, firstName } from "../ui";
import { VoicemailLine } from "./LogContact";
import { OriginalEmailDialog } from "./OriginalEmail";
import { useInlineEmail } from "./InlineEmail";
import { MailStateLine } from "./MailStateLine";
import { WhyLine } from "./WhyLine";
import { TicketMailHoldBanner } from "../MailHoldBanner";

const VIA: Record<string, string> = { email: "by email", portal: "in Get help", desk: "", system: "", mcp: "via Claude", customer_portal: "in the customer portal", api: "via API" };

const ACTIVITY_ICON: Record<HdActivityIcon, LucideIcon> = {
  bot: Bot,
  rename: PencilLine,
  team: Users,
  assign: UserRoundCheck,
  unassign: UserRoundX,
  category: FolderTree,
  priority: Flag,
  field: SlidersHorizontal,
  event: CalendarCheck,
  park: Hourglass,
  language: Languages,
  solve: ClipboardCheck,
  "cc-add": UserPlus,
  "cc-remove": UserMinus,
  requester: UserRoundPen,
  status: RotateCw,
  files: Paperclip,
  checklist: ListChecks,
  other: History,
};

const CONTACT_ICON: Record<HdContactWay, LucideIcon> = { call: PhoneCall, voicemail: Voicemail, visit: Handshake, chat: MessageCircle, email: Mail };

/** A file's type square (STYLEGUIDE §Helpdesk: the desk, "Files under a message"): white on a fixed hue, both themes. */
const FILE_TONE: Record<HdFileTone, string> = {
  red: "bg-red-600",
  blue: "bg-blue-600",
  green: "bg-emerald-600",
  orange: "bg-orange-600",
  violet: "bg-violet-600",
  sky: "bg-sky-600",
  slate: "bg-slate-500",
};

/** The id a message's row carries, for a link to it (/desk/tickets/1047#message-88). */
export const messageAnchor = (id: number) => `message-${id}`;

export function Conversation({
  messages,
  requesterId,
  requesterEmail = null,
  requesterName = "",
  meId,
  ticketNumber,
  origins,
  originals = false,
  order = "oldest",
}: {
  /** The requester's address: an email with no account behind it is theirs when it comes from it (the fold's sides). */
  requesterEmail?: string | null;
  /** Whom a logged contact was with ("Called Dana", 1.30.0). */
  requesterName?: string;
  /** With it, authors' names open their contact card on hover (agent O). */
  ticketNumber?: number;
  messages: HdMessage[];
  requesterId: number | null;
  meId: number;
  /** Message id → the ticket a merge moved it from ("from #1051", 1.19.1). */
  origins?: Record<number, number>;
  /** 1.20.8: offer "View original" on emailed messages (the ticket pane of an agent who works the ticket); 1.20.11: and show them formatted. */
  originals?: boolean;
  /** 1.20.28: "newest" (the ticket pane's default) shows the newest first and folds older history; "oldest" is the plain order. */
  order?: HdTicketOrder;
}) {
  const [original, setOriginal] = useState<HdMessage | null>(null);
  const newest = order === "newest";
  // The fold is decided once, as the conversation opens, as the set of messages it hides: anything not in it stays in
  // view, whatever its time (a message that arrives, a newbie's reply approved later, which moves to the end, or one
  // merged in), and an expanded history stays expanded.
  const [folds] = useState<Set<number>>(() => foldedIds(messages, { requesterId, requesterEmail }));
  const [expanded, setExpanded] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const firstRevealed = useRef<number | null>(null);

  const hiddenAll = newest && !expanded ? messages.filter((m) => folds.has(m.id)) : [];
  const hiddenCount = hiddenAll.filter((m) => !isActivityLine(m)).length;
  const folding = hiddenCount > 0;
  const shown = folding ? messages.filter((m) => !folds.has(m.id)) : messages;
  const hidden = folding ? hiddenAll : [];

  // A link to a message (#message-88) that is folded opens the history; either way it is scrolled to once shown.
  const linked = useRef<number | null>(null);
  const [linkTick, setLinkTick] = useState(0);
  useEffect(() => {
    const hit = /^#message-(\d+)$/.exec(window.location.hash);
    if (!hit || !messages.some((m) => m.id === Number(hit[1]))) return;
    linked.current = Number(hit[1]);
    if (folding && hidden.some((m) => m.id === linked.current)) setExpanded(true);
    else setLinkTick((n) => n + 1);
    // Once, as the conversation opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After the render that shows them: the linked message is scrolled to, or focus moves to the first message the
  // fold revealed (the button itself goes away).
  useEffect(() => {
    if (linked.current !== null) {
      // Not on screen yet (the fold opens in the next render): this runs again then.
      const el = document.getElementById(messageAnchor(linked.current));
      if (!el || !el.getClientRects().length) return;
      linked.current = null;
      requestAnimationFrame(() => el.scrollIntoView({ block: "start" }));
      return;
    }
    if (!expanded || firstRevealed.current === null) return;
    const el = document.getElementById(messageAnchor(firstRevealed.current));
    firstRevealed.current = null;
    el?.focus({ preventScroll: true });
  }, [expanded, linkTick]);

  // 1.41.0: a workflow's lines in a row show as the newest one; a link to one of the others opens them.
  const [openRuns, setOpenRuns] = useState<Set<number>>(() => new Set());
  const runs = workflowRuns(shown);
  const tucked = new Map<number, number[]>();
  const shutIds = new Set<number>();
  for (const r of runs) {
    if (openRuns.has(r[0]) || (linked.current !== null && r.includes(linked.current))) continue;
    tucked.set(r[r.length - 1], r);
    for (const id of r.slice(0, -1)) shutIds.add(id);
  }

  const item = (m: HdMessage, offscreen = false) => {
    // Folded rows are in the page for print (which is full and oldest first) but not on screen.
    const display = offscreen ? "hidden print:flex" : "flex";
    if (isActivityLine(m) && !isShareLine(m)) return <ActivityLine key={m.id} m={m} origin={origins?.[m.id]} display={display} ticket={origins?.[m.id] ?? ticketNumber} />;
    // 1.19.4 (area C6): "Ana shared this with Sam", an internal line agents alone see.
    if (isShareLine(m)) {
      return (
        <li
          key={m.id}
          id={messageAnchor(m.id)}
          tabIndex={-1}
          className={`${display} flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-slate-200 bg-surface px-3 py-2 text-xs text-slate-600 outline-none`}
          data-testid="share-line"
        >
          <Forward className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
          {/* The body is Markdown (names escaped by lib/helpdesk/md-inline), as in a note card. */}
          <div className="min-w-0 flex-1 [&>.doc-prose]:inline [&_.doc-prose]:text-xs! [&_.doc-prose]:text-slate-600! [&_.doc-prose_p]:my-0 [&_.doc-prose_p]:inline">
            <MarkdownView content={m.body} inline /> · <RelativeTime value={m.created_at} />
          </div>
          <span className={chipClass("warn", "sm")}>Agents only</span>
        </li>
      );
    }
    return (
      <MessageCard
        key={m.id}
        m={m}
        requesterId={requesterId}
        requesterName={requesterName}
        meId={meId}
        ticketNumber={ticketNumber}
        origin={origins?.[m.id]}
        original={originals && m.has_original_html === true}
        onOpenOriginal={() => setOriginal(m)}
        className={offscreen ? "hidden print:block" : ""}
      />
    );
  };

  // 1.40.0: ticks fold into runs oldest first, then the order is the list's.
  const entries = (list: HdMessage[]) => (newest ? foldTicks(list).reverse() : foldTicks(list));
  const entry = (e: HdMessage | HdTickRun<HdMessage>, offscreen = false) =>
    isTickRun(e) ? <TickRunLine key={`ticks-${e.id}`} run={e} newest={newest} origins={origins} display={offscreen ? "hidden print:block" : "block"} /> : item(e, offscreen);
  const rows = newest ? [...shown].reverse() : shown;
  const folded = newest ? [...hidden].reverse() : hidden;
  // Newest first prints oldest first, like every printed conversation.
  const listClass = `flex gap-3 ${newest ? "flex-col print:flex-col-reverse" : "flex-col"}`;

  // 1.29.8: every picture in the messages on screen, in their order, for the viewer.
  const pictures = rows.flatMap((m) => listedFiles(m.attachments ?? [], false).filter((a) => isPictureName(a.name)));
  const [picture, setPicture] = useState<number | null>(null);
  const at = picture === null ? -1 : pictures.findIndex((a) => a.id === picture);

  // 1.25.0: replies of this ticket held for the desk's Microsoft 365 (lib/mail-outbox deskHold).
  const held = ticketNumber ? messages.filter((m) => m.mail_delivery?.state === "held") : [];

  return (
    <OpenPicture.Provider value={setPicture}>
      {held.length > 0 && <TicketMailHoldBanner held={held.length} reason={held[0].mail_delivery?.reason ?? ""} />}
      <KeepPlace list={list} watch={newest ? `${messages.length}:${messages[messages.length - 1]?.id ?? 0}` : ""}>
        <ol ref={list} className={listClass} aria-label="Conversation" data-order={order}>
          {entries(shown).flatMap((e) => {
            if (isTickRun(e)) return entry(e);
            const run = tucked.get(e.id);
            if (!run) return item(e, shutIds.has(e.id));
            const more = (
              <li key={`run-${run[0]}`} className="-my-1.5 px-1 print:hidden" data-testid="workflow-fold">
                <button type="button" aria-expanded={false} onClick={() => setOpenRuns((s) => new Set(s).add(run[0]))} className="ml-5.5 rounded text-xs font-medium text-compass-700 hover:underline">
                  {run.length - 1} more from the workflow
                </button>
              </li>
            );
            return newest ? [item(e), more] : [more, item(e)];
          })}
          {folding && (
            <li className="print:hidden" data-testid="conversation-fold">
              <button
                type="button"
                aria-expanded={false}
                onClick={() => {
                  firstRevealed.current = folded[0]?.id ?? null;
                  setExpanded(true);
                }}
                className="group flex w-full items-center gap-3 rounded-md py-1 text-xs font-medium text-compass-700 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200"
              >
                <span className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 group-hover:bg-compass-50">
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                  {foldLabel(hiddenCount)}
                </span>
              </button>
            </li>
          )}
          {folding ? entries(hidden).map((e) => entry(e, true)) : null}
        </ol>
      </KeepPlace>
      {/* The dialog is a portal to <body> (components/Modal): nothing of it renders inside the list. */}
      {originals && <OriginalEmailDialog message={original} onClose={() => setOriginal(null)} />}
      <PictureViewer pictures={pictures.map((a) => ({ href: fileHref(a.id), name: a.name }))} at={at < 0 ? null : at} onAt={(i) => setPicture(pictures[i].id)} onClose={() => setPicture(null)} />
    </OpenPicture.Provider>
  );
}

/**
 * Newest first puts a new message at the top of the list: when the agent has scrolled down into the conversation,
 * whatever they were reading stays where it was on screen (the scroll moves by what was added above it). A browser
 * with scroll anchoring of its own has already kept it, and then nothing moves. With the top of the list in view,
 * the new message simply shows there.
 */
class KeepPlace extends Component<{ list: RefObject<HTMLOListElement | null>; watch: string; children: ReactNode }> {
  getSnapshotBeforeUpdate(prev: { watch: string }): { el: Element; y: number; scroller: HTMLElement } | null {
    if (!this.props.watch || prev.watch === this.props.watch) return null;
    const list = this.props.list.current;
    const scroller = list ? scrollParent(list) : null;
    if (!list || !scroller) return null;
    const top = scroller.getBoundingClientRect().top;
    if (list.getBoundingClientRect().top >= top) return null;
    for (const el of Array.from(list.children)) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.bottom > top) return { el, y: r.top, scroller };
    }
    return null;
  }
  componentDidUpdate(_p: unknown, _s: unknown, snap: { el: Element; y: number; scroller: HTMLElement } | null) {
    if (!snap || !snap.el.isConnected) return;
    const dy = snap.el.getBoundingClientRect().top - snap.y;
    if (Math.abs(dy) >= 1) snap.scroller.scrollTop += dy;
  }
  render() {
    return this.props.children;
  }
}

export function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/**
 * 1.20.28: one muted line (STYLEGUIDE §Helpdesk: the desk, "Activity lines"): a status or CC line, or a field change
 * someone or an automation made. An automation's names its rule in bold after a bot, without "Automation:".
 */
function ActivityLine({ m, origin, display = "flex", ticket }: { m: HdMessage; origin?: number; display?: string; ticket?: number }) {
  const rule = ruleBehind(m);
  const kind = activityIcon(m);
  const Icon = ACTIVITY_ICON[kind];
  const change = isChangeLine(m);
  // A status line an automation wrote ("Automation: Triage changed the status…") names its rule like a change line.
  const split = change ? splitChangeLine(m) : automationRule(m.author_name) ? splitChangeLine(m) : null;
  return (
    <li
      id={messageAnchor(m.id)}
      tabIndex={-1}
      className={`${display} items-start gap-2 px-1 text-xs text-slate-500 outline-none`}
      data-testid="activity-line"
      data-activity={kind}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
      <span className="min-w-0 break-words">
        {split ? (
          <>
            {split.automation && <span className="sr-only">Automation </span>}
            <span className={split.automation ? "font-semibold text-slate-700" : "font-medium text-slate-700"} data-testid="activity-actor">
              {split.actor}
            </span>{" "}
            {change ? plainChangeText(split.rest) : split.rest}
          </>
        ) : change ? (
          plainChangeText(m.body)
        ) : m.kind === "internal" ? (
          plainChangeText(m.body)
        ) : (
          m.body
        )}{" "}
        · <RelativeTime value={m.created_at} />
        {origin && ` · from #${origin}`}
        {rule && ticket && <WhyLine number={ticket} rule={rule} at={m.created_at} />}
      </span>
    </li>
  );
}

/**
 * 1.40.0: a run of ticks by one person ("Sara ticked 12 items in New starter"), closed to one line; opened (and in
 * print) each item is under it with its own time. STYLEGUIDE §Helpdesk: the desk, "Activity lines".
 */
function TickRunLine({ run, newest, origins, display }: { run: HdTickRun<HdMessage>; newest: boolean; origins?: Record<number, number>; display: string }) {
  // A link to one of its lines opens it.
  const [open, setOpen] = useState(() => typeof window !== "undefined" && run.lines.some((m) => window.location.hash === `#${messageAnchor(m.id)}`));
  const lines = newest ? [...run.lines].reverse() : run.lines;
  const last = run.lines[run.lines.length - 1];
  return (
    <li className={`${display} px-1 text-xs text-slate-500`} data-testid="tick-run">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="group flex max-w-full items-start gap-2 rounded-md text-left hover:text-slate-700">
        <ListChecks className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
        <span className="min-w-0 break-words">
          <span className="font-medium text-slate-700" data-testid="activity-actor">
            {run.actor}
          </span>{" "}
          {run.words} · <RelativeTime value={last.created_at} />
        </span>
        <ChevronRight className={`mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform motion-reduce:transition-none print:hidden ${open ? "rotate-90" : ""}`} aria-hidden />
      </button>
      <ol aria-label={`${run.actor} ${run.words}`} className={`mt-1 space-y-1 border-l border-slate-200 pl-3 ml-1.5 ${open ? "" : "hidden print:block"}`}>
        {lines.map((m) => {
          const t = tickOf(m)!;
          return (
            <li key={m.id} id={messageAnchor(m.id)} tabIndex={-1} className="break-words outline-none">
              {t.ticked ? "Ticked" : "Unticked"} <span className="text-slate-700">{t.item}</span>
              {run.checklist !== null ? "" : ` (${t.checklist})`} · <RelativeTime value={m.created_at} />
              {origins?.[m.id] && ` · from #${origins[m.id]}`}
            </li>
          );
        })}
      </ol>
    </li>
  );
}

/** 1.29.8: open one of the conversation's pictures over the ticket (components/files/PictureViewer). */
const OpenPicture = createContext<(id: number) => void>(() => {});
const fileHref = (id: number) => `/api/helpdesk/attachments/${id}`;

/** One message's card (1.20.11: a component, so an emailed message can keep its own view state). */
function MessageCard({
  m,
  requesterId,
  requesterName,
  meId,
  ticketNumber,
  origin,
  original,
  onOpenOriginal,
  className = "",
}: {
  m: HdMessage;
  requesterId: number | null;
  requesterName: string;
  meId: number;
  ticketNumber?: number;
  origin?: number;
  /** The message has an original email and the viewer may open it (the ticket pane of an agent who works it). */
  original: boolean;
  onOpenOriginal: () => void;
  className?: string;
}) {
  const internal = m.kind === "internal";
  // 1.20.28: an automation's own note ("add an internal note") is a compact note card that names its rule.
  const rule = internal ? automationRule(m.author_name) : null;
  // Desk roles: a newbie's public reply waits for a lead's review.
  const review = (m as HdMessage & { review_state?: string | null; review_note?: string | null });
  const fromAgent = !internal && m.author_id !== null && m.author_id !== requesterId;
  const mine = m.author_id === meId;
  // 1.30.0: how the agent reached the requester outside the ticket, in place of "Internal note".
  const ContactIcon = m.contact ? CONTACT_ICON[m.contact] : null;
  const contactAt = m.contact_at ?? m.created_at;
  const later = Date.parse(m.created_at) - Date.parse(contactAt) > 5 * 60_000;
  const via = VIA[m.via] ?? "";
  const text: ReactNode = (
    <div
      className={`min-w-0 pl-9 [&_.doc-prose]:text-sm! [&_.doc-prose]:leading-relaxed! [&_.doc-prose_p]:my-1.5 ${
        internal ? "[&_.doc-prose]:text-amber-950! dark:[&_.doc-prose]:text-amber-100!" : ""
      }`}
    >
      <MarkdownView content={m.body} headingOffset={2} />
    </div>
  );
  const email = useInlineEmail({ id: m.id, enabled: original, author: m.author_name || m.author_email || "the sender", tinted: internal, text, onOpenWindow: onOpenOriginal });
  const all = m.attachments ?? [];
  const files = listedFiles(all, email.formatted);
  return (
    <li
      id={messageAnchor(m.id)}
      tabIndex={-1}
      data-testid={rule ? "automation-note" : undefined}
      className={`rounded-xl border shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-compass-500/40 ${rule ? "p-3" : "p-4"} ${
        internal
          ? "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
          : `border-slate-200 bg-surface ${fromAgent ? "border-l-2 border-l-compass-500" : ""}`
      } ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span
          className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-2xs font-bold ${
            internal ? "bg-amber-200 text-amber-900 dark:bg-amber-500/25 dark:text-amber-200" : "bg-compass-100 text-compass-700"
          }`}
          aria-hidden
        >
          {ContactIcon ? <ContactIcon className="h-3.5 w-3.5" /> : rule ? <Bot className="h-3.5 w-3.5" /> : initialsOf(m.author_name || "?")}
        </span>
        {m.contact && <span className="text-sm font-semibold text-slate-900">{contactLine(m.contact, firstName(requesterName))}</span>}
        <span className={m.contact ? "text-sm text-slate-600" : "text-sm font-semibold text-slate-900"}>
          {m.contact && "· "}
          {rule ? (
            <>
              <span className="sr-only">Automation </span>
              {rule}
            </>
          ) : mine ? (
            "You"
          ) : !ticketNumber ? (
            m.author_name || m.author_email
          ) : (
            <ContactHoverCard ticket={ticketNumber} userId={m.author_id} email={m.author_email} name={m.author_name || m.author_email}>
              {m.author_name || m.author_email}
            </ContactHoverCard>
          )}
        </span>
        {internal && (
          <span className={chipClass("warn", "sm")}>
            <Lock className="h-3 w-3" aria-hidden /> {m.contact ? "Agents only" : "Internal note"}
          </span>
        )}
        <ReviewStateChip state={review.review_state as HdReviewState | null} />
        <span className="text-xs text-slate-500">
          <RelativeTime value={contactAt} />
          {m.contact && later && (
            <>
              {" "}
              · written down <RelativeTime value={m.created_at} />
            </>
          )}
          {via && ` · ${via}`}
          {origin && ` · from #${origin}`}
        </span>
        {email.controls}
      </div>
      {review.review_state === "returned" && review.review_note && (
        <p className="mt-1 pl-9 text-xs text-slate-600">Reviewer&apos;s note: {review.review_note}</p>
      )}
      {/* 1.20.32: the reply's email failed, may not have gone out, or still waits in the Microsoft 365 outbox. */}
      {m.mail_delivery && ticketNumber ? <MailStateLine ticketNumber={ticketNumber} messageId={m.id} state={m.mail_delivery} /> : null}
      {m.contact === "voicemail" && <VoicemailLine until={m.contact_until ?? null} lapsed={m.contact_lapsed_at ?? null} />}
      {(m.body || !m.contact) && <div className={`${rule ? "mt-1" : "mt-1.5"} min-w-0`}>{email.body}</div>}
      {/* On paper the email is its text, so its pictures are listed there too (hidden on screen while it is formatted). */}
      {all.length > 0 && <FileList files={all} shown={files} formatted={email.formatted} />}
    </li>
  );
}

/**
 * 1.20.28: a message's files (STYLEGUIDE §Helpdesk: the desk, "Files under a message"): "N attachments · size", then a
 * row per file with its type square, name, size and Download. The name opens a picture over the ticket and
 * any other file in a new tab (1.29.8, components/files); one that can't be shown there downloads.
 */
function FileList({ files, shown, formatted }: { files: HdAttachment[]; shown: HdAttachment[]; formatted: boolean }) {
  const onScreen = new Set(shown.map((f) => f.id));
  const openPicture = useContext(OpenPicture);
  const head = (list: HdAttachment[]) => {
    const total = list.reduce((n, f) => n + (Number(f.size) || 0), 0);
    return (
      <>
        {list.length} {list.length === 1 ? "attachment" : "attachments"} · <span className="tabular-nums">{bytesLabel(total)}</span>
      </>
    );
  };
  const same = shown.length === files.length;
  // The list takes the width of the email above it: the formatted email spans the card, so the list does too; a text
  // message is indented under its author, so the list is as well (and on paper, where the email prints as text).
  return (
    <div
      className={`mt-3 overflow-hidden rounded-lg border border-slate-200 bg-surface break-inside-avoid ${formatted ? "print:ml-9" : "sm:ml-9"} ${shown.length ? "" : "hidden print:block"}`}
      data-testid="message-files"
    >
      <p className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
        <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
        <span className={same ? "" : "print:hidden"}>{head(shown)}</span>
        {!same && <span className="hidden print:inline">{head(files)}</span>}
      </p>
      <ul aria-label="Files" className="divide-y divide-slate-100">
        {files.map((a) => {
          const href = fileHref(a.id);
          const look = {
            className: "truncate font-medium text-slate-800 underline-offset-2 hover:text-compass-700 hover:underline",
            // A long name truncates: the whole name is its tooltip.
            ...(a.name.length > 36 ? { "data-tt": a.name, "data-tt-wrap": "" } : {}),
          };
          const kind = fileKind(a);
          return (
            <li
              key={a.id}
              className={`${onScreen.has(a.id) ? "grid" : "hidden print:grid"} grid-cols-[1.75rem_minmax(0,1fr)_auto_auto] items-center gap-x-3 px-3 py-1.5 text-[0.8125rem]`}
            >
              <span className={`grid h-7 w-7 place-items-center rounded-md text-[0.5625rem] font-bold tracking-wide text-white ${FILE_TONE[kind.tone]}`} aria-hidden>
                {kind.label}
              </span>
              {isPictureName(a.name) ? (
                // A link still: Ctrl, Shift or the middle button opens the tab, a plain click the viewer.
                <a
                  href={previewHref(href)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-haspopup="dialog"
                  {...look}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    openPicture(a.id);
                  }}
                >
                  {a.name}
                </a>
              ) : (
                <FileLink href={href} name={a.name} {...look} />
              )}
              <span className="text-xs tabular-nums text-slate-500">{bytesLabel(a.size)}</span>
              <DownloadFile href={href} name={a.name} text />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
