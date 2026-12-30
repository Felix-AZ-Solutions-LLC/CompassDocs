"use client";

// A single newsletter through its editorial life: the author drafts and
// submits, approvers comment / edit / send back or approve, and an approver
// (or admin) fires the actual send. One page, capabilities decided server-side
// and re-fetched after every action.
//
// 1.29.11: the bar at the top has the one next step for this person and this
// state (Submit for review, Approve or Send), and everything else is in More.
// A draft saves by itself; a step saves first. Somebody it was only sent to
// reads it here.

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, buttonClass } from "@/components/Button";
import { SettingsLink } from "@/components/SettingsLink";
import { confirmDialog, promptDialog } from "@/components/Dialog";
import { MoreMenu } from "@/components/MoreMenu";
import { NewsletterSendDialog } from "@/components/news/NewsletterSendDialog";
import { toast } from "@/components/Toasts";
import { peopleWord } from "@/lib/announcements-shared";
import { useRouter } from "next/navigation";
import { BackLink } from "@/components/BackLink";
import { NewsletterDeliveryPanel, useNewsletterDelivery } from "@/components/NewsletterDelivery";
import {
  Send,
  FlaskConical,
  CheckCircle2,
  Undo2,
  Trash2,
  MessageSquare,
  Mail,
  CalendarClock,
  CalendarX2,
  X,
  Paperclip,
} from "lucide-react";
import { RichTextEditor } from "./RichTextEditor";
import { MarkdownView } from "./MarkdownView";
import { StatusBadge } from "./NewsletterList";
import { useFormatDate } from "./SettingsProvider";
import { useDraft } from "./drafts/use-draft";
import { DraftKept, DraftNotice, keptLeavePrompt } from "./drafts/DraftNotice";
import { useSaveShortcut } from "./SaveRow";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { versionMark } from "@/lib/drafts";
import { controlClass, SectionEmpty, SELECT_EXTRA } from "@/components/form";
import { EntityPicker } from "@/components/EntityPicker";

interface NewsletterDetail {
  id: number;
  subject: string;
  body: string;
  author_name: string;
  created_by: number | null;
  audience: string;
  sent_count: number;
  status: string;
  mode: string;
  group_ids: string;
  updated_at: string;
  sent_at: string | null;
  scheduled_at: string | null;
  from_address: string;
  archive_space_id: number | null;
}

interface CommentRow {
  id: number;
  author_name: string;
  body: string;
  kind: string;
  created_at: string;
}

interface Caps {
  edit: boolean;
  submit: boolean;
  decide: boolean;
  send: boolean;
  comment: boolean;
  delete: boolean;
}

export interface FileRow {
  id: number;
  filename: string;
  size: number;
}

export interface DetailPayload {
  newsletter: NewsletterDetail;
  comments: CommentRow[];
  files?: FileRow[];
  approver_ids: number[];
  can: Caps;
}

interface GroupLite {
  id: number;
  name: string;
  member_count: number;
}

interface SpaceLite {
  id: number;
  name: string;
  icon: string;
}

interface ApproverLite {
  id: number;
  name: string;
  email: string;
}

const field = controlClass(false);

const idsOf = (csv: string) => (csv || "").split(",").map(Number).filter(Boolean);

/** What an edit covers: two people's versions differ when any of these does (a status or a schedule is no edit). */
const contentOf = (n: NewsletterDetail) => [n.subject, n.body, n.mode === "groups" ? "groups" : "all", idsOf(n.group_ids), n.from_address || "", n.archive_space_id ?? null];
const sameContent = (a: NewsletterDetail, b: NewsletterDetail) => JSON.stringify(contentOf(a)) === JSON.stringify(contentOf(b));

/** How long the typing rests before a draft saves itself. */
const SAVE_DELAY_MS = 2_000;

const sorted = (ids: number[]) => [...ids].sort((a, b) => a - b).join(",");

/** Is there anything here that isn't saved? A space still being typed at the end of the subject is none. */
const differs = (w: NewsletterDraft, n: NewsletterDetail, approvers: number[]) =>
  w.subject.trim() !== n.subject ||
  w.body !== n.body ||
  w.mode !== (n.mode === "groups" ? "groups" : "all") ||
  (w.mode === "groups" && sorted(w.group_ids) !== sorted(idsOf(n.group_ids))) ||
  w.from_address !== (n.from_address || "") ||
  w.archive_space_id !== (n.archive_space_id ?? null) ||
  sorted(w.approver_ids) !== sorted(approvers);

const pickContent = (n: NewsletterDetail) => ({ subject: n.subject, body: n.body, mode: n.mode, group_ids: n.group_ids, from_address: n.from_address, archive_space_id: n.archive_space_id });

/** What the draft keeper keeps of a newsletter (1.29.0). */
interface NewsletterDraft {
  subject: string;
  body: string;
  mode: "all" | "groups";
  group_ids: number[];
  approver_ids: number[];
  from_address: string;
  archive_space_id: number | null;
}

function parseNewsletterDraft(raw: unknown): NewsletterDraft | null {
  const d = raw as NewsletterDraft | null;
  return d && typeof d === "object" && typeof d.subject === "string" && typeof d.body === "string" && Array.isArray(d.group_ids) && Array.isArray(d.approver_ids) ? d : null;
}

export function NewsletterWorkspace({
  initial,
  groups,
  spaces = [],
  approverPool,
  smtpReady,
  mailVia = "smtp",
  fromAddresses = [],
  hasModuleAccess = true,
  crew = true,
  mayRetry = false,
}: {
  initial: DetailPayload;
  /** An approver of this one: may try the recipients that failed again. */
  mayRetry?: boolean;
  groups: GroupLite[];
  /** Spaces the current user can see — the archive destination choices. */
  spaces?: SpaceLite[];
  approverPool: ApproverLite[];
  smtpReady: boolean;
  /** 1.20.31: how the workspace's email goes out; through Microsoft 365 (1.21.5: or ACS) a send is paced in the background. */
  mailVia?: "smtp" | "m365" | "acs";
  /** Admin-curated sender list; empty hides the From picker. */
  fromAddresses?: string[];
  /** False for readers who only see sent pieces (no editorial thread). */
  hasModuleAccess?: boolean;
  /** Its author or an approver of it: the others only read it. */
  crew?: boolean;
}) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [n, setN] = useState(initial.newsletter);
  const [comments, setComments] = useState(initial.comments);
  const [files, setFiles] = useState<FileRow[]>(initial.files ?? []);
  const [approverIds, setApproverIds] = useState(initial.approver_ids);
  const [can, setCan] = useState(initial.can);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { delivery, setDelivery } = useNewsletterDelivery(initial.newsletter.id, crew);
  const sending = !!delivery && delivery.state !== "done";

  // Editable copy of the content. A step always acts on what is saved: it
  // saves first.
  const [subject, setSubject] = useState(initial.newsletter.subject);
  const [body, setBody] = useState(initial.newsletter.body);
  const [mode, setMode] = useState<"all" | "groups">(
    initial.newsletter.mode === "groups" ? "groups" : "all"
  );
  const [groupIds, setGroupIds] = useState<number[]>(
    (initial.newsletter.group_ids || "").split(",").map(Number).filter(Boolean)
  );
  const [pickedApprovers, setPickedApprovers] = useState<number[]>(initial.approver_ids);
  const [fromAddress, setFromAddress] = useState(initial.newsletter.from_address || "");
  const [archiveSpaceId, setArchiveSpaceId] = useState<number | null>(
    initial.newsletter.archive_space_id ?? null
  );

  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState<"" | "saving" | "saved">("");
  const [sendOpen, setSendOpen] = useState<"now" | "later" | null>(null);
  const [newComment, setNewComment] = useState("");

  // 1.29.0: the same care the document editor takes. What is typed is kept in
  // this browser (components/drafts), leaving asks first, Ctrl/⌘+S saves, and
  // a save over someone else's newer one is refused (`conflict`).
  const written: NewsletterDraft = {
    subject,
    body,
    mode,
    group_ids: groupIds,
    approver_ids: pickedApprovers,
    from_address: fromAddress,
    archive_space_id: archiveSpaceId,
  };
  const dirty = can.edit && differs(written, n, approverIds);
  const { dirty: touched, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(written));
  const unsaved = dirty && touched;
  const subjectRef = useRef<HTMLInputElement>(null);
  const [conflict, setConflict] = useState(false);
  const draft = useDraft<NewsletterDraft>({
    thing: can.edit ? `newsletter:${n.id}` : null,
    value: written,
    dirty: unsaved,
    base: versionMark(contentOf(n)),
    parse: parseNewsletterDraft,
    onRestore: (d) => {
      markDirty();
      setSubject(d.subject);
      setBody(d.body);
      setMode(d.mode === "groups" ? "groups" : "all");
      setGroupIds(d.group_ids.filter((id) => groups.some((g) => g.id === id)));
      setPickedApprovers(d.approver_ids.filter((id) => approverPool.some((a) => a.id === id)));
      setFromAddress(d.from_address === "" || fromAddresses.includes(d.from_address) ? d.from_address : "");
      setArchiveSpaceId(spaces.some((s) => s.id === d.archive_space_id) ? d.archive_space_id : null);
    },
  });
  useLeaveGuard(unsaved, hasUnsavedChanges, { message: keptLeavePrompt(draft) });
  useSaveShortcut(can.edit && n.status !== "sent", () => {
    if (!busy) void save();
  });

  // What a save that runs behind the typing works from: always the latest.
  const live = useRef({ written, n, approverIds });
  live.current = { written, n, approverIds };
  const saving = useRef<Promise<boolean> | null>(null);
  /** What a save was last tried with: the same text isn't tried again by itself. */
  const tried = useRef("");
  const snapshot = JSON.stringify(written);

  // Saves by itself while it is the author's to write. In review and once
  // approved, what others read and signed off changes only when somebody
  // says so (Save, or the next step).
  const savesItself = can.edit && (n.status === "draft" || n.status === "changes_requested");
  useEffect(() => {
    if (!savesItself || !unsaved || busy || conflict || tried.current === snapshot) return;
    const t = setTimeout(() => void save(), SAVE_DELAY_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savesItself, unsaved, busy, conflict, snapshot]);

  const apply = useCallback((data: DetailPayload) => {
    setN(data.newsletter);
    setComments(data.comments);
    setFiles(data.files ?? []);
    setApproverIds(data.approver_ids);
    setCan(data.can);
    setSubject(data.newsletter.subject);
    setBody(data.newsletter.body);
    setMode(data.newsletter.mode === "groups" ? "groups" : "all");
    setGroupIds((data.newsletter.group_ids || "").split(",").map(Number).filter(Boolean));
    setPickedApprovers(data.approver_ids);
    setFromAddress(data.newsletter.from_address || "");
    setArchiveSpaceId(data.newsletter.archive_space_id ?? null);
  }, []);

  async function refresh() {
    const res = await fetch(`/api/newsletter/${n.id}`);
    if (!res.ok) return;
    const data = (await res.json()) as DetailPayload;
    if (!hasUnsavedChanges()) return apply(data);
    // Something is typed and not saved (a schedule can be canceled meanwhile): the text on the page stays. Its base
    // moves only when nobody changed the text, so a save over someone else's is still refused.
    setN((cur) => (sameContent(cur, data.newsletter) ? data.newsletter : { ...data.newsletter, ...pickContent(cur), updated_at: cur.updated_at }));
    setComments(data.comments);
    setFiles(data.files ?? []);
    setCan(data.can);
  }

  /** What was saved meanwhile, in place of the text here, which stays on offer as a draft. */
  async function loadLatest() {
    if (!draft.setAside()) {
      setError("This browser couldn't keep a copy of your text. Copy it somewhere first, then reload the page.");
      return;
    }
    markClean();
    setError("");
    setConflict(false);
    setSaveState("");
    const res = await fetch(`/api/newsletter/${n.id}`);
    if (res.ok) apply(await res.json());
    else setError("Couldn't load the latest version. Try again.");
  }

  async function call(path: string, init: RequestInit, busyKey: string): Promise<any | null> {
    setBusy(busyKey);
    setError("");
    const res = await fetch(path, init).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    setBusy("");
    if (!res?.ok) {
      setError(data?.error || "That didn't work.");
      return null;
    }
    return data;
  }

  /** Save what is here now; true when nothing is left unsaved. One at a time, the newest text last. */
  async function save(): Promise<boolean> {
    while (saving.current) await saving.current;
    if (!can.edit || !differs(live.current.written, live.current.n, live.current.approverIds)) return true;
    saving.current = saveNow();
    try {
      return await saving.current;
    } finally {
      saving.current = null;
    }
  }

  async function saveNow(): Promise<boolean> {
    const { written: w, n: from } = live.current;
    const patch = (base: string) =>
      fetch(`/api/newsletter/${from.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...w, group_ids: w.mode === "groups" ? w.group_ids : [], base_updated_at: base }),
      }).catch(() => null);
    tried.current = JSON.stringify(w);
    setSaveState("saving");
    setError("");
    setConflict(false);
    let res = await patch(from.updated_at);
    let data = await res?.json().catch(() => ({}));
    if (res?.status === 409 && data?.newsletter && sameContent(from, data.newsletter)) {
      // Only its status or schedule moved (an approver answered meanwhile): nobody's text is in the way.
      res = await patch(data.newsletter.updated_at);
      data = await res?.json().catch(() => ({}));
    }
    if (!res?.ok) {
      setSaveState("");
      setConflict(res?.status === 409 && !!data?.newsletter);
      setError(data?.error || "Couldn't save. Your text is still here: try again.");
      return false;
    }
    markClean(tried.current);
    draft.clear(w);
    // Words typed while it was saving are still to save.
    if (JSON.stringify(live.current.written) !== tried.current) markDirty();
    live.current = { ...live.current, n: data.newsletter, approverIds: data.approver_ids };
    setN(data.newsletter);
    setApproverIds(data.approver_ids);
    setSaveState("saved");
    return true;
  }

  const postJson = (path: string, body: unknown, key: string) =>
    call(`/api/newsletter/${n.id}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, key);

  /** After a step: what it is now, and what comes next for this person. */
  async function stepped(said: string) {
    toast("ok", said);
    await refresh();
    router.refresh();
  }

  async function submitForReview() {
    if (!(await save())) return;
    const note = await promptDialog({
      title: "Submit for review",
      label: "Note for the approvers (optional)",
      type: "textarea",
      required: false,
      placeholder: "Anything they should know?",
      confirmLabel: "Submit",
    });
    if (note === null) return;
    if (await postJson("submit", { note: note.trim() }, "submit")) await stepped("Submitted. The approvers were told.");
  }

  async function approve() {
    if (!(await save())) return;
    const data = await postJson("decision", { action: "approve", note: "", base_updated_at: live.current.n.updated_at }, "approve");
    if (data) await stepped("Approved. It can be sent now.");
    else await refresh();
  }

  async function askForChanges() {
    if (!(await save())) return;
    const note = await promptDialog({
      title: "Ask for changes",
      label: "What should change?",
      type: "textarea",
      body: "It goes back to the author with your note.",
      confirmLabel: "Send back",
    });
    if (!note?.trim()) return;
    if (await postJson("decision", { action: "request_changes", note: note.trim() }, "request_changes")) await stepped("Sent back to the author.");
    else await refresh();
  }

  async function sendTest() {
    if (!(await save())) return;
    if (await postJson("send", { test: true }, "test")) toast("ok", "A test is on its way to your inbox.");
  }

  async function openSend(when: "now" | "later") {
    if (await save()) setSendOpen(when);
  }

  async function sent(data: any) {
    setSendOpen(null);
    if (data.delivery) setDelivery(data.delivery);
    // Refused by the mail service at once: the Delivery card says why, and has Try again.
    if (data.delivery?.state === "stopped") return void (await refresh());
    await stepped(data.newsletter?.status === "sent" ? `Sent to ${peopleWord(data.queued)}.` : `Sending to ${peopleWord(data.queued)}.`);
  }

  async function cancelSchedule() {
    if (await postJson("schedule", { at: null }, "schedule")) await stepped("It won't be sent by itself any more.");
    else await refresh();
  }

  async function remove() {
    if (
      !(await confirmDialog({
        title: "Delete this newsletter?",
        body: "This cannot be undone.",
        confirmLabel: "Delete",
        danger: true,
      }))
    )
      return;
    const data = await call(`/api/newsletter/${n.id}`, { method: "DELETE" }, "delete");
    if (!data) return;
    router.push("/newsletter");
    router.refresh();
  }

  // Newsletter images are stored publicly (unguessable names) so they load in
  // recipients' inboxes without a session.
  async function uploadImage(file: File): Promise<string | null> {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/newsletter/assets", { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data?.error || "Image upload failed.");
      return null;
    }
    return data.url as string;
  }

  async function uploadAttachment(file: File) {
    const form = new FormData();
    form.append("file", file);
    setBusy("attach");
    setError("");
    const res = await fetch(`/api/newsletter/${n.id}/files`, { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) {
      setError(data?.error || "Attachment upload failed.");
      return;
    }
    setFiles((prev) => [...prev, data.file]);
  }

  async function removeAttachment(fileId: number) {
    const data = await call(`/api/newsletter/${n.id}/files/${fileId}`, { method: "DELETE" }, "attach");
    if (!data) return;
    setFiles((prev) => prev.filter((f) => f.id !== fileId));
  }

  async function postComment() {
    const text = newComment.trim();
    if (!text) return;
    const data = await call(
      `/api/newsletter/${n.id}/comments`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
      },
      "comment"
    );
    if (!data) return;
    setNewComment("");
    setComments((prev) => [...prev, data.comment]);
  }

  const showRecipients = can.edit;
  const isSent = n.status === "sent";
  const complete = !!subject.trim() && !!body.trim();
  const scheduled = n.status === "approved" && !sending ? n.scheduled_at : null;

  // The one thing to do next, for this person and this state.
  const next = isSent || sending
    ? null
    : can.submit
      ? { label: "Submit for review", icon: <Send />, key: "submit", ready: complete, go: submitForReview }
      : can.decide
        ? { label: "Approve", icon: <CheckCircle2 />, key: "approve", ready: complete, go: approve }
        : can.send
          ? scheduled
            ? { label: "Change the time", icon: <CalendarClock />, key: "schedule", ready: smtpReady, go: () => openSend("later") }
            : { label: "Send…", icon: <Mail />, key: "send", ready: smtpReady && complete, go: () => openSend("now") }
          : null;
  const state = sending
    ? "It is being sent."
    : scheduled
      ? `Goes out ${fmt.dateTimeZone(scheduled)}.`
      : n.status === "in_review" && !can.decide
        ? "The approvers have it."
        : n.status === "approved" && !can.send
          ? "An approver sends it."
          : "";

  return (
    <div className="space-y-6">
      <BackLink href={hasModuleAccess ? "/newsletter" : "/news"} label={hasModuleAccess ? "Newsletters" : "News"} className="" />
      <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${isSent ? "" : "sticky top-0 z-20 border-b border-slate-200 bg-canvas py-3"}`} data-testid="newsletter-bar">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {hasModuleAccess && <StatusBadge status={n.status} />}
          <span className="text-xs text-slate-500">
            by {n.author_name}
            {n.sent_at ? ` · sent ${fmt.dateTime(n.sent_at)}` : ""}
          </span>
          {state && (
            <span className="text-sm text-slate-700" data-testid="newsletter-state">
              {state}
            </span>
          )}
          {can.edit && !isSent && (
            <span className="text-xs text-slate-500" aria-live="polite" data-testid="newsletter-saved">
              {saveState === "saving" ? "Saving…" : unsaved ? <DraftKept draft={draft} /> : saveState === "saved" ? "Saved" : ""}
            </span>
          )}
        </div>
        {crew && (
          <div className="flex flex-wrap items-center gap-2">
            {unsaved && !savesItself && (
              <Button variant="secondary" busy={saveState === "saving"} disabled={!!busy} onClick={() => void save()}>
                Save changes
              </Button>
            )}
            {can.decide && !sending && (
              <Button variant="secondary" icon={<Undo2 />} busy={busy === "request_changes"} disabled={!!busy} onClick={() => void askForChanges()}>
                Ask for changes
              </Button>
            )}
            {next && (
              <Button icon={next.icon} busy={busy === next.key} disabled={!!busy || !next.ready} onClick={() => void next.go()}>
                {next.label}
              </Button>
            )}
            <MoreMenu
              name="this newsletter"
              variant="bordered"
              size="md"
              disabled={!!busy}
              items={[
                can.comment && !sending && { key: "test", label: "Send a test to me", icon: <FlaskConical />, disabled: !smtpReady || !complete, onClick: sendTest },
                scheduled && can.send && { key: "now", label: "Send now…", icon: <Mail />, disabled: !smtpReady, onClick: () => openSend("now") },
                scheduled && can.send && { key: "cancel", label: "Cancel the schedule", icon: <CalendarX2 />, onClick: cancelSchedule },
                can.delete && !sending && { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: remove },
              ]}
            />
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="notice-error rounded-lg border px-3 py-2 text-sm">
          <p>{error}</p>
          {conflict && (
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              <a href={`/newsletter/${n.id}`} target="_blank" rel="noreferrer" className="link py-1 font-medium">
                See the latest version<span className="sr-only"> (opens in a new tab)</span>
              </a>
              <button type="button" className="link py-1 font-medium" onClick={() => void loadLatest()}>
                Load it here and keep mine as a draft
              </button>
            </p>
          )}
        </div>
      )}

      {!smtpReady && !isSent && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          Email isn't set up yet — an admin can set it up under{" "}
          <SettingsLink href="/admin/notifications/email" />. You can still draft
          and review in the meantime.
        </div>
      )}

      <DraftNotice draft={draft} focusRef={subjectRef} />

      {/* Content: editable while the workflow allows it, read-only otherwise. */}
      <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        {can.edit ? (
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">Subject</span>
              <input
                ref={subjectRef}
                value={subject}
                onChange={(e) => {
                  markDirty();
                  setSubject(e.target.value);
                }}
                className={field}
                placeholder="July company update"
                maxLength={200}
              />
            </label>
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500">Content</span>
              <RichTextEditor
                value={body}
                onChange={(md) => {
                  markDirty();
                  setBody(md);
                }}
                onUploadImage={uploadImage}
                emailBlocks
              />
              <p className="mt-1 text-xs text-slate-500">
                Images added here (uploaded, pasted, or dragged in) are hosted for inboxes
                and display for every recipient. Use the button and spacer blocks to shape
                the email.
              </p>
            </div>
          </div>
        ) : (
          <div>
            <h1 className="mb-4 text-2xl font-bold text-slate-900">
              {n.subject || <span className="italic text-slate-500">Untitled</span>}
            </h1>
            <MarkdownView content={n.body} />
          </div>
        )}
      </div>

      {/* Recipients + reviewers (editable alongside the content). */}
      {showRecipients && (
        <div className="grid gap-4 md:grid-cols-2">
          <fieldset className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
            <legend className="px-1 text-xs font-medium text-slate-500">Recipients</legend>
            {fromAddresses.length > 0 && (
              <label className="mb-3 block">
                <span className="mb-1 block text-xs font-medium text-slate-500">From</span>
                <select
                  value={fromAddress}
                  onChange={(e) => {
                    markDirty();
                    setFromAddress(e.target.value);
                  }}
                  className={`${controlClass(false, "px-2", true)} ${SELECT_EXTRA}`}
                >
                  <option value="">Workspace default</option>
                  {fromAddresses.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {spaces.length > 0 && (
              <label className="mb-3 block">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Archive to space (a published copy is filed there on send)
                </span>
                <select
                  value={archiveSpaceId ?? ""}
                  onChange={(e) => {
                    markDirty();
                    setArchiveSpaceId(e.target.value ? Number(e.target.value) : null);
                  }}
                  className={`${controlClass(false, "px-2", true)} ${SELECT_EXTRA}`}
                >
                  <option value="">No archive</option>
                  {spaces.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.icon} {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="space-y-1.5 text-sm">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="nl_mode"
                  checked={mode === "all"}
                  onChange={() => {
                    markDirty();
                    setMode("all");
                  }}
                  className="accent-compass-600"
                />
                Everyone (all active accounts)
              </label>
              <label
                className={`flex items-center gap-2 ${groups.length ? "cursor-pointer" : "opacity-50"}`}
              >
                <input
                  type="radio"
                  name="nl_mode"
                  disabled={!groups.length}
                  checked={mode === "groups"}
                  onChange={() => {
                    markDirty();
                    setMode("groups");
                  }}
                  className="accent-compass-600"
                />
                Selected groups only
              </label>
              {mode === "groups" && (
                <div className="ml-6 max-w-xl pt-1">
                  <EntityPicker
                    label="Groups"
                    options={groups.map((g) => ({
                      id: g.id,
                      label: g.name,
                      sublabel: `${g.member_count} member${g.member_count === 1 ? "" : "s"}`,
                    }))}
                    value={groupIds}
                    onChange={(ids) => {
                      markDirty();
                      setGroupIds(ids);
                    }}
                    placeholder="Search groups…"
                  />
                </div>
              )}
            </div>
          </fieldset>

          <fieldset className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
            <legend className="px-1 text-xs font-medium text-slate-500">Approvers</legend>
            {approverPool.length === 0 ? (
              <p className="text-sm text-slate-500">
                No approvers yet — an admin can grant the approver capability under{" "}
                <SettingsLink href="/admin/newsletter" />.
              </p>
            ) : (
              <>
                <p className="mb-2 text-xs text-slate-500">
                  Leave everyone unticked to let any approver review this one; tick names to
                  restrict it to specific reviewers.
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {approverPool.map((a) => (
                    <label key={a.id} className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={pickedApprovers.includes(a.id)}
                        onChange={(e) => {
                          const on = e.target.checked;
                          markDirty();
                          setPickedApprovers((prev) => (on ? [...prev, a.id] : prev.filter((x) => x !== a.id)));
                        }}
                        className="accent-compass-600"
                      />
                      {a.name}
                    </label>
                  ))}
                </div>
              </>
            )}
          </fieldset>
        </div>
      )}

      {delivery && <NewsletterDeliveryPanel id={n.id} delivery={delivery} canAct={mayRetry} onChange={setDelivery} />}

      {/* Email attachments: sent WITH the newsletter as real files. */}
      {(can.edit || files.length > 0) && (
        <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Paperclip className="h-4 w-4 text-slate-400" /> Email attachments
            </h2>
            {can.edit && (
              <>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy === "attach" || files.length >= 5}
                  className={buttonClass("secondary")}
                >
                  {busy === "attach" ? "Working…" : "+ Add file"}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadAttachment(f);
                    e.target.value = "";
                  }}
                />
              </>
            )}
          </div>
          {files.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              Files attached here go out with the email itself (up to 5 files, 5 MB each).
              {mailVia === "m365" ? " Through Microsoft 365, one email can be at most about 2.9 MB with all its files: a larger newsletter is refused before it is sent." : mailVia === "acs" ? " One email can be at most about 7.5 MB of files: a larger newsletter is refused before it is sent." : ""}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {files.map((f) => (
                <li key={f.id} className="flex items-center gap-3 py-1.5 text-sm">
                  <a
                    href={`/api/newsletter/${n.id}/files/${f.id}`}
                    className="min-w-0 flex-1 truncate font-medium text-compass-700 hover:underline"
                  >
                    {f.filename}
                  </a>
                  <span className="shrink-0 text-xs text-slate-500">
                    {f.size >= 1024 * 1024
                      ? `${(f.size / 1024 / 1024).toFixed(1)} MB`
                      : `${Math.max(1, Math.round(f.size / 1024))} KB`}
                  </span>
                  {can.edit && (
                    <button
                      onClick={() => removeAttachment(f.id)}
                      data-tt="Remove attachment"
                      aria-label={`Remove ${f.filename}`}
                      className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Read-only audience summary once it's out of the author's hands. */}
      {!showRecipients && !isSent && (
        <p className="text-sm text-slate-500">
          Recipients:{" "}
          {n.mode === "groups"
            ? `selected groups (${(n.group_ids || "").split(",").filter(Boolean).length})`
            : "everyone"}
          {approverIds.length > 0
            ? ` · restricted to ${approverIds.length} approver${approverIds.length === 1 ? "" : "s"}`
            : ""}
        </p>
      )}

      {sendOpen && can.send && (
        <NewsletterSendDialog
          id={n.id}
          subject={n.subject}
          baseUpdatedAt={n.updated_at}
          scheduledAt={n.scheduled_at}
          start={sendOpen}
          mailVia={mailVia}
          onClose={() => setSendOpen(null)}
          onSent={(data) => void sent(data)}
          onScheduled={(at) => {
            setSendOpen(null);
            void stepped(`It goes out ${fmt.dateTimeZone(at)}.`);
          }}
          onMoved={(why) => {
            setSendOpen(null);
            setError(why);
            void refresh();
          }}
        />
      )}

      {/* Activity: workflow events and discussion, oldest first. Hidden from
          readers outside the editorial crew. */}
      {hasModuleAccess && (
      <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
          <MessageSquare className="h-4 w-4 text-slate-400" /> Activity
        </h2>
        {comments.length === 0 ? (
          <SectionEmpty>No comments yet.</SectionEmpty>
        ) : (
          <ul className="space-y-3">
            {comments.map((c) => (
              <li key={c.id} className="flex gap-3 text-sm">
                <EventIcon kind={c.kind} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-500">
                    <span className="font-medium text-slate-600">{c.author_name}</span>
                    {" · "}
                    {eventLabel(c.kind)}
                    {" · "}
                    {fmt.dateTime(c.created_at)}
                  </p>
                  <p className="whitespace-pre-wrap text-slate-700">{c.body}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {can.comment && (
          <div className="mt-4 flex items-start gap-2">
            <textarea
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              rows={2}
              className={field}
              placeholder="Add a comment or suggestion…"
            />
            <button
              onClick={postComment}
              disabled={!!busy || !newComment.trim()}
              className={buttonClass("primary")}
            >
              {busy === "comment" ? "…" : "Post"}
            </button>
          </div>
        )}
      </div>
      )}
    </div>
  );
}

function eventLabel(kind: string): string {
  switch (kind) {
    case "submitted":
      return "submitted for review";
    case "approved":
      return "approved";
    case "changes_requested":
      return "requested changes";
    case "sent":
      return "sent";
    default:
      return "commented";
  }
}

function EventIcon({ kind }: { kind: string }) {
  const base = "mt-0.5 h-4 w-4 shrink-0";
  switch (kind) {
    case "submitted":
      return <Send className={`${base} text-compass-500`} />;
    case "approved":
      return <CheckCircle2 className={`${base} text-emerald-600 dark:text-emerald-400`} />;
    case "changes_requested":
      return <Undo2 className={`${base} text-red-500 dark:text-red-400`} />;
    case "sent":
      return <Mail className={`${base} text-compass-500`} />;
    default:
      return <MessageSquare className={`${base} text-slate-300`} />;
  }
}
