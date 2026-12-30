"use client";

// The strip over a portal that isn't on yet (1.29.14,
// lib/helpdesk/portal-preview): only the person who asked sees it. It keeps
// the page's forms from being sent, and says so; the server refuses them
// anyway. Searching the Help Center still works.

import { useEffect, useState } from "react";
import Link from "next/link";
import { EyeOff } from "lucide-react";

export function PortalPreviewBar() {
  const [tried, setTried] = useState(0);
  useEffect(() => {
    const stop = (e: Event) => {
      if ((e.target as Element).getAttribute?.("role") === "search") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setTried((n) => n + 1);
    };
    window.addEventListener("submit", stop, true);
    return () => window.removeEventListener("submit", stop, true);
  }, []);
  return (
    <aside aria-label="Preview" className="notice-warn sticky top-0 z-20 border-b px-4 py-2.5 text-sm sm:px-7 print:hidden" data-testid="portal-preview">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p className="flex min-w-0 items-start gap-2 font-semibold">
          <EyeOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Only you can see this. The portal is off.
        </p>
        <nav aria-label="Pages to preview" className="flex flex-wrap gap-x-3 gap-y-1">
          <Link href="/support" className="underline">
            Home
          </Link>
          <Link href="/support/new" className="underline">
            New request
          </Link>
          <Link href="/support/requests" className="underline">
            Your requests
          </Link>
        </nav>
      </div>
      <p role="status">{tried > 0 ? "This is a preview, so nothing was sent." : ""}</p>
    </aside>
  );
}
