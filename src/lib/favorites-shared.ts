// What the browser and the server both know about favorites (1.29.2, lib/favorites).

export type FavoriteKind = "space" | "doc";

export interface Favorite {
  kind: FavoriteKind;
  /** The space's or the document's id. */
  id: number;
  /** The space's name or the document's title. */
  label: string;
  /** The space's own icon (the document's space's, for a document). */
  icon: string;
  /** A document's space, by name. */
  sub?: string;
  href: string;
  /** A document that isn't published. */
  draft?: boolean;
  /** Its place in the person's list, so Undo can put it back there. */
  position: number;
}

/** Most favorites one person keeps. */
export const MAX_FAVORITES = 50;

export const FAVORITES_FULL = `You can keep up to ${MAX_FAVORITES} favorites. Remove one to add another.`;
