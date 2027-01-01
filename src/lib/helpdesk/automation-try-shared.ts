// "Try it" on an automation (1.29.14): what the dry run answers. Browser-safe.

import type { HdStatus } from "./types";

/** How many of the newest tickets are read, and how many of the matches are listed. */
export const RULE_TRY = { tickets: 200, shown: 25, ms: 8000 } as const;

export interface RuleTry {
  /** Tickets read: fewer than 200 when there aren't that many (or the time was up). */
  checked: number;
  matched: number;
  /** The newest matches, RULE_TRY.shown at most. 1.44.0: `would`, what the rule would change on each ("IT Support → HR"), when its actions were sent. */
  tickets: { number: number; step_ref: string; subject: string; status: HdStatus; created_at: string; requester: string; would?: string[] }[];
  /** 1.44.0: one ticket, asked for by its number: whether it meets the rule, and each condition on its own. */
  one?: { number: number; step_ref: string; subject: string; matches: boolean; conditions: { text: string; holds: boolean }[]; would: string[] };
}
