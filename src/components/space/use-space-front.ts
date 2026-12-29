"use client";

// Looking after a space's front page (1.29.5): the one set of requests for
// the page itself, the space's More menu, Ctrl K and a document's More menu.
// The server asks for the rights again (POST /api/spaces/[id]/front).

import { useRouter } from "next/navigation";
import { useCallback, useMemo } from "react";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import type { ContactRef, ContactsMode } from "@/lib/space-front-shared";

export interface FrontActions {
  pin: (docId: number, title: string) => Promise<boolean>;
  unpin: (docId: number, title: string) => Promise<boolean>;
  move: (docId: number, dir: -1 | 1) => Promise<boolean>;
  setContacts: (mode: ContactsMode, people: ContactRef[], was: { mode: ContactsMode; people: ContactRef[] }) => Promise<boolean>;
}

export function useSpaceFront(spaceId: number): FrontActions {
  const router = useRouter();
  const post = useCallback(
    (body: unknown) => fetch(`/api/spaces/${spaceId}/front`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    [spaceId]
  );
  return useMemo(() => {
    /** The answer, or null once the refusal has been told. */
    const ask = async (body: unknown, fallback: string): Promise<{ position?: number } | null> => {
      const res = await post(body).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (res?.ok) {
        router.refresh();
        return data ?? {};
      }
      toast("error", data?.error || fallback);
      return null;
    };
    return {
      pin: async (document_id, title) => {
        if (!(await ask({ action: "pin", document_id }, "Couldn't pin it."))) return false;
        toastUndo(`Pinned "${title}".`, () => post({ action: "unpin", document_id }), { done: "Unpinned." });
        return true;
      },
      unpin: async (document_id, title) => {
        const done = await ask({ action: "unpin", document_id }, "Couldn't unpin it.");
        if (!done) return false;
        toastUndo(`Unpinned "${title}".`, () => post({ action: "pin", document_id, position: done.position }), { done: "Pinned again." });
        return true;
      },
      move: async (document_id, dir) => (await ask({ action: "move", document_id, dir }, "Couldn't move it.")) !== null,
      setContacts: async (mode, people, was) => {
        if (!(await ask({ action: "contacts", mode, people }, "Couldn't save who to ask."))) return false;
        toastUndo("Saved who to ask.", () => post({ action: "contacts", mode: was.mode, people: was.mode === "chosen" ? was.people : [] }), { done: "Back as it was." });
        return true;
      },
    };
  }, [post, router]);
}
