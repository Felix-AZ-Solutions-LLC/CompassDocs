"use client";

// A single newsletter through its editorial life: the author drafts and
// submits, approvers comment / edit / send back or approve, and an approver
// (or admin) fires the actual send. One page, capabilities decided server-side
// and re-fetched after every action.

import { useCallback, useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/Button";
import { SettingsLink } from "@/components/SettingsLink";
import { confirmDialog } from "@/components/Dialog";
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
  Save,
  CalendarClock,
  Check,
  X,
  Paperclip,
} from "lucide-react";
import { RichTextEditor } from "./RichTextEditor";
import { MarkdownView } from "./MarkdownView";
import { StatusBadge } from "./NewsletterList";
import { useFormatDate } from "./SettingsProvider";
import { useDraft } from "./drafts/use-draft";
import { DraftKept, DraftNotice, keptLeavePrompt } from "./drafts/DraftNotice";
import { UnsavedHint, useSaveShortcut } from "./SaveRow";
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
}: {
  initial: DetailPayload;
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
}) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [n, setN] = useState(initial.newsletter);
  const [comments, setComments] = useState(initial.comments);
  const [files, setFiles] = useState<FileRow[]>(initial.files ?? []);
  const [approverIds, setApproverIds] = useState(initial.approver_ids);
  const [can, setCan] = useState(initial.can);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { delivery, setDelivery } = useNewsletterDelivery(initial.newsletter.id, true);
  const sending = !!delivery && delivery.state !== "done";

  // Editable copy of the content; `dirty` gates the workflow buttons so a
  // submit/approve always acts on what's saved, never on unsaved edits.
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
  const [notice, setNotice] = useState("");
  const [decisionOpen, setDecisionOpen] = useState(false);
  const [decisionNote, setDecisionNote] = useState("");
  const [submitNote, setSubmitNote] = useState("");
  const [submitOpen, setSubmitOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [newComment, setNewComment] = useState("");

  const dirty =
    can.edit &&
    (subject !== n.subject ||
      body !== n.body ||
      mode !== (n.mode === "groups" ? "groups" : "all") ||
      groupIds.join(",") !== (n.group_ids || "").split(",").map(Number).filter(Boolean).join(",") ||
      fromAddress !== (n.from_address || "") ||
      archiveSpaceId !== (n.archive_space_id ?? null) ||
      pickedApprovers.join(",") !== approverIds.join(","));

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
    if (!busy && dirty) void save();
  });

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
    const res = await fetch(`/api/newsletter/${n.id}`);
    if (res.ok) apply(await res.json());
    else setError("Couldn't load the latest version. Try again.");
  }

  async function call(path: string, init: RequestInit, busyKey: string): Promise<any | null> {
    setBusy(busyKey);
    setError("");
    setNotice("");
    const res = await fetch(path, init);
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) {
      setError(data?.error || "That didn't work.");
      return null;
    }
    return data;
  }

  async function save(): Promise<boolean> {
    const patch = (base: string) =>
      fetch(`/api/newsletter/${n.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          body,
          mode,
          group_ids: mode === "groups" ? groupIds : [],
          from_address: fromAddress,
          archive_space_id: archiveSpaceId,
          approver_ids: pickedApprovers,
          base_updated_at: base,
        }),
      }).catch(() => null);
    setBusy("save");
    setError("");
    setNotice("");
    setConflict(false);
    let res = await patch(n.updated_at);
    let data = await res?.json().catch(() => ({}));
    if (res?.status === 409 && data?.newsletter && sameContent(n, data.newsletter)) {
      // Only its status or schedule moved (an approver answered meanwhile): nobody's text is in the way.
      res = await patch(data.newsletter.updated_at);
      data = await res?.json().catch(() => ({}));
    }
    setBusy("");
    if (!res?.ok) {
      setConflict(res?.status === 409);
      setError(data?.error || "Couldn't save. Your text is still here: try again.");
      return false;
    }
    // Stored trimmed; the box follows, unless it was typed in meanwhile.
    setSubject((cur) => (cur === subject ? data.newsletter.subject : cur));
    setGroupIds(idsOf(data.newsletter.group_ids));
    markClean();
    draft.clear();
    setN(data.newsletter);
    setApproverIds(data.approver_ids);
    setPickedApprovers(data.approver_ids);
    setNotice("Saved.");
    return true;
  }

  async function submitForReview() {
    const data = await call(
      `/api/newsletter/${n.id}/submit`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: submitNote.trim() }),
      },
      "submit"
    );
    if (!data) return;
    setSubmitOpen(false);
    setSubmitNote("");
    setNotice("Submitted — the approvers have been notified.");
    await refresh();
    router.refresh();
  }

  async function decide(action: "approve" | "request_changes") {
    if (action === "request_changes" && !decisionNote.trim()) {
      setError("Tell the author what to change — a note is required.");
      return;
    }
    const data = await call(
      `/api/newsletter/${n.id}/decision`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note: decisionNote.trim() }),
      },
      action
    );
    if (!data) return;
    setDecisionOpen(false);
    setDecisionNote("");
    setNotice(action === "approve" ? "Approved — it can be sent now." : "Sent back to the author.");
    await refresh();
    router.refresh();
  }

  async function sendIt(test: boolean) {
    if (!test) {
      const who =
        mode === "all"
          ? "every active user"
          : `members of ${groupIds.length} group${groupIds.length === 1 ? "" : "s"}`;
      if (
        !(await confirmDialog({
          title: `Send this newsletter to ${who}?`,
          body:
            mailVia === "m365"
              ? "This cannot be undone. It goes out in the background through Microsoft 365, about 25 a minute (Microsoft allows one mailbox about 10,000 a day)."
              : mailVia === "acs"
                ? "This cannot be undone. It goes out in the background, paced under the workspace's email sending limits."
                : "This cannot be undone.",
          confirmLabel: "Send",
          danger: true,
        }))
      )
        return;
    }
    const data = await call(
      `/api/newsletter/${n.id}/send`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ test }),
      },
      test ? "test" : "send"
    );
    if (!data) return;
    if (test) {
      setNotice("Test sent to your inbox — check how it looks.");
    } else if (data.delivery) {
      setDelivery(data.delivery);
      setNotice(`Sending to ${data.queued} ${data.queued === 1 ? "person" : "people"} in the background.`);
      await refresh();
    } else {
      setNotice(`Newsletter sent to ${data.sent} ${data.sent === 1 ? "person" : "people"}.`);
      await refresh();
      router.refresh();
    }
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

  async function schedule(at: string | null) {
    const data = await call(
      `/api/newsletter/${n.id}/schedule`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ at: at ? new Date(at).toISOString() : null }),
      },
      "schedule"
    );
    if (!data) return;
    setScheduleOpen(false);
    setScheduleAt("");
    setNotice(
      at
        ? `Scheduled — it will go out ${fmt.dateTime(at)}.`
        : "Schedule canceled."
    );
    await refresh();
    router.refresh();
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

  // Clear the transient "Saved." notice when edits resume.
  useEffect(() => {
    if (dirty) setNotice("");
  }, [dirty]);

  const showRecipients = can.edit;
  const isSent = n.status === "sent";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BackLink
            href={hasModuleAccess ? "/newsletter" : "/"}
            label={hasModuleAccess ? "Newsletter" : "Dashboard"}
            className=""
          />
          <StatusBadge status={n.status} />
          <span className="text-xs text-slate-500">
            by {n.author_name}
            {n.sent_at ? ` · sent ${fmt.dateTime(n.sent_at)}` : ""}
          </span>
        </div>
        {can.delete && (
          <button
            onClick={remove}
            disabled={!!busy}
            data-tt="Delete newsletter"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-red-600 hover-danger disabled:opacity-50 dark:text-red-400"
          >
            <Trash2 className="h-4 w-4" /> Delete
          </button>
        )}
      </div>

      {!smtpReady && !isSent && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          Email isn't set up yet — an admin can set it up under{" "}
          <SettingsLink href="/admin/notifications/email" />. You can still draft
          and review in the meantime.
        </div>
      )}

      {n.scheduled_at && n.status === "approved" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4" />
            Scheduled to send {fmt.dateTime(n.scheduled_at)}.
          </span>
          {can.send && (
            <button
              onClick={() => schedule(null)}
              disabled={!!busy}
              className="inline-flex items-center gap-1 font-medium underline hover:no-underline disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" /> Cancel schedule
            </button>
          )}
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

      {delivery && <NewsletterDeliveryPanel id={n.id} delivery={delivery} canAct={can.send || isSent || sending} onChange={setDelivery} />}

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

      {error && (
        <div role="alert" className="text-sm text-red-600 dark:text-red-400">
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
      {notice && <p className="inline-flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400"><Check className="inline h-4 w-4" aria-hidden /> {notice}</p>}

      {/* Action bar: what you can do next, given the state and your capability. */}
      {!isSent && (
        <div className="flex flex-wrap items-center gap-2">
          {can.edit && (
            <button
              onClick={save}
              disabled={!!busy || !dirty}
              className={buttonClass("primary")}
            >
              <Save className="h-4 w-4" />
              {busy === "save" ? "Saving…" : dirty ? "Save changes" : "Saved"}
            </button>
          )}
          {can.comment && (
            <button
              onClick={() => sendIt(true)}
              disabled={!!busy || dirty || !smtpReady || !n.subject.trim() || !n.body.trim()}
              data-tt={dirty ? "Save your changes first" : undefined} aria-label={dirty ? "Save your changes first" : undefined}
              className={buttonClass("secondary")}
            >
              <FlaskConical className="h-4 w-4" />
              {busy === "test" ? "Sending…" : "Send test to me"}
            </button>
          )}
          {can.submit && (
            <button
              onClick={() => setSubmitOpen((v) => !v)}
              disabled={!!busy || dirty || !n.subject.trim() || !n.body.trim()}
              data-tt={dirty ? "Save your changes first" : undefined}
              className="inline-flex items-center gap-1.5 rounded-lg border border-compass-200 bg-compass-50 px-4 py-2 text-sm font-semibold text-compass-700 hover:bg-compass-100 disabled:opacity-50"
            >
              <Send className="h-4 w-4" /> Submit for review
            </button>
          )}
          {can.decide && (
            <button
              onClick={() => setDecisionOpen((v) => !v)}
              disabled={!!busy || dirty}
              data-tt={dirty ? "Save your changes first" : undefined}
              className="inline-flex items-center gap-1.5 rounded-lg border border-compass-200 bg-compass-50 px-4 py-2 text-sm font-semibold text-compass-700 hover:bg-compass-100 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" /> Review decision
            </button>
          )}
          {can.send && (
            <button
              onClick={() => sendIt(false)}
              disabled={!!busy || dirty || !smtpReady || sending}
              data-tt={dirty ? "Save your changes first" : undefined} aria-label={dirty ? "Save your changes first" : undefined}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
            >
              <Mail className="h-4 w-4" />
              {busy === "send" ? "Sending…" : "Send newsletter"}
            </button>
          )}
          {can.send && !n.scheduled_at && (
            <button
              onClick={() => setScheduleOpen((v) => !v)}
              disabled={!!busy || dirty || !smtpReady}
              data-tt={dirty ? "Save your changes first" : "Pick a date and time for the send"}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
            >
              <CalendarClock className="h-4 w-4" /> Schedule…
            </button>
          )}
          {unsaved && (
            <span className="ml-auto inline-flex flex-wrap items-center gap-x-3">
              <DraftKept draft={draft} />
              <UnsavedHint dirty className="max-sm:[&>kbd]:hidden" />
            </span>
          )}
        </div>
      )}

      {scheduleOpen && can.send && !n.scheduled_at && (
        <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              Send date &amp; time (your local time — delivered within a minute of it)
            </span>
            <input
              type="datetime-local"
              value={scheduleAt}
              onChange={(e) => setScheduleAt(e.target.value)}
              className={`${field} max-w-xs`}
            />
          </label>
          <div className="mt-2 flex gap-2">
            <button
              onClick={() => schedule(scheduleAt)}
              disabled={!!busy || !scheduleAt}
              className={buttonClass("primary")}
            >
              <CalendarClock className="h-4 w-4" />
              {busy === "schedule" ? "Scheduling…" : "Confirm schedule"}
            </button>
            <button
              onClick={() => setScheduleOpen(false)}
              className={buttonClass("secondary")}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {submitOpen && can.submit && (
        <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              Note for the approvers (optional)
            </span>
            <textarea
              value={submitNote}
              onChange={(e) => setSubmitNote(e.target.value)}
              rows={2}
              className={field}
              placeholder="Anything the reviewers should know?"
            />
          </label>
          <div className="mt-2 flex gap-2">
            <button
              onClick={submitForReview}
              disabled={!!busy}
              className={buttonClass("primary")}
            >
              {busy === "submit" ? "Submitting…" : "Confirm submit"}
            </button>
            <button
              onClick={() => setSubmitOpen(false)}
              className={buttonClass("secondary")}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {decisionOpen && can.decide && (
        <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              Note to the author (required when requesting changes)
            </span>
            <textarea
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              rows={3}
              className={field}
              placeholder="What should change — or a note to go with your approval?"
            />
          </label>
          <div className="mt-2 flex gap-2">
            <button
              onClick={() => decide("approve")}
              disabled={!!busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busy === "approve" ? "Working…" : "Approve"}
            </button>
            <button
              onClick={() => decide("request_changes")}
              disabled={!!busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20"
            >
              <Undo2 className="h-4 w-4" />
              {busy === "request_changes" ? "Working…" : "Request changes"}
            </button>
          </div>
        </div>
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
