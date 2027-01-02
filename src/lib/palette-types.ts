// Shared shapes for the command palette. Isomorphic: no server-only imports,
// no React — safe from both server components and client bundles.

export type PaletteKind =
  | "page"
  | "favorite"
  | "doc"
  | "handbook"
  | "person"
  | "space"
  | "nav"
  | "command"
  | "recent"
  | "link"
  | "setting"
  /** Search everything and Ask: what is offered whatever was typed, always last. */
  | "fallback";

/** Which slice of the world the palette is searching right now. */
export type PaletteMode = "all" | "commands" | "people" | "spaces" | "help";

export interface PaletteItem {
  /** Stable, unique across sources — used as the React key and the a11y id. */
  id: string;
  kind: PaletteKind;
  label: string;
  /** Second line: space name, job title, section description… */
  sub?: string;
  /** Where Enter goes. Mutually exclusive with `run`. */
  href?: string;
  /** What Enter does, for action commands. Mutually exclusive with `href`. */
  run?: () => void | Promise<void>;
  /** Character ranges in `label` that matched the query, for highlighting. */
  ranges?: [number, number][];
  /** Raw snippet HTML from the search API; sanitized at the sink in PaletteRow. */
  snippetHtml?: string;
  /** Space emoji, for doc/space rows. */
  emoji?: string;
  /** Directory person id, for the avatar endpoint. */
  photoId?: number;
  /** Keyboard hint shown on the right of the row (e.g. "g p"). */
  hint?: string;
  /** Higher sorts first within a group. */
  score?: number;
  /** Leaves the app (a Links shortcut): Enter opens a new tab. */
  external?: boolean;
}

export const GROUP_ORDER: PaletteKind[] = [
  "page",
  "favorite",
  "recent",
  "command",
  "nav",
  "doc",
  "handbook",
  "person",
  "space",
  "link",
  "setting",
  "fallback",
];

/** Below this, a match is a guess at what was meant (first letters, a slip of the fingers): a word of a name scores 650 (lib/palette-score), one of its keywords 0.55 of that. */
export const LOOSE_BELOW = 350;

/**
 * The groups of a typed query, in GROUP_ORDER, with those that hold only
 * loose matches after the rest: "sing" offers Single sign-on in Settings
 * before "Keyboard shortcuts". Results that come from the server carry no
 * score and always count as real matches.
 */
export function looseLast<G extends { items: Pick<PaletteItem, "score">[] }>(groups: G[], query: string): G[] {
  if (!query.trim()) return groups;
  const loose = (g: G) => g.items.every((i) => i.score !== undefined && i.score < LOOSE_BELOW);
  return [...groups.filter((g) => !loose(g)), ...groups.filter(loose)];
}

export const GROUP_LABEL: Record<PaletteKind, string> = {
  page: "On this page",
  favorite: "Favorites",
  recent: "Recent",
  command: "Actions",
  nav: "Go to",
  doc: "Documents",
  handbook: "Handbooks",
  person: "People",
  space: "Spaces",
  link: "Links",
  setting: "Settings",
  fallback: "Keep looking",
};

/** Which modes show which groups. "all" shows everything. */
export const MODE_GROUPS: Record<PaletteMode, PaletteKind[] | null> = {
  all: null,
  commands: ["page", "command"],
  people: ["person"],
  spaces: ["space"],
  help: [],
};

/** The mode chips under the input (1.9.2); "all" needs a word there. */
export const MODE_CHIP: Record<PaletteMode, string> = {
  all: "All",
  commands: "Actions",
  people: "People",
  spaces: "Spaces",
  help: "Shortcuts",
};

export const MODE_LABEL: Record<PaletteMode, string> = {
  all: "",
  commands: "Actions",
  people: "People",
  spaces: "Spaces",
  help: "Shortcuts",
};

export const MODE_PLACEHOLDER: Record<PaletteMode, string> = {
  all: "Search documents, people, and actions…",
  commands: "Run an action…",
  people: "Search people…",
  spaces: "Jump to a space…",
  help: "Keyboard shortcuts",
};
