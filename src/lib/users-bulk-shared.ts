// Several users at once (1.29.14): what the page and the route agree on.

/** The most accounts one change takes, as every bulk action here. */
export const USERS_BULK_MAX = 200;

export type UsersBulkAction = "role" | "disable" | "group";

export interface UsersBulkResult {
  /** How many the change was made to. */
  changed: number;
  /** Those it already was so for. */
  same: number;
  /** Who was left alone, and why. */
  skipped: { name: string; reason: string }[];
  undo?: string;
}

/** "Ana, Ben and 3 more: that would leave nobody …" for the notice: a sentence per reason. */
export function skippedInWords(skipped: UsersBulkResult["skipped"]): string {
  const by = new Map<string, string[]>();
  for (const s of skipped) by.set(s.reason, [...(by.get(s.reason) ?? []), s.name]);
  return [...by].map(([reason, names]) => `${names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(", ")}: ${reason}`).join(" ");
}
