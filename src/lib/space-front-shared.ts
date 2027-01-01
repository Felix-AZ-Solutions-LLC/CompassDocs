// What a space's front page carries (1.29.5), for the server half
// (lib/space-front) and the page (components/space/SpaceFront).

export const MAX_PINS = 8;
export const MAX_CONTACTS = 4;
/** A space this small is read at a glance: "most read" and "changed" would only say the list again. */
export const SMALL_SPACE = 6;

/** The four looks of a front page's top (1.37.0), the space's own setting. The first is every space's until somebody chooses. */
export const FRONT_STYLES = ["blue", "open", "soft", "halves"] as const;
export type FrontStyle = (typeof FRONT_STYLES)[number];
export const FRONT_STYLE_LABEL: Record<FrontStyle, string> = { blue: "Blue card", open: "Open and white", soft: "Soft blue band", halves: "Two halves" };
export const isFrontStyle = (v: unknown): v is FrontStyle => (FRONT_STYLES as readonly unknown[]).includes(v);
export const frontStyle = (v: unknown): FrontStyle => (isFrontStyle(v) ? v : "blue");

/** Who to ask: worked out, chosen by hand, or not shown. */
export type ContactsMode = "auto" | "chosen" | "none";

/** What a chosen person is: somebody in the directory, or an account that isn't. */
export interface ContactRef {
  kind: "person" | "user";
  id: number;
}

export interface AskPerson extends ContactRef {
  name: string;
  /** Their title, or their department, from the directory; "" without one. */
  title: string;
  /** Their profile, when the viewer may open the directory. */
  href: string | null;
  photo: string;
}

export interface SpaceFrontData {
  /** Pinned documents this viewer may see here, in order. */
  pins: number[];
  /** What people read most here lately, most read first; only asked for while nothing is pinned. */
  popular: number[];
  /** Published documents changed in the last month, newest first. */
  changed: number[];
  people: AskPerson[];
  contacts: ContactsMode;
  /** May pin, unpin and choose who to ask. */
  canManage: boolean;
  /** May change the space's settings, its front page's style among them. */
  canStyle: boolean;
}
