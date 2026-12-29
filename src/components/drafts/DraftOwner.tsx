"use client";

// Whose drafts this page keeps (lib/drafts), set once by each shell: the app
// and the desk (`u<id>`), and the customer portal while someone is signed in
// (`c<id>`). Without one, useDraft keeps nothing. `clock`: the app writes
// times in the person's own zone and format (SettingsProvider); the portal
// has no account settings, so it reads the browser's zone (STYLEGUIDE
// §Forms, Zone labels).

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { openDrafts } from "@/lib/drafts";

export interface DraftOwnerValue {
  owner: string | null;
  clock: "settings" | "browser";
}

const Ctx = createContext<DraftOwnerValue>({ owner: null, clock: "settings" });

export function DraftOwner({ owner, clock = "settings", children }: { owner: string; clock?: DraftOwnerValue["clock"]; children: ReactNode }) {
  useEffect(() => openDrafts(owner), [owner]);
  return <Ctx.Provider value={{ owner, clock }}>{children}</Ctx.Provider>;
}

export function useDraftOwner(): DraftOwnerValue {
  return useContext(Ctx);
}
