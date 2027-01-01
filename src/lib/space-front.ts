import "server-only";

// A space's front page (1.29.5): where to start, what changed, who to ask.
//
// It has to be useful with nobody looking after it. With nothing pinned it
// says what people read most here; without a choice of people it works out
// who to ask from what the workspace already knows. What it can't fill it
// leaves out.
//
// It never shows more than the space's own list: every document on it is one
// of the documents the page already loaded for this viewer, so drafts,
// handbook-only documents and the Trash are settled there. A pin is only a
// pointer, like a favorite: a document that leaves the space, or goes back
// to draft for a reader, drops out and comes back with it.
//
// Looking after it (pin, unpin, order, who to ask) is for whoever may
// publish in the space, and for whoever may manage spaces (space.update).

import { pool } from "./db";
import { canEditSpace, canPublishDirectly, scopeAllows, spaceScopeFor, userHolds } from "./access";
import { searchPeopleTypeahead } from "./directory";
import { MAX_CONTACTS, MAX_PINS, SMALL_SPACE, type AskPerson, type ContactRef, type ContactsMode, type SpaceFrontData } from "./space-front-shared";
import type { SessionUser } from "./types";

/** Reading counted this far back, so one busy week doesn't decide it. */
const READ_DAYS = 90;
const CHANGED_DAYS = 30;
const POPULAR = 4;
const CHANGED = 5;
/** People worked out, at most. */
const AUTO_PEOPLE = 3;

async function q<T>(sql: string, params: unknown[]): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}

/** As PATCH /api/admin/spaces/[id] asks it. */
const canStyleFront = (user: SessionUser): Promise<boolean> => userHolds(user, "space.update", { legacyMin: "admin" });

export async function canManageFront(user: SessionUser, spaceId: number): Promise<boolean> {
  if (!scopeAllows(await spaceScopeFor(user), spaceId)) return false;
  if (await canStyleFront(user)) return true;
  return (await canEditSpace(user, spaceId)) && (await canPublishDirectly(user, spaceId));
}

interface Listed {
  id: number;
  status: string;
  updated_at: string;
}

/** `docs`: what the space's page lists for this viewer. */
export async function spaceFront(user: SessionUser, spaceId: number, docs: Listed[]): Promise<SpaceFrontData> {
  const here = new Set(docs.map((d) => d.id));
  const [pinned, space, canManage, canStyle] = await Promise.all([
    q<{ document_id: number }>("SELECT document_id FROM space_pins WHERE space_id = $1 ORDER BY position, created_at, document_id", [spaceId]),
    q<{ contacts_mode: ContactsMode }>("SELECT contacts_mode FROM spaces WHERE id = $1", [spaceId]),
    canManageFront(user, spaceId),
    canStyleFront(user),
  ]);
  const pins = pinned.map((p) => p.document_id).filter((id) => here.has(id));
  const live = docs.filter((d) => d.status === "published");
  const small = docs.length <= SMALL_SPACE;
  const popular = pins.length || small ? [] : await mostRead(live.map((d) => d.id));
  const since = Date.now() - CHANGED_DAYS * 86_400_000;
  const changed = small
    ? []
    : live
        .filter((d) => new Date(d.updated_at).getTime() >= since)
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
        .slice(0, CHANGED)
        .map((d) => d.id);
  const contacts = space[0]?.contacts_mode ?? "auto";
  return { pins, popular, changed, people: await whoToAsk(user, spaceId, contacts), contacts, canManage, canStyle };
}

/** By how many people read it, then how often: one person's twenty visits don't make it popular. */
async function mostRead(ids: number[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await q<{ document_id: number }>(
    `SELECT document_id FROM doc_views
      WHERE document_id = ANY($1::int[]) AND viewed_at > now() - ($2 * interval '1 day')
      GROUP BY document_id ORDER BY COUNT(DISTINCT user_id) DESC, COUNT(*) DESC, document_id LIMIT $3`,
    [ids, READ_DAYS, POPULAR]
  );
  // One document somebody opened says nothing about where to start.
  return rows.length < 2 ? [] : rows.map((r) => r.document_id);
}

// --- Who to ask --------------------------------------------------------------------

/**
 * One row per person: the directory entry when there is one the directory
 * shows, else the active account. An account whose own entry is hidden in
 * the directory is left out: hidden means not named as a contact either.
 */
const PEOPLE = (from: string) => `
  SELECT CASE WHEN p.id IS NULL THEN 'user' ELSE 'person' END AS kind, COALESCE(p.id, u.id) AS id,
         COALESCE(p.name, NULLIF(u.name, ''), u.username) AS name, COALESCE(p.title, '') AS title, COALESCE(p.department, '') AS department,
         COALESCE(p.photo <> '', false) AS has_photo, extract(epoch FROM p.updated_at)::int AS v
    FROM ${from}
    LEFT JOIN users u ON u.id = c.user_id
    LEFT JOIN directory_people p ON p.id = COALESCE(c.person_id, u.directory_person_id)
   WHERE CASE WHEN p.id IS NOT NULL THEN p.hidden = 0 AND (u.id IS NULL OR u.status = 'active') ELSE u.status = 'active' END`;

interface PersonRow extends ContactRef {
  name: string;
  title: string;
  department: string;
  has_photo: boolean;
  v: number | null;
}

async function whoToAsk(user: SessionUser, spaceId: number, mode: ContactsMode): Promise<AskPerson[]> {
  if (mode === "none") return [];
  const rows =
    mode === "chosen"
      ? await q<PersonRow>(`${PEOPLE("space_contacts c")} AND c.space_id = $1 ORDER BY c.position, c.id LIMIT ${MAX_CONTACTS}`, [spaceId])
      : await workedOut(spaceId);
  if (rows.length === 0) return [];
  const [open, photos] = await Promise.all([
    userHolds(user, "directory.read", { legacyMin: "viewer" }),
    userHolds(user, "directory.photo_read", { legacyMin: "viewer" }),
  ]);
  return rows.map((r) => ({
    kind: r.kind,
    id: r.id,
    name: r.name,
    title: open ? r.title || r.department : "",
    href: open && r.kind === "person" ? `/directory/${r.id}` : null,
    photo: photos && r.has_photo ? `/api/directory/${r.id}/photo?v=${r.v ?? 0}` : "",
  }));
}

/**
 * Nobody chose. The space's policy owner (its read confirmation settings
 * name one), then the people given a writing role in this space by name (a
 * whole group is no one to ask); without either, whoever has published here
 * most in the last year.
 */
async function workedOut(spaceId: number): Promise<PersonRow[]> {
  const named = await q<PersonRow>(
    `${PEOPLE(`(
      SELECT user_id, NULL::int AS person_id, MIN(rank) AS rank FROM (
        SELECT CASE WHEN policy_defaults->>'owner_user_id' ~ '^[0-9]{1,9}$' THEN (policy_defaults->>'owner_user_id')::int END AS user_id, 0 AS rank FROM spaces WHERE id = $1
        UNION ALL
        SELECT ra.user_id, CASE rp.permission WHEN 'document.publish' THEN 1 ELSE 2 END
          FROM role_assignments ra JOIN role_permissions rp ON rp.role_id = ra.role_id AND rp.permission IN ('document.publish', 'space.author')
         WHERE ra.scope_type = 'space' AND ra.space_id = $1 AND ra.user_id IS NOT NULL
      ) g WHERE user_id IS NOT NULL GROUP BY user_id
    ) c`)} ORDER BY c.rank, name, id LIMIT ${AUTO_PEOPLE}`,
    [spaceId]
  );
  if (named.length) return named;
  return q<PersonRow>(
    `${PEOPLE(`(
      SELECT v.published_by AS user_id, NULL::int AS person_id, COUNT(*) AS n, MAX(v.created_at) AS last
        FROM doc_versions v JOIN documents d ON d.id = v.document_id
       WHERE d.space_id = $1 AND d.status = 'published' AND d.deleted_at IS NULL AND v.published_by IS NOT NULL AND v.created_at > now() - interval '1 year'
       GROUP BY v.published_by
    ) c`)} ORDER BY c.n DESC, c.last DESC LIMIT ${AUTO_PEOPLE}`,
    [spaceId]
  );
}

/** People to choose from as somebody types: the directory's, then accounts that have no entry in it. Names any signed-in person can look up already (@mentions). */
export async function findContacts(user: SessionUser, text: string): Promise<AskPerson[]> {
  const words = text.trim().slice(0, 80);
  if (!words) return [];
  const directory = (await userHolds(user, "directory.search", { legacyMin: "viewer" })) ? await searchPeopleTypeahead(words, 8) : [];
  const accounts = await q<{ id: number; name: string }>(
    `SELECT id, COALESCE(NULLIF(name, ''), username) AS name FROM users
      WHERE status = 'active' AND directory_person_id IS NULL AND strpos(lower(COALESCE(NULLIF(name, ''), username)), lower($1)) > 0
      ORDER BY 2 LIMIT 8`,
    [words]
  );
  return [
    ...directory.map((p): AskPerson => ({ kind: "person", id: p.id, name: p.name, title: p.title || p.department, href: null, photo: "" })),
    ...accounts.map((u): AskPerson => ({ kind: "user", id: u.id, name: u.name, title: "", href: null, photo: "" })),
  ].slice(0, 10);
}

/** Replace who to ask. "gone": one of them isn't there to choose. */
export async function setContacts(spaceId: number, mode: ContactsMode, people: ContactRef[]): Promise<"ok" | "gone"> {
  const chosen = mode === "chosen" ? people : [];
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT 1 FROM spaces WHERE id = $1 FOR NO KEY UPDATE", [spaceId]);
    await client.query("DELETE FROM space_contacts WHERE space_id = $1", [spaceId]);
    for (const [i, p] of chosen.entries()) {
      const r = await client.query(
        p.kind === "person"
          ? "INSERT INTO space_contacts (space_id, person_id, position) SELECT $1, id, $3 FROM directory_people WHERE id = $2 AND hidden = 0"
          : "INSERT INTO space_contacts (space_id, user_id, position) SELECT $1, id, $3 FROM users WHERE id = $2 AND status = 'active'",
        [spaceId, p.id, i]
      );
      if (r.rowCount === 0) {
        await client.query("ROLLBACK");
        return "gone";
      }
    }
    await client.query("UPDATE spaces SET contacts_mode = $2 WHERE id = $1", [spaceId, mode]);
    await client.query("COMMIT");
    return "ok";
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// --- Pins --------------------------------------------------------------------------

export async function isPinned(spaceId: number, docId: number): Promise<boolean> {
  return (await q("SELECT 1 FROM space_pins WHERE space_id = $1 AND document_id = $2", [spaceId, docId])).length > 0;
}

/** Pins are changed one at a time per space, under a lock on its row. */
async function onPins<T>(spaceId: number, fn: (run: <R>(sql: string, params: unknown[]) => Promise<R[]>) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT 1 FROM spaces WHERE id = $1 FOR NO KEY UPDATE", [spaceId]);
    const out = await fn(async <R>(sql: string, params: unknown[]) => (await client.query(sql, params)).rows as R[]);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** The space's pins that count: the documents that are there now. */
const PINNED_HERE = `SELECT p.document_id AS id, p.position FROM space_pins p JOIN documents d ON d.id = p.document_id
   WHERE p.space_id = $1 AND d.space_id = $1 AND d.deleted_at IS NULL ORDER BY p.position, p.created_at, p.document_id`;

/** Last, or at `position` (Undo). The document is a live one of this space: the caller checked. Pinning twice changes nothing. */
export async function pinDocument(spaceId: number, docId: number, userId: number, position?: number): Promise<"ok" | "already" | "full"> {
  return onPins(spaceId, async (run) => {
    const pins = await run<{ id: number; position: number }>(PINNED_HERE, [spaceId]);
    if (pins.some((p) => p.id === docId)) return "already";
    if (pins.length >= MAX_PINS) return "full";
    await run(
      `INSERT INTO space_pins (space_id, document_id, position, pinned_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (space_id, document_id) DO UPDATE SET position = EXCLUDED.position, pinned_by = EXCLUDED.pinned_by`,
      [spaceId, docId, position ?? Math.max(0, ...pins.map((p) => p.position)) + 1, userId]
    );
    return "ok";
  });
}

/** Its place, for Undo; null when it wasn't pinned. */
export async function unpinDocument(spaceId: number, docId: number): Promise<number | null> {
  return onPins(spaceId, async (run) => {
    const r = await run<{ position: number }>("DELETE FROM space_pins WHERE space_id = $1 AND document_id = $2 RETURNING position", [spaceId, docId]);
    return r[0]?.position ?? null;
  });
}

/** Past the pin before or after it, as the mover sees them (`seen`). */
export async function movePin(spaceId: number, docId: number, dir: -1 | 1, seen: (ids: number[]) => Promise<Set<number>>): Promise<boolean> {
  return onPins(spaceId, async (run) => {
    const all = (await run<{ id: number }>(PINNED_HERE, [spaceId])).map((p) => p.id);
    const visible = await seen(all);
    const at = all.indexOf(docId);
    let to = at + dir;
    while (all[to] !== undefined && !visible.has(all[to])) to += dir;
    if (at < 0 || all[to] === undefined) return false;
    all.splice(at, 1);
    all.splice(to, 0, docId);
    await run("UPDATE space_pins p SET position = x.n FROM unnest($2::int[]) WITH ORDINALITY AS x(id, n) WHERE p.space_id = $1 AND p.document_id = x.id", [spaceId, all]);
    return true;
  });
}
