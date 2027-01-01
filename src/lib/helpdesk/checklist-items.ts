// Helpdesk 1.43.0: one item of a ticket's checklist, and everything that is
// one person's to do.
//
//   itemFor        an item this person may work, or nothing (404 either way)
//   changeItemAs   ticked, can't be done, a note, whose it is, its team, due
//   checklistProgress   the queue card's "12/40", one batch read
//   myWork         "My steps" (/desk/steps): the steps of requests and the
//                  checklist items that wait for someone
//
// Who may: someone who works the ticket (lib/helpdesk/access canWorkTicket)
// may do all of it, and give items out as they may give out the ticket. An
// item on a step's own list goes by the step (run-steps stepFor). Anyone else
// reaches an item only when it is theirs, or belongs to a team whose queue
// they work: they see its words, its list's name and the ticket's number and
// subject, and may tick it, note on it, say it can't be done, and take it.
// Nothing here opens the ticket to them.
//
// Server-only.

import "server-only";
import type { Role, SessionUser } from "../types";
import { canWorkTicket, memberTeamIds, workReach } from "./access";
import { hoursForTeam } from "./calendars";
import { shiftBusinessDays, shortDate } from "./business-waits-shared";
import {
  asItem,
  ChecklistError,
  checklistsEditable,
  itemOn,
  ITEM_PERSON,
  tickItemsAs,
  timeline,
  type ChecklistActor,
  type ChecklistAgent,
} from "./checklists";
import {
  CHECKLIST_LIMITS,
  type HdChecklistDraftVia,
  type HdChecklistProgress,
  type HdItemPatch,
  type HdTicketChecklistItem,
} from "./checklists-shared";
import { hq, hqOne, withTx } from "./db-core";
import { mdInline } from "./md-inline";
import type { HdMyEntry, HdMyWork } from "./my-work-shared";
import { HD_FORBIDDEN, hdCan } from "./roles";
import { isDay } from "./run-changes";
import { mayGiveOut, openStepsFor, stepFor } from "./run-steps";
import { assignable } from "./tickets";
import { ticketRef } from "./ticket-ref";
import { HD_OPEN_STATUSES, type HdStatus } from "./types";

// --- One item, and who may change it ---------------------------------------------------------

export interface ItemRef {
  id: number;
  title: string;
  team_id: number | null;
  assignee_id: number | null;
  step_id: number | null;
  ticket: { id: number; number: number; step_ref: string; subject: string; requester_id: number | null; team_id: number | null; assignee_id: number | null; status: HdStatus; merged_into: number | null };
  /** They work the ticket (or the step the list belongs to); else only this item. */
  works: boolean;
  /** An item of a step's list, and that step is finished. */
  over: boolean;
}

export async function itemFor(user: SessionUser, rawId: string | number, ticketId?: number): Promise<ItemRef | undefined> {
  if (!/^\d{1,9}$/.test(String(rawId))) return undefined;
  const i = await hqOne<Omit<ItemRef, "works" | "over">>(
    `SELECT i.id, i.title, i.team_id, ${ITEM_PERSON} AS assignee_id, c.step_id,
            jsonb_build_object('id', t.id, 'number', t.number, 'step_ref', t.step_ref, 'subject', t.subject, 'requester_id', t.requester_id, 'team_id', t.team_id, 'assignee_id', t.assignee_id, 'status', t.status, 'merged_into', t.merged_into) AS ticket
       FROM hd_ticket_checklist_items i JOIN hd_ticket_checklists c ON c.id = i.checklist_id JOIN hd_tickets t ON t.id = i.ticket_id AND t.deleted_at IS NULL
      WHERE i.id = $1 AND ($2::int IS NULL OR t.id = $2)`,
    [Number(rawId), ticketId ?? null]
  );
  if (!i) return undefined;
  if (i.step_id) {
    const step = await stepFor(user, i.step_id);
    if (step) return { ...i, works: true, over: step.state !== "active" };
  } else if (await canWorkTicket(user, i.ticket)) return { ...i, works: true, over: false };
  if (!(await workReach(user))(i)) return undefined;
  const s = i.step_id ? await hqOne<{ state: string }>("SELECT state FROM hd_workflow_steps WHERE id = $1", [i.step_id]) : undefined;
  return { ...i, works: false, over: !!s && s.state !== "active" };
}

const words = (v: string) => v.trim().replace(/\s+/g, " ");

/** Check a PATCH body. Only what is there changes. */
export function checkItemPatch(raw: unknown): { ok: true; value: HdItemPatch } | { ok: false; error: string } {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const p: HdItemPatch = {};
  const no = (error: string) => ({ ok: false as const, error });
  if (r.done !== undefined) {
    if (typeof r.done !== "boolean") return no("Send { done: true } or { done: false }.");
    p.done = r.done;
  }
  if (r.cant !== undefined) {
    if (r.cant !== null && typeof r.cant !== "string") return no("Say why it can't be done.");
    p.cant = r.cant === null ? null : r.cant.trim();
    if (p.cant === "") return no("Say why it can't be done.");
    if (p.cant && p.cant.length > CHECKLIST_LIMITS.why) return no(`Keep the reason under ${CHECKLIST_LIMITS.why} characters.`);
  }
  if (r.note !== undefined) {
    if (r.note !== null && typeof r.note !== "string") return no("The note must be text.");
    p.note = (r.note ?? "").trim();
    if (p.note.length > CHECKLIST_LIMITS.note) return no(`Keep the note under ${CHECKLIST_LIMITS.note} characters.`);
  }
  if (r.assignee_id !== undefined) {
    const a = r.assignee_id;
    if (a !== null && a !== "owner" && !(typeof a === "number" && Number.isInteger(a) && a > 0)) return no("Pick a person.");
    p.assignee_id = a as HdItemPatch["assignee_id"];
  }
  if (r.team_id !== undefined) {
    const t = r.team_id;
    if (t !== null && !(typeof t === "number" && Number.isInteger(t) && t > 0)) return no("Pick a team.");
    p.team_id = t as number | null;
  }
  if (r.due !== undefined) {
    if (r.due !== null && !isDay(r.due)) return no("Pick a day.");
    p.due = r.due as string | null;
  }
  const keys = Object.keys(p);
  if (!keys.length) return no("Send { done: true } or { done: false }.");
  if (p.done !== undefined && p.cant !== undefined) return no("An item is done, or it can't be done.");
  return { ok: true, value: p };
}

/**
 * Change one item. All or nothing, in one transaction with the ticket's row
 * locked; each thing changed is one quiet line on the ticket (a step's list
 * says it on the step) and the change one audit row. A tick goes the way
 * every tick does (tickItemsAs).
 */
export async function changeItemAs(
  user: ChecklistAgent,
  ref: ItemRef,
  patch: HdItemPatch,
  opts: { ip: string | null; via?: HdChecklistDraftVia }
): Promise<HdTicketChecklistItem> {
  if (ref.over) throw new ChecklistError("That step is already finished.", 409);
  if (!checklistsEditable(ref.ticket)) throw new ChecklistError("This ticket can't change any more.", 409);
  const me = user as unknown as SessionUser;
  const { done, ...rest } = patch;
  // Who may decide: read before the lock, as every ticket change does.
  if (!ref.works && (rest.due !== undefined || rest.team_id !== undefined)) throw new ChecklistError(HD_FORBIDDEN, 403);
  const moved = rest.team_id !== undefined && rest.team_id !== ref.team_id;
  if (rest.assignee_id !== undefined || moved) {
    const to = rest.assignee_id === "owner" ? null : (rest.assignee_id ?? null);
    const teamId = ref.works ? ref.ticket.team_id : ref.team_id;
    // Giving back what is theirs is theirs to decide, as taking it was.
    const own = !moved && rest.assignee_id === null && ref.assignee_id === user.id;
    if (!(await mayGiveOut(me, teamId, own ? user.id : to))) throw new ChecklistError(HD_FORBIDDEN, 403);
    if (!ref.works && rest.assignee_id === "owner") throw new ChecklistError(HD_FORBIDDEN, 403);
  }
  if (rest.team_id && !(await hqOne("SELECT 1 FROM hd_teams WHERE id = $1", [rest.team_id]))) throw new ChecklistError("That team no longer exists.");
  const team = rest.team_id !== undefined ? rest.team_id : ref.team_id;
  if (typeof rest.assignee_id === "number" && !(await assignable(rest.assignee_id, team))) {
    const u = await hqOne<{ name: string }>("SELECT coalesce(nullif(name, ''), username) AS name FROM users WHERE id = $1 AND status = 'active'", [rest.assignee_id]);
    throw new ChecklistError(u ? `${u.name} isn't in the ${team ? "item's team" : "desk's teams"}, so they can't take it.` : "That person no longer has an active account.");
  }

  const actor: ChecklistActor = { id: user.id, name: user.name || user.username, ...(opts.via ? { via: opts.via } : {}) };
  const by = mdInline(actor.name) || "Someone";
  const suffix = opts.via === "mcp" ? " via Claude" : opts.via === "claude_desk" ? " via Claude in the desk" : "";
  const now = new Date();
  if (Object.keys(rest).length) {
    const r = await withTx(async (client) => {
      const live = await hqOne<{ status: HdStatus; merged_into: number | null; team_id: number | null }>(
        "SELECT status, merged_into, team_id FROM hd_tickets WHERE id = $1 AND deleted_at IS NULL FOR NO KEY UPDATE",
        [ref.ticket.id],
        client
      );
      if (!live) throw new ChecklistError("That ticket is gone.", 404);
      if (!checklistsEditable(live)) throw new ChecklistError("This ticket can't change any more.", 409);
      const it = await itemOn(client, ref.ticket.id, ref.id, true);
      if (!it) throw new ChecklistError("That item isn't on this ticket.", 404);
      const set: string[] = [];
      const args: unknown[] = [ref.id];
      const put = (col: string, v: unknown) => set.push(`${col} = $${args.push(v)}`);
      const lines: string[] = [];
      const changed: string[] = [];
      const what = `"${mdInline(it.title)}" (${mdInline(it.checklist_name)})`;

      if (rest.team_id !== undefined && rest.team_id !== it.team_id) {
        const name = rest.team_id ? (await hqOne<{ name: string }>("SELECT name FROM hd_teams WHERE id = $1", [rest.team_id], client))?.name : null;
        put("team_id", rest.team_id);
        changed.push("team_id");
        lines.push(name ? `${by} moved ${what} to ${mdInline(name)}` : `${by} took ${what} out of its team`);
        // Another team: whoever had it before is no longer a given.
        if (rest.assignee_id === undefined && it.assignee_id && it.with_owner !== 1 && !(await assignable(it.assignee_id, rest.team_id, client))) {
          put("assignee_id", null);
          changed.push("assignee_id");
        }
      }
      if (rest.assignee_id !== undefined) {
        const owner = rest.assignee_id === "owner";
        const to = owner ? null : (rest.assignee_id as number | null);
        const has = it.with_owner === 1 ? "owner" : it.assignee_id;
        if (has !== (owner ? "owner" : to)) {
          put("assignee_id", to);
          put("with_owner", owner ? 1 : 0);
          // Their own doing needs no notice.
          put("told_at", to && to !== user.id ? null : now);
          changed.push("assignee_id");
          const name = to ? (await hqOne<{ name: string }>("SELECT coalesce(nullif(name, ''), username) AS name FROM users WHERE id = $1", [to], client))?.name : "";
          lines.push(owner ? `${by} gave ${what} to the ticket's owner` : !to ? `${by} gave ${what} back` : to === user.id ? `${by} took ${what}` : `${by} gave ${what} to ${mdInline(name)}`);
        }
      }
      if (rest.due !== undefined && rest.due !== it.due_date) {
        const hours = rest.due ? await hoursForTeam(team ?? live.team_id, client) : null;
        const close = rest.due ? shiftBusinessDays(rest.due, 0, hours!, "close").at : null;
        put("due_date", rest.due);
        put("due_at", rest.due ? (close !== null ? new Date(close) : new Date(`${rest.due}T23:59:00Z`)) : null);
        put("due_soon_at", null);
        put("late_at", null);
        changed.push("due_date");
        lines.push(rest.due ? `${by} set ${what} due ${shortDate(rest.due)}` : `${by} took the due date off ${what}`);
      }
      if (rest.note !== undefined && rest.note !== it.note) {
        put("note", rest.note);
        put("note_by_name", rest.note ? actor.name : "");
        changed.push("note");
        lines.push(rest.note ? `${by} wrote a note on ${what}: ${mdInline(words(rest.note))}` : `${by} took the note off ${what}`);
      }
      if (rest.cant !== undefined && (rest.cant ?? null) !== (it.cant_at ? it.cant_why : null)) {
        put("cant_at", rest.cant ? now : null);
        put("cant_by", rest.cant ? user.id : null);
        put("cant_by_name", rest.cant ? actor.name : "");
        put("cant_why", rest.cant ?? "");
        if (rest.cant && it.done_at) {
          put("done_at", null);
          put("done_by", null);
          put("done_by_name", "");
        }
        changed.push("cant");
        lines.push(rest.cant ? `${by} said ${what} can't be done: ${mdInline(words(rest.cant))}` : `${by} said ${what} can be done after all`);
      }
      if (set.length) await client.query(`UPDATE hd_ticket_checklist_items SET ${set.join(", ")} WHERE id = $1`, args);
      if (!it.step_id) for (const l of lines) await timeline(client, ref.ticket.id, actor, `${l}${suffix}`, now);
      return { changed, checklist: it.checklist_name, required: it.required === 1 };
    });
    if (r.changed.length) {
      const { audit, actorFrom } = await import("../audit");
      await audit({
        actor: actorFrom({ id: user.id, name: user.name ?? "", username: user.username, role: user.role }),
        action: "helpdesk.checklist.item_changed",
        targetType: "helpdesk_ticket",
        targetId: ref.ticket.id,
        targetLabel: `${ticketRef(ref.ticket)} ${ref.ticket.subject}`.slice(0, 200),
        details: {
          number: ref.ticket.number,
          step_ref: ref.ticket.step_ref || undefined,
          item_id: ref.id,
          title: ref.title,
          checklist: r.checklist,
          changed: r.changed,
          ...(r.changed.includes("cant") ? { cant_be_done: !!rest.cant, required: r.required } : {}),
          ...(opts.via === "mcp" ? { via: "mcp" } : opts.via === "claude_desk" ? { via: "claude_desk", via_label: "via Claude in the desk" } : {}),
        },
        ip: opts.ip,
      });
      // Whoever owns the ticket decides what it means for it.
      if (r.changed.includes("cant") && rest.cant) await (await import("./notify")).notifyItemCantBeDone(ref.id, { actorId: user.id, actorName: actor.name });
    }
  }
  if (done !== undefined) await tickItemsAs(user, ref.ticket, [{ id: ref.id, done }], opts);
  const after = await hqOne<{ ticket_id: number }>("SELECT ticket_id FROM hd_ticket_checklist_items WHERE id = $1", [ref.id]);
  const row = after && (await withTx((client) => itemOn(client, after.ticket_id, ref.id)));
  if (!row) throw new ChecklistError("That item isn't on this ticket any more.", 404);
  return asItem(row);
}

// --- The queue card ------------------------------------------------------------------------------

/** How far each ticket's own checklists are (a step's list counts on the step). Tickets without one are left out. */
export async function checklistProgress(ticketIds: number[]): Promise<Map<number, HdChecklistProgress>> {
  if (!ticketIds.length) return new Map();
  const rows = await hq<{ ticket_id: number } & HdChecklistProgress>(
    `SELECT i.ticket_id, count(*) FILTER (WHERE i.done_at IS NOT NULL OR i.cant_at IS NOT NULL)::int AS done, count(*)::int AS of,
            count(*) FILTER (WHERE i.done_at IS NULL AND i.cant_at IS NULL AND i.due_at < now())::int AS late
       FROM hd_ticket_checklist_items i JOIN hd_ticket_checklists c ON c.id = i.checklist_id
      WHERE i.ticket_id = ANY($1::int[]) AND c.step_id IS NULL GROUP BY i.ticket_id`,
    [ticketIds]
  );
  return new Map(rows.map(({ ticket_id, ...p }) => [ticket_id, p]));
}

// --- My steps ------------------------------------------------------------------------------------

const MOST = 300;
const OPEN_ITEM = `i.done_at IS NULL AND i.cant_at IS NULL AND t.deleted_at IS NULL AND t.merged_into IS NULL AND t.status = ANY($2::text[])
  AND (c.step_id IS NULL OR s.state = 'active')`;
/** Theirs: named on it, theirs as the ticket's owner, or due on a ticket they own with nobody on it and no other team's. */
const MINE = `(${ITEM_PERSON} = $1 OR (i.assignee_id IS NULL AND i.with_owner = 0 AND c.step_id IS NULL AND t.assignee_id = $1 AND i.due_at IS NOT NULL AND (i.team_id IS NULL OR i.team_id = t.team_id)))`;
/** Another team's ticket, this team's item, and nobody has it: nobody would see it otherwise. */
const TEAMS = `(i.assignee_id IS NULL AND i.with_owner = 0 AND i.team_id = ANY($3::int[]) AND (c.step_id IS NOT NULL OR i.team_id IS DISTINCT FROM t.team_id))`;
const ITEM_FROM = `hd_ticket_checklist_items i JOIN hd_ticket_checklists c ON c.id = i.checklist_id JOIN hd_tickets t ON t.id = i.ticket_id LEFT JOIN hd_workflow_steps s ON s.id = c.step_id`;
const STEP_FROM = `hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id JOIN hd_tickets q ON q.id = r.ticket_id AND q.deleted_at IS NULL LEFT JOIN hd_tickets t ON t.id = s.task_ticket_id`;
const OPEN_STEP = `s.kind = 'task' AND s.state = 'active' AND NOT (s.result ? 'outcome') AND r.state IN ('running', 'waiting', 'blocked')
  AND (s.is_line OR (t.id IS NOT NULL AND t.deleted_at IS NULL AND t.status NOT IN ('solved', 'closed')))`;
const STEP_PERSON = "CASE WHEN t.id IS NULL THEN s.assignee_id ELSE t.assignee_id END";
const STEP_TEAM = "CASE WHEN t.id IS NULL THEN s.team_id ELSE t.team_id END";

interface ItemEntryRow {
  id: number;
  title: string;
  checklist: string;
  section: string;
  required: number;
  note: string;
  due_at: string | null;
  due_date: string | null;
  team_id: number | null;
  team_name: string | null;
  mine: boolean;
  step_id: number | null;
  number: number;
  step_ref: string;
  subject: string;
  t_team: number | null;
  t_assignee: number | null;
}

/** What waits for this person, and what waits for anyone in their teams: late first, then by due date. */
export async function myWork(user: { id: number; role: Role }): Promise<HdMyWork> {
  const teams = await memberTeamIds(user.id);
  const works = await workReach(user);
  const [requests, items] = await Promise.all([
    hq<{ id: number; subject: string }>(
      `SELECT DISTINCT q.id, q.subject FROM ${STEP_FROM} WHERE ${OPEN_STEP} AND (${STEP_PERSON} = $1 OR (${STEP_PERSON} IS NULL AND ${STEP_TEAM} = ANY($2::int[]))) ORDER BY q.id LIMIT ${MOST}`,
      [user.id, teams]
    ),
    hq<ItemEntryRow>(
      `SELECT i.id, i.title, c.name AS checklist, i.section, i.required, i.note, i.due_at, to_char(i.due_date, 'YYYY-MM-DD') AS due_date, i.team_id, tm.name AS team_name,
              ${MINE} AS mine, c.step_id, t.number, t.step_ref, t.subject, t.team_id AS t_team, t.assignee_id AS t_assignee
         FROM ${ITEM_FROM} LEFT JOIN hd_teams tm ON tm.id = i.team_id
        WHERE ${OPEN_ITEM} AND (${MINE} OR ${TEAMS}) ORDER BY i.due_at NULLS LAST, t.number, c.id, i.position, i.id LIMIT ${MOST}`,
      [user.id, HD_OPEN_STATUSES, teams]
    ),
  ]);
  const mine: HdMyEntry[] = [];
  const team: HdMyEntry[] = [];
  const subjects = new Map(requests.map((r) => [r.id, r.subject]));
  for (const r of (await openStepsFor(user, requests.map((x) => x.id))).values()) {
    const own = new Set<number>();
    for (const s of r.steps) {
      if (s.state !== "active") continue;
      const list = s.assignee_id === user.id ? mine : s.assignee_id === null && s.team_id !== null && teams.includes(s.team_id) ? team : null;
      if (!list || own.has(s.id)) continue;
      own.add(s.id);
      list.push({
        kind: "step",
        id: s.id,
        title: s.title,
        ref: s.ref,
        number: s.ticket_number ?? r.request_number,
        subject: subjects.get(r.request_id) ?? "",
        list: "",
        team_id: s.team_id,
        team_name: s.team_name,
        due_at: s.due_at,
        late: s.late,
        required: false,
        note: "",
        progress: s.checklist,
        // A step's own ticket opens; a line opens on its request's Steps tab, or the request as its teams read it.
        href: s.ticket_number ? `/desk/tickets/${s.ticket_number}` : null,
        request_number: r.request_number,
      });
    }
  }
  const now = Date.now();
  for (const i of items) {
    const opens = !i.step_id && works({ team_id: i.t_team, assignee_id: i.t_assignee });
    (i.mine ? mine : team).push({
      kind: "item",
      id: i.id,
      title: i.title,
      ref: ticketRef({ number: i.number, step_ref: i.step_ref }).replace(/^#/, ""),
      number: i.number,
      subject: i.subject,
      list: i.section ? `${i.checklist}, ${i.section}` : i.checklist,
      team_id: i.team_id,
      team_name: i.team_name,
      due_at: i.due_at,
      due_date: i.due_date,
      late: !!i.due_at && new Date(i.due_at).getTime() < now,
      required: i.required === 1,
      note: i.note,
      progress: null,
      href: opens ? `/desk/tickets/${i.number}` : null,
      request_number: i.step_id ? i.number : null,
    });
  }
  // A line's request: its Steps tab for who works it, else its teams' reading of it. One question per request.
  const numbers = [...new Set([...mine, ...team].filter((e) => !e.href && e.request_number).map((e) => e.request_number!))];
  if (numbers.length) {
    const reach = new Map((await hq<{ number: number; team_id: number | null; assignee_id: number | null }>("SELECT number, team_id, assignee_id FROM hd_tickets WHERE number = ANY($1::int[])", [numbers])).map((t) => [t.number, works(t)]));
    for (const e of [...mine, ...team]) if (!e.href && e.request_number) e.href = reach.get(e.request_number) ? `/desk/tickets/${e.request_number}?tab=steps` : `/desk/requests/${e.request_number}`;
  }
  const order = (a: HdMyEntry, b: HdMyEntry) =>
    Number(b.late) - Number(a.late) || (a.due_at ? Date.parse(a.due_at) : Infinity) - (b.due_at ? Date.parse(b.due_at) : Infinity) || a.number - b.number || 0;
  return { mine: mine.sort(order), team: team.sort(order), more: items.length >= MOST || requests.length >= MOST };
}

/** The sidebar's number: what is this person's and due by the end of today, late included. */
export async function myWorkDue(userId: number): Promise<number> {
  const { getAppSettings } = await import("../settings-store");
  const s = await getAppSettings();
  const zone = s.workspace_timezone ?? s.timezone;
  const r = await hqOne<{ n: number }>(
    `WITH day AS (SELECT (date_trunc('day', now() AT TIME ZONE $3) + interval '1 day') AT TIME ZONE $3 AS ends)
     SELECT ((SELECT count(*) FROM ${ITEM_FROM}, day WHERE ${OPEN_ITEM} AND ${MINE} AND i.due_at < day.ends)
           + (SELECT count(*) FROM ${STEP_FROM}, day WHERE ${OPEN_STEP} AND ${STEP_PERSON} = $1 AND CASE WHEN t.id IS NULL THEN s.due_at ELSE t.resolve_due END < day.ends))::int AS n`,
    [userId, HD_OPEN_STATUSES, zone]
  );
  return r?.n ?? 0;
}
