"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/Button";
import { confirmDialog, promptDialog } from "@/components/Dialog";
import { CopyButton } from "@/components/CopyButton";
import { MoreMenu } from "@/components/MoreMenu";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { controlClass, SectionEmpty } from "@/components/form";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Link2,
  Paperclip,
  Pencil,
  Plus,
  Replace,
  Trash2,
} from "lucide-react";
import { usePanelCollapse } from "@/lib/use-panel-collapse";
import { useAction } from "@/lib/use-action";
import { DownloadFile, FileLink } from "@/components/files/FileLink";
import { DropVeil, FileChips } from "@/components/files/FileChips";
import { useFileIntake } from "@/components/files/use-file-intake";
import { useFileList } from "@/components/files/use-file-list";
import { postForm } from "@/lib/post-form";
import { ClaudeAddedLine, type ClaudeAddedInfo } from "@/components/ClaudeAddedLine";

interface Att {
  id: number;
  filename: string;
  mime_type: string;
  size: number;
  /** Changes when the file is replaced; null for one that never was. */
  replaced?: number | null;
  /** 1.29.1: set when the Claude connector added it. */
  claude?: ClaudeAddedInfo;
  /** 1.36.0: a PDF, and whether the page shows it (lib/attached-pdf); undefined for any other file. */
  onPage?: boolean;
}

interface DmsLinkItem {
  id: number;
  system: string;
  title: string;
  url: string;
}

// Branded chips for known document-management systems; anything else gets a
// neutral link badge. Initials, not logos — no trademark artwork shipped.
const DMS_BADGE: Record<string, { label: string; short: string; cls: string }> = {
  imanage: { label: "iManage", short: "iM", cls: "bg-sky-600" },
  netdocuments: { label: "NetDocuments", short: "nD", cls: "bg-lime-600" },
  sharepoint: { label: "SharePoint", short: "SP", cls: "bg-teal-600" },
};

function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const isImg = (m: string) => ["image/png", "image/jpeg", "image/gif", "image/webp"].includes(m);

function safeHost(url: string): string {
  if (url.toLowerCase().startsWith("iwl:")) return "iManage desktop link";
  try {
    return new URL(url).hostname;
  } catch {
    return "link";
  }
}

export function Attachments({
  documentId,
  attachments,
  dmsLinks = [],
  canEdit,
  noReplace = null,
  maxMb,
}: {
  documentId: number;
  attachments: Att[];
  dmsLinks?: DmsLinkItem[];
  canEdit: boolean;
  /** Why no file on this page can be replaced by this person (lib/attachment-files), or null. */
  noReplace?: string | null;
  maxMb: number;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  /** The file the picker is open for. */
  const replacing = useRef<Att | null>(null);
  const [replacePercent, setReplacePercent] = useState<{ id: number; percent: number } | null>(null);
  const [error, setError] = useState("");
  const [linkFormOpen, setLinkFormOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  // Row actions; keys are prefixed because link and attachment ids overlap.
  const { run, isBusy } = useAction();
  const [open, toggleOpen, show] = usePanelCollapse(
    "attachments",
    attachments.length + dmsLinks.length > 0
  );

  // 1.29.0: several at once, picked, dropped or pasted here; each says how far it is and what went wrong with it.
  // Videos have a limit of their own, which the server knows.
  const tooBig = (f: File) => (f.size > maxMb * 1024 * 1024 && !f.type.startsWith("video/") ? `“${f.name}” is too big. Files can be up to ${maxMb} MB.` : f.size === 0 ? `“${f.name}” is empty.` : null);
  const files = useFileList<{ id: number }>({
    max: 50,
    tooMany: "Add up to 50 files at a time.",
    check: tooBig,
    send: async (file, onPercent, signal) => {
      const body = new FormData();
      body.append("file", file);
      const r = await postForm(`/api/documents/${documentId}/attachments`, body, { signal, onProgress: (sent, all) => onPercent(Math.floor((sent / all) * 100)) });
      const att = r.data.attachment as { id: number } | undefined;
      if (r.ok && att) return { ok: true, value: { id: att.id } };
      return { ok: false, error: typeof r.data.error === "string" ? r.data.error : `Couldn't add “${file.name}”.`, again: r.status === 0 || r.status === 429 || r.status >= 500 };
    },
  });
  const intake = useFileIntake({ onFiles: files.add, onFolders: files.addFolders, disabled: !canEdit });
  const uploading = files.busy;
  const { done, items, remove: dropChip } = files;
  // What someone just added is never tucked away in a closed section.
  useEffect(() => {
    if (uploading) show();
  }, [uploading, show]);
  // Once all are through, the page's list is read again; a file leaves the chips when it is in that list.
  useEffect(() => {
    if (!uploading && done.length) router.refresh();
  }, [uploading, done, router]);
  useEffect(() => {
    for (const x of items) if (x.state === "done" && x.value && attachments.some((a) => a.id === x.value!.id)) dropChip(x.key);
  }, [attachments, items, dropChip]);

  if (attachments.length === 0 && dmsLinks.length === 0 && !canEdit) return null;
  const itemCount = attachments.length + dmsLinks.length;

  async function addLink(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLinkBusy(true);
    const res = await fetch(`/api/documents/${documentId}/dms-links`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: linkUrl, title: linkTitle }),
    });
    setLinkBusy(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d?.error || "Couldn't add the link.");
      return;
    }
    setLinkUrl("");
    setLinkTitle("");
    setLinkFormOpen(false);
    show();
    router.refresh();
  }

  async function removeLink(l: DmsLinkItem) {
    if (!(await confirmDialog({ title: `Remove link "${l.title}"?`, confirmLabel: "Remove", danger: true }))) return;
    await run(
      `dms-${l.id}`,
      () => fetch(`/api/documents/${documentId}/dms-links/${l.id}`, { method: "DELETE" }),
      { fallback: "Couldn't remove the link." }
    );
  }

  async function remove(a: Att) {
    if (!(await confirmDialog({ title: `Delete attachment "${a.filename}"?`, confirmLabel: "Delete", danger: true }))) return;
    await run(
      `att-${a.id}`,
      () => fetch(`/api/attachments/${a.id}`, { method: "DELETE" }),
      { fallback: "Couldn't delete the attachment." }
    );
  }

  // Another file behind the same address (1.29.3): every link to it, and the picture in the text, show the new one.
  function pickReplacement(a: Att) {
    if (noReplace) {
      toast("error", noReplace);
      return;
    }
    replacing.current = a;
    replaceInput.current?.click();
  }

  async function replace(a: Att, file: File) {
    const refused = tooBig(file);
    if (refused) {
      toast("error", refused);
      return;
    }
    const url = `/api/documents/${documentId}/attachments/${a.id}`;
    const body = new FormData();
    body.append("file", file);
    setReplacePercent({ id: a.id, percent: 0 });
    const r = await postForm(url, body, { method: "PUT", onProgress: (sent, all) => setReplacePercent({ id: a.id, percent: Math.floor((sent / all) * 100) }) });
    setReplacePercent(null);
    if (!r.ok) {
      toast("error", typeof r.data.error === "string" ? r.data.error : `Couldn't replace “${a.filename}”.`);
      return;
    }
    router.refresh();
    const text = a.filename === file.name ? `“${a.filename}” is replaced. Its link stays.` : `“${a.filename}” is now “${file.name}”. Its link stays.`;
    const undo = r.data.undo;
    if (typeof undo !== "string") toast("ok", text);
    else {
      toastUndo(text, () => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo }) }), {
        done: `“${a.filename}” is back.`,
        fallback: "Couldn't put the file back.",
      });
    }
  }

  async function setOnPage(a: Att, on: boolean) {
    await run(
      `att-${a.id}`,
      () => fetch(`/api/attachments/${a.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on_page: on }) }),
      { fallback: "Couldn't change that.", ok: on ? `“${a.filename}” is shown on the page.` : `“${a.filename}” is only in the list of files now.` }
    );
  }

  const saveName = (id: number, filename: string) =>
    fetch(`/api/attachments/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filename }) });

  async function rename(a: Att) {
    const name = await promptDialog({
      title: "Rename the file",
      body: "Its link stays, and so does its ending.",
      label: "File name",
      initial: a.filename,
      confirmLabel: "Rename",
      validate: (v) => (v.trim() ? undefined : "Enter a name."),
    });
    if (name === null || name.trim() === a.filename) return;
    const res = await saveName(a.id, name).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { error?: string; attachment?: { filename: string }; was?: string } | null;
    if (!res?.ok || !data?.attachment) {
      toast("error", data?.error || "Couldn't rename the file.");
      return;
    }
    if (data.attachment.filename === data.was) return;
    router.refresh();
    toastUndo(`Renamed to “${data.attachment.filename}”.`, () => saveName(a.id, data.was!), { done: `It's “${data.was}” again.`, fallback: "Couldn't put the name back." });
  }

  return (
    <section className="relative mt-8 border-t border-slate-100 pt-6" aria-label="Attachments" {...intake.zone}>
      <DropVeil over={intake.over} />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2>
          <button
            onClick={toggleOpen}
            aria-expanded={open}
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-700"
          >
            {open ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            )}
            <Paperclip className="h-3.5 w-3.5" aria-hidden />
            Attachments{itemCount > 0 && ` (${itemCount})`}
          </button>
        </h2>
        {canEdit && (
          <div className="flex items-center gap-1.5">
            <input
              ref={replaceInput}
              type="file"
              className="hidden"
              aria-label="The new file"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file && replacing.current) void replace(replacing.current, file);
              }}
            />
            <input
              ref={fileInput}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                files.add(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
            <button
              onClick={() => setLinkFormOpen((v) => !v)}
              data-tt="Add a link to iManage, NetDocuments, SharePoint, or any https URL" aria-label="Add a link to iManage, NetDocuments, SharePoint, or any https URL"
              className={buttonClass("secondary", "sm")}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden /> Add link
            </button>
            <button
              onClick={() => fileInput.current?.click()}
              data-tt="Add files (or drop them here)"
              className={buttonClass("secondary", "sm")}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden /> Add files
            </button>
          </div>
        )}
      </div>

      {linkFormOpen && (
        <form
          onSubmit={addLink}
          className="mb-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
        >
          <input
            type="text"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://acme.sharepoint.com/… or iManage / NetDocuments link"
            required
            className={controlClass(false, "px-3", true)}
          />
          <input
            type="text"
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            placeholder="Display name (optional)"
            maxLength={200}
            className={controlClass(false, "px-3", true)}
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={linkBusy}
              className={buttonClass("primary")}
            >
              {linkBusy ? "Adding…" : "Add link"}
            </button>
            <button
              type="button"
              onClick={() => setLinkFormOpen(false)}
              className="rounded-lg px-2.5 py-1.5 text-sm text-slate-500 hover:text-slate-700"
            >
              Cancel
            </button>
            <span className="text-xs text-slate-500">
              iManage, NetDocuments &amp; SharePoint links get their own badge.
            </span>
          </div>
        </form>
      )}

      <FileChips files={files} label="Files being added" className="mb-3" />
      {error && <div className="notice-error mb-3 rounded-lg px-3 py-2 text-sm">{error}</div>}
      {open && canEdit && attachments.length === 0 && dmsLinks.length === 0 && !linkFormOpen && (
        <SectionEmpty>
          {/* Literal curly quotes, not &ldquo;-entities: Turbopack (Next 16)
              splits text nodes at entities and eats the leading space after
              {maxMb} when the node also wraps a line. */}
          No attachments yet. Files up to {maxMb} MB. Images can be embedded in the doc via
          “Copy link”.
        </SectionEmpty>
      )}

      {/* Compact single-column rows — this list lives in the narrow side
          panel, so actions are icon buttons and everything stays on one line.
          DMS links render first: same chrome as files, branded system badge,
          nothing stored locally. An in-progress add keeps the list visible
          even when the section is collapsed. */}
      <ul className={`space-y-1.5 ${open || linkFormOpen || uploading ? "" : "hidden"}`}>
        {dmsLinks.map((l) => {
          const badge = DMS_BADGE[l.system];
          return (
            <li
              key={`dms-${l.id}`}
              title={`${l.title}\n${l.url}`}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-surface p-1.5"
            >
              {badge ? (
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-sm text-2xs font-bold text-white ${badge.cls}`}
                  data-tt={badge.label}
                >
                  {badge.short}
                </span>
              ) : (
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm bg-slate-100 text-slate-500">
                  <ExternalLink className="h-4 w-4" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <a
                  href={l.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  data-tt={`${l.title}\n${l.url}`} aria-label={`${l.title}\n${l.url}`}
                  className="block truncate text-sm font-medium text-slate-700 hover:text-compass-600"
                >
                  {l.title}
                </a>
                <div className="truncate text-xs text-slate-500">
                  {badge ? badge.label : safeHost(l.url)}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <a
                  href={l.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  data-tt="Open"
                  aria-label={`Open ${l.title}`}
                  className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
                {canEdit && (
                  <button
                    onClick={() => removeLink(l)}
                    disabled={isBusy(`dms-${l.id}`)}
                    data-tt="Remove link"
                    aria-label={`Remove ${l.title}`}
                    className="rounded-md p-1.5 text-slate-400 hover-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
        {attachments.map((a) => (
          <li
            key={a.id}
            title={a.filename}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-surface p-1.5"
          >
            {isImg(a.mime_type) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/attachments/${a.id}${a.replaced ? `?v=${a.replaced}` : ""}`}
                alt={a.filename}
                className="h-8 w-8 shrink-0 rounded-sm object-cover ring-1 ring-slate-200"
              />
            ) : (
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm bg-slate-100 text-slate-500">
                <FileText className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <FileLink
                href={`/api/attachments/${a.id}`}
                name={a.filename}
                data-tt={a.filename}
                className="block truncate text-sm font-medium text-slate-700 hover:text-compass-600"
              />
              <div className="text-xs text-slate-500">{replacePercent?.id === a.id ? `Replacing… ${replacePercent.percent}%` : bytes(a.size)}</div>
              {a.claude && <ClaudeAddedLine id={a.id} filename={a.filename} info={a.claude} canUndo={canEdit} />}
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <DownloadFile href={`/api/attachments/${a.id}`} name={a.filename} />
              {/* A plain URL — paste it anywhere. (Embedding an image in the
                  doc is easier done by pasting the image straight into the
                  editor.) */}
              <CopyButton
                text={() => `${location.origin}/api/attachments/${a.id}`}
                label="Copy link"
                icon={Link2}
                iconOnly
              />
              {canEdit && (
                <MoreMenu
                  name={a.filename}
                  disabled={isBusy(`att-${a.id}`) || replacePercent !== null}
                  items={[
                    a.onPage !== undefined &&
                      (a.onPage
                        ? { key: "on-page", label: "Don't show on the page", icon: <EyeOff />, onClick: () => setOnPage(a, false) }
                        : { key: "on-page", label: "Show on the page", icon: <Eye />, tt: "Readers see it under the text", onClick: () => setOnPage(a, true) }),
                    { key: "replace", label: "Replace the file…", icon: <Replace />, tt: "Its link stays", onClick: () => pickReplacement(a) },
                    { key: "rename", label: "Rename…", icon: <Pencil />, onClick: () => rename(a) },
                    { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => remove(a) },
                  ]}
                />
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
