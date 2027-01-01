"use client";

// What people do with a document (1.29.3, STYLEGUIDE §A document being read,
// "The row above the sheet"): Edit in words, then copy link, Aa, the star and
// More as icons (1.37.0), and everything else named in that one menu. Share
// link, Review schedule and Read confirmation open their panel where the menu
// was. `compact` is the slim bar's copy, once the row has scrolled away.

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import {
  CalendarClock,
  Copy,
  Download,
  FilePlus2,
  FolderInput,
  GitBranch,
  History,
  LayoutTemplate,
  Link2,
  Pencil,
  Pin,
  PinOff,
  Printer,
  Share2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { buttonClass, iconButtonClass } from "./Button";
import { CopyButton } from "./CopyButton";
import { MoreMenu } from "./MoreMenu";
import { FavoriteButton } from "./nav/Favorites";
import { pagesChanged } from "./nav/nav-place";
import { Popover } from "./Popover";
import { toast } from "./Toasts";
import { toastUndo } from "./toast-undo";
import { promptDialog } from "./Dialog";
import { AckSettings, ACK_SETTINGS_TITLE } from "./AckSettings";
import type { AckSettingsProps } from "./AckSettings";
import { useSpaceFront } from "./space/use-space-front";
import { chooseSpace, useMoveDocument, type SpaceChoice } from "./doc/use-move-document";
import { ReadingOptions } from "./doc/ReadingOptions";

/** The read confirmation panel's item (A5). */
export const ACK_SHIELD_LABEL = "Read confirmation settings";

export function DocActions({
  id,
  title,
  spaceSlug,
  canEdit,
  canDelete,
  canSaveAsTemplate = false,
  canDownload = true,
  duplicate = null,
  subPage = false,
  moveTargets = [],
  pin = null,
  isPublished,
  isBranch = false,
  ack,
  sharePanel,
  reviewPanel,
  reviewOverdue = false,
  compact = false,
}: {
  id: number;
  /** Names the menu: "More actions for {title}". */
  title: string;
  spaceSlug: string;
  /**
   * Both resolved on the server from permissions plus per-space edit rights.
   * The client cannot answer either question — grants and space scope are not
   * on the session — and before 1.0 this component guessed from the role rung,
   * so a custom role with authoring rights saw a read-only toolbar.
   */
  canEdit: boolean;
  canDelete: boolean;
  /** Server-resolved `template.manage` — the item POSTs to an admin route. */
  canSaveAsTemplate?: boolean;
  /** False for a training deck's readers: its text carries the answers. */
  canDownload?: boolean;
  /** Where a copy may go: "here", or the spaces they write in when this isn't one; null hides it. */
  duplicate?: "here" | SpaceChoice[] | null;
  /** They may add a page under this one. */
  subPage?: boolean;
  /** Spaces they may move it to; none hides the item. */
  moveTargets?: SpaceChoice[];
  /** The space's front page (1.29.5), for whoever looks after it; null hides the item. */
  pin?: { spaceId: number; pinned: boolean } | null;
  isPublished: boolean;
  /** Branches can't be branched again. */
  isBranch?: boolean;
  /**
   * The Read confirmation panel's props (enterprise, A5), for holders of
   * document.ack_require; omit to hide the item. The sticky-bar copy omits
   * it on purpose: the requirement's state lives here, and two copies would
   * disagree after a click.
   */
  ack?: Omit<AckSettingsProps, "docId" | "isPublished">;
  /** Share-link controls; omit to hide. */
  sharePanel?: React.ReactNode;
  /** Review-schedule controls; omit to hide. */
  reviewPanel?: React.ReactNode;
  /** Says so on the review item. */
  reviewOverdue?: boolean;
  /** The slim bar's: smaller, and on a phone the menu alone. */
  compact?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // The requirement as this menu last saw it: the panel reports every
  // switch, so it opens on the right state before the refresh lands.
  const [ackRequired, setAckRequired] = useState(ack?.required ?? false);
  const [panel, setPanel] = useState<null | "share" | "review" | "ack">(null);
  const more = useRef<HTMLButtonElement>(null);
  // Outside click and Escape are handled by Popover (via the overlay stack).
  // A question opened from inside a panel (the "Require read confirmation?"
  // question, the share card's revoke) is a Modal above it: a click inside
  // that modal is "outside" the panel but must not close it, or the switch
  // the person is answering about vanishes under them. Escape never reaches
  // here while the modal is up (the overlay stack is LIFO).
  const closePanel = useCallback(() => {
    if (typeof document !== "undefined" && document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    setPanel(null);
  }, []);
  const move = useMoveDocument(id, moveTargets);
  const front = useSpaceFront(pin?.spaceId ?? 0);

  /** One request at a time; the answer's own sentence when it refuses. */
  async function ask(url: string, init: RequestInit, fallback: string): Promise<any | null> {
    if (busy) return null;
    setBusy(true);
    try {
      const res = await fetch(url, init);
      const data = await res.json().catch(() => ({}));
      if (res.ok) return data;
      toast("error", data?.error || fallback);
    } catch {
      toast("error", fallback);
    } finally {
      setBusy(false);
    }
    return null;
  }
  const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  async function onDuplicate() {
    let spaceId: number | undefined;
    if (Array.isArray(duplicate)) {
      const to = await chooseSpace({
        title: "Duplicate into a space",
        body: "You don't write in this document's space, so the copy goes to one of yours. It starts as a draft.",
        confirmLabel: "Duplicate",
        spaces: duplicate,
      });
      if (!to) return;
      spaceId = to.id;
    }
    const data = await ask(`/api/documents/${id}/duplicate`, json(spaceId ? { space_id: spaceId } : {}), "Couldn't duplicate this document.");
    if (!data?.doc) return;
    pagesChanged();
    const lost = (data.missing as string[] | undefined)?.length ?? 0;
    toast(
      lost ? "error" : "ok",
      `“${data.doc.title}” is a draft in ${data.doc.space_name}.${lost ? ` ${lost === 1 ? "One file wasn't" : `${lost} files weren't`} in storage any more, so the copy doesn't have ${lost === 1 ? "it" : "them"}.` : ""}`
    );
    router.push(`/doc/${data.doc.id}/edit`);
  }

  async function onBranch() {
    const data = await ask(`/api/documents/${id}/branch`, { method: "POST" }, "Couldn't create the branch.");
    if (!data?.branch) return;
    router.push(`/doc/${data.branch.id}/edit`);
    router.refresh();
  }

  async function onSaveAsTemplate() {
    const name = await promptDialog({
      title: "Save as a template",
      body: "Writers will see it in the template picker.",
      label: "Template name",
      confirmLabel: "Save template",
    });
    if (!name?.trim()) return;
    if (await ask("/api/admin/templates", json({ from_doc_id: id, name: name.trim() }), "Couldn't create the template.")) router.push("/admin/templates");
  }

  // Trashing is reversible, so it does not ask — it tells, with Undo
  // (STYLEGUIDE §Feedback). Restore goes through the Trash API.
  async function onDelete() {
    const data = await ask(`/api/documents/${id}`, { method: "DELETE" }, "Couldn't move this document to the Trash.");
    if (!data) return;
    router.push(`/spaces/${spaceSlug}`);
    router.refresh();
    pagesChanged();
    // Undo only for a person who may also restore it.
    if (data.restorable) {
      toastUndo("Moved to the Trash.", () => fetch(`/api/trash/${id}`, { method: "POST" }), {
        done: "Restored.",
        fallback: "Couldn't restore the document. Look in Settings → Trash.",
        after: (ok) => {
          pagesChanged();
          if (ok) router.push(`/doc/${id}`);
        },
      });
    } else {
      toast("ok", "Moved to the Trash.");
    }
  }

  const size = compact ? "sm" : "md";
  const icons = compact ? "quiet" : "bordered";
  const PANELS = {
    share: { label: "Share link", body: sharePanel },
    review: { label: "Review schedule", body: reviewPanel },
    ack: {
      label: ACK_SETTINGS_TITLE,
      body: ack && <AckSettings {...ack} docId={id} isPublished={isPublished} required={ackRequired} onRequiredChange={setAckRequired} />,
    },
  };

  return (
    <div className={`doc-actions flex shrink-0 items-center print:hidden ${compact ? "gap-0.5" : "gap-2"}`}>
      {canEdit && (
        <Link href={`/doc/${id}/edit`} className={buttonClass(compact ? "ghost" : "primary", size, compact ? "max-sm:hidden" : "px-3!")}>
          <Pencil className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden />
          Edit
        </Link>
      )}
      <CopyButton text={() => `${location.origin}/doc/${id}`} label="Copy link" copiedLabel="Link copied" icon={Link2} iconOnly size={size} className={compact ? "max-sm:hidden" : ""} />
      {!compact && <ReadingOptions className={iconButtonClass(icons, size)} />}
      {!compact && !isBranch && <FavoriteButton kind="doc" id={id} className={iconButtonClass(icons, size)} />}
      <div className="relative">
        <MoreMenu
          name={title}
          variant={icons}
          size={size}
          width="w-64"
          triggerRef={more}
          disabled={busy}
          onOpen={() => setPanel(null)}
          items={[
            // Once the menu is off the page, or it would be what is printed.
            { key: "print", label: "Print or save as PDF", icon: <Printer />, onClick: () => void setTimeout(() => window.print(), 50) },
            { key: "history", label: "Version history", icon: <History />, href: `/doc/${id}/history` },
            canDownload && {
              key: "markdown",
              label: "Download as Markdown",
              icon: <Download />,
              onClick: () => window.location.assign(`/api/documents/${id}/markdown`),
            },
            subPage && { key: "subpage", label: "New sub-page", icon: <FilePlus2 />, separated: true, href: `/doc/new?space=${spaceSlug}&parent=${id}` },
            !isBranch && duplicate && { key: "duplicate", label: duplicate === "here" ? "Duplicate" : "Duplicate…", icon: <Copy />, tt: "A copy with its files, as a draft", separated: !subPage, onClick: onDuplicate },
            moveTargets.length > 0 && { key: "move", label: "Move to…", icon: <FolderInput />, onClick: move },
            pin &&
              (pin.pinned
                ? { key: "pin", label: "Unpin from the space's page", icon: <PinOff />, onClick: () => void front.unpin(id, title) }
                : { key: "pin", label: "Pin to the space's page", icon: <Pin />, tt: "Under Start here, where the space opens", onClick: () => void front.pin(id, title) }),
            canEdit && !isBranch && { key: "branch", label: "New draft branch", icon: <GitBranch />, tt: "A working copy to edit and merge back", onClick: onBranch },
            canSaveAsTemplate && !isBranch && { key: "template", label: "Save as template…", icon: <LayoutTemplate />, onClick: onSaveAsTemplate },
            !!sharePanel && { key: "share", label: "Share link…", icon: <Share2 />, separated: true, onClick: () => setPanel("share") },
            !!reviewPanel && { key: "review", label: reviewOverdue ? "Review schedule (overdue)…" : "Review schedule…", icon: <CalendarClock />, separated: !sharePanel, onClick: () => setPanel("review") },
            ack && { key: "ack", label: `${ACK_SHIELD_LABEL}…`, icon: <ShieldCheck />, separated: !sharePanel && !reviewPanel, onClick: () => setPanel("ack") },
            canDelete && { key: "trash", label: "Move to Trash", icon: <Trash2 />, danger: true, onClick: onDelete },
          ]}
        />
        {panel && (
          <Popover open onClose={closePanel} triggerRef={more} role="dialog" label={PANELS[panel].label} align="end" width="w-80" padding="p-4" className="mt-2 rounded-xl text-left">
            {PANELS[panel].body}
          </Popover>
        )}
      </div>
    </div>
  );
}
