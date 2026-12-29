"use client";

// What Ctrl K can do with the page on screen (palette-store
// usePageCommands): a document, and a space. Each is offered only to
// someone the server said may do it, and the server asks again.

import { useRouter } from "next/navigation";
import { FilePlus2, FolderInput, History, Pencil, Pin, PinOff, Star } from "lucide-react";
import { useMoveDocument } from "@/components/doc/use-move-document";
import { useSpaceFront } from "@/components/space/use-space-front";
import { toast } from "@/components/Toasts";
import { usePageCommands, type PageCommand } from "@/components/palette/palette-store";
import type { FavoriteKind } from "@/lib/favorites-shared";
import { useFavorites } from "./Favorites";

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
  title,
  spaceId,
  canEdit,
  canFavorite,
  moveTargets,
  pinned,
}: {
  id: number;
  title: string;
  spaceId: number;
  canEdit: boolean;
  /** Not a draft branch: that is a working copy. */
  canFavorite: boolean;
  /** Spaces they may move it to; none hides the action. */
  moveTargets: { id: number; name: string }[];
  /** Is it on its space's front page? null for someone who doesn't look after that. */
  pinned: boolean | null;
}): null {
  const router = useRouter();
  const favorite = useFavoriteCommand("doc", id);

  const move = useMoveDocument(id, moveTargets);
  const front = useSpaceFront(spaceId);

  const commands: PageCommand[] = [];
  if (canEdit) commands.push({ id: "edit", label: "Edit this document", icon: Pencil, keywords: "change write update", hotkey: "e", run: () => router.push(`/doc/${id}/edit`) });
  if (canFavorite) commands.push(favorite);
  if (moveTargets.length > 0) commands.push({ id: "move", label: "Move to another space…", icon: FolderInput, keywords: "relocate transfer", run: move });
  if (pinned !== null)
    commands.push(
      pinned
        ? { id: "pin", label: "Unpin from the space's page", icon: PinOff, keywords: "start here front page", run: () => void front.unpin(id, title) }
        : { id: "pin", label: "Pin to the space's page", icon: Pin, keywords: "start here front page", run: () => void front.pin(id, title) }
    );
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
