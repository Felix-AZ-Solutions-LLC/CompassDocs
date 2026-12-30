// The shapes the front page of Settings is drawn from (1.29.14). Client-safe;
// lib/settings-home fills them.

export interface AttentionItem {
  key: string;
  icon: "mail" | "ai" | "key" | "plug" | "people" | "backup" | "job" | "update";
  /** Something has stopped working (not only something to set up or plan). */
  serious?: boolean;
  title: string;
  detail: string;
  /** The page that settles it, and its one button. */
  href: string;
  action: string;
  /** A workspace can do without it, so a person may ask not to be shown it again. */
  optional?: boolean;
}

export interface RecentChange {
  id: string;
  at: string;
  who: string;
  /** The action as the audit log says it: "Created macro". */
  what: string;
  target: string;
  href: string;
}
