// What only the browser can say (1.31.0): how long the server takes from
// here, whether the clocks agree, whether live updates get through the
// proxy, and what this browser allows. Part of the full check; it asks for
// no permission and changes nothing.

import { browserOf } from "@/lib/diag/browser-name";
import type { BrowserFacts, FullStatus } from "@/lib/diag/shared";

type Check = BrowserFacts["checks"][number];
const check = (key: string, label: string, status: FullStatus, detail: string): Check => ({ key, label, status, detail });

/** Three small requests: the middle time, and how far this clock is from the server's. */
async function reach(): Promise<{ ms: number; apart: number | null } | null> {
  const times: number[] = [];
  let apart: number | null = null;
  for (let i = 0; i < 3; i++) {
    const at = performance.now();
    try {
      const r = await fetch("/healthz", { cache: "no-store", signal: AbortSignal.timeout(5_000) });
      const date = Date.parse(r.headers.get("date") ?? "");
      if (Number.isFinite(date)) apart = Math.round((Date.now() - date) / 1000);
    } catch {
      return null;
    }
    times.push(performance.now() - at);
  }
  return { ms: Math.round(times.sort((a, b) => a - b)[1]), apart };
}

/** The desk's live stream: "open" when its first bytes arrive, "closed" when there is none for this person. */
function stream(): Promise<"open" | "closed" | "held"> {
  return new Promise((resolve) => {
    if (typeof EventSource === "undefined") return resolve("closed");
    const src = new EventSource("/api/helpdesk/live");
    const end = (r: "open" | "closed" | "held") => {
      clearTimeout(timer);
      src.close();
      resolve(r);
    };
    const timer = setTimeout(() => end("held"), 6_000);
    src.onopen = () => end("open");
    src.onerror = () => end("closed");
  });
}

export async function browserFacts(): Promise<BrowserFacts> {
  const [reached, live] = await Promise.all([reach(), stream()]);
  const storage = (() => {
    try {
      localStorage.setItem("compass-diag", "1");
      localStorage.removeItem("compass-diag");
      return true;
    } catch {
      return false;
    }
  })();
  const notifications = "Notification" in window ? Notification.permission : "unsupported";
  const connection = (navigator as { connection?: { effectiveType?: string } }).connection?.effectiveType ?? null;
  const checks: Check[] = [
    !reached
      ? check("reach", "Reaching the server", "fail", "A small request got no answer within 5 seconds.")
      : check("reach", "Reaching the server", reached.ms > 800 ? "warn" : "pass", `${reached.ms} ms for a small request from here.`),
    ...(reached?.apart != null
      ? [Math.abs(reached.apart) > 60 ? check("browser_clock", "This computer's clock", "warn", `${Math.abs(reached.apart)} seconds ${reached.apart > 0 ? "ahead of" : "behind"} the server. Sign-in codes can be refused: turn on automatic time.`) : check("browser_clock", "This computer's clock", "pass", "Agrees with the server.")]
      : []),
    window.isSecureContext ? check("secure", "HTTPS", "pass", "This page is private to you and the server.") : check("secure", "HTTPS", "warn", "The page isn't on HTTPS: copying, notifications and passkeys don't work in this browser."),
    storage ? check("storage", "Browser storage", "pass", "Available.") : check("storage", "Browser storage", "warn", "Blocked, so drafts and view choices aren't kept in this browser."),
    ...(live === "held" ? [check("stream", "Live updates to this browser", "warn", "The desk's live updates didn't get through within 6 seconds. A proxy in front may be holding them back.")] : live === "open" ? [check("stream", "Live updates to this browser", "pass", "They arrive at once.")] : []),
  ];
  return {
    checks,
    facts: {
      browser: browserOf(navigator.userAgent),
      language: navigator.language,
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      screen: `${screen.width}×${screen.height}`,
      window: `${innerWidth}×${innerHeight}`,
      pixel_ratio: devicePixelRatio,
      touch: navigator.maxTouchPoints > 0,
      installed_app: matchMedia("(display-mode: standalone)").matches,
      notifications,
      service_worker: "serviceWorker" in navigator,
      cookies: navigator.cookieEnabled,
      online: navigator.onLine,
      connection,
      round_trip_ms: reached?.ms ?? null,
      clock_seconds_apart: reached?.apart ?? null,
    },
  };
}
