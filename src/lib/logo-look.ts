// How the workspace's logo sits in the bar across the top (1.33.0): on a
// white box, on a soft one, on nothing, or a full word logo in place of the
// company's name. Only the bar: everywhere else the logo is the square one.
//
// Also whether a picture can be seen there: a dark logo on a dark bar, or a
// white one on a white box, is a blank space. Pure, so the settings page
// draws and measures with the same rules the bar uses.

import { barColor, contrastRatio } from "./theme";

export const LOGO_LOOKS = ["white", "soft", "none", "word", "wordbox"] as const;
export type LogoLook = (typeof LOGO_LOOKS)[number];
export const DEFAULT_LOGO_LOOK: LogoLook = "white";

export const LOGO_LOOK_LABEL: Record<LogoLook, string> = {
  white: "White box",
  soft: "Soft box",
  none: "No box",
  word: "Word logo",
  wordbox: "Word logo in a white box",
};
export const LOGO_LOOK_DESCRIPTION: Record<LogoLook, string> = {
  white: "Suits any logo in color.",
  soft: "A see-through tint. Suits a light logo.",
  none: "The logo by itself. Suits a light logo.",
  word: "In place of the name. Suits a light one.",
  wordbox: "In place of the name. Suits one in color.",
};

export const isLogoLook = (v: unknown): v is LogoLook => LOGO_LOOKS.includes(v as LogoLook);
export const isWordLook = (look: LogoLook): boolean => look === "word" || look === "wordbox";

/** What the bar draws: a word look without a word logo is the white box again, so one that is removed leaves no gap (and comes back with Undo). */
export function shownLook(look: LogoLook, wordUrl: string | undefined): LogoLook {
  return isWordLook(look) && !wordUrl ? DEFAULT_LOGO_LOOK : look;
}

/** The soft box's white, over the bar (Brand BarBrand draws it as bg-white/15). */
const SOFT = 0.15;

/** The color right behind the logo, "#rrggbb". */
export function behindLogo(look: LogoLook, accent: string): string {
  if (look === "white" || look === "wordbox") return "#ffffff";
  const bar = barColor(accent);
  return look === "soft" ? over([255, 255, 255], SOFT, bar) : bar;
}

/** A picture's pixels, red, green, blue and alpha, as a canvas gives them. */
export type Pixels = ArrayLike<number>;

/** Under this contrast a shape melts into what is behind it. */
const SEEN = 2.5;

/**
 * Whether the picture can be made out on this color: at least half of what
 * it draws stands out from it. True for an empty picture (nothing to say).
 */
export function canBeSeen(px: Pixels, behind: string): boolean {
  let drawn = 0;
  let seen = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    const a = px[i + 3] / 255;
    if (a < 0.25) continue;
    drawn++;
    if (contrastRatio(over([px[i], px[i + 1], px[i + 2]], a, behind), behind) >= SEEN) seen++;
  }
  return drawn === 0 || seen / drawn >= 0.5;
}

function over(top: [number, number, number], alpha: number, hex: string): string {
  return "#" + top.map((c, i) => {
    const under = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    return Math.round(under + (c - under) * alpha).toString(16).padStart(2, "0");
  }).join("");
}
