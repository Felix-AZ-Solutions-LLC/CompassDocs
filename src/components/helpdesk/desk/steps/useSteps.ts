"use client";

// The steps of a request (GET /api/helpdesk/tickets/[number]/steps), read
// once for a ticket pane: the tab's count and the Steps tab itself share it.
// Loaded again when the ticket changes, after a change here, and every 45
// seconds while the page is looked at, like the ticket.

import { useCallback, useEffect, useState } from "react";
import type { HdStepsView } from "@/lib/helpdesk/run-steps-shared";
import { ApiError, getJson, listOf } from "../api";

export interface StepsState {
  view: HdStepsView | null;
  error: string;
  reload: () => Promise<void>;
}

export function useSteps(number: number, on: boolean, refreshKey: unknown): StepsState {
  const [view, setView] = useState<HdStepsView | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(
    () =>
      getJson<HdStepsView>(`/api/helpdesk/tickets/${number}/steps`, "Couldn't load the steps.")
        .then((v) => {
          setView(v);
          setError("");
        })
        .catch((e: unknown) => {
          // A poll that fails keeps what is shown.
          setError(e instanceof ApiError && e.status === 404 ? "You can't see this request's steps." : (e as Error).message);
        }),
    [number]
  );
  useEffect(() => {
    if (on) void reload();
  }, [on, reload, refreshKey]);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => document.visibilityState === "visible" && void reload(), 45_000);
    return () => clearInterval(t);
  }, [on, reload]);
  return { view: on ? view : null, error, reload };
}

export interface TeamAgent {
  user_id: number;
  name: string;
  availability?: string;
}

const agents = new Map<number, Promise<TeamAgent[]>>();

/** Who can take a team's steps; each team is asked for once a page. */
export function useTeamAgents(teamId: number | null, on: boolean): TeamAgent[] {
  const [list, setList] = useState<TeamAgent[]>([]);
  useEffect(() => {
    setList([]);
    if (!teamId || !on) return;
    let live = true;
    let p = agents.get(teamId);
    if (!p) {
      p = getJson(`/api/helpdesk/agents?team=${teamId}`).then((r) => listOf<TeamAgent & { id?: number }>(r, "agents").map((a) => ({ ...a, user_id: a.user_id ?? a.id! })));
      p.catch(() => agents.delete(teamId));
      agents.set(teamId, p);
    }
    p.then((l) => live && setList(l)).catch(() => {});
    return () => {
      live = false;
    };
  }, [teamId, on]);
  return list;
}
