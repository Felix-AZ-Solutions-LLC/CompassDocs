"use client";

// The ticket's composer: Reply (public, emailed to the requester) or
// Internal note (agents only), Markdown text, a macro picker ("/" at the
// start of an empty box), canned responses (";" at the start of a word, or
// the Canned response button; text only, 1.19.2 CannedPicker), an article
// picker ("[[" anywhere, or the
// Article button; the suggestions from your documents first), attachments,
// and a split Send whose menu sends and sets the status in one step
// (Waiting on requester, On hold, Solved). Ctrl/⌘+Enter sends. An unsent
// draft is kept per ticket in this browser, with its files (1.29.8), so switching tickets loses
// nothing.
//
// 1.20.18: Pop out (Shift+O) moves the reply into a window of its own
// (/desk/tickets/[number]/reply, ../popout). The text travels in the same
// draft; the message type, uploaded files and the picked macro travel in the
// pop-out's hand-off record (`handoff`: the pane takes it back, the pop-out
// keeps it current).
//
// 1.29.0: a screenshot can be pasted and files dropped anywhere on the box.
//
// 1.29.8: a toolbar over the box (./FormatBar: bold, italic, list, link,
// files, Preview); On hold until… (./HoldMenu); Save as a canned response
// (./SaveCanned); and a reply, or a note that solves, waits a few seconds so
// it can be taken back (./undo-send).
//
// 1.30.0: a third tab, Log contact (./LogContact, lib/helpdesk/contact-log):
// the agent called, visited or wrote from somewhere else. An internal note
// that answers the requester; in the pane only, never the pop-out.

import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { replyLabel } from "@/lib/helpdesk/ccs-shared";
import { BookOpen, ChevronDown, Lock, PhoneCall, Reply, SquareArrowOutUpRight, Zap } from "lucide-react";
import { Button, buttonClass, iconButtonClass } from "@/components/Button";
import { Popover, MenuItem } from "@/components/Popover";
import { Segmented } from "@/components/Segmented";
import { Spinner } from "@/components/Spinner";
import { controlClass } from "@/components/form";
import { toast } from "@/components/Toasts";
import type { HdAttachment, HdMacro, HdStatus, HdSuggestedArticle } from "@/lib/helpdesk/types";
import { sendJson } from "../api";
import { AttachFilesButton, DropVeil, FileChips } from "@/components/files/FileChips";
import { useFileIntake } from "@/components/files/use-file-intake";
import type { FileItem } from "@/components/files/use-file-list";
import { sentHelpdeskFile, useHelpdeskFiles } from "../../help/attachments";
import { firstName } from "../ui";
import { MacroPicker, fillMacro } from "./MacroPicker";
import { LogContactForm, NEW_CONTACT, contactBody, contactDraft, keepContact, keptContact, type ContactDraft } from "./LogContact";
import { NOTE_NEEDED, noteNeeded } from "@/lib/helpdesk/contact-shared";
import { FormatBar, applyFormat } from "./FormatBar";
import { HoldMenu } from "./HoldMenu";
import { ReplyPreview } from "./ReplyPreview";
import { SaveCanned } from "./SaveCanned";
import { ArticlePicker } from "./ArticlePicker";
import { CannedButton, useCannedPicker } from "./CannedPicker";
import type { HdNewerMessage } from "@/lib/helpdesk/presence-shared";
import { CollisionError, clearTyping, noteTyping, postGuarded } from "../presence/presence";
import { CollisionDialog } from "../presence/CollisionDialog";
import { useCan, useDeskMe } from "../me";
import { askTimeOnSolve } from "../time/TimeCard";
import { askMaintenanceOnSolve, logMaintenanceAfterSolve, type MaintenancePlan } from "../assets/SolveMaintenance";

import { mergeDraft } from "../claude/draft-fill";
// 1.20.5: "Before you solve" (lib/helpdesk/solve-requirements).
import { isSolveRequirementBlock } from "@/lib/helpdesk/solve-requirements-shared";
import { askBeforeYouSolve, type SolveExtras } from "../solve/BeforeYouSolve";
// 1.20.18: the reply pop-out's hand-off record (../popout/reply-popout).
// Security review fixes: drafts and the hand-off carry the agent's id; a send carries its idempotency key.
import { clearHandoff, newSendId, readDraft, readDraftExtras, readHandoff, writeDraft, writeDraftExtras, writeHandoff } from "../popout/reply-popout";
import { ApiError } from "../api";
// 1.20.20: the reply lock (lib/helpdesk/reply-lock): one agent at a time writes the public reply.
import { handOffReplyLock, lastReplyTouch, moveReplyLock, pokeReplyLock, useComposerReplyLock } from "../reply-lock/reply-lock";
import { deskTabId, newDeskTabId } from "../reply-lock/tab";
import { ReplyLockBar, ReplyLockMine } from "../reply-lock/ReplyLock";

// 1.29.8: Undo on Send.
import { SEND_TAKEN_BACK, announceWait, type TakenBackDetail, type Wait } from "./undo-send";
import { refOf } from "@/lib/helpdesk/ref-memory";

export type ComposerMode = "public" | "internal" | "contact";

export interface ComposerHandle {
  focus: (mode?: ComposerMode) => void;
  /** Write a Markdown link to a document at the caret (the side column's Insert). */
  insertLink: (title: string, url: string) => void;
  /**
   * Put this text in the public reply box, after anything already written there ("Use as reply" on a Claude draft, 1.19.1);
   * 1.20.0: or in the internal note box (a Claude in the desk note draft). With `replace`, the earlier
   * Claude draft still in that box unchanged is swapped for this one (a refined draft never stacks).
   */
  /** 1.29.1: `files` are the caller's own uploads (a Claude draft's), added to the reply with the text. */
  fill: (text: string, target?: ComposerMode, replace?: string | null, files?: HdAttachment[]) => void;
  /** 1.20.18: Pop out (the pane's Shift+O); nothing happens without `onPopOut` or while sending or uploading. */
  popOut: () => void;
  /** 1.20.18: write the hand-off record now (the pop-out, on its way out). */
  persist: () => void;
}

/** Any of these may save a canned response (lib/helpdesk/canned CANNED_MANAGE_CAPS). */
const CANNED_CAPS = ["macros.manage_personal", "macros.manage_team", "macros.manage_all", "departments.manage"];

const THEN: { status: HdStatus; label: string }[] = [
  { status: "pending", label: "Send and set Waiting on requester" },
  { status: "on_hold", label: "Send and set On hold" },
  { status: "solved", label: "Send and set Solved" },
];



export const Composer = forwardRef<
  ComposerHandle,
  {
    number: number;
    subject: string;
    requesterName: string;
    agentName: string;
    suggestions: HdSuggestedArticle[];
    /**
     * Called after a message is sent; `macro` carries field changes to apply. 1.20.18: `mode`, whether it waits
     * for review, and the server's note when the status stayed (the pop-out tells the desk window).
     */
    onSent: (opts: { macro: HdMacro | null; status: HdStatus | null; mode?: ComposerMode; review?: boolean; warning?: string; wait?: Wait }) => void;
    disabled?: boolean;
    /** A newbie's public replies wait for a lead's review before the requester sees them. */
    forReview?: boolean;
    /** The desk role may add internal notes (tickets.internal_note). */
    allowNotes?: boolean;
    /** 1.40.0: false on a ticket nobody would read a reply on (a workflow step's): notes only. Needs allowNotes. */
    allowPublic?: boolean;
    /** 1.40.0: asked first when the send also solves (steps still open, workflow-multi/open-steps); false sends nothing. */
    askFirst?: (status: HdStatus | null) => Promise<boolean>;
    /** 1.30.0: offer Log contact (the pane, for an agent who may both add notes and answer). */
    allowContact?: boolean;
    /** Where the composer starts: an automated ticket (no human requester) opens on the internal note. */
    defaultMode?: ComposerMode;
    /** Opened by an integration: the public tab reads "Reply", not "Reply to Monitoring". */
    automated?: boolean;
    /** The newest message the pane shows: the send guard's starting point (1.19.1 collision warnings). */
    latestMessageId?: number;
    /** Someone replied while you were typing: reload the conversation (1.19.1). */
    onNewer?: () => void;
    /** People copied on the ticket: the public tab reads "Reply to Daniel + 2 CC" (1.19.1, agent V3). */
    ccCount?: number;
    /** 1.20.5: a "Before you solve" requirement set matches this ticket (the ticket detail's before_solve). */
    beforeSolve?: boolean;
    /**
     * 1.20.18, the reply pop-out's hand-off record (message type, files, macro, the send's key): "take" starts from it
     * and clears it (the pane, as the reply comes back), "peek" starts from it and leaves it (the pane, taken back from a
     * pop-out that has not let go yet), "keep" starts from it and keeps it current until sent (the pop-out).
     */
    handoff?: "take" | "peek" | "keep";
    /** 1.20.18: shows Pop out; opens the window (inside the click) and says whether it opened. */
    onPopOut?: () => boolean;
    /** 1.20.18: the agent typed (the pop-out relays it, so the desk window's presence says "replying" too). */
    onTyping?: () => void;
    /** 1.20.18: asked first thing on Send; an answer refuses the send with that message (the pop-out no longer owns the reply). */
    canSend?: () => string | null;
    /** 1.20.18: a send, an upload or a solve question is in progress (the pop-out won't give the reply back meanwhile). */
    onBusy?: (busy: boolean) => void;
    /** 1.20.18: the server refused the send for good (e.g. "other_user": someone else is signed in now). */
    onRefused?: (code: string) => void;
  }
>(function Composer({ number, subject, requesterName, agentName, suggestions, onSent, disabled, forReview = false, allowNotes = true, allowPublic = true, askFirst, allowContact = false, defaultMode = "public", automated = false, latestMessageId, onNewer, ccCount = 0, beforeSolve = false, handoff, onPopOut, onTyping, canSend, onBusy, onRefused }, ref) {
  const me = useDeskMe();
  const uid = me.id;
  const router = useRouter();
  // 1.20.18: a reply handed over from the other window starts where it was left (read once, at mount).
  const [start] = useState(() => (handoff ? readHandoff(uid, number) : null));
  // 1.20.18: this send's idempotency key, kept (and handed over) until the send goes through.
  const sendId = useRef<string | null>(start?.send_id ?? null);
  const [picked, setMode] = useState<ComposerMode>(() =>
    start && (start.mode === "public" || allowNotes) ? start.mode : allowNotes ? defaultMode : "public"
  );
  // Whatever asked for a reply (Claude's draft, a macro, a kept one) is a note where nobody would get the reply.
  const mode: ComposerMode = !allowPublic && picked === "public" ? "internal" : picked;
  // A new ticket (or a change of role) resets the message type; the first run keeps the hand-off's.
  const modeKey = useRef(`${number}:${defaultMode}:${allowNotes}`);
  useEffect(() => {
    const k = `${number}:${defaultMode}:${allowNotes}`;
    if (modeKey.current === k) return;
    modeKey.current = k;
    setMode(allowNotes ? defaultMode : "public");
  }, [number, defaultMode, allowNotes]);
  useEffect(() => {
    if (handoff === "take" && start) clearHandoff(uid, number);
    // Read once at mount: later tickets in the same pane start fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [text, setText] = useState("");
  // 1.29.8: the files and macro of an unsent reply wait with its text (popout/reply-popout readDraftExtras).
  const [kept] = useState(() => start ?? readDraftExtras(uid, number, mode));
  // 1.29.0: picked, pasted or dropped (components/files); `attached` are the ones that are up.
  const files = useHelpdeskFiles(kept.files);
  const attached = files.done;
  const [busy, setBusy] = useState(false);
  const [macro, setMacro] = useState<HdMacro | null>(kept.macro);
  const [macroOpen, setMacroOpen] = useState(false);
  const [articleOpen, setArticleOpen] = useState(false);
  const [thenOpen, setThenOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  // 1.30.0: how and when, on the Log contact tab; what was said is its text.
  const [contact, setContact] = useState<ContactDraft>(() => keptContact(uid, number).draft);
  const [contactError, setContactError] = useState("");
  function changeContact(c: ContactDraft) {
    setContact(c);
    setContactError("");
    keepContact(uid, number, c);
  }
  useEffect(() => {
    const { draft, open } = keptContact(uid, number);
    setContact(draft);
    setContactError("");
    if (!open) return;
    keepContact(uid, number, draft);
    if (allowContact) setMode("contact");
    // Read as the ticket opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, number]);
  const [saving, setSaving] = useState(false);
  const can = useCan();
  // 1.20.20: the first change to the Reply box takes the reply lock; someone else's makes the box read-only.
  const lock = useComposerReplyLock(number, mode === "public", !!text.trim());
  const lockRO = mode === "public" && lock.lockedByOther;
  /** Attaching is writing: it takes the reply lock, as typing does. */
  function attach(list: File[]) {
    if (mode === "public") lock.touch(true);
    files.add(list);
  }
  const intake = useFileIntake({ onFiles: attach, onFolders: files.addFolders, disabled: disabled || busy || lockRO });
  const area = useRef<HTMLTextAreaElement>(null);
  const keysHintId = useId();
  const contactErrorId = useId();
  const macroBtn = useRef<HTMLButtonElement>(null);
  const articleBtn = useRef<HTMLButtonElement>(null);
  const thenBtn = useRef<HTMLButtonElement>(null);
  // Canned responses (1.19.2, agent W4): the ";" picker and its button.
  const canned = useCannedPicker({ area, number, requesterName, agentName, disabled, setText: change });
  /** Text handed over by fill() across a switch to the public box (1.19.1). */
  const filled = useRef<string | null>(null);
  const filledFiles = useRef<FileItem<HdAttachment>[]>([]);
  const filledMacro = useRef<HdMacro | null>(null);
  // 1.19.1 send guard (lib/helpdesk/presence): the newest message id when
  // this text was started; Send asks the server whether anyone else has
  // written since. A collision opens the dialog instead of sending.
  const baseline = useRef<number | null>(null);
  const [collision, setCollision] = useState<{ newer: HdNewerMessage[]; then: HdStatus | null } | null>(null);
  useEffect(() => {
    baseline.current = null;
  }, [number, mode]);
  useEffect(() => {
    if (!text.trim()) {
      baseline.current = null;
      clearTyping(number);
    } else if (baseline.current === null) baseline.current = latestMessageId ?? 0;
  }, [text, number, latestMessageId]);

  /** The pop-out's reply is sent: nothing more is kept. */
  const sentOut = useRef(false);
  // A new ticket (or a mode switch) loads its own draft. 1.20.18: the first run keeps the hand-off's files and macro.
  const draftKeyNow = useRef(`${number}:${mode}`);
  useEffect(() => {
    setText(filled.current ?? readDraft(uid, number, mode));
    filled.current = null;
    const k = `${number}:${mode}`;
    if (draftKeyNow.current === k) return;
    draftKeyNow.current = k;
    const was = readDraftExtras(uid, number, mode);
    const have = new Set(was.files.map((f) => f.id));
    files.clear();
    files.place([...was.files.map(sentHelpdeskFile), ...filledFiles.current.filter((f) => !have.has(f.value!.id))]);
    filledFiles.current = [];
    setMacro(filledMacro.current ?? was.macro);
    filledMacro.current = null;
    setShown(k);
  }, [number, mode]);
  // The box whose files are on screen: a render between two boxes must not write one's files under the other's name.
  const [shown, setShown] = useState(`${number}:${mode}`);
  useEffect(() => {
    if (shown === `${number}:${mode}` && !sentOut.current) writeDraftExtras(uid, number, mode, { files: attached, macro });
  }, [shown, uid, number, mode, attached, macro]);
  // A file still going up when its agent leaves the ticket stops there: say so rather than lose it quietly.
  const uploading = useRef<string[]>([]);
  uploading.current = files.items.filter((f) => f.state === "waiting" || f.state === "sending").map((f) => f.name);
  useEffect(
    () => () => {
      const [first, ...more] = uploading.current;
      if (first) toast("error", `“${first}”${more.length ? ` and ${more.length} more` : ""} hadn't finished uploading to ${refOf(number)}. Add ${more.length ? "them" : "it"} there again.`);
    },
    [number]
  );

  // 1.20.20: the reply lock's tabs in the hand-off record (the pop-out's and the pane's), kept as they were handed over.
  const lockTabs = useRef({ tab: start?.lock_tab ?? null, home: start?.lock_home ?? null });
  const lockFields = () => ({ lock_tab: lockTabs.current.tab, lock_home: lockTabs.current.home, lock_at: lastReplyTouch(number) || start?.lock_at || null });
  // 1.20.20: the reply came back to the pane (brought or taken back): its lock comes back to this tab with it.
  useEffect(() => {
    if ((handoff === "take" || handoff === "peek") && start?.lock_tab) void moveReplyLock(number, start.lock_tab, deskTabId());
    // At mount only, as the hand-off is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 1.20.18: the pop-out keeps its hand-off record current, so a reload or a close hands back what is here now.
  const persist = () => {
    if (handoff === "keep" && mode !== "contact" && !sentOut.current) writeHandoff(uid, number, { mode, files: attached, macro, send_id: sendId.current, ...lockFields() });
  };
  useEffect(() => {
    if (handoff === "keep" && mode !== "contact" && !sentOut.current) writeHandoff(uid, number, { mode, files: attached, macro, send_id: sendId.current, ...lockFields() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoff, uid, number, mode, attached, macro]);

  // 1.20.18: what is in progress (a send with its solve questions, an upload), for the pop-out.
  const [phase, setPhase] = useState(0);
  useEffect(() => onBusy?.(phase > 0 || files.busy), [phase, files.busy, onBusy]);

  /** 1.20.18: Pop out. The text is already in the draft; the rest goes in the hand-off record first. */
  function popOut() {
    if (!onPopOut || mode === "contact" || busy || files.busy || disabled) return;
    writeDraft(uid, number, mode, text);
    // 1.20.20: the reply lock goes with the reply. The pop-out's tab id is minted here and handed to it in the hand-off
    // record (never the address); the lock moves to it before the window opens and comes back if the window is blocked.
    const popTab = newDeskTabId();
    const home = deskTabId();
    lockTabs.current = { tab: popTab, home };
    writeHandoff(uid, number, { mode, files: attached, macro, send_id: sendId.current, lock_tab: popTab, lock_home: home, lock_at: lastReplyTouch(number) || null });
    const moving = lock.mine ? handOffReplyLock(number, popTab) : null;
    if (!onPopOut() && moving) void moving.then((moved) => moved && moveReplyLock(number, popTab, home));
  }

  useImperativeHandle(ref, () => ({
    focus(next) {
      if (next === "contact" && !allowContact) return;
      if (next && next !== mode && (next === "public" || allowNotes)) setMode(next);
      requestAnimationFrame(() => area.current?.focus());
    },
    insertLink(title, url) {
      insertAtCursor(`[${title}](${absolute(url)})`);
    },
    fill(draft, target = "public", replace = null, withFiles = []) {
      // A note needs the note capability; without it a note draft is not put anywhere.
      if (target === "internal" && !allowNotes) return;
      // What the agent already wrote in that box stays, above the draft; an earlier Claude draft is replaced.
      const had = mode === target ? text : readDraft(uid, number, target);
      const next = mergeDraft(had, draft, replace);
      writeDraft(uid, number, target, next);
      if (target === "public") lock.touch(!!next.trim());
      if (mode === target) {
        setText(next);
        files.place(withFiles.map(sentHelpdeskFile));
      } else {
        filled.current = next;
        filledFiles.current = withFiles.map(sentHelpdeskFile);
        setMode(target);
      }
      requestAnimationFrame(() => area.current?.focus());
    },
    popOut,
    persist,
  }));

  // 1.29.8: Undo on a reply that was on its way out (./undo-send): its words, files and macro come back, above anything
  // written here since.
  const back = useRef<(d: TakenBackDetail) => void>(() => {});
  back.current = ({ taken, macro: used }) => {
    const target: ComposerMode = taken.contact ? "contact" : taken.kind === "internal" ? "internal" : "public";
    if (taken.contact) changeContact(contactDraft(taken.contact));
    const next = mergeDraft(taken.body, mode === target ? text : readDraft(uid, number, target)).trim();
    writeDraft(uid, number, target, next);
    const again = taken.attachments.map(sentHelpdeskFile);
    if (target === "public") lock.touch(true);
    if (mode === target) {
      setText(next);
      files.place(again);
      setMacro(used ?? macro);
    } else {
      filled.current = next;
      filledFiles.current = again;
      filledMacro.current = used;
      setMode(target);
    }
    requestAnimationFrame(() => area.current?.focus());
  };
  useEffect(() => {
    const onBack = (e: Event) => {
      const d = (e as CustomEvent<TakenBackDetail>).detail;
      if (d.taken.ticket_number !== number || (d.taken.kind === "internal" && !allowNotes)) return;
      e.preventDefault();
      back.current(d);
    };
    window.addEventListener(SEND_TAKEN_BACK, onBack);
    return () => window.removeEventListener(SEND_TAKEN_BACK, onBack);
  }, [number, allowNotes]);

  function change(v: string) {
    setText(v);
    setContactError("");
    writeDraft(uid, number, mode, v);
    if (v.trim()) {
      noteTyping(number); // "is replying" for the others (1.19.1)
      onTyping?.();
    }
    if (mode === "public") lock.touch(!!v.trim());
  }

  function insertAtCursor(snippet: string) {
    const el = area.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + snippet + text.slice(end);
    change(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function onInput(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const v = e.target.value;
    // What was said on a call takes no macro, article or canned response.
    if (mode === "contact") return change(v);
    // "/" typed into an empty box opens the macros instead of writing it.
    if (text === "" && v === "/") {
      setMacroOpen(true);
      return;
    }
    // "[[" opens the article picker; the brackets are not kept.
    const caret = e.target.selectionStart ?? v.length;
    if (v.slice(caret - 2, caret) === "[[" && v.length > text.length) {
      change(v.slice(0, caret - 2) + v.slice(caret));
      setArticleOpen(true);
      return;
    }
    change(v);
    canned.onInput(v, caret);
  }

  // 1.19.3: the maintenance record chosen for this send's solve (assets/SolveMaintenance).
  const maintenancePlan = useRef<MaintenancePlan | null>(null);
  // 1.20.5: what the "Before you solve" dialog collected for this send's solve (solve/BeforeYouSolve).
  const solveExtras = useRef<SolveExtras | null>(null);

  /** 1.29.8: the day this send puts the ticket on hold until (./HoldMenu). */
  const holdDay = useRef<string | null>(null);
  const [holding, setHolding] = useState(false);
  /** On hold until a day: with what is written, or, with an empty box, on its own. */
  async function hold(until: string) {
    if (text.trim() || attached.length) return send("on_hold", false, false, until);
    setHolding(true);
    try {
      await sendJson(`/api/helpdesk/tickets/${number}/hold`, "POST", { until }, "Couldn't put the ticket on hold.");
      toast("ok", `${refOf(number)} is on hold.`);
      onSent({ macro: null, status: "on_hold", mode });
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setHolding(false);
    }
  }

  /** 1.20.18: one send (its solve questions, the POST, a retry) counts as in progress from start to end. */
  async function send(then: HdStatus | null, force = false, askedAgain = false, until: string | null = null) {
    holdDay.current = until;
    setPhase((p) => p + 1);
    try {
      await sendOnce(then, force, askedAgain);
    } finally {
      setPhase((p) => p - 1);
    }
  }

  async function sendOnce(then: HdStatus | null, force = false, askedAgain = false) {
    setThenOpen(false);
    if (mode === "public" && lock.lockedByOther) return;
    // A voicemail, a chat or an email of their own needs no words here (lib/helpdesk/contact-shared).
    const empty = !text.trim() && (mode !== "contact" || noteNeeded(contact.how));
    if (empty || busy || files.busy) {
      if (empty) {
        if (mode === "contact") setContactError(NOTE_NEEDED);
        area.current?.focus();
      }
      return;
    }
    // 1.20.18: the pop-out checks it still owns the reply before anything is asked or sent.
    const refused = canSend?.() ?? null;
    if (refused) {
      toast("error", refused);
      return;
    }
    const status = then ?? (mode === "public" && macro?.actions.status ? macro.actions.status : null);
    // A team that records time asks for it before a solve, as Solve and `e`
    // do (1.19.1, agent V8's askTimeOnSolve); cancelling sends nothing. A
    // forced resend after a collision warning was already asked.
    // 1.19.3: a linked asset may log a maintenance record once solved (assets/SolveMaintenance);
    // a forced resend keeps what was chosen the first time.
    if (!force && askFirst && !(await askFirst(status))) return;
    if (status === "solved" && !force) {
      const plan = await askMaintenanceOnSolve(number, subject);
      if (plan === false) return;
      maintenancePlan.current = plan;
    }
    if (status === "solved" && !force && !(await askTimeOnSolve(number, me.id))) return;
    // 1.20.5: a "Before you solve" requirement set asks for what the ticket still needs. Cancelling sends nothing and
    // leaves the text as it is. A public reply counts as the reply a set may require; a reply that waits for review
    // changes no status, so nothing is asked. A forced resend keeps what was filled in the first time.
    const publicReply = mode === "public";
    if (status === "solved" && !force && !askedAgain && !(publicReply && forReview)) {
      const extra = await askBeforeYouSolve(number, { applies: beforeSolve, reply: publicReply || mode === "contact", subject });
      if (extra === false) return;
      solveExtras.current = extra;
    }
    // Asked again after the solve questions: the desk may have taken the reply back meanwhile.
    const late = canSend?.() ?? null;
    if (late) {
      toast("error", late);
      return;
    }
    // 1.20.18: the key stays the same for every try of this send, here or in the other window (hand-off).
    if (!sendId.current) {
      sendId.current = newSendId();
      persist();
    }
    setBusy(true);
    try {
      // The send guard (1.19.1): postGuarded throws CollisionError on a 409 { newer }.
      const also = macro?.actions;
      const sent = await postGuarded<{ status_unchanged?: string; duplicate?: boolean; pending?: Wait }>(
        `/api/helpdesk/tickets/${number}/messages`,
        {
          kind: mode === "contact" ? "internal" : mode,
          body: text.trim(),
          ...(mode === "contact" ? { contact: contactBody(contact) } : {}),
          attachments: attached.map((f) => f.id),
          then_status: status ?? undefined,
          ...(status === "on_hold" && holdDay.current ? { hold_until: holdDay.current } : {}),
          ...(status === "solved" && solveExtras.current ? { solve_answers: solveExtras.current.solve_answers, solve_fields: solveExtras.current.solve_fields } : {}),
          ...(latestMessageId !== undefined ? { expect_last_message_id: baseline.current ?? latestMessageId } : {}),
          ...(force ? { force: true } : {}),
          client_send_id: sendId.current,
          expect_user_id: uid,
          // 1.29.8 (./undo-send): it may wait a few seconds, and a macro's other changes wait with it. Not when a
          // maintenance record goes with the solve: that is written by this page as soon as the ticket is solved.
          ...(maintenancePlan.current ? {} : { undo: true, then_patch: also && { priority: also.priority, team_id: also.team_id, tags_add: also.tags_add, ...(also.checklist_ids?.length ? { macro_id: macro?.id } : {}) } }),
        },
        mode === "public" ? "Couldn't send the reply." : mode === "contact" ? "Couldn't log it." : "Couldn't add the note."
      );
      clearTyping(number);
      sendId.current = null;
      if (mode === "public") lock.sent();
      const wait = sent?.pending;
      // The pop-out closes now: the desk window shows the notice (popout/useReplyPopoutToasts).
      if (wait) {
        if (handoff !== "keep") announceWait(wait, { uid, number, what: mode === "public" ? "reply" : mode === "contact" ? "contact" : "note", solves: status === "solved", macro, go: (href) => router.push(href) });
      }
      // 1.20.18: the same send had already gone through (from the other window): nothing was posted twice.
      else if (sent?.duplicate) toast("ok", mode === "public" ? "This reply was already sent." : mode === "contact" ? "This was already logged." : "This note was already added.");
      else toast("ok", mode === "public" ? (forReview ? "Sent for review. A lead checks it before it goes out." : "Reply sent.") : mode === "contact" ? "Logged." : "Note added.");
      // 1.19.2: sent, but a required checklist item was unticked meanwhile, so the status stayed (agent W3).
      if (sent?.status_unchanged) toast("error", `Sent, but the status didn't change. ${sent.status_unchanged}`);
      else if (status === "solved" && maintenancePlan.current) void logMaintenanceAfterSolve(number, maintenancePlan.current);
      maintenancePlan.current = null;
      solveExtras.current = null;
      writeDraft(uid, number, mode, "");
      writeDraftExtras(uid, number, mode, { files: [], macro: null });
      // 1.20.18: nothing is left to hand back once sent.
      if (handoff === "keep") sentOut.current = true;
      clearHandoff(uid, number);
      setText("");
      if (mode === "contact") changeContact(NEW_CONTACT);
      files.clear();
      const used = macro;
      setMacro(null);
      onSent({ macro: wait ? null : used, wait, status, mode, review: mode === "public" && forReview, warning: sent?.status_unchanged || undefined });
    } catch (err) {
      pokeReplyLock(number); // 1.20.20: a 409 "Sam Lee is replying" shows the lock at once
      if (err instanceof CollisionError) {
        setCollision({ newer: err.newer, then });
        onNewer?.();
      } else if (status === "solved" && !askedAgain && isSolveRequirementBlock((err as Error).message)) {
        // 1.20.5: nothing was sent. A set switched on since the ticket was loaded: ask now and send once more.
        setBusy(false);
        const extra = await askBeforeYouSolve(number, { force: true, reply: publicReply || mode === "contact", subject });
        if (extra) {
          solveExtras.current = extra;
          return sendOnce(then, force, true);
        }
        if (extra === null) toast("error", (err as Error).message);
      } else {
        toast("error", (err as Error).message);
        // 1.20.18: someone else is signed in now: this page's reply is not theirs to send.
        if (err instanceof ApiError && err.code === "other_user") onRefused?.(err.code);
      }
    } finally {
      setBusy(false);
    }
  }

  const internal = mode !== "public";
  const contacting = mode === "contact";
  const who = (!automated && firstName(requesterName)) || "them";
  /** Log contact's buttons, the main one last. A voicemail waits on them; nobody asks to wait who may not change the status. */
  const may = can("tickets.change_status");
  const logs: { then: HdStatus | null; label: string }[] = !contacting
    ? []
    : !may
      ? [{ then: null, label: "Log it" }]
      : contact.how === "voicemail"
        ? [{ then: "solved", label: "Log and solve" }, { then: "pending", label: `Log and wait on ${who}` }]
        : [{ then: "solved", label: "Log and solve" }, { then: "pending", label: `Log and wait on ${who}` }, { then: null, label: "Log it" }];
  const mainLog = logs[logs.length - 1];
  const sendLabel = internal ? "Add note" : forReview ? "Send for review" : "Send";

  return (
    <section
      aria-label="Reply"
      {...intake.zone}
      className={`relative rounded-xl border shadow-xs ${
        internal ? "border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/5" : "border-slate-200 bg-surface"
      }`}
    >
      <DropVeil over={intake.over} />
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
        <Segmented
          size="sm"
          className="flex-wrap"
          label="Message type"
          value={mode}
          onChange={setMode}
          options={[
            ...(allowPublic ? [{ value: "public" as const, label: replyLabel(requesterName && !automated ? firstName(requesterName) : "", ccCount), icon: Reply }] : []),
            ...(allowNotes ? [{ value: "internal" as const, label: "Internal note", icon: Lock }] : []),
            ...(allowNotes && allowContact ? [{ value: "contact" as const, label: "Log contact", icon: PhoneCall }] : []),
          ]}
        />
        {internal && <span className="text-xs text-slate-500">{contacting ? "Only agents see this." : "Only agents see notes."}</span>}
        {!internal && forReview && <span className="text-xs text-slate-500">A lead reviews your reply before it goes out.</span>}
        {!internal && lock.mine && <ReplyLockMine lock={lock} />}
        {/* 1.20.18: Pop out, desktop widths only (a new window means nothing on a phone). */}
        {onPopOut && !contacting && (
          <span className="ml-auto hidden sm:inline-flex print:hidden">
            <button
              type="button"
              onClick={popOut}
              disabled={busy || files.busy || disabled}
              aria-label="Pop out the reply"
              aria-keyshortcuts="Shift+O"
              data-tt="Pop out (Shift+O)"
              data-tt-align="end"
              className={iconButtonClass("quiet", "sm")}
            >
              <SquareArrowOutUpRight aria-hidden />
            </button>
          </span>
        )}
      </div>
      {!internal && <ReplyLockBar lock={lock} text={text} onTaken={() => requestAnimationFrame(() => area.current?.focus())} />}
      {contacting && <LogContactForm value={contact} onChange={changeContact} name={who} disabled={busy || !!disabled} />}
      {/* 1.29.8: formatting, files and Preview. */}
      <FormatBar
        area={area}
        change={change}
        disabled={!!disabled || busy || lockRO}
        attach={<AttachFilesButton onFiles={attach} onOpen={() => !internal && lock.touch(true)} disabled={files.full || lockRO || disabled || busy} size="sm" variant="quiet" />}
        onPreview={() => setPreview(true)}
        canPreview={!!text.trim()}
      />
      <textarea
        ref={area}
        value={text}
        onChange={onInput}
        {...canned.textareaProps}
        onSelect={canned.onCaret}
        onKeyDown={(e) => {
          if (canned.onKeyDown(e)) return;
          if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
          if (e.key === "Enter") {
            e.preventDefault();
            void send(contacting ? mainLog.then : null);
          } else if (!e.shiftKey && (e.key === "b" || e.key === "i")) {
            e.preventDefault();
            applyFormat(area.current, e.key === "b" ? "bold" : "italic", change);
          }
        }}
        disabled={disabled}
        readOnly={lockRO}
        onFocus={() => !internal && lock.touch(false)}
        aria-label={contacting ? "What was said" : internal ? "Internal note" : "Reply"}
        aria-invalid={contactError ? true : undefined}
        placeholder={contacting ? (noteNeeded(contact.how) ? "What was said?" : "What was said? You can leave this empty.") : internal ? "Write a note for the team…" : "Write a reply…"}
        aria-describedby={contactError ? contactErrorId : text || contacting ? undefined : keysHintId}
        rows={4}
        maxLength={20000}
        className={controlClass(false, "block min-h-24 w-full resize-y rounded-none border-0 bg-transparent px-3 py-3 text-base shadow-none sm:text-sm")}
      />
      {/* 1.20.27: the keys as keycaps under the empty box, not a cryptic run of punctuation in the placeholder. */}
      {contactError && (
        <p id={contactErrorId} role="alert" className="px-3 pb-2 pt-1.5 text-sm text-red-600">
          {contactError}
        </p>
      )}
      {!text && !disabled && !contacting && (
        <p id={keysHintId} className="px-3 pb-2 text-xs text-slate-500">
          Type <kbd className="cmd-kbd">/</kbd> for a macro, <kbd className="cmd-kbd">;</kbd> for a canned response,{" "}
          <kbd className="cmd-kbd">[[</kbd> for an article.
        </p>
      )}
      {macro && (
        <p className="px-3 pb-1 text-xs text-slate-500">
          Macro: <span className="font-medium text-slate-700">{macro.title}</span>
          {macroChanges(macro) && <> · on send it also {macroChanges(macro)}</>}{" "}
          <button type="button" className="link" onClick={() => setMacro(null)}>
            Don&apos;t apply
          </button>
        </p>
      )}
      <FileChips files={files} locked={busy} className="px-3 pb-2" />
      {contacting && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-3 py-2">
          {contact.how === "voicemail" && <p className="w-full text-xs text-slate-500">Comes back the next working day if they haven&apos;t answered.</p>}
          {logs.map((l) => (
            <Button key={l.label} size="sm" variant={l === mainLog ? "primary" : "secondary"} busy={busy && l === mainLog} disabled={busy || files.busy || disabled} onClick={() => void send(l.then)}>
              {l.label}
            </Button>
          ))}
        </div>
      )}
      <div className={contacting ? "hidden" : "flex flex-wrap items-center gap-2 border-t border-slate-100 px-3 py-2"}>
        <div className="relative">
          <button
            ref={macroBtn}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={macroOpen}
            disabled={lockRO}
            onClick={() => setMacroOpen((o) => !o)}
            className={buttonClass("secondary", "sm")}
          >
            <Zap className="h-3.5 w-3.5" aria-hidden />
            Macro
          </button>
          <MacroPicker
            open={macroOpen}
            onClose={() => setMacroOpen(false)}
            triggerRef={macroBtn}
            onPick={async (m) => {
              setMacroOpen(false);
              setMacro(m);
              // The server fills every placeholder for this ticket; the
              // client fill is the fallback if the preview is refused.
              let body = fillMacro(m.body, { requesterName, agentName, number, subject });
              try {
                const d = await sendJson<{ body?: string }>(`/api/helpdesk/tickets/${number}/macro/${m.id}`, "POST", { preview: true });
                if (typeof d.body === "string") body = d.body;
              } catch {
                /* keep the client-side fill */
              }
              insertAtCursor(body);
            }}
          />
        </div>
        <CannedButton picker={canned} disabled={disabled || lockRO} onSave={text.trim() && CANNED_CAPS.some(can) ? () => setSaving(true) : undefined} />
        <div className="relative">
          <button
            ref={articleBtn}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={articleOpen}
            disabled={lockRO}
            onClick={() => setArticleOpen((o) => !o)}
            className={buttonClass("secondary", "sm")}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden />
            Article
          </button>
          <ArticlePicker
            open={articleOpen}
            onClose={() => setArticleOpen(false)}
            triggerRef={articleBtn}
            suggestions={suggestions}
            onPick={(a) => {
              setArticleOpen(false);
              insertAtCursor(`[${a.title}](${absolute(a.url)})`);
            }}
          />
        </div>
        {can("tickets.change_status") && !(mode === "public" && forReview) && (
          <HoldMenu
            number={number}
            heading={text.trim() || attached.length ? `${internal ? "Add the note" : "Send the reply"}, then keep the ticket on hold until:` : "Keep the ticket out of the queue until:"}
            disabled={busy || files.busy || disabled || lockRO || holding}
            onPick={(d) => void hold(d)}
          />
        )}
        <div className="relative ml-auto inline-flex">
          <button
            type="button"
            onClick={() => send(null)}
            disabled={busy || files.busy || disabled || lockRO}
            aria-busy={busy || undefined}
            className={buttonClass("primary", "sm", "rounded-r-none")}
          >
            {busy && <Spinner size="sm" />}
            {sendLabel}
          </button>
          <button
            ref={thenBtn}
            type="button"
            onClick={() => setThenOpen((o) => !o)}
            disabled={busy || files.busy || disabled || lockRO}
            aria-haspopup="menu"
            aria-expanded={thenOpen}
            aria-label={`${sendLabel} and set the status`}
            data-tt="Send and set the status"
            className={buttonClass("primary", "sm", "rounded-l-none border-l border-white/30 px-1.5")}
          >
            <ChevronDown className="h-3.5 w-3.5" aria-hidden />
          </button>
          <Popover open={thenOpen} onClose={() => setThenOpen(false)} triggerRef={thenBtn} role="menu" label="Send and set the status" align="end" side="top" width="w-72">
            {THEN.map((t) => (
              <MenuItem key={t.status} onClick={() => send(t.status)}>
                {internal ? t.label.replace("Send", "Add note") : t.label}
              </MenuItem>
            ))}
          </Popover>
        </div>
      </div>
      {preview && <ReplyPreview number={number} body={text.trim()} files={attached} internal={internal} onClose={() => setPreview(false)} />}
      {saving && (
        <SaveCanned
          body={text.trim()}
          requesterName={automated ? "" : requesterName}
          onClose={() => setSaving(false)}
          onSaved={() => {
            setSaving(false);
            canned.refresh();
          }}
        />
      )}
      {/* 1.19.1 collision warning (mock-up 5): nothing was sent. */}
      <CollisionDialog
        open={collision !== null}
        newer={collision?.newer ?? []}
        mode={internal ? "internal" : "public"}
        requesterName={automated ? "" : requesterName}
        busy={busy}
        onKeep={() => {
          // These messages have been seen now: Send warns only about newer ones.
          baseline.current = Math.max(baseline.current ?? 0, ...(collision?.newer ?? []).map((m) => m.id));
          setCollision(null);
          requestAnimationFrame(() => area.current?.focus());
        }}
        onDiscard={() => {
          setCollision(null);
          change("");
          files.clear();
          setMacro(null);
          clearTyping(number);
        }}
        onSendAnyway={() => {
          const then = collision?.then ?? null;
          setCollision(null);
          void send(then, true, false, holdDay.current);
        }}
      />
    </section>
  );
});

function absolute(url: string): string {
  if (/^https?:\/\//i.test(url) || typeof window === "undefined") return url;
  return `${window.location.origin}${url.startsWith("/") ? "" : "/"}${url}`;
}

function macroChanges(m: HdMacro): string {
  const parts: string[] = [];
  if (m.actions.status) parts.push("sets the status");
  if (m.actions.priority) parts.push("sets the priority");
  if (m.actions.team_id) parts.push("moves the team");
  if (m.actions.tags_add?.length) parts.push(`adds ${m.actions.tags_add.join(", ")}`);
  if (m.actions.checklist_ids?.length) parts.push(m.actions.checklist_ids.length === 1 ? "adds a checklist" : `adds ${m.actions.checklist_ids.length} checklists`);
  return parts.join(", ");
}
