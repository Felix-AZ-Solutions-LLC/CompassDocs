// One person as a viewer may see them: what /directory/[id] draws and the pane beside the Directory's list fetches
// (1.29.12). Built on the server by lib/directory-profile. Types, and the one line both sides write. Pure module.

import type { FieldLike } from "./directory-display";
import type { Correction, CorrectableField } from "./directory-corrections-shared";

/** Someone in the profile's Team block. */
export interface TeamPerson {
  id: number;
  name: string;
  title: string;
  photo: string;
}

export interface ProfileData {
  id: number;
  name: string;
  title: string;
  department: string;
  /** The large photo's address, "" without one. */
  photo: string;
  /** The stored photo is large enough for the big circle. */
  photoLarge: boolean;
  email: string;
  phone: string;
  mobile: string;
  /** As shown: an option's label, not its code. */
  office: string;
  /** "Since May 2020 · 6 years", with the date it stands for. */
  tenure?: { label: string; date: string };
  /** Synced from Microsoft 365: Teams and Outlook links make sense. */
  microsoft: boolean;
  /** Teams presence is on, and this person has one. */
  presence: boolean;
  /** "Assistant: Dana", "Assists: Amy, Bob". */
  people: { key: string; label: string; refs: { id: number; name: string }[]; inverse: boolean }[];
  details: { field: FieldLike; value: string; shown: string }[];
  officeBlock?: { name: string; rows: { label: string; value: string; multiline?: boolean }[] };
  team?: {
    chain: TeamPerson[];
    reports: TeamPerson[];
    size: number;
    peers: TeamPerson[];
    labels: { manager: string; reports: string };
  };
  /** The contact card as a QR code (a data URL), "" when it could not be made. */
  qr: string;
  /** What they may say is wrong. */
  correctable: CorrectableField[];
  /** The details this viewer has said are wrong and hasn't heard back on, by key. */
  waiting: string[];
  /** The people who edit the directory: what others say is wrong, and where to edit (when they may open it). */
  corrections?: Correction[];
  editHref?: string;
}

/** The first documents credited to them, for the pane: the page lists them all. */
export interface ProfileDocuments {
  total: number;
  first: { id: number; title: string }[];
}
