// What's new: the website's copy of whats-new.json, so the wording can be
// corrected after a release has shipped. Server-only.
//
// One plain GET of a public file, about every six hours: it sends nothing
// about the workspace. Nobody ever waits for it: remoteReleases() answers at
// once with what is in memory and starts a refresh behind it. Until one
// succeeds, or when it is off, unreachable or wrong, the copy built into
// this version is the one shown.
//
//   COMPASSDOCS_WHATS_NEW_URL   another address; "off" or empty: never fetch
//                               (an air-gapped install)
//
// The request goes through lib/safe-fetch, like every other outbound one:
// public addresses only, through HTTPS_PROXY when one is set. Redirects are
// followed on the same host only, and what comes back is read up to 256 KB,
// checked field by field (lib/whats-new/format) and shown as plain text.

import "server-only";
import { readResponseCapped, safeFetchOnce } from "../safe-fetch";
import { currentVersion } from "../version";
import { envelopeProblems } from "./format.mjs";
import { readReleases, type NewsRelease } from "./select";

export const WHATS_NEW_URL = "https://compassdocs.io/whats-new.json";
const FRESH_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 5000;
const MAX_BYTES = 256 * 1024;
const MAX_HOPS = 3;

interface Cache {
  /** When the next refresh is due. */
  due: number;
  releases: NewsRelease[];
  running: Promise<void> | null;
  warned: boolean;
}

// On globalThis: the boot hook and the pages are separate bundles with their own copy of this module.
declare global {
  // eslint-disable-next-line no-var
  var __compassWhatsNew: Cache | undefined;
}

function cache(): Cache {
  return (global.__compassWhatsNew ??= { due: 0, releases: [], running: null, warned: false });
}

/** The address to read, or null when it is off. */
export function whatsNewUrl(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env.COMPASSDOCS_WHATS_NEW_URL;
  if (raw === undefined) return WHATS_NEW_URL;
  const url = raw.trim();
  return !url || url.toLowerCase() === "off" ? null : url;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** Fetch and check the file. Throws, with a sentence for the log, when there is nothing to use. */
export async function fetchReleases(url: string, running: string, fetcher: Fetcher = safeFetchOnce): Promise<NewsRelease[]> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let at = new URL(url);
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const res = await fetcher(at.toString(), { headers: { Accept: "application/json", "User-Agent": "CompassDocs" }, signal });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => {});
      const next = new URL(res.headers.get("location") ?? "", at);
      if (next.host !== at.host || next.protocol !== at.protocol) throw new Error("it redirects to another host");
      at = next;
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`HTTP ${res.status}`);
    }
    const body = await readResponseCapped(res, MAX_BYTES);
    if (!body) throw new Error("it is larger than 256 KB");
    let doc: unknown;
    try {
      doc = JSON.parse(body.toString("utf8"));
    } catch {
      throw new Error("it is not JSON");
    }
    const problem = envelopeProblems(doc)[0];
    if (problem) throw new Error(problem);
    return readReleases(doc, running);
  }
  throw new Error("too many redirects");
}

/** Refresh the copy in memory when it is due. Never throws; one refresh at a time. */
export async function refreshWhatsNew(fetcher?: Fetcher): Promise<void> {
  const c = cache();
  if (c.running) return c.running;
  const url = whatsNewUrl();
  if (!url || Date.now() < c.due) return;
  c.running = fetchReleases(url, currentVersion(), fetcher)
    .then((releases) => {
      c.releases = releases;
      c.due = Date.now() + FRESH_MS;
    })
    .catch((e: unknown) => {
      c.due = Date.now() + RETRY_MS;
      // Once per process: a network with no way out is a setup, not a fault.
      if (!c.warned) {
        c.warned = true;
        console.warn(`[whats-new] ${url} couldn't be read (${e instanceof Error ? e.message : "network error"}); showing the copy built into this version. COMPASSDOCS_WHATS_NEW_URL=off stops asking.`);
      }
    })
    .finally(() => {
      c.running = null;
    });
  return c.running;
}

/** What the website said last, without waiting ([] until it has answered, or when it is off). */
export function remoteReleases(): NewsRelease[] {
  if (!whatsNewUrl()) return [];
  void refreshWhatsNew();
  return cache().releases;
}

/** Tests: forget what was fetched. */
export function resetWhatsNewForTests(): void {
  global.__compassWhatsNew = undefined;
}
