// One section of Account → Notifications in one line (1.29.13): "Bell and
// email, daily". Pure, so the line and the boxes behind it can't disagree.

import { NOTIFY_CHANNELS, type NotifyChannel, type NotifyEventDef, type NotifyMode } from "@/lib/notify-policy-shared";

const WORD: Record<NotifyChannel, string> = { bell: "bell", email: "email", push: "push", webhook: "chat" };

export interface SectionState {
  events: readonly NotifyEventDef[];
  /** On now, for this person. */
  on: (def: NotifyEventDef, ch: NotifyChannel) => boolean;
  /** On unless somebody says otherwise. */
  usual: (def: NotifyEventDef, ch: NotifyChannel) => boolean;
  /** How the event's email goes out. */
  mode: (def: NotifyEventDef) => NotifyMode;
  /** Chat needs an address: without one it reaches nobody and isn't named. */
  chat: boolean;
}

/**
 * The channels that reach the person. "some email" when part of what email
 * usually brings here is turned off; something off by default (the weekly
 * digest) doesn't count until it is on.
 */
export function sectionSummary({ events, on, usual, mode, chat }: SectionState): string {
  if (events.length > 0 && events.every((e) => e.security)) return "Always sent";
  const parts: string[] = [];
  for (const ch of NOTIFY_CHANNELS) {
    if (ch === "webhook" && !chat) continue;
    const able = events.filter((e) => e.channels[ch] !== undefined && (usual(e, ch) || on(e, ch)));
    const now = able.filter((e) => on(e, ch));
    if (now.length) parts.push(now.length === able.length ? WORD[ch] : `some ${WORD[ch]}`);
  }
  if (!parts.length) return "Off";
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  const modes = new Set(events.filter((e) => e.digest && e.channels.email !== undefined && on(e, "email")).map(mode));
  const when = modes.size === 1 ? { instant: "", digest_hourly: ", hourly", digest_daily: ", daily" }[[...modes][0]] : "";
  return `${list[0].toUpperCase()}${list.slice(1)}${when}`;
}
