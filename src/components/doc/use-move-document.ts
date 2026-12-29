"use client";

// Moving the document on screen to another space (1.29.2, shared 1.29.3): the
// one question, for the page's More menu and for Ctrl K. The change is the
// bulk move's, so the rights, the audit row and the Undo are too.

import { useRouter } from "next/navigation";
import { promptDialog } from "@/components/Dialog";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { undoDocuments } from "@/components/undo-documents";
import { pagesChanged } from "@/components/nav/nav-place";

export interface SpaceChoice {
  id: number;
  name: string;
}

/** Ask for one of these spaces; null when the person thought better of it. */
export async function chooseSpace(opts: { title: string; body: string; confirmLabel: string; spaces: SpaceChoice[] }): Promise<SpaceChoice | null> {
  const to = await promptDialog({
    title: opts.title,
    body: opts.body,
    label: "Space",
    options: opts.spaces.map((s) => ({ value: String(s.id), label: s.name })),
    validate: (v) => (v ? undefined : "Choose a space."),
    confirmLabel: opts.confirmLabel,
  });
  return opts.spaces.find((s) => String(s.id) === to) ?? null;
}

/** `targets`: the spaces they may move it to, resolved on the server. */
export function useMoveDocument(id: number, targets: SpaceChoice[]): () => Promise<void> {
  const router = useRouter();
  return async () => {
    const target = await chooseSpace({
      title: "Move to another space",
      body: "People who can open that space will be able to read it there. Links to it keep working.",
      confirmLabel: "Move",
      spaces: targets,
    });
    if (!target) return;
    const res = await fetch("/api/documents/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "move", ids: [id], space_id: target.id }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { error?: string; updated?: number; skipped?: { reason: string }[]; undo?: string } | null;
    if (!res?.ok || !data?.updated) {
      const reason = data?.skipped?.[0]?.reason;
      toast("error", data?.error || (reason ? `It wasn't moved: ${reason}.` : "Couldn't move this document."));
      return;
    }
    router.refresh();
    pagesChanged();
    const text = `Moved to ${target.name}.`;
    if (data.undo) toastUndo(text, () => undoDocuments(data.undo!));
    else toast("ok", text);
  };
}
