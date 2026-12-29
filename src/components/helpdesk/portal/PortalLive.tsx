"use client";

// An open portal request (1.29.7): a reply shows when it comes (help/
// live-request; the page is drawn on the server, so it is asked to refresh,
// which keeps what is typed in the reply box), and the customer can say
// "This is sorted" (help/SortedRow).

import { useRouter } from "next/navigation";
import { NewReply, useRequestVersion, type LiveMessage } from "@/components/helpdesk/help/live-request";
import { SortedRow } from "@/components/helpdesk/help/SortedRow";
import { portalFetch } from "./client";

export function PortalLive({ number, version, messages }: { number: number; version: string; messages: LiveMessage[] }) {
  const router = useRouter();
  useRequestVersion(`/support/api/requests/${number}/version`, version, () => router.refresh());
  return <NewReply messages={messages} />;
}

export function PortalSorted({ number, canSort, canUndo }: { number: number; canSort: boolean; canUndo: boolean }) {
  const router = useRouter();
  async function act(back: boolean): Promise<string | null> {
    const r = await portalFetch(`/support/api/requests/${number}/sorted`, { method: back ? "DELETE" : "POST" }, back ? "Couldn't undo that. Try again." : "Couldn't mark it as sorted. Try again.");
    if (!r.ok && r.status === 401) {
      window.location.assign(`/support?next=/support/requests/${number}`);
      return null;
    }
    if (!r.ok) return r.error;
    router.refresh();
    return null;
  }
  return <SortedRow canSort={canSort} canUndo={canUndo} act={act} className="mt-3 px-1" />;
}
