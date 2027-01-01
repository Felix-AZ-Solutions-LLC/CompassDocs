// Helpdesk 1.19.2: checklists (agent W3), the shapes and checks the server
// and the desk share. Pure: safe in client components.
//
// A template is a reusable list (Desk settings → Checklists): items with a
// title, an optional Required flag, an optional owner team and an optional
// due offset in business days. A ticket gets a copy when a checklist is
// added by hand, by its request type, or by a workflow task step. Required
// items that are not ticked block solving (CHECKLIST_BLOCK_PREFIX starts the
// refusal on every solve path, so the desk can tell it from other 409s).

export const CHECKLIST_LIMITS = {
  name: 120,
  itemTitle: 300,
  items: 50,
  /** Business days a due offset may count (0 = the day it's added). */
  dueDays: 60,
  /** Checklists one ticket may hold. */
  perTicket: 10,
  /** Templates in the library. */
  templates: 200,
  /** Request types one template may name. */
  requestTypes: 50,
  /** Templates one workflow task, rule, macro or recurring ticket may add. */
  perTask: 5,
  /** 1.43.0: a section's name, an item's note, and why it can't be done. */
  section: 60,
  note: 1000,
  why: 500,
} as const;

export type HdChecklistSource = "manual" | "request_type" | "workflow" | "rule" | "macro" | "recurring";

/** 1.43.0: who does an item, in the shape of a workflow step's (types HdTaskAssign). Absent: anyone in its team, else anyone on the ticket. */
export type HdChecklistAssign = { kind: "user"; user_id: number } | { kind: "request_owner" };

export interface HdChecklistTemplateItem {
  /** Stable within the template (the editor's list key). */
  key: string;
  title: string;
  required?: boolean;
  /** The team that owns the item (shown on the ticket). */
  team_id?: number | null;
  /** Due this many business days after the checklist is added, in the owner team's calendar (else the ticket's). */
  due_days?: number | null;
  /** 1.43.0: the part of the list it is in. Items of one section follow each other. */
  section?: string;
  assign?: HdChecklistAssign;
}

export interface HdChecklistTemplate {
  id: number;
  name: string;
  /** 1.20.23: its desk department (null = All departments). */
  desk_department_id?: number | null;
  items: HdChecklistTemplateItem[];
  request_type_ids: number[];
  created_at: string;
  updated_at: string;
  /**
   * 1.20.14: false for a new template Claude drafted that nobody has
   * published yet (in no picker, added by nothing). Every template made in
   * Desk settings is published.
   */
  published: boolean;
  /** 1.20.14: changes Claude proposed to a published template, waiting for a person; null when none. */
  draft: HdChecklistTemplateInput | null;
  /** Who asked Claude for the draft, and when ("" and null when there is none). */
  draft_by_name: string;
  draft_at: string | null;
  /** "mcp" (the Claude connector) or "claude_desk" (Claude in the desk); "" when there is no draft. */
  draft_via: string;
}

/** 1.20.14: where a draft came from. */
export type HdChecklistDraftVia = "mcp" | "claude_desk";

/** 1.20.14: does this template wait for a person (a new draft, or proposed changes)? */
export function hasClaudeDraft(t: Pick<HdChecklistTemplate, "published" | "draft">): boolean {
  return !t.published || !!t.draft;
}

/** A row of the settings list: what adds it automatically, and how often it was added. */
export interface HdChecklistTemplateRow extends HdChecklistTemplate {
  used: number;
  /** "Request type Move desks", "New starter workflow · task Laptop and accounts". */
  added_to: string[];
  /** 1.20.23: the settings list's answer: may the caller change it (its desk department is one they manage)? */
  can_edit?: boolean;
}

export interface HdChecklistTemplateInput {
  name: string;
  items: HdChecklistTemplateItem[];
  request_type_ids: number[];
}

export interface HdTicketChecklistItem {
  id: number;
  title: string;
  required: boolean;
  team_id: number | null;
  team_name: string | null;
  /** YYYY-MM-DD in the counting calendar's zone. */
  due_date: string | null;
  due_at: string | null;
  done: boolean;
  done_at: string | null;
  done_by_name: string;
  section: string;
  /** Whose it is now: the named person, or the ticket's owner when it goes with the ticket. */
  assignee_id: number | null;
  assignee_name: string | null;
  with_owner: boolean;
  note: string;
  note_by_name: string;
  /** It can't be done: settled, and no longer in the way of solving. */
  cant: { why: string; by_name: string; at: string } | null;
  /** Open, and past the end of its day. */
  late: boolean;
}

export interface HdTicketChecklist {
  id: number;
  name: string;
  template_id: number | null;
  source: HdChecklistSource;
  added_by_name: string;
  created_at: string;
  items: HdTicketChecklistItem[];
  done: number;
  total: number;
  required_open: number;
  /** 1.43.0: items that can't be done, and open ones that are late. */
  cant: number;
  late: number;
}

/** 1.43.0: how far a ticket's checklists are, all together, for its queue card. */
export interface HdChecklistProgress {
  /** Ticked or can't be done. */
  done: number;
  of: number;
  late: number;
}

/** 1.43.0: a change to one item, by PATCH. One kind at a time or several: all or nothing. */
export interface HdItemPatch {
  done?: boolean;
  /** Why it can't be done; null takes that back. */
  cant?: string | null;
  /** "" takes the note off. */
  note?: string;
  /** null: nobody. "owner": whoever owns the ticket. */
  assignee_id?: number | null | "owner";
  team_id?: number | null;
  /** "YYYY-MM-DD"; null: no due date. */
  due?: string | null;
}

export interface HdTicketChecklists {
  checklists: HdTicketChecklist[];
  /** The caller may tick, add items and add checklists (works the ticket, not merged). */
  can_edit: boolean;
  /** 1.43.0: the ticket's team: who an item without a team of its own can be given to. */
  team_id: number | null;
  /** The caller may remove a checklist (also changes status: removing one could skip the solve check). */
  can_remove: boolean;
}

/** The start of every refusal to solve because of required items. */
export const CHECKLIST_BLOCK_PREFIX = "Finish the required checklist items first";

/** The refusal sentence, naming up to three open items. */
export function checklistBlockMessage(open: { title: string }[]): string {
  const names = open.slice(0, 3).map((o) => `"${o.title}"`);
  const more = open.length > 3 ? ` and ${open.length - 3} more` : "";
  return `${CHECKLIST_BLOCK_PREFIX}: ${names.join(", ")}${more}.`;
}

/**
 * Does moving `from` → `to` count as solving for the checklist check? Only
 * leaving the open statuses for solved or closed, as lib/helpdesk/tickets
 * updateTicket checks it (solved → closed never asks).
 */
export function solvesForChecklists(from: string, to: string | null | undefined): boolean {
  return (to === "solved" || to === "closed") && ["new", "open", "pending", "on_hold"].includes(from);
}

/** Is this error message a checklist refusal? */
export function isChecklistBlock(message: string | null | undefined): boolean {
  return typeof message === "string" && message.startsWith(CHECKLIST_BLOCK_PREFIX);
}

export const CHECKLIST_SOURCE_LABEL: Record<HdChecklistSource, string> = {
  manual: "Added by hand",
  request_type: "Added by the request type",
  workflow: "Added by the workflow",
  rule: "Added by a rule",
  macro: "Added by a macro",
  recurring: "Added by the recurring ticket",
};

/** Ticked, or marked as something that can't be done: nothing more to do on it. */
export const itemSettled = (i: Pick<HdTicketChecklistItem, "done" | "cant">): boolean => i.done || i.cant !== null;

/** What to do next on a list: late first, then as the list is written. */
export function nextItems<T extends Pick<HdTicketChecklistItem, "done" | "cant" | "late">>(items: readonly T[], most: number): T[] {
  const open = items.filter((i) => !itemSettled(i));
  return [...open.filter((i) => i.late), ...open.filter((i) => !i.late)].slice(0, most);
}

/** A list in its parts, in order: items of one section that don't follow each other come together at the first. */
export function bySection<T extends { section?: string }>(items: readonly T[]): { section: string; items: T[] }[] {
  const out: { section: string; items: T[] }[] = [];
  for (const i of items) {
    const s = i.section ?? "";
    const g = out.find((x) => x.section === s);
    if (g) g.items.push(i);
    else out.push({ section: s, items: [i] });
  }
  return out;
}

/** "3 days late" / "due Jan 15": whole days between a due day and today, both YYYY-MM-DD; an item late today says "Late". */
export function lateText(dueDate: string | null, today: string): string {
  const n = dueDate ? Math.round((Date.parse(today) - Date.parse(dueDate)) / 86_400_000) : 0;
  return n > 0 ? `${n} ${n === 1 ? "day" : "days"} late` : "Late";
}

/** "due Jan 15" for a due day (YYYY-MM-DD). */
export function dueText(dueDate: string): string {
  const [y, m, d] = dueDate.split("-").map(Number);
  return `due ${new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}

/** "Due in 2 business days" for the editor. */
export function dueDaysLabel(days: number | null | undefined): string {
  if (days === null || days === undefined) return "No due date";
  if (days === 0) return "Due the day it's added";
  return `Due in ${days} business ${days === 1 ? "day" : "days"}`;
}

export const DUE_DAY_CHOICES = [0, 1, 2, 3, 5, 10, 15, 20] as const;

// --- Checks -----------------------------------------------------------------------

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const posInt = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);
const KEY_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;

/** A new item key not in `taken`. */
export function newItemKey(taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let i = 1; ; i++) {
    const k = `i${i}`;
    if (!used.has(k)) return k;
  }
}

/**
 * 1.40.0: text pasted from a document, an email or a sheet as item titles, one per line: blank lines are left out,
 * and so is what marked each line there (a bullet, a number, a tick box). One line is nobody's list.
 */
export function pastedItems(text: string): string[] {
  return text
    .split(/\r\n|[\r\n\u2028\u2029]/)
    .map((l) =>
      l
        .replace(/[\s\u00a0]+/g, " ")
        .trim()
        // Markers can stack: "- [ ] Order the laptop", "1. ☐ Order the laptop".
        .replace(/^(?:(?:[-*+•◦▪‣–—·o]|\(?\d{1,3}[.)]|\(?[a-z][.)]|\[[ xX✓✔]?\]|[☐☑☒✓✔□])\s+)+/, "")
        .trim()
        .slice(0, CHECKLIST_LIMITS.itemTitle)
        .trim()
    )
    .filter((l) => /[\p{L}\p{N}]/u.test(l));
}

/** `list` with the entry at `from` at `to` (0-based, kept inside the list). */
export function moveTo<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const [it] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, it);
  return out;
}

/** Check a template body (create, or an update merged over the stored one). */
export function checkTemplateInput(raw: unknown): Checked<HdChecklistTemplateInput> {
  if (!isObj(raw)) return { ok: false, error: "Send the checklist as { name, items, request_type_ids }." };
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) return { ok: false, error: "Give the checklist a name." };
  if (name.length > CHECKLIST_LIMITS.name) return { ok: false, error: `Keep the name under ${CHECKLIST_LIMITS.name} characters.` };
  if (!Array.isArray(raw.items)) return { ok: false, error: "Add at least one item." };
  if (raw.items.length === 0) return { ok: false, error: "Add at least one item." };
  if (raw.items.length > CHECKLIST_LIMITS.items) return { ok: false, error: `A checklist holds up to ${CHECKLIST_LIMITS.items} items.` };
  const items: HdChecklistTemplateItem[] = [];
  const keys = new Set<string>();
  const rawKeys = raw.items.map((x) => (isObj(x) && typeof x.key === "string" ? x.key : ""));
  for (const [i, r] of raw.items.entries()) {
    const where = `Item ${i + 1}`;
    if (!isObj(r)) return { ok: false, error: `${where} must be an object.` };
    const title = typeof r.title === "string" ? r.title.trim().replace(/\s+/g, " ") : "";
    if (!title) return { ok: false, error: `${where} needs a title.` };
    if (title.length > CHECKLIST_LIMITS.itemTitle) return { ok: false, error: `${where} is longer than ${CHECKLIST_LIMITS.itemTitle} characters.` };
    let key = typeof r.key === "string" && KEY_RE.test(r.key) ? r.key : "";
    if (!key || keys.has(key)) key = newItemKey([...keys, ...rawKeys]);
    keys.add(key);
    const item: HdChecklistTemplateItem = { key, title };
    if (r.required === true) item.required = true;
    else if (r.required !== undefined && r.required !== false && r.required !== null) return { ok: false, error: `${where}: Required is yes or no.` };
    if (r.team_id !== undefined && r.team_id !== null && r.team_id !== 0) {
      const t = posInt(r.team_id);
      if (!t) return { ok: false, error: `${where}: pick the team that owns it.` };
      item.team_id = t;
    }
    if (r.due_days !== undefined && r.due_days !== null && r.due_days !== "") {
      const d = r.due_days;
      if (typeof d !== "number" || !Number.isInteger(d) || d < 0 || d > CHECKLIST_LIMITS.dueDays) {
        return { ok: false, error: `${where}: the due date is 0 to ${CHECKLIST_LIMITS.dueDays} business days after it's added.` };
      }
      item.due_days = d;
    }
    if (r.section !== undefined && r.section !== null) {
      const sec = typeof r.section === "string" ? r.section.trim().replace(/\s+/g, " ") : null;
      if (sec === null || sec.length > CHECKLIST_LIMITS.section) return { ok: false, error: `${where}: keep the section's name under ${CHECKLIST_LIMITS.section} characters.` };
      if (sec) item.section = sec;
    }
    if (r.assign !== undefined && r.assign !== null) {
      const a = r.assign;
      const uid = isObj(a) && a.kind === "user" ? posInt(a.user_id) : null;
      if (uid) item.assign = { kind: "user", user_id: uid };
      else if (isObj(a) && a.kind === "request_owner") item.assign = { kind: "request_owner" };
      else return { ok: false, error: `${where}: choose the person who does it.` };
    }
    items.push(item);
  }
  // One section, one place: an item put back into an earlier section joins it.
  if (items.some((i) => i.section)) items.splice(0, items.length, ...bySection(items).flatMap((g) => g.items));
  // 1.20.14 (review fix): the length is checked before the list is walked, and duplicates go through a Set.
  const rts = new Set<number>();
  if (raw.request_type_ids !== undefined && raw.request_type_ids !== null) {
    if (!Array.isArray(raw.request_type_ids)) return { ok: false, error: "Request types are a list of ids." };
    if (raw.request_type_ids.length > CHECKLIST_LIMITS.requestTypes) return { ok: false, error: `Up to ${CHECKLIST_LIMITS.requestTypes} request types.` };
    for (const v of raw.request_type_ids) {
      const id = posInt(v);
      if (!id) return { ok: false, error: "Request types are a list of ids." };
      rts.add(id);
    }
  }
  return { ok: true, value: { name, items, request_type_ids: [...rts] } };
}

/** The `checklist_ids` of a workflow task, and since 1.43.0 of a rule, a macro or a recurring ticket (shape only; lib/helpdesk/checklists checks they exist). Undefined when none. */
export function checkTaskChecklistIds(raw: unknown, where: string, it = "a task"): Checked<number[] | undefined> {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (!Array.isArray(raw)) return { ok: false, error: `${where}: the checklists are a list of ids.` };
  // 1.20.14 (review fix): length first, duplicates through a Set.
  if (raw.length > CHECKLIST_LIMITS.perTask) return { ok: false, error: `${where}: ${it} adds up to ${CHECKLIST_LIMITS.perTask} checklists.` };
  const ids = new Set<number>();
  for (const v of raw) {
    const id = posInt(v);
    if (!id) return { ok: false, error: `${where}: the checklists are a list of ids.` };
    ids.add(id);
  }
  return { ok: true, value: ids.size ? [...ids] : undefined };
}
