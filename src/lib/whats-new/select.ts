// What's new (the page that opens once after an update): who sees what, and
// when. Pure: no database, no network, no request. lib/whats-new reads the
// person and calls these; test/whats-new.test.ts pins them.

import { cleanRelease, compareReleases, envelopeProblems, isVersion, releaseProblems } from "./format.mjs";

export type Audience = "everyone" | "agents" | "admins";
export type Picture = "request" | "queue" | "size";

export interface NewsItem {
  for: Audience;
  needs?: "helpdesk";
  title: string;
  text: string;
  picture?: Picture;
  link?: { label: string; href: string };
  site?: string;
}

/** One release's entry: something new, or the reason there is nothing. */
export interface NewsRelease {
  version: string;
  date: string;
  title?: string;
  items?: NewsItem[];
  nothing?: string;
}

/** Releases merged after a gap: the newest this many that hold something for the person. */
export const MAX_MERGED = 5;
/** Older releases listed under "Earlier updates". */
export const MAX_EARLIER = 4;

/**
 * The releases of one file that this install may show: valid ones, up to
 * the running version, newest first. A broken release is left out alone, so
 * a word the next schema adds to a later release never costs the ones before it.
 */
export function readReleases(doc: unknown, running: string): NewsRelease[] {
  if (envelopeProblems(doc).length) return [];
  const byVersion = new Map<string, NewsRelease>();
  for (const r of (doc as { releases: NewsRelease[] }).releases) {
    if (!isVersion(r?.version) || compareReleases(r.version, running) > 0 || byVersion.has(r.version)) continue;
    if (releaseProblems(r).length === 0) byVersion.set(r.version, cleanRelease(r) as NewsRelease);
  }
  return [...byVersion.values()].sort((a, b) => compareReleases(b.version, a.version));
}

/** The built-in copy with the website's on top, version by version (both from readReleases). */
export function mergeReleases(builtIn: NewsRelease[], remote: NewsRelease[]): NewsRelease[] {
  const byVersion = new Map(builtIn.map((r) => [r.version, r]));
  for (const r of remote) byVersion.set(r.version, r);
  return [...byVersion.values()].sort((a, b) => compareReleases(b.version, a.version));
}

/** What decides which items reach a person. */
export interface NewsViewer {
  /** The helpdesk is licensed. */
  helpdesk: boolean;
  /** Has the desk (which needs the license). */
  desk: boolean;
  /** Runs the desk: opens its settings. */
  deskAdmin: boolean;
  /** Opens at least one page of Settings. */
  admin: boolean;
}

export function isFor(item: NewsItem, who: NewsViewer): boolean {
  if (item.needs === "helpdesk" && !who.helpdesk) return false;
  if (item.for === "agents") return who.helpdesk && who.desk;
  // Someone who runs the desk without reaching Settings is its admin, for what is about the desk.
  if (item.for === "admins") return who.admin || (item.needs === "helpdesk" && who.deskAdmin);
  return true;
}

/** The releases with something for this person, each with only their items. Newest first, as given. */
export function releasesFor(releases: NewsRelease[], who: NewsViewer): NewsRelease[] {
  return releases.map((r) => ({ ...r, items: (r.items ?? []).filter((i) => isFor(i, who)) })).filter((r) => r.items.length > 0);
}

export interface NewsCard {
  audience: Audience;
  lead: NewsItem;
  items: NewsItem[];
}

/** The page's order: what someone does for others first, what everyone gets last. */
export const CARD_ORDER: readonly Audience[] = ["admins", "agents", "everyone"];

/**
 * One card per audience over the given releases (releasesFor, newest
 * first). The lead is the newest item, or the first with a picture in the
 * newest release; only there is a picture kept.
 */
export function newsCards(releases: NewsRelease[]): NewsCard[] {
  const newest = releases[0]?.items ?? [];
  return CARD_ORDER.flatMap((audience) => {
    const all = releases.flatMap((r) => r.items ?? []).filter((i) => i.for === audience);
    if (!all.length) return [];
    const lead = newest.find((i) => i.for === audience && i.picture) ?? all[0];
    const plain = (i: NewsItem): NewsItem => ({ ...i, picture: undefined });
    return [{ audience, lead: newest.includes(lead) ? lead : plain(lead), items: all.filter((i) => i !== lead).map(plain) }];
  });
}

// --- When the page opens by itself ------------------------------------------

/**
 * The newest version that has run on this database (settings
 * `whats_new_state`), written at boot (recordRunningVersion). It never goes
 * back: an older replica that restarts during a rollout, or a real
 * downgrade, leaves it alone, so `running < version` means "downgraded".
 */
export interface VersionState {
  version: string;
  /** When it first ran here. An account created since is new to it, not updated. */
  since: string;
  /** The one before it, or null: before this feature, or a fresh install. */
  previous: string | null;
}

export function parseVersionState(raw: string | null | undefined): VersionState | null {
  try {
    const v = JSON.parse(raw ?? "") as VersionState;
    if (!v || !isVersion(v.version) || Number.isNaN(Date.parse(v.since))) return null;
    return { version: v.version, since: new Date(v.since).toISOString(), previous: isVersion(v.previous) ? v.previous : null };
  } catch {
    return null;
  }
}

/** The state to store when `running` starts at `now`, or null to leave it as it is. */
export function nextVersionState(state: VersionState | null, running: string, now: string | Date): VersionState | null {
  if (!isVersion(running)) return null;
  if (state && compareReleases(state.version, running) >= 0) return null;
  return { version: running, since: new Date(now).toISOString(), previous: state?.version ?? null };
}

export type NewsBaseline =
  /** Not after an update (downgraded, or this version is not recorded yet), or seen already. */
  | { kind: "leave" }
  /** New to this version: remember it as seen, show nothing. */
  | { kind: "new-here" }
  /** Updated since: show what is newer than `from`; null, only the running version's. */
  | { kind: "updated"; from: string | null };

/** What the running version is to one person. */
export function baselineFor(running: string, state: VersionState | null, person: { seen: string; createdAt: string | Date }): NewsBaseline {
  if (!isVersion(running) || !state || state.version !== running) return { kind: "leave" };
  if (isVersion(person.seen)) {
    return compareReleases(person.seen, running) >= 0 ? { kind: "leave" } : { kind: "updated", from: person.seen };
  }
  if (new Date(person.createdAt).getTime() >= Date.parse(state.since)) return { kind: "new-here" };
  return { kind: "updated", from: state.previous };
}

/** The releases to show together: newer than `from` (null: the running version's alone), at most MAX_MERGED with something in them. */
export function releasesSince(releases: NewsRelease[], from: string | null, running: string): NewsRelease[] {
  return releases
    .filter((r) => compareReleases(r.version, running) <= 0 && (from === null ? r.version === running : compareReleases(r.version, from) > 0))
    .slice(0, MAX_MERGED);
}

/** The page's `from` parameter: a version, or "0" for someone with no earlier one. Undefined: opened by hand. */
export function parseFrom(raw: unknown): string | null | undefined {
  if (raw === "0") return null;
  return isVersion(raw) ? (raw as string) : undefined;
}
