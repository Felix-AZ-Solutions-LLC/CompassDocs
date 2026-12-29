"use client";

// Favorites (1.29.2, STYLEGUIDE §Favorites): one list for the sidebar's
// panel, Ctrl K and the star on a space or a document. The server draws the
// first one; after a change, and when the window comes back after a while, it
// is asked again, because rights change and a title may no longer be theirs.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Star } from "lucide-react";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { promptDialog } from "@/components/Dialog";
import { MAX_FAVORITE_LABEL, type Favorite, type FavoriteKind } from "@/lib/favorites-shared";

interface FavoritesApi {
  list: Favorite[];
  has: (kind: FavoriteKind, id: number) => boolean;
  /** Star it. Resolves false (and says why) when it couldn't. */
  add: (kind: FavoriteKind, id: number) => Promise<boolean>;
  /** Take the star off, with Undo on the notice. */
  remove: (kind: FavoriteKind, id: number) => Promise<boolean>;
  /** 1.29.12: ask what to call a person they starred ("Payroll"). */
  rename: (person: Favorite) => Promise<void>;
  /** 1.29.12: the people this browser had pinned before favorites followed the account. True when they are over. */
  handOver: (ids: number[]) => Promise<boolean>;
}

const Ctx = createContext<FavoritesApi>({ list: [], has: () => false, add: async () => false, remove: async () => false, rename: async () => {}, handOver: async () => false });
export const useFavorites = () => useContext(Ctx);

/** Asked again when the window comes back, at most this often. */
const STALE_MS = 60_000;

const send = (method: "POST" | "PATCH", body: unknown) =>
  fetch("/api/favorites", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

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
        const res = await send("POST", { kind, id }).catch(() => null);
        if (!res?.ok) return refused(res, "Couldn't add it to your favorites.");
        await reload();
        return true;
      },
      remove: async (kind, id) => {
        const res = await fetch(`/api/favorites?kind=${kind}&id=${id}`, { method: "DELETE" }).catch(() => null);
        if (!res?.ok) return refused(res, "Couldn't remove it from your favorites.");
        const was = (await res.json()) as { position: number; label?: string };
        setList((l) => l.filter((f) => !(f.kind === kind && f.id === id)));
        toastUndo("Removed from your favorites.", () => send("POST", { kind, id, ...was }), {
          done: "Back in your favorites.",
          fallback: "Couldn't put it back. Star it again on its page.",
          after: () => reload(),
          refresh: false,
        });
        return true;
      },
      rename: async (person) => {
        const own = person.name ?? person.label;
        const label = await promptDialog({
          title: `What do you call ${own}?`,
          body: "Only you see it: in your favorites, in the Directory and in Ctrl K. Leave it empty for their own name.",
          label: "Name in your favorites",
          initial: person.name ? person.label : "",
          placeholder: own,
          required: false,
          validate: (v) => (v.trim().length > MAX_FAVORITE_LABEL ? `Up to ${MAX_FAVORITE_LABEL} characters.` : undefined),
          confirmLabel: "Save",
        });
        if (label === null) return;
        const res = await send("PATCH", { kind: "person", id: person.id, label }).catch(() => null);
        if (!res?.ok) return void refused(res, "Couldn't save the name.");
        await reload();
      },
      handOver: async (people) => {
        const res = await send("POST", { people }).catch(() => null);
        if (!res?.ok) return false;
        await reload();
        return true;
      },
    };
  }, [list, reload]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

/** The star on a space's, a document's or a person's page. `name` where several are on screen: "Favorite: Ann Lee". */
export function FavoriteButton({ kind, id, className, name }: { kind: FavoriteKind; id: number; className: string; name?: string }) {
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
      aria-label={name ? `Favorite: ${name}` : "Favorite"}
      data-tt={on ? "Remove from favorites" : "Add to favorites"}
      className={className}
    >
      <Star className={`h-4 w-4 ${on ? "fill-amber-400 text-amber-500" : ""}`} aria-hidden />
    </button>
  );
}
