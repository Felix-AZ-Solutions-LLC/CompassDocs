"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import { CopyButton } from "@/components/CopyButton";
import { controlClass, SectionEmpty } from "@/components/form";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Paperclip,
  Plus,
  Trash2,
} from "lucide-react";
import { usePanelCollapse } from "@/lib/use-panel-collapse";
import { useAction } from "@/lib/use-action";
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
  /** 1.29.1: set when the Claude connector added it. */
  claude?: ClaudeAddedInfo;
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
  maxMb,
}: {
  documentId: number;
  attachments: Att[];
  dmsLinks?: DmsLinkItem[];
  canEdit: boolean;
  maxMb: number;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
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
  const files = useFileList<{ id: number }>({
    max: 50,
    tooMany: "Add up to 50 files at a time.",
    check: (f) => (f.size > maxMb * 1024 * 1024 && !f.type.startsWith("video/") ? `“${f.name}” is too big. Files can be up to ${maxMb} MB.` : f.size === 0 ? `“${f.name}” is empty.` : null),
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
                src={`/api/attachments/${a.id}`}
                alt={a.filename}
                className="h-8 w-8 shrink-0 rounded-sm object-cover ring-1 ring-slate-200"
              />
            ) : (
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm bg-slate-100 text-slate-500">
                <FileText className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <a
                href={`/api/attachments/${a.id}`}
                target="_blank"
                rel="noreferrer"
                data-tt={a.filename} aria-label={a.filename}
                className="block truncate text-sm font-medium text-slate-700 hover:text-compass-600"
              >
                {a.filename}
              </a>
              <div className="text-xs text-slate-500">{bytes(a.size)}</div>
              {a.claude && <ClaudeAddedLine id={a.id} filename={a.filename} info={a.claude} canUndo={canEdit} />}
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {/* A plain URL — paste it anywhere. (Embedding an image in the
                  doc is easier done by pasting the image straight into the
                  editor.) */}
              <CopyButton
                text={() => `${location.origin}/api/attachments/${a.id}`}
                label="Copy link"
                iconOnly
              />
              {canEdit && (
                <button
                  onClick={() => remove(a)}
                  disabled={isBusy(`att-${a.id}`)}
                  data-tt="Delete"
                  aria-label={`Delete ${a.filename}`}
                  className="rounded-md p-1.5 text-slate-400 hover-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
