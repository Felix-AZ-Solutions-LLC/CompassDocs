"use client";

// "Directory" above a profile goes back to the list the way it was left: the search, the filters, the open person
// and the scroll (1.29.12). It is that list's own history entry when this tab has one with only profiles since, and
// a plain link everywhere else (a new tab, an email, an older browser).

import { BackLink } from "@/components/BackLink";

type Entries = { entries(): { index: number; url: string | null }[]; currentEntry: { index: number } | null };

/** How many steps back the directory is, or 0. */
export function stepsToDirectory(nav: Entries | undefined, origin: string): number {
  const here = nav?.currentEntry?.index ?? -1;
  if (!nav || here < 1) return 0;
  const entries = nav.entries();
  for (let i = here - 1; i >= 0; i--) {
    const url = entries[i]?.url ? new URL(entries[i].url!) : null;
    if (url?.origin !== origin) return 0;
    if (url.pathname === "/directory") return here - i;
    if (!url.pathname.startsWith("/directory/")) return 0;
  }
  return 0;
}

export function BackToDirectory() {
  return (
    <BackLink
      href="/directory"
      label="Directory"
      onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const steps = stepsToDirectory((window as { navigation?: Entries }).navigation, window.location.origin);
        if (!steps) return;
        e.preventDefault();
        window.history.go(-steps);
      }}
    />
  );
}
