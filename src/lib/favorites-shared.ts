// What the browser and the server both know about favorites (1.29.2, lib/favorites).

export type FavoriteKind = "space" | "doc" | "person";

export interface Favorite {
  kind: FavoriteKind;
  /** The space's, the document's or the directory person's id. */
  id: number;
  /** The space's name, the document's title, the person's name, or what the person who starred them calls them. */
  label: string;
  /** The space's own icon (the document's space's, for a document). "" for a person. */
  icon: string;
  /** A document's space, by name; a person's job title. */
  sub?: string;
  /** 1.29.12: a person's own name, when `label` is another one. */
  name?: string;
  href: string;
  /** A document that isn't published. */
  draft?: boolean;
  /** Its place in the person's list, so Undo can put it back there. */
  position: number;
}

/** Most favorites one person keeps. */
export const MAX_FAVORITES = 50;

export const FAVORITES_FULL = `You can keep up to ${MAX_FAVORITES} favorites. Remove one to add another.`;

/** 1.29.12: people are counted on their own, so a long list of colleagues never pushes a document out. */
export const MAX_FAVORITE_PEOPLE = 100;
export const FAVORITE_PEOPLE_FULL = `You can keep up to ${MAX_FAVORITE_PEOPLE} people as favorites. Remove one to add another.`;
/** The longest name of one's own for a person. */
export const MAX_FAVORITE_LABEL = 60;
