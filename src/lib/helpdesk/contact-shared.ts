// Helpdesk 1.30.0: "Log contact" (lib/helpdesk/contact-log), the pure half:
// the ways, the words and what an entry answers. Safe in client components.

export const HD_CONTACT_WAYS = ["call", "voicemail", "visit", "chat", "email"] as const;
export type HdContactWay = (typeof HD_CONTACT_WAYS)[number];

export const HD_CONTACT_LABEL: Record<HdContactWay, string> = {
  call: "Called",
  voicemail: "Left voicemail",
  visit: "In person",
  chat: "Chat or text",
  email: "My own email",
};

/** What the ticket says while it counts as the answer. */
export const HD_CONTACT_CHIP: Record<HdContactWay, string> = {
  call: "Answered by phone",
  voicemail: "Left a voicemail",
  visit: "Answered in person",
  chat: "Answered by chat",
  email: "Answered by email",
};

export const CONTACT_LIMITS = { daysBack: 30, /** A clock that runs a little fast. */ aheadMs: 2 * 60_000 } as const;

export const NOTE_NEEDED = "Write down what was said. One line is enough.";

export function isContactWay(v: unknown): v is HdContactWay {
  return typeof v === "string" && (HD_CONTACT_WAYS as readonly string[]).includes(v);
}

/** A call or a visit leaves nothing behind but this note. */
export const noteNeeded = (way: HdContactWay): boolean => way === "call" || way === "visit";

/** "Called Dana", the entry's own line in the conversation. */
export function contactLine(way: HdContactWay, name: string): string {
  const who = name.trim() || "the requester";
  switch (way) {
    case "call":
      return `Called ${who}`;
    case "voicemail":
      return `Left ${who} a voicemail`;
    case "visit":
      return `Spoke with ${who} in person`;
    case "chat":
      return `Wrote to ${who} by chat or text`;
    case "email":
      return `Wrote to ${who} from another mailbox`;
  }
}

/** What a caller sent as { how, at? }: `at` is an instant, now when left out. */
export function readContact(raw: unknown, now = Date.now()): { ok: true; how: HdContactWay; at: number } | { ok: false; error: string } {
  const v = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as { how?: unknown; at?: unknown }) : {};
  if (!isContactWay(v.how)) return { ok: false, error: `Say how you reached them: ${HD_CONTACT_WAYS.join(", ")}.` };
  if (v.at === undefined || v.at === null || v.at === "") return { ok: true, how: v.how, at: now };
  const at = typeof v.at === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/.test(v.at) ? Date.parse(v.at) : NaN;
  if (!Number.isFinite(at)) return { ok: false, error: "That isn't a time." };
  if (at > now + CONTACT_LIMITS.aheadMs) return { ok: false, error: "That time hasn't come yet." };
  if (at < now - CONTACT_LIMITS.daysBack * 86_400_000) return { ok: false, error: `Choose a time in the last ${CONTACT_LIMITS.daysBack} days.` };
  return { ok: true, how: v.how, at: Math.min(at, now) };
}

interface Entry {
  kind: string;
  via: string;
  created_at: string;
  review_state?: string | null;
  contact?: HdContactWay | null;
  contact_at?: string | null;
  contact_until?: string | null;
  contact_lapsed_at?: string | null;
}

/**
 * The entry that is the ticket's latest answer, for its chip: nothing was
 * said on the ticket since, by either side, and a voicemail still waits.
 * One from before the ticket was opened counts from its opening, as its first reply does.
 */
export function latestContact<T extends Entry>(messages: T[]): T | null {
  // A newbie's reply held for review, or returned, was never sent.
  const said = Math.max(0, ...messages.filter((m) => m.kind === "public" && m.via !== "system" && m.review_state !== "pending" && m.review_state !== "returned").map((m) => Date.parse(m.created_at)));
  const opened = messages.length ? Date.parse(messages[0].created_at) : 0;
  const when = (m: T) => Math.max(opened, Date.parse(m.contact_at ?? m.created_at));
  let last: T | null = null;
  for (const m of messages) if (m.contact && !m.contact_lapsed_at && when(m) >= said && (!last || when(m) >= when(last))) last = m;
  return last;
}
