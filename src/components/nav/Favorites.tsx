"use client";

// Favorites (1.29.2, STYLEGUIDE §Favorites): one list for the sidebar's
// panel, Ctrl K and the star on a space or a document. The server draws the
// first one; after a change, and when the window comes back after a while, it
// is asked again, because rights change and a title may no longer be theirs.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Star } from "lucide-react";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import type { Favorite, FavoriteKind } from "@/lib/favorites-shared";

interface FavoritesApi {
  list: Favorite[];
  has: (kind: FavoriteKind, id: number) => boolean;
  /** Star it. Resolves false (and says why) when it couldn't. */
  add: (kind: FavoriteKind, id: number) => Promise<boolean>;
  /** Take the star off, with Undo on the notice. */
  remove: (kind: FavoriteKind, id: number) => Promise<boolean>;
}

const Ctx = createContext<FavoritesApi>({ list: [], has: () => false, add: async () => false, remove: async () => false });
export const useFavorites = () => useContext(Ctx);

/** Asked again when the window comes back, at most this often. */
const STALE_MS = 60_000;

const post = (kind: FavoriteKind, id: number, position?: number) =>
  fetch("/api/favorites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id, position }) });

export function FavoritesProvider({ initial, children }: { initial: Favorite[]; children: ReactNode }) {
  const [list, setList] = useState(initial);
  const [drawn, setDrawn] = useState(initial);
  if (drawn !== initial) {
    // The layout was read again (a refresh): its answer is the newer one.
    setDrawn(initial);
    setList(initial);
  }
  const asked = useRef(0);

  const reload = useCallback(async () => {
    asked.current = Date.now();
    try {
      const res = await fetch("/api/favorites");
      if (res.ok) setList((await res.json()).favorites);
    } catch {
      // Offline: the list on screen stays.
    }
  }, []);

  useEffect(() => {
    asked.current = Date.now();
    const back = () => {
      if (document.visibilityState === "visible" && Date.now() - asked.current > STALE_MS) void reload();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [reload]);

  const api = useMemo<FavoritesApi>(() => {
    const refused = async (res: Response | null, fallback: string) => {
      const body = res ? ((await res.json().catch(() => null)) as { error?: string } | null) : null;
      toast("error", body?.error || fallback);
      return false;
    };
    return {
      list,
      has: (kind, id) => list.some((f) => f.kind === kind && f.id === id),
      add: async (kind, id) => {
        const res = await post(kind, id).catch(() => null);
        if (!res?.ok) return refused(res, "Couldn't add it to your favorites.");
        await reload();
        return true;
      },
      remove: async (kind, id) => {
        const res = await fetch(`/api/favorites?kind=${kind}&id=${id}`, { method: "DELETE" }).catch(() => null);
        if (!res?.ok) return refused(res, "Couldn't remove it from your favorites.");
        const { position } = (await res.json()) as { position: number };
        setList((l) => l.filter((f) => !(f.kind === kind && f.id === id)));
        toastUndo("Removed from your favorites.", () => post(kind, id, position), {
          done: "Back in your favorites.",
          fallback: "Couldn't put it back. Star it again on its page.",
          after: () => reload(),
          refresh: false,
        });
        return true;
      },
    };
  }, [list, reload]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

/** The star on a space's or a document's page. */
export function FavoriteButton({ kind, id, className }: { kind: FavoriteKind; id: number; className: string }) {
  const { has, add, remove } = useFavorites();
  const [busy, setBusy] = useState(false);
  const on = has(kind, id);
  return (
    <button
      type="button"
      onClick={async () => {
        if (busy) return;
        setBusy(true);
        await (on ? remove(kind, id) : add(kind, id));
        setBusy(false);
      }}
      aria-pressed={on}
      aria-label="Favorite"
      data-tt={on ? "Remove from favorites" : "Add to favorites"}
      className={className}
    >
      <Star className={`h-4 w-4 ${on ? "fill-amber-400 text-amber-500" : ""}`} aria-hidden />
    </button>
  );
}
