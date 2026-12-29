// The News feed as the browser sees it (1.29.11). No server-only imports.

import type { AnnouncementLevel } from "./announcements-shared";

export const NEWS_KINDS = ["all", "notices", "newsletters"] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];

/** Rows on a page of the feed. */
export const NEWS_PAGE = 20;

export interface NewsItem {
  kind: "notice" | "newsletter";
  id: number;
  title: string;
  /** The whole text of a warning or a critical notice; of the others the first words, plain. The notice's own page has it all. */
  body: string;
  level: AnnouncementLevel;
  author_name: string;
  at: string;
  edited_at: string | null;
  /** The chosen groups this person is in; empty when it is for everyone. */
  groups: string[];
}
