// The address bar as a client component sees it, in jsdom: Next's search parameters and path follow
// history.replaceState and the back button, the way its router makes them. Import ./dom first.
import { dom } from "./dom";
import React, { useSyncExternalStore, type ReactNode } from "react";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";

const w = dom.window as unknown as Window & typeof globalThis;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
export const writes: string[] = [];

for (const name of ["replaceState", "pushState"] as const) {
  const original = w.history[name].bind(w.history);
  w.history[name] = (data: unknown, unused: string, url?: string | URL | null) => {
    original(data ?? { __NA: true }, unused, url);
    writes.push(`${name} ${w.location.pathname}${w.location.search}`);
    tell();
  };
}
w.addEventListener("popstate", () => setTimeout(tell, 0)); // the page arrives after the address

/** Arrive at `url` the way a link does. */
export const visit = (url: string) => w.history.pushState(null, "", url);
export const back = () => new Promise<void>((done) => {
  w.addEventListener("popstate", () => setTimeout(done, 5), { once: true });
  w.history.back();
});
export const address = () => w.location.pathname + w.location.search;

export function Address({ children }: { children: ReactNode }) {
  const url = useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), address, address);
  const [path, search = ""] = url.split("?");
  const params = React.useMemo(() => new URLSearchParams(search), [search]);
  return React.createElement(PathnameContext.Provider, { value: path }, React.createElement(SearchParamsContext.Provider, { value: params }, children));
}
