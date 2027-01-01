// create_doc and update_doc: what the editor sets beside the text (category,
// cover, publish and unpublish times, In short, Applies to), from tool arguments.
// What may be set, and by whom, is lib/document-details', the same as for the
// editor's save; this module reads the arguments and says in plain words what
// was and was not done. Server-only.

import { listSpaceCategories, type SpaceCategory } from "../db";
import type { DetailRefusal, SchedulePatch } from "../document-details";
import { formatDateTime, settingsForUser } from "../format";
import { wallToInstant } from "../helpdesk/desk-calendar-shared";
import { getAppSettings } from "../settings-store";
import type { User } from "../types";
import { personZone, workspaceZoneOr } from "../zone";

/** The arguments both tools take. */
export const DETAIL_PROPERTIES = {
  category: {
    type: ["string", "number", "null"],
    description: "A category of the space, by name or id (list_spaces shows them); null for none. No tool creates a category.",
  },
  publish_at: {
    type: ["string", "null"],
    description:
      "When a draft goes live by itself, e.g. 2027-03-01T09:00 (read in the person's time zone; or give an offset, …T09:00-07:00). null clears it. Leave publish out. Needs publish rights: it goes live without a review.",
  },
  unpublish_at: {
    type: ["string", "null"],
    description: "When the published document goes back to being a draft by itself. Same form and rights as publish_at; null clears it.",
  },
  summary_points: {
    type: ["array", "null"],
    items: { type: "string" },
    description: "\"In short\", in the facts box at the top of a policy or procedure, and in a handbook: up to 5 short points, replacing the ones it has. null or [] for none.",
  },
  applies_to: {
    type: ["string", "null"],
    description: "\"Applies to\", in the same facts box and in a handbook: who it is for, up to 200 characters. null or \"\" for none.",
  },
  cover: {
    type: "boolean",
    description: "true shows the document with a cover: a colored top with its title, its summary and the facts of the line under the title. Off unless asked for. false takes it off.",
  },
} as const;

const shown = (c: SpaceCategory) => `${c.name} (id ${c.id})`;

/** The category argument as an id of this space: undefined when it wasn't given, null for none. */
export async function readCategory(raw: unknown, spaceId: number): Promise<{ id: number | null | undefined } | { error: string }> {
  if (raw === undefined) return { id: undefined };
  if (raw === null || raw === "") return { id: null };
  const all = await listSpaceCategories(spaceId);
  const given = String(raw).trim();
  const named = typeof raw === "number" ? undefined : all.find((c) => c.name.trim().toLowerCase() === given.toLowerCase());
  const hit = named ?? all.find((c) => String(c.id) === given);
  if (hit) return { id: hit.id };
  return {
    error: all.length
      ? `No category "${given}" in this space. It has: ${all.map(shown).join(", ")}.`
      : `No category "${given}": this space has no categories. An admin adds them in Settings, Spaces.`,
  };
}

/** The two times as the save's own fields. One without an offset is the person's own clock. */
export async function timesFrom(args: any, user: User): Promise<{ publish_at?: unknown; archive_at?: unknown }> {
  const out: { publish_at?: unknown; archive_at?: unknown } = {};
  if (args?.publish_at === undefined && args?.unpublish_at === undefined) return out;
  const settings = await getAppSettings();
  const zone = personZone(user, workspaceZoneOr(settings.workspace_timezone ?? settings.timezone));
  const read = (raw: unknown) => {
    if (typeof raw !== "string") return raw;
    const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?))?$/.exec(raw.trim());
    if (!m) return raw;
    const at = wallToInstant(`${m[1]}T${m[2] ?? "00:00"}`, zone);
    return at === null ? "not a date" : new Date(at).toISOString();
  };
  if (args.publish_at !== undefined) out.publish_at = read(args.publish_at);
  if (args.unpublish_at !== undefined) out.archive_at = read(args.unpublish_at);
  return out;
}

/** A refusal in the connector's own field names. */
export function refusalText(r: DetailRefusal): string {
  if (r.status !== 400 || !r.field) return `${r.error} Nothing was saved.`;
  const name = r.field === "archive_at" ? "unpublish_at" : r.field;
  return `${name} isn't a date and time. Write it like 2027-03-01T09:00. Nothing was saved.`;
}

/**
 * The schedule as it can take effect on a document with this status, and what
 * to say about it. A time to go live on something already live, or on a
 * working copy, would never fire, so it is left out and said.
 */
export async function scheduleFor(
  patch: SchedulePatch,
  doc: { status: string; branch_of?: number | null },
  user: User
): Promise<{ patch: SchedulePatch; notes: string[] }> {
  const out: SchedulePatch = { ...patch };
  const notes: string[] = [];
  if (!patch.publishAt && !patch.archiveAt) return { patch: out, notes };
  const settings = settingsForUser(await getAppSettings(), user);
  const at = (iso: string) => formatDateTime(iso, settings, { zone: true });
  const past = (iso: string) => (new Date(iso).getTime() <= Date.now() ? " That time has passed, so it happens within a minute." : "");
  if (doc.branch_of != null) {
    notes.push("The schedule was not set: this is a working copy, and it goes live when it is merged.");
    if (patch.publishAt) delete out.publishAt;
    if (patch.archiveAt) delete out.archiveAt;
    return { patch: out, notes };
  }
  if (patch.publishAt) {
    if (doc.status === "published") {
      delete out.publishAt;
      notes.push("publish_at was not set: the document is published already.");
    } else notes.push(`It goes live on ${at(patch.publishAt)}.${past(patch.publishAt)}`);
  }
  if (patch.archiveAt) {
    notes.push(
      doc.status === "published"
        ? `It goes back to draft on ${at(patch.archiveAt)}.${past(patch.archiveAt)}`
        : `It goes back to draft on ${at(patch.archiveAt)}, if it is published by then.`
    );
  }
  return { patch: out, notes };
}

/** What a save that waits for review leaves behind: a change request carries the text, title, summary, tags, type and space only. */
export function notInReview(args: any): string | undefined {
  const left = [
    args?.category !== undefined ? "the category" : "",
    args?.cover !== undefined ? "the cover" : "",
    args?.parent !== undefined ? "the parent page" : "",
    args?.publish_at !== undefined || args?.unpublish_at !== undefined ? "the schedule" : "",
  ].filter(Boolean);
  return left.length ? `Not changed, because a review doesn't carry it: ${left.join(", ")}.` : undefined;
}
