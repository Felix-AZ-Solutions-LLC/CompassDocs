"use client";

// The agents' pictures on the queue's cards (1.28.0). Each agent is asked for
// once per page load and kept, so a live refresh of the list carries none.

import { useEffect, useState } from "react";
import { getJson } from "../api";

const known = new Map<number, string | null>();
const asked = new Set<number>();

export function useAgentFaces(ids: readonly (number | null)[]): (id: number | null) => string | undefined {
  const [, redraw] = useState(0);
  const key = [...new Set(ids)].filter((n): n is number => n !== null).sort((a, b) => a - b).join(",");
  useEffect(() => {
    const missing = key.split(",").filter(Boolean).map(Number).filter((n) => !known.has(n) && !asked.has(n)).slice(0, 100);
    if (!missing.length) return;
    let live = true;
    missing.forEach((n) => asked.add(n));
    getJson(`/api/helpdesk/agent-faces?ids=${missing.join(",")}`)
      .then((d) => {
        const faces = ((d as { faces?: Record<string, string> } | null)?.faces ?? {}) as Record<string, string>;
        for (const n of missing) known.set(n, faces[n] ?? null);
        if (live) redraw((v) => v + 1);
      })
      .catch(() => missing.forEach((n) => asked.delete(n))); // initials, and asked again with the next list
    return () => {
      live = false;
    };
  }, [key]);
  return (id) => (id === null ? undefined : known.get(id) ?? undefined);
}
