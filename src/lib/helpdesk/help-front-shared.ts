// Helpdesk 1.23.0: the Help Center's front door (design sheet, Direction C),
// its shared rules. Pure: the settings pages, the portal pages and the
// server (lib/helpdesk/help-front) read one set of definitions. Safe in
// client components.
//
// What is public is still NOT decided here: lib/helpdesk/help-centre
// publicArticleScope is the one rule, and every article this module's
// callers show (Start here, topics, related, the assistant's sources) came
// through it. This module only shapes the admin's choices (contact, status,
// notices, the assistant) and the layout rules the pages share (the
// empty-state rules, the setup checklist, the citations an answer may carry).

import { withoutPageBreaks } from "../page-breaks";

// --- Contact ("Talk to us") and the status line ------------------------------------------

export type StatusState = "operational" | "degraded" | "outage" | "maintenance";
export const STATUS_STATES: readonly StatusState[] = ["operational", "degraded", "outage", "maintenance"];
export type StatusMode = "off" | "manual" | "auto";

/** What each state says: words first, never a color alone (the dot and icon only repeat them). */
export const STATUS_TEXT: Record<StatusState, string> = {
  operational: "All systems operational",
  degraded: "Some systems are running slowly",
  outage: "We're having an outage",
  maintenance: "Maintenance in progress",
};

export interface FrontDoorSettings {
  contact: {
    /** Shown on "Raise a request" ("Or email …"), "" for none. */
    email: string;
    /** "Call us", "" for none (the phone card is left out). */
    phone: string;
    /** "Mon–Fri, 8 AM–5 PM Arizona time": free text beside the number. */
    hours: string;
    /** A business calendar (Desk settings → Office hours) that says "Open now"; null for no chip. */
    calendar_id: number | null;
    /** "Sites down: 24/7": a line after the hours. */
    urgent: string;
    /** "First reply within 1 business day": under "Raise a request". */
    reply_time: string;
  };
  status: {
    mode: StatusMode;
    /** Where the status line links ("" for no link). */
    page_url: string;
    /** Simple mode's state, and automatic mode's fallback. */
    state: StatusState;
    /** Automatic mode: a public Atlassian Statuspage-style /api/v2/status.json. */
    api_url: string;
  };
}

export const FRONT_LIMITS = {
  email: 254,
  phone: 40,
  line: 120,
  url: 500,
  /** Admin-featured "Start here" articles. */
  featured: 12,
  /** Topic descriptions. */
  topicLine: 140,
  /** Topic metadata entries kept. */
  topics: 500,
  /** The hero's eyebrow. */
  eyebrow: 80,
  noticeTitle: 140,
  noticeBody: 600,
  /** Live notices on one page. */
  noticesShown: 3,
  noticeTopics: 50,
  noticeRequests: 200,
  disclaimer: 300,
  /** An assistant question. */
  question: 300,
  /** Triage text. */
  triage: 4000,
  answer: 1600,
} as const;

export const DEFAULT_FRONT_DOOR: FrontDoorSettings = {
  contact: { email: "", phone: "", hours: "", calendar_id: null, urgent: "", reply_time: "" },
  status: { mode: "off", page_url: "", state: "operational", api_url: "" },
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** One line of text: control characters and runs of spaces collapse, clamped. */
export function oneLine(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** An https:// (or http://) address, or "": nothing else reaches a link or a fetch. */
export function cleanWebUrl(raw: unknown, max: number = FRONT_LIMITS.url): string {
  const v = oneLine(raw, max);
  if (!v) return "";
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    if (u.username || u.password) return "";
    return u.toString();
  } catch {
    return "";
  }
}

const EMAIL_RE = /^[^\s@<>()"',;:\\]+@[^\s@<>()"',;:\\]+\.[^\s@<>()"',;:\\]+$/;

export function cleanFrontDoor(raw: unknown): FrontDoorSettings {
  const v = isObj(raw) ? raw : {};
  const c = isObj(v.contact) ? v.contact : {};
  const s = isObj(v.status) ? v.status : {};
  const email = oneLine(c.email, FRONT_LIMITS.email).toLowerCase();
  const cal = Number(c.calendar_id);
  const mode: StatusMode = s.mode === "manual" || s.mode === "auto" ? s.mode : "off";
  return {
    contact: {
      email: EMAIL_RE.test(email) ? email : "",
      phone: cleanPhone(c.phone),
      hours: oneLine(c.hours, FRONT_LIMITS.line),
      calendar_id: Number.isInteger(cal) && cal > 0 && cal <= 2_147_483_647 ? cal : null,
      urgent: oneLine(c.urgent, FRONT_LIMITS.line),
      reply_time: oneLine(c.reply_time, FRONT_LIMITS.line),
    },
    status: {
      mode,
      page_url: cleanWebUrl(s.page_url),
      state: (STATUS_STATES as readonly string[]).includes(s.state as string) ? (s.state as StatusState) : "operational",
      api_url: cleanWebUrl(s.api_url),
    },
  };
}

export type FrontDoorField = "email" | "phone" | "page_url" | "api_url";

/**
 * What the admin typed that can't be kept (a field that cleanFrontDoor would
 * otherwise empty without a word): one sentence per field. {} when all is well. Pure.
 */
export function frontDoorFieldErrors(raw: unknown): Partial<Record<FrontDoorField, string>> {
  const v = isObj(raw) ? raw : {};
  const c = isObj(v.contact) ? v.contact : {};
  const s = isObj(v.status) ? v.status : {};
  const typed = (x: unknown) => typeof x === "string" && x.trim() !== "";
  const out: Partial<Record<FrontDoorField, string>> = {};
  if (typed(c.email) && !EMAIL_RE.test(oneLine(c.email, FRONT_LIMITS.email).toLowerCase())) out.email = "Enter an email address like support@example.com.";
  if (typed(c.phone) && !cleanPhone(c.phone)) out.phone = "Enter a phone number with digits, like (602) 555-0148.";
  if (typed(s.page_url) && !cleanWebUrl(s.page_url)) out.page_url = "Enter a web address starting with https://.";
  if (typed(s.api_url) && !cleanWebUrl(s.api_url)) out.api_url = "Enter the status.json address, starting with https://.";
  return out;
}

/** A phone number as shown: digits, spaces, + ( ) - . only, and an extension kept as "ext. 12". */
export function cleanPhone(raw: unknown): string {
  const v = oneLine(raw, FRONT_LIMITS.phone);
  const ext = /(?:ext\.?|x)\s*(\d{1,6})\s*$/i.exec(v);
  const main = (ext ? v.slice(0, ext.index) : v).replace(/[^\d+()\-.\s]/g, "").replace(/\s+/g, " ").trim();
  if (!/\d/.test(main)) return "";
  return ext ? `${main} ext. ${ext[1]}` : main;
}

/** A phone number as a tel: address ("(602) 555-0148" → "tel:+16025550148" stays digits only). */
export function telHref(phone: string): string {
  const digits = phone.replace(/(?:ext|x).*$/i, "").replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : "";
}

/**
 * An Atlassian Statuspage status.json's indicator as one of our states
 * (none / minor / major / critical / maintenance); null for anything else,
 * so the caller falls back to the manual state.
 */
export function statusFromIndicator(indicator: unknown): StatusState | null {
  switch (indicator) {
    case "none":
      return "operational";
    case "minor":
      return "degraded";
    case "major":
    case "critical":
      return "outage";
    case "maintenance":
      return "maintenance";
    default:
      return null;
  }
}

export interface StatusLine {
  state: StatusState;
  /** The sentence shown (STATUS_TEXT, or the status page's own description in automatic mode). */
  text: string;
  /** Where it links ("" for no link). */
  href: string;
  /** Automatic mode, read successfully: when (ISO). Absent in simple mode or on the fallback. */
  checkedAt?: string;
  /** Automatic mode fell back to the manual state (the page could not be read). */
  fallback?: boolean;
}

// --- The assistant (AI answers for requesters) ------------------------------------------------

export interface PortalAiSettings {
  /** "Answer questions with AI": off by default. */
  enabled: boolean;
  /** The month's most the Help Center's AI may cost, in US dollars (within the plan's allowance). */
  cap_usd: number;
  /** Under every answer ("" = PORTAL_AI_DEFAULT_DISCLAIMER). */
  disclaimer: string;
  /** New request starts from a description the assistant sorts (type, subject, an article). */
  triage: boolean;
}

export const PORTAL_AI_DEFAULT_DISCLAIMER = "Written by AI from public articles only. It can be wrong, so check the linked articles.";
export const PORTAL_AI_CAP_BOUNDS = { min: 0, max: 10_000, default: 10 } as const;

export const DEFAULT_PORTAL_AI: PortalAiSettings = { enabled: false, cap_usd: PORTAL_AI_CAP_BOUNDS.default, disclaimer: "", triage: true };

export function cleanPortalAi(raw: unknown): PortalAiSettings {
  const v = isObj(raw) ? raw : {};
  const n = typeof v.cap_usd === "number" ? v.cap_usd : typeof v.cap_usd === "string" && v.cap_usd.trim() !== "" ? Number(v.cap_usd) : NaN;
  const cap = Number.isFinite(n) ? Math.min(PORTAL_AI_CAP_BOUNDS.max, Math.max(PORTAL_AI_CAP_BOUNDS.min, Math.round(n * 100) / 100)) : PORTAL_AI_CAP_BOUNDS.default;
  return {
    enabled: v.enabled === true,
    cap_usd: cap,
    disclaimer: oneLine(v.disclaimer, FRONT_LIMITS.disclaimer),
    triage: v.triage !== false,
  };
}

export function portalAiDisclaimer(s: Pick<PortalAiSettings, "disclaimer">): string {
  return s.disclaimer || PORTAL_AI_DEFAULT_DISCLAIMER;
}

/** A source the answer may cite: only an article publicArticleScope handed out. */
export interface AnswerSource {
  id: number;
  title: string;
  href: string;
  category: string;
}

export interface ParsedAnswer {
  /** Paragraphs of plain text; citations are `[n]` markers renumbered 1..k in order of first use. */
  paragraphs: string[];
  /** The cited sources, in the new numbering (index 0 is [1]). */
  sources: AnswerSource[];
}

/**
 * An email address, a bare domain or a run of digits that reads as a phone
 * number (7 digits or more): what a phishing answer would plant. Email
 * first, so its domain is not matched on its own.
 */
const CONTACT_TOKEN_RE =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}|\b(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}\b|\+?\(?\d[\d ().-]{5,}\d/g;

/** Citation placeholders while the text is cleaned (private-use characters; stripped from the model's text first). */
const CITE_OPEN = "\uE000";
const CITE_CLOSE = "\uE001";

/**
 * The model's reply as the page may show it, or null when it is no answer.
 * The model's text is data too (prompt-injection hardening): markup, links
 * and bare addresses are removed (only our own source list links anywhere),
 * a citation is kept only when it names one of the articles it was given
 * (1..sources.length), and an answer that cites none of them, or says
 * NO_ANSWER, is no answer at all. An email address, phone number or bare
 * domain stays only when that exact text is in one of the articles it cites
 * (`bodies[i]` is given[i]'s text): a planted "call 555-…" never reaches the
 * branded card. Pure (the tests drive it directly).
 */
export function parseAnswer(raw: string, given: readonly AnswerSource[], bodies: readonly string[] = []): ParsedAnswer | null {
  let text = String(raw ?? "")
    .replace(/[\uE000\uE001]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!text || /\bNO_ANSWER\b/.test(text)) return null;
  // Markdown links and images keep only their text: [label](url) → label.
  text = text.replace(/!?\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))*\)/g, "$1");
  // Any tag or HTML comment, innermost first, until none is left ("<scr<script>ipt>" re-forms once).
  for (let prev = ""; prev !== text; ) {
    prev = text;
    text = text.replace(/<[!/?a-z][^<>]*>/gi, "");
  }
  text = text
    // Whatever is left (a lone "<", an unclosed "<!--"): no angle bracket survives.
    .replace(/[<>]/g, "")
    // Bare addresses (a link may only ever be one of our sources).
    .replace(/\b(?:https?|ftp|file|javascript|data|mailto):[^\s)\]]*/gi, "")
    .replace(/\bwww\.[^\s)\]]+/gi, "")
    // Emphasis and heading marks, which the page draws as plain text.
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/`([^`\n]*)`/g, "$1");
  // Citations become placeholders first, then whatever still looks like one is
  // stripped until none is left ("[[9]4]" re-forms into "[4]" once), then they come back.
  const order: number[] = [];
  text = text.replace(/\[(?:Doc\s*)?(\d{1,2})\]/gi, (_m, d: string) => {
    const n = Number(d);
    if (!Number.isInteger(n) || n < 1 || n > given.length) return "";
    let i = order.indexOf(n);
    if (i < 0) {
      order.push(n);
      i = order.length - 1;
    }
    return `${CITE_OPEN}${i + 1}${CITE_CLOSE}`;
  });
  for (let prev = ""; prev !== text; ) {
    prev = text;
    text = text.replace(/\[(?:Doc\s*)?\d{1,2}\]/gi, "");
  }
  if (!order.length) return null;
  // Contact details only as the cited articles write them.
  const cited = order.map((n) => bodies[n - 1] ?? "").join("\n").toLowerCase();
  text = text.replace(CONTACT_TOKEN_RE, (tok) => {
    const t = tok.trim();
    if (/^\+?\(?\d/.test(t) && (t.match(/\d/g) ?? []).length < 7) return tok;
    return cited.includes(t.toLowerCase()) ? tok : "";
  });
  text = text.replace(new RegExp(`${CITE_OPEN}(\\d+)${CITE_CLOSE}`, "g"), "[$1]");
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.replace(/[ \t]+/g, " ").replace(/ *\n */g, " ").replace(/\s+([.,;:!?])/g, "$1").trim())
    .filter((p) => /[\p{L}\p{N}]/u.test(p.replace(/\[\d+\]/g, "")));
  if (!paragraphs.length) return null;
  let budget = FRONT_LIMITS.answer;
  const kept: string[] = [];
  for (const p of paragraphs) {
    if (budget <= 0) break;
    kept.push(p.length > budget ? `${p.slice(0, budget).replace(/\s+\S*$/, "")}…` : p);
    budget -= p.length;
  }
  return { paragraphs: kept, sources: order.map((n) => given[n - 1]) };
}

/** A paragraph split into text and citation markers, for the page to draw ([n] → a superscript). */
export function citationParts(paragraph: string): ({ text: string } | { cite: number })[] {
  const out: ({ text: string } | { cite: number })[] = [];
  let last = 0;
  for (const m of paragraph.matchAll(/\[(\d{1,2})\]/g)) {
    if (m.index! > last) out.push({ text: paragraph.slice(last, m.index) });
    out.push({ cite: Number(m[1]) });
    last = m.index! + m[0].length;
  }
  if (last < paragraph.length) out.push({ text: paragraph.slice(last) });
  return out;
}

/**
 * Text an article or question carries into a prompt: no angle bracket at all,
 * so no frame (<article>, <articles>, <question>, <types>, <request>, or any
 * other) can be opened or closed from inside it.
 */
export function neutralizePromptText(s: string): string {
  return s.replace(/</g, "‹").replace(/>/g, "›");
}

/**
 * The words of a question worth searching for: queryWords less the common
 * words, so "how do I move my site to a new domain" searches for "move site
 * new domain". Pure.
 */
const STOP = new Set(
  "a an and are as at be but by can could did do does for from get got had has have how i if in into is it its me my of on or our please should so that the their them then there these they this to us was we were what when where which who why will with would you your yours i'm im can't cant don't dont".split(
    " "
  )
);
export function questionWords(q: string): string[] {
  const words = (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 2 && w.length <= 40 && !STOP.has(w));
  return [...new Set(words)].slice(0, 8);
}

// --- Notices ---------------------------------------------------------------------------------

export type NoticeKind = "info" | "maintenance" | "incident";
export const NOTICE_KINDS: readonly NoticeKind[] = ["info", "maintenance", "incident"];
export const NOTICE_KIND_LABEL: Record<NoticeKind, string> = { info: "Announcement", maintenance: "Maintenance", incident: "Incident" };

export interface PortalNotice {
  id: number;
  kind: NoticeKind;
  title: string;
  body: string;
  /** "Details": an https:// address or a Help Center path; "" for none. */
  link: string;
  /** Shown from (ISO); null: from when it is created. */
  starts_at: string | null;
  /** Shown until (ISO); null: until it is ended. */
  ends_at: string | null;
  /** Ended by hand (ISO); null while not. */
  ended_at: string | null;
  /** Category keys whose pages (and articles) show it too. */
  topics: string[];
  /** Request numbers it is linked to ("Part of …" on Your requests). */
  requests: number[];
  created_at: string;
}

export type NoticeState = "scheduled" | "live" | "ended";

/** Where a notice stands at `now`: ended by hand or past its end, not yet started, or live. */
export function noticeState(n: Pick<PortalNotice, "starts_at" | "ends_at" | "ended_at">, now: number = Date.now()): NoticeState {
  if (n.ended_at) return "ended";
  if (n.ends_at && new Date(n.ends_at).getTime() <= now) return "ended";
  if (n.starts_at && new Date(n.starts_at).getTime() > now) return "scheduled";
  return "live";
}

/** The notice's link, as one the page may draw: an https:// address, or a path inside the Help Center. */
export function cleanNoticeLink(raw: unknown): string {
  const v = oneLine(raw, FRONT_LIMITS.url);
  if (!v) return "";
  if (/^\/support(\/[A-Za-z0-9/_-]*)?$/.test(v) && !v.startsWith("/support/api")) return v;
  return cleanWebUrl(v);
}

const isoOrNull = (raw: unknown): string | null => {
  if (raw === null || raw === undefined || raw === "") return null;
  const d = new Date(String(raw));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export interface NoticeInput {
  kind: NoticeKind;
  title: string;
  body: string;
  link: string;
  starts_at: string | null;
  ends_at: string | null;
  topics: string[];
  requests: number[];
}

/** A notice as sent from the settings page, cleaned; an error sentence when it can't be saved. */
export function cleanNoticeInput(raw: unknown): { ok: true; value: NoticeInput } | { ok: false; error: string } {
  const v = isObj(raw) ? raw : {};
  const title = oneLine(v.title, FRONT_LIMITS.noticeTitle);
  if (!title) return { ok: false, error: "Give the notice a title." };
  const body = (typeof v.body === "string" ? v.body : "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, FRONT_LIMITS.noticeBody);
  const starts = isoOrNull(v.starts_at);
  const ends = isoOrNull(v.ends_at);
  if (starts && ends && new Date(ends) <= new Date(starts)) return { ok: false, error: "The notice must end after it starts." };
  const topics: string[] = [];
  for (const k of Array.isArray(v.topics) ? v.topics : []) {
    if (typeof k === "string" && /^[cs][1-9]\d{0,9}$/.test(k) && !topics.includes(k)) topics.push(k);
    if (topics.length >= FRONT_LIMITS.noticeTopics) break;
  }
  const requests: number[] = [];
  const reqRaw = Array.isArray(v.requests) ? v.requests : typeof v.requests === "string" ? v.requests.split(/[\s,#]+/) : [];
  for (const x of reqRaw) {
    const n = typeof x === "number" ? x : typeof x === "string" && /^\d{1,10}$/.test(x.trim()) ? Number(x.trim()) : NaN;
    if (Number.isInteger(n) && n > 0 && n <= 2_000_000_000 && !requests.includes(n)) requests.push(n);
    if (requests.length >= FRONT_LIMITS.noticeRequests) break;
  }
  return {
    ok: true,
    value: {
      kind: (NOTICE_KINDS as readonly string[]).includes(v.kind as string) ? (v.kind as NoticeKind) : "info",
      title,
      body,
      link: cleanNoticeLink(v.link),
      starts_at: starts,
      ends_at: ends,
      topics,
      requests,
    },
  };
}

// --- Topics (category icons and one-line descriptions) -----------------------------------------

export interface TopicMeta {
  key: string;
  /** A lucide icon name from TOPIC_ICON_NAMES ("" = the default BookOpen). */
  icon: string;
  description: string;
}

/** The icons a topic may wear (lucide names; components/helpdesk/portal/help/topic-icon maps them). */
export const TOPIC_ICON_NAMES = [
  "book-open",
  "rocket",
  "download",
  "key-round",
  "life-buoy",
  "wallet",
  "server",
  "globe",
  "mail",
  "shield",
  "settings",
  "users",
  "credit-card",
  "laptop",
  "monitor",
  "wrench",
  "bug",
  "file-text",
  "lock",
  "cloud",
  "database",
  "phone",
  "message-circle",
  "graduation-cap",
  "briefcase",
  "calendar",
  "chart-column",
  "plug",
  "smartphone",
  "printer",
] as const;

export function cleanTopicMeta(raw: unknown): TopicMeta[] {
  if (!Array.isArray(raw)) return [];
  const out: TopicMeta[] = [];
  for (const x of raw) {
    if (!isObj(x) || typeof x.key !== "string" || !/^[cs][1-9]\d{0,9}$/.test(x.key) || out.some((o) => o.key === x.key)) continue;
    const icon = typeof x.icon === "string" && (TOPIC_ICON_NAMES as readonly string[]).includes(x.icon) ? x.icon : "";
    const description = oneLine(x.description, FRONT_LIMITS.topicLine);
    if (!icon && !description) continue;
    out.push({ key: x.key, icon, description });
    if (out.length >= FRONT_LIMITS.topics) break;
  }
  return out;
}

// --- The home's empty-state rules (design sheet, Shared foundations) -----------------------------

/** At most this many public articles: the home is one "Start here" list of all of them. */
export const SMALL_LIBRARY = 15;
/** "Start here" cards in the full layout. */
export const START_HERE_CARDS = 3;

export type LibrarySize = "empty" | "small" | "full";

/** Size the page to the library: 0, 1–15, 16 or more public articles. */
export function librarySize(total: number): LibrarySize {
  if (total <= 0) return "empty";
  return total <= SMALL_LIBRARY ? "small" : "full";
}

/**
 * "Start here": the admin's featured articles first (in their order), then
 * the popular ones (viewed at least once), then the most recently updated,
 * without repeats, up to `limit`. The slot never disappears just because
 * nothing has been viewed yet. Pure; the caller hands in public articles only.
 */
export function startHere<T extends { id: number }>(featured: readonly T[], popular: readonly T[], recent: readonly T[], limit: number): T[] {
  const out: T[] = [];
  const seen = new Set<number>();
  for (const list of [featured, popular, recent]) {
    for (const a of list) {
      if (out.length >= limit) return out;
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      out.push(a);
    }
  }
  return out;
}

/**
 * Popular and Recently updated without overlap: neither repeats what is
 * shown above them (`shown`), and when what is left of the two is mostly
 * the same articles (half of the shorter list or more), only one list is
 * kept: Popular when it has any, else Recently updated. Pure.
 */
export function dedupeLists<T extends { id: number }>(popular: readonly T[], recent: readonly T[], shown: Iterable<number>): { popular: T[]; recent: T[] } {
  const above = new Set(shown);
  const p = popular.filter((a) => !above.has(a.id));
  const r = recent.filter((a) => !above.has(a.id));
  if (!p.length || !r.length) return { popular: p, recent: r };
  const pIds = new Set(p.map((a) => a.id));
  const common = r.filter((a) => pIds.has(a.id)).length;
  if (common * 2 >= Math.min(p.length, r.length)) return { popular: p, recent: [] };
  // Both stay: Recently updated drops what Popular already lists.
  return { popular: p, recent: r.filter((a) => !pIds.has(a.id)) };
}

/**
 * Grid columns for `n` cards with at most `max` across: never one card in a
 * three-column grid (one card takes the row; two take half each), and never
 * one card alone on the last row (4 in threes become two rows of two; 5 in
 * fours, rows of three). Pure.
 */
export function gridColumns(n: number, max = 3): number {
  const cols = Math.max(1, Math.min(n, max));
  // One fewer column when that leaves no card alone (4 in threes: 2 + 2); otherwise the page lets the last card span.
  return n > cols && cols > 2 && n % cols === 1 && n % (cols - 1) !== 1 ? cols - 1 : cols;
}

// --- The admin's setup checklist ------------------------------------------------------------------

export interface SetupFacts {
  /** Public articles in all. */
  articles: number;
  /** Public categories that are folders (c<id>). */
  folders: number;
  /** Chosen spaces with public articles and an empty description, by name. */
  undescribedSpaces: { id: number; name: string }[];
  /** The portal has its own logo. */
  logo: boolean;
  /** Offered request types with a description. */
  describedTypes: number;
  /** Offered request types. */
  offeredTypes: number;
  /** Admin-featured articles. */
  featured: number;
  /** A contact email or phone number. */
  contact: boolean;
}

export interface SetupItem {
  key: "folders" | "spaces" | "logo" | "types" | "featured" | "contact";
  label: string;
  help: string;
  /** Where it is done (the page or card that does it). */
  href: string;
  /** One link per thing to do, when there are several (each undescribed space's own settings). */
  links?: { label: string; href: string }[];
}

/** A space's own settings (Settings → Spaces, opened on that space), where its description and categories live. */
export function spaceSettingsHref(id: number): string {
  return `/admin/spaces?edit=${id}`;
}

/**
 * What is left to set up for a Help Center that never looks empty (design
 * sheet, Shared foundations): each item links to the place that does it and
 * disappears once done. Nothing to do: []. Pure.
 */
export function setupChecklist(f: SetupFacts): SetupItem[] {
  const out: SetupItem[] = [];
  if (f.articles > 0 && f.folders === 0)
    out.push({
      key: "folders",
      label: "Add folders",
      help: "In Settings → Spaces, open a space and add categories: each becomes a folder, and the home shows them as topics.",
      href: "/admin/spaces",
    });
  const spaces = f.undescribedSpaces;
  if (spaces.length > 0)
    out.push({
      key: "spaces",
      label: spaces.length === 1 ? `Describe ${spaces[0].name}` : "Describe your spaces",
      help: spaces.length === 1 ? "It has no description, so its card on the home says nothing about it." : `${spaces.length} chosen spaces have no description.`,
      href: spaceSettingsHref(spaces[0].id),
      ...(spaces.length > 1 ? { links: spaces.slice(0, 6).map((sp) => ({ label: sp.name, href: spaceSettingsHref(sp.id) })) } : {}),
    });
  if (!f.logo) out.push({ key: "logo", label: "Upload a logo", help: "Without one, the portal shows its name's initials.", href: "/desk/settings/portal#portal-access" });
  const wanted = Math.min(2, f.offeredTypes);
  if (f.offeredTypes > 0 && f.describedTypes < wanted) {
    const left = wanted - f.describedTypes;
    out.push({
      key: "types",
      label: f.offeredTypes === 1 ? "Describe your request type" : left === 1 && f.describedTypes > 0 ? "Describe 1 more request type" : `Describe ${wanted} request types`,
      help: f.offeredTypes === 1 ? "A line under its tile says what it's for." : "A line under each tile says what it's for.",
      href: "/desk/settings/request-types",
    });
  }
  if (f.articles > 0 && f.featured === 0)
    out.push({ key: "featured", label: "Choose Start here articles", help: "Until you do, the most opened and newest articles fill it.", href: "#help-center-home" });
  if (!f.contact) out.push({ key: "contact", label: "Add contact details", help: "An email address or phone number for Talk to us.", href: "/desk/settings/portal/contact" });
  return out;
}

// --- Your requests: the short timeline -----------------------------------------------------------

export type RequestStage = 1 | 2 | 3;
export const REQUEST_STAGES = ["Received", "In progress", "Solved"] as const;

/**
 * Where a request stands on the three-step timeline (from its status and
 * whether a workflow runs); null for a request merged into another (it has
 * no timeline of its own: the page says where it went).
 */
export function requestStage(status: string, inProgress: boolean, joinedInto: number | null = null): RequestStage | null {
  if (joinedInto) return null;
  if (status === "solved" || status === "closed") return 3;
  // Open (an agent has it), a workflow running, a question back to the requester or a hold: someone is on it.
  if (inProgress || status === "open" || status === "pending" || status === "on_hold") return 2;
  // New: received, not yet worked.
  return 1;
}

export type RequestFilter = "open" | "solved" | "all";

/** Solved (or closed), and not merely closed because it was joined into another request. */
export function requestSolved(r: { status: string; joined_into?: number | null }): boolean {
  return !r.joined_into && (r.status === "solved" || r.status === "closed");
}

/** Open: neither solved nor joined into another request. */
export function requestOpen(r: { status: string; joined_into?: number | null }): boolean {
  return !r.joined_into && r.status !== "solved" && r.status !== "closed";
}

/** The filter and search of Your requests and (1.29.7) My requests: the subject, the kind of request or #number, on rows the page already holds; a joined request shows under All only. Pure. */
export function filterRequests<T extends { number: number; subject: string; status: string; joined_into?: number | null; request_type_title?: string | null }>(rows: readonly T[], filter: RequestFilter, q: string): T[] {
  const needle = q.trim().toLowerCase().replace(/^#/, "");
  return rows.filter((r) => {
    if (filter === "open" && !requestOpen(r)) return false;
    if (filter === "solved" && !requestSolved(r)) return false;
    if (!needle) return true;
    return String(r.number).startsWith(needle) || `${r.subject} ${r.request_type_title ?? ""}`.toLowerCase().includes(needle);
  });
}

// --- "About this article" (No → a request with the article linked) ----------------------------

/** The request body a "No" on an article starts with. */
export function aboutArticleBody(title: string, href: string): string {
  return `About the article “${title}” (${href}):\n\n`;
}

/** "4 min read" at 200 words a minute, at least 1. */
export function readMinutes(body: string): number {
  const words = (withoutPageBreaks(body).replace(/```[\s\S]*?```/g, " ").match(/[\p{L}\p{N}]+/gu) ?? []).length;
  return Math.max(1, Math.round(words / 200));
}

/** The hero image's address in the portal (cache-busted by its stored name), or null for the accent alone. */
export function heroImageUrl(stored: string): string | null {
  return stored ? `/support/api/hero?v=${stored.slice(0, 12)}` : null;
}
