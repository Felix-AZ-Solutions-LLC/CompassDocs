"use client";

// Keeps users.browser_timezone current: the zone "Browser (automatic)", the
// default time zone choice (lib/zone), shows times in, and that emails to
// this person are written in. Mounted once in the app shell and in the
// desk's. When this browser reports a zone the account doesn't have yet, it
// saves it and, if the page was drawn in another zone for someone who
// follows their browser, re-renders it in place (router.refresh), so a
// first visit or a trip shows local times without a reload. A page already
// drawn in that zone (the workspace's was the same) is left alone. The
// server renders with the stored zone, so the client hydrates to the same
// text.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { browserZone } from "@/lib/zone";

export function BrowserZoneSync({ known, rendered }: { known: string; /** The zone this page's times were drawn in (settingsForUser). */ rendered: string }) {
  const router = useRouter();
  useEffect(() => {
    const tz = browserZone();
    if (!tz || tz === known) return;
    let live = true;
    fetch("/api/account/browser-zone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timezone: tz }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (live && data?.refresh && tz !== rendered) router.refresh();
      })
      .catch(() => {
        /* offline or signed out: the next page tries again */
      });
    return () => {
      live = false;
    };
  }, [known, rendered, router]);
  return null;
}
