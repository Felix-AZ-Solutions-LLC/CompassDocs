// The order of a More menu (STYLEGUIDE §Row actions), apart from the
// component so it can be tested without a page.

import type { ReactNode } from "react";

export interface MoreMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  /** A tooltip (data-tt) saying what the action does, when the label can't. */
  tt?: string;
  /** One short line under the label saying what it does (1.29.10): for a menu whose choices aren't everyday ones. */
  description?: string;
  /** Deletes or takes something away: red, and always in the last group. */
  danger?: boolean;
  disabled?: boolean;
  /** Starts a new group: a hairline above it. */
  separated?: boolean;
  /** A link instead of an action. */
  href?: string;
  onClick?: () => void | Promise<void>;
}

/** Falsy entries drop out, so a caller writes `mayDelete && { … }`. */
export type MoreMenuEntry = MoreMenuItem | false | null | undefined | "" | 0;

/**
 * The entries as the menu shows them: the ones that apply, danger last behind
 * a hairline, and no hairline at the top.
 */
export function arrangeMenu(entries: MoreMenuEntry[]): (MoreMenuItem & { rule: boolean })[] {
  const items = entries.filter((e): e is MoreMenuItem => Boolean(e));
  const danger = items.filter((i) => i.danger);
  return [...items.filter((i) => !i.danger), ...danger].map((i, n) => ({
    ...i,
    rule: n > 0 && (i === danger[0] || Boolean(i.separated)),
  }));
}
