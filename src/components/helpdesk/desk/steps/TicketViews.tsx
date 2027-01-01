"use client";

// The tabs of a ticket that is a request with steps, or one of its steps
// (1.41.0): Conversation | Steps 3/16, and on a narrow pane Details, where
// the side column has no room beside the conversation. Each is an address
// (?tab=steps), so a notice can open the steps; switching never leaves the
// page, so what is typed in the reply box stays.

import { useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export type TicketTab = "conversation" | "steps" | "details";

export function useTicketTab(): [TicketTab, (t: TicketTab) => void, (t: TicketTab) => string] {
  const path = usePathname();
  const params = useSearchParams();
  const raw = params.get("tab");
  const href = useCallback(
    (t: TicketTab) => {
      const q = new URLSearchParams(params.toString());
      if (t === "conversation") q.delete("tab");
      else q.set("tab", t);
      return `${path}${q.size ? `?${q}` : ""}`;
    },
    [path, params]
  );
  // No state is passed: with the router's own in it, Next takes the change for its own and useSearchParams stays as it was.
  const go = useCallback((t: TicketTab) => window.history.replaceState(null, "", href(t)), [href]);
  return [raw === "steps" || raw === "details" ? raw : "conversation", go, href];
}

export function TicketTabs({ tab, go, href, done, of }: { tab: TicketTab; go: (t: TicketTab) => void; href: (t: TicketTab) => string; done: number; of: number }) {
  const item = (t: TicketTab, label: React.ReactNode, extra = "") => (
    <a
      href={href(t)}
      aria-current={tab === t ? "page" : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        go(t);
      }}
      className={`-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition ${tab === t ? "border-compass-600 text-compass-700" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"} ${extra}`}
    >
      {label}
    </a>
  );
  return (
    <nav aria-label="Ticket" data-testid="ticket-tabs" className="mt-3 flex shrink-0 gap-1 border-b border-slate-200 print:hidden">
      {item("conversation", "Conversation")}
      {item(
        "steps",
        <span>
          Steps{of > 0 && <span className="tabular-nums"> {done}/{of}</span>}
        </span>
      )}
      {item("details", "Details", "@2xl:hidden")}
    </nav>
  );
}
