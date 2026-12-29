import "server-only";

// "This number is wrong" (1.29.12): anyone who can read a profile can say what
// is wrong with it; the people who may edit the directory answer. A
// suggestion never changes a profile by itself: an editor puts one detail in
// with a click, corrects it in Microsoft 365 or Google Workspace when a sync
// writes it (an edit here would be undone by the next one), or says why not.
// Whoever suggested it hears back either way.
//
// A detail kept to administrators (lib/directory-viewer) can't be named by
// anyone else, and naming one answers like a detail that doesn't exist.

import { pool, listHoldersOf } from "./db";
import { getPersonById, listFields, listPeople, updatePerson, type DirectoryField, type DirectoryPerson } from "./directory";
import { personForViewer, viewerScope } from "./directory-viewer";
import {
  MAX_ANSWER,
  MAX_NOTE,
  MAX_SUGGESTED,
  correctableFields,
  suggestionProblem,
  type CorrectableField,
  type Correction,
  type CorrectionAnswer,
} from "./directory-corrections-shared";
import { notify } from "./notifications";
import type { SessionUser } from "./types";

/** Who may edit the directory: the right /api/admin/directory/people asks for. */
export const EDIT_PERMISSION = "directory.person_manage" as const;
/** Waiting at once, about one person and from one account: enough for an honest list of mistakes. */
const MAX_OPEN_ABOUT = 30;
const MAX_OPEN_FROM = 40;

const oneLine = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const ELSE = "Something else";

type Row = {
  id: number;
  person_id: number;
  field: string;
  was: string;
  suggested: string;
  note: string;
  created_by: number | null;
  created_by_name: string;
  created_at: string;
};

export type Suggested = { ok: true; label: string } | { ok: false; status: 400 | 404 | 409; error: string };

/** Send one. The person's name in the answer's audit entry comes from the caller. */
export async function suggestCorrection(
  user: SessionUser,
  person: DirectoryPerson | undefined,
  input: { field?: unknown; suggested?: unknown; note?: unknown },
  origin?: string
): Promise<Suggested> {
  if (!person || person.hidden) return { ok: false, status: 404, error: "Not found." };
  const scope = await viewerScope(user, await listFields());
  const key = typeof input.field === "string" ? input.field : "";
  const field = key ? correctableFields(personForViewer(scope, person), scope.fields, scope.hidden).find((f) => f.key === key) : undefined;
  if (key && !field) return { ok: false, status: 400, error: "Choose what is wrong." };
  const suggested = field ? oneLine(input.suggested, MAX_SUGGESTED) : "";
  const note = typeof input.note === "string" ? input.note.trim().slice(0, MAX_NOTE) : "";
  const problem = suggestionProblem(field, suggested, note);
  if (problem) return { ok: false, status: 400, error: problem };

  const label = field?.label ?? ELSE;
  // The unique index holds one open suggestion per detail and person: a second thought replaces the first ("something else" can be several).
  const r = await pool().query<{ id: number }>(
    `INSERT INTO directory_corrections (person_id, field, was, suggested, note, created_by, created_by_name)
     SELECT $1::int, $2::text, $3::text, $4::text, $5::text, $6::int, $7::text
     WHERE (SELECT COUNT(*) FROM directory_corrections WHERE person_id = $1 AND status = 'open') < ${MAX_OPEN_ABOUT}
       AND (SELECT COUNT(*) FROM directory_corrections WHERE created_by = $6 AND status = 'open') < ${MAX_OPEN_FROM}
     ON CONFLICT (person_id, field, created_by) WHERE status = 'open' AND field <> '' AND created_by IS NOT NULL
       DO UPDATE SET was = EXCLUDED.was, suggested = EXCLUDED.suggested, note = EXCLUDED.note, created_at = now()
     RETURNING id`,
    [person.id, key, field?.raw ?? "", suggested, note, user.id, user.name || user.username]
  );
  if (!r.rows[0]) return { ok: false, status: 409, error: "There are already many suggestions waiting. Try again when some are answered." };

  // The detail's name only: the notice can go to a chat webhook, where a private number has no business.
  void notify(await listHoldersOf(EDIT_PERMISSION, user.id), {
    kind: "directory_correction",
    title: `${user.name || user.username} suggested a correction to ${person.name}`,
    body: field ? `${label}. Open the profile to put it in or answer.` : "Open the profile to read it and answer.",
    link: `/directory/${person.id}#corrections`,
    actorName: user.name || user.username,
    origin,
  }).catch(() => {});
  return { ok: true, label };
}

/** The details this person has said are wrong about somebody and hasn't heard back on. */
export async function waitingFrom(userId: number, personId: number): Promise<string[]> {
  const r = await pool().query<{ field: string }>(
    "SELECT field FROM directory_corrections WHERE created_by = $1 AND person_id = $2 AND status = 'open' ORDER BY created_at",
    [userId, personId]
  );
  return r.rows.map((x) => x.field);
}

function describe(row: Row, person: DirectoryPerson, fields: DirectoryField[]): Correction {
  // Editors see the whole profile (/api/admin/directory/people gives them the same).
  const field: CorrectableField | undefined = row.field ? correctableFields(person, fields, new Set()).find((f) => f.key === row.field) : undefined;
  return {
    id: row.id,
    person_id: person.id,
    person_name: person.name,
    field: row.field,
    label: field?.label ?? (row.field || ELSE),
    now: field?.value ?? "",
    now_raw: field?.raw ?? "",
    ...(field && row.was !== field.raw ? { was: row.was } : {}),
    suggested: row.suggested,
    note: row.note,
    by: row.created_by_name,
    at: String(row.created_at),
    how: field?.from ? "source" : field && !field.people && row.suggested ? "accept" : "edit",
    ...(field?.from ? { from: field.from } : {}),
  };
}

/** What waits for an answer, oldest first: about everyone, or one person. For editors only; the caller checks. */
export async function openCorrections(personId?: number): Promise<Correction[]> {
  const r = await pool().query<Row>(
    `SELECT id, person_id, field, was, suggested, note, created_by, created_by_name, created_at
     FROM directory_corrections WHERE status = 'open'${personId ? " AND person_id = $1" : ""} ORDER BY created_at, id LIMIT 200`,
    personId ? [personId] : []
  );
  if (!r.rows.length) return [];
  const fields = await listFields();
  const people = new Map(
    (personId ? [await getPersonById(personId)] : await listPeople({ includeHidden: true, photoUrls: true })).flatMap((p) => (p ? [[p.id, p] as const] : []))
  );
  return r.rows.flatMap((row) => {
    const p = people.get(row.person_id);
    return p ? [describe(row, p, fields)] : [];
  });
}

export type Answered =
  | { ok: true; person: DirectoryPerson; field: string; label: string; answered: number }
  | { ok: false; status: 400 | 404 | 409; error: string };

/**
 * Answer one. `accept` writes the suggested value, and only over what the editor
 * was looking at (`now`): a profile changed meanwhile is a 409, not a surprise.
 * The same suggestion from other people is answered with it.
 */
export async function answerCorrection(
  user: SessionUser,
  id: number,
  input: { action: CorrectionAnswer; answer?: unknown; now?: unknown },
  origin?: string
): Promise<Answered> {
  const gone = { ok: false, status: 404, error: "Somebody has already answered this one." } as const;
  const row = (await pool().query<Row>("SELECT * FROM directory_corrections WHERE id = $1 AND status = 'open'", [id])).rows[0];
  const person = row && (await getPersonById(row.person_id));
  if (!row || !person) return gone;
  const c = describe(row, person, await listFields());
  const answer = oneLine(input.answer, MAX_ANSWER);
  if (input.action === "decline" && !answer) return { ok: false, status: 400, error: "Say in a few words why not." };
  if (input.action === "accept") {
    if (c.how === "source") return { ok: false, status: 400, error: `This comes from ${c.from}. Correct it there, then choose Done.` };
    if (c.how !== "accept") return { ok: false, status: 400, error: "Open the person to make this change, then choose Done." };
    if (input.now !== c.now_raw) return { ok: false, status: 409, error: `${c.label} was changed since you opened this. Look again before you put this in.` };
  }

  const status = input.action === "accept" ? "accepted" : input.action === "done" ? "done" : "declined";
  // Taken first, so two editors can't both answer.
  const taken = await pool().query<{ id: number; created_by: number | null }>(
    `UPDATE directory_corrections SET status = $2, answer = $3, answered_by = $4, answered_at = now()
     WHERE status = 'open' AND (id = $1 OR ($5 AND person_id = $6 AND field = $7 AND suggested = $8 AND field <> '' AND suggested <> ''))
     RETURNING id, created_by`,
    [id, status, answer, user.id, input.action !== "decline", row.person_id, row.field, row.suggested]
  );
  if (!taken.rows.some((t) => t.id === id)) return gone;
  if (input.action === "accept") {
    const column = ["name", "title", "department", "email", "phone", "mobile", "office"].includes(row.field);
    try {
      await updatePerson(person.id, column ? { [row.field]: row.suggested } : { custom: { [row.field]: row.suggested } });
    } catch (e) {
      await pool().query("UPDATE directory_corrections SET status = 'open', answered_by = NULL, answered_at = NULL WHERE id = ANY($1::int[])", [taken.rows.map((t) => t.id)]);
      throw e;
    }
  }

  const theirs = c.field ? `${person.name}'s ${c.label}` : person.name;
  void notify(
    taken.rows.flatMap((t) => (t.created_by && t.created_by !== user.id ? [t.created_by] : [])),
    {
      kind: "directory_corrected",
      title: input.action === "decline" ? `Your suggestion about ${theirs} wasn't used` : `Done, thanks: ${theirs} is corrected`,
      body: answer || undefined,
      link: `/directory/${person.id}`,
      actorName: user.name || user.username,
      origin,
    }
  ).catch(() => {});
  return { ok: true, person, field: c.field, label: c.label, answered: taken.rows.length };
}
