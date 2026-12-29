"use client";

// What Ctrl K can do with the page on screen (palette-store
// usePageCommands): a document, and a space. Each is offered only to
// someone the server said may do it, and the server asks again.

import { useRouter } from "next/navigation";
import { FilePlus2, FolderInput, History, Pencil, Star } from "lucide-react";
import { promptDialog } from "@/components/Dialog";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { undoDocuments } from "@/components/undo-documents";
import { usePageCommands, type PageCommand } from "@/components/palette/palette-store";
import type { FavoriteKind } from "@/lib/favorites-shared";
import { useFavorites } from "./Favorites";
import { pagesChanged } from "./nav-place";

function useFavoriteCommand(kind: FavoriteKind, id: number): PageCommand {
  const { has, add, remove } = useFavorites();
  const on = has(kind, id);
  return {
    id: "favorite",
    label: on ? "Remove from favorites" : "Add to favorites",
    icon: Star,
    keywords: "star pin bookmark favourite",
    run: async () => {
      if (on) await remove(kind, id);
      else if (await add(kind, id)) toast("ok", "Added to your favorites.");
    },
  };
}

export function DocPageCommands({
  id,
  spaceId,
  canEdit,
  canFavorite,
  moveTargets,
}: {
  id: number;
  spaceId: number;
  canEdit: boolean;
  /** Not a draft branch: that is a working copy. */
  canFavorite: boolean;
  /** Spaces they may move it to; none hides the action. */
  moveTargets: { id: number; name: string }[];
}): null {
  const router = useRouter();
  const favorite = useFavoriteCommand("doc", id);

  async function move() {
    const to = await promptDialog({
      title: "Move to another space",
      body: "People who can open that space will be able to read it there. Links to it keep working.",
      label: "Space",
      options: moveTargets.map((s) => ({ value: String(s.id), label: s.name })),
      validate: (v) => (v ? undefined : "Choose a space."),
      confirmLabel: "Move",
    });
    const target = moveTargets.find((s) => String(s.id) === to);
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
  }

  const commands: PageCommand[] = [];
  if (canEdit) commands.push({ id: "edit", label: "Edit this document", icon: Pencil, keywords: "change write update", hotkey: "e", run: () => router.push(`/doc/${id}/edit`) });
  if (canFavorite) commands.push(favorite);
  if (moveTargets.length > 0) commands.push({ id: "move", label: "Move to another space…", icon: FolderInput, keywords: "relocate transfer", run: move });
  commands.push({ id: "history", label: "Version history", icon: History, keywords: "versions changes earlier restore compare", run: () => router.push(`/doc/${id}/history`) });
  usePageCommands(`doc:${id}:${spaceId}`, commands);
  return null;
}

export function SpacePageCommands({ id, slug, name, canCreate }: { id: number; slug: string; name: string; canCreate: boolean }): null {
  const router = useRouter();
  const favorite = useFavoriteCommand("space", id);
  usePageCommands(`space:${id}`, [
    ...(canCreate ? [{ id: "new-here", label: `New document in ${name}`, icon: FilePlus2, keywords: "create write add", run: () => router.push(`/doc/new?space=${slug}`) }] : []),
    favorite,
  ]);
  return null;
}
