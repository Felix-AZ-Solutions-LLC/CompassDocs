// The layout this browser last chose in each space (1.37.0). It was kept in
// localStorage alone, so the page drew its default first and changed a moment
// later; a cookie lets the server draw the right one, and read only its rows.
// Pure.

import { SPACE_VIEWS, type SpaceView } from "./types";

export const VIEW_COOKIE = "compass-space-views";
/** The newest this many: a cookie travels with every request. */
const KEPT = 40;

const entries = (raw: string | undefined | null): [number, SpaceView][] =>
  (raw ?? "")
    .slice(0, 2000)
    .split("_")
    .flatMap((x) => {
      const m = /^([1-9]\d{0,9})\.([a-z]+)$/.exec(x);
      return m && (SPACE_VIEWS as string[]).includes(m[2]) ? [[Number(m[1]), m[2] as SpaceView] as [number, SpaceView]] : [];
    });

export const readSpaceView = (raw: string | undefined | null, spaceId: number): SpaceView | null => entries(raw).find(([id]) => id === spaceId)?.[1] ?? null;

export function spaceViewCookie(raw: string | undefined | null, spaceId: number, view: SpaceView, secure = false): string {
  const next = [...entries(raw).filter(([id]) => id !== spaceId), [spaceId, view] as const].slice(-KEPT);
  return `${VIEW_COOKIE}=${next.map(([id, v]) => `${id}.${v}`).join("_")}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** This browser's own cookie, as document.cookie has it. */
export const viewCookieIn = (all: string): string | undefined => all.split("; ").find((c) => c.startsWith(`${VIEW_COOKIE}=`))?.slice(VIEW_COOKIE.length + 1);
