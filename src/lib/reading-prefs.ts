// How a person reads documents (1.37.0): the width of the sheet and the size
// of the text. Chosen in "Aa" on a document and kept on the account, apart
// from the app's own page width (Account → Preferences), so a wider document
// doesn't widen every list. Pure.

export const READ_WIDTHS = ["normal", "wide", "full"] as const;
export const READ_SIZES = ["small", "normal", "large"] as const;
export type ReadWidth = (typeof READ_WIDTHS)[number];
export type ReadSize = (typeof READ_SIZES)[number];
export interface ReadingPrefs {
  width: ReadWidth;
  size: ReadSize;
}

export const DEFAULT_READING: ReadingPrefs = { width: "normal", size: "normal" };

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | undefined => list.find((v) => v === value);

/**
 * What an account reads with. One that never chose gets the normal sheet,
 * except somebody who had set the whole app to Full before documents had a
 * width of their own: that was a choice, and it is kept.
 */
export function readingPrefs(u: { read_width?: string | null; read_size?: string | null; page_width?: string | null }): ReadingPrefs {
  return {
    width: oneOf(READ_WIDTHS, u.read_width) ?? (u.page_width === "full" ? "full" : DEFAULT_READING.width),
    size: oneOf(READ_SIZES, u.read_size) ?? DEFAULT_READING.size,
  };
}

/** Where a browser without an account keeps them (the public pages, a share link): read on the server, so the page comes as they chose it. */
export const READING_COOKIE = "compass-reading";

export const readingCookie = (p: ReadingPrefs, secure = false): string =>
  `${READING_COOKIE}=${p.width}.${p.size}; path=/; max-age=31536000; samesite=lax${secure ? "; secure" : ""}`;

export function readingFromCookie(value: string | undefined): ReadingPrefs {
  const [width, size] = (value ?? "").split(".");
  return readingPrefs({ read_width: width, read_size: size });
}

/**
 * How wide the sheet is with these, in rem: --sheet-width in globals.css
 * ([data-read-width]), for a page that puts something beside it. Full has no
 * width of its own, so nothing fits beside it.
 */
export function sheetRem({ width, size }: ReadingPrefs): number {
  if (width === "full") return Infinity;
  const scale = size === "large" ? 1.125 : size === "small" ? 0.9375 : 1;
  const fits = (width === "wide" ? 48 : 40) * scale + 2 * 3.375 + 0.125;
  return width === "wide" ? Math.max(62, fits) : fits;
}
