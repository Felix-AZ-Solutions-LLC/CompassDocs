// An announcement as the browser sees it (1.29.11), and the few rules both
// sides use. No server-only imports.

export type AnnouncementLevel = "info" | "warning" | "critical";
export const ANNOUNCEMENT_LEVELS: AnnouncementLevel[] = ["info", "warning", "critical"];

export const ANNOUNCEMENT_TITLE_MAX = 150;
export const ANNOUNCEMENT_BODY_MAX = 4000;

/** How long it stays on the dashboards, in days; 0 = until someone takes it off. */
export const SHOW_FOR_DAYS: { days: number; label: string }[] = [
  { days: 0, label: "Until someone takes it off" },
  { days: 1, label: "1 day" },
  { days: 3, label: "3 days" },
  { days: 7, label: "1 week" },
  { days: 14, label: "2 weeks" },
  { days: 30, label: "30 days" },
];

/** Where an announcement stands in the list of the people who write them. */
export type AnnouncementStanding = "live" | "scheduled" | "past";

export interface AnnouncementRow {
  id: number;
  title: string;
  body: string;
  level: AnnouncementLevel;
  author_name: string;
  audience: "all" | "groups";
  groups: { id: number; name: string }[];
  state: "scheduled" | "posted";
  publish_at: string | null;
  posted_at: string;
  expires_at: string | null;
  archived_at: string | null;
  edited_at: string | null;
  version: number;
  send_email: boolean;
  send_webhooks: boolean;
  dismissed_count: number;
  /** The emails that went with it: handed over, refused, still on their way, and not known. */
  mail: { sent: number; failed: number; waiting: number; unsure: number; error: string };
}

export function standingOf(a: Pick<AnnouncementRow, "state" | "archived_at" | "expires_at">, now = Date.now()): AnnouncementStanding {
  if (a.archived_at || (a.state === "posted" && a.expires_at && Date.parse(a.expires_at) <= now)) return "past";
  return a.state === "scheduled" ? "scheduled" : "live";
}

export const peopleWord = (n: number): string => (n === 1 ? "1 person" : `${n.toLocaleString("en-US")} people`);
