"use client";

// Start a workflow on the desk with no ticket first (1.41.0,
// lib/helpdesk/workflow-desk-start). One window for the whole desk
// (./DeskStartDialog), mounted by DeskShell, so what was typed is still
// there from any page: the queue's and the Workflows page's button, the W
// key, the search box and CompassDocs' Ctrl K (/desk?start=workflow) all
// open it. Who may: lib/helpdesk/workflow-starters, as DeskMe carries it.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDeskKeys } from "../hotkeys";
import { useDeskMe } from "../me";

const DeskStartDialog = dynamic(() => import("./DeskStartDialog").then((m) => m.DeskStartDialog), { ssr: false });

const Ctx = createContext<{ allowed: boolean; open: () => void }>({ allowed: false, open: () => {} });
/** The desk's Start a workflow: `allowed` when this person may start one with no ticket. */
export const useDeskStart = () => useContext(Ctx);

export function DeskStartProvider({ children }: { children: ReactNode }) {
  const allowed = useDeskMe().start_workflows?.desk ?? false;
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const show = useCallback(() => {
    setLoaded(true);
    setOpen(true);
  }, []);
  useDeskKeys({ w: show }, allowed);

  // From CompassDocs' Ctrl K: opened once, and gone from the address so a reload doesn't open it again.
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const asked = params.get("start") === "workflow";
  useEffect(() => {
    if (!asked) return;
    const rest = new URLSearchParams(params.toString());
    rest.delete("start");
    router.replace(`${pathname}${rest.size ? `?${rest}` : ""}`);
    if (allowed) show();
  }, [asked, allowed, show, params, pathname, router]);

  return (
    <Ctx.Provider value={useMemo(() => ({ allowed, open: show }), [allowed, show])}>
      {children}
      {allowed && loaded && <DeskStartDialog open={open} onClose={() => setOpen(false)} />}
    </Ctx.Provider>
  );
}
