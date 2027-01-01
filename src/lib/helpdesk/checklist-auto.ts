// Helpdesk 1.43.0: a checklist added by a rule, a macro or a recurring ticket
// (request types and workflow tasks have added them since 1.19.2). Each keeps
// `checklist_ids`; this is the one place that checks them when the rule, macro
// or schedule is saved, says what uses a checklist, and adds them to a ticket.
// Server-only.

import "server-only";
import { logEvent } from "../log";
import { hq, withTx, type HdQueryable } from "./db-core";
import { addChecklistTx, type ChecklistActor } from "./checklists";
import { CHECKLIST_LIMITS, checkTaskChecklistIds, type HdChecklistSource } from "./checklists-shared";

/** What can hold `checklist_ids` here, as a sentence starts it. */
export type ChecklistAdder = "rule" | "macro" | "recurring";
const WHAT: Record<ChecklistAdder, { it: string; This: string }> = {
  rule: { it: "a rule", This: "This rule" },
  macro: { it: "a macro", This: "This macro" },
  recurring: { it: "a recurring ticket", This: "This recurring ticket" },
};

/** The shape of `checklist_ids` in a body: a list of ids (undefined when none). */
export function checklistIdsField(raw: unknown, by: ChecklistAdder): { ok: true; value: number[] | undefined } | { ok: false; error: string } {
  return checkTaskChecklistIds(raw, "Checklists", WHAT[by].it);
}

/** The checklists named exist and are published. The sentence when not; null when fine. */
export async function checklistIdsRefusal(ids: readonly number[] | null | undefined, by: ChecklistAdder): Promise<string | null> {
  if (!ids?.length) return null;
  const found = await hq<{ id: number; name: string; published: number }>("SELECT id, name, published FROM hd_checklist_templates WHERE id = ANY($1::int[])", [ids]);
  if (ids.some((id) => !found.some((f) => f.id === id))) return `${WHAT[by].This} adds a checklist that no longer exists. Take it off, or pick another.`;
  const draft = found.find((f) => f.published !== 1);
  return draft ? `The checklist "${draft.name}" is still a draft. Publish it in Desk settings → Checklists first, or pick another.` : null;
}

/** …and are in `dept` (null = All departments) or in All departments, as everything else a rule or macro names. */
export async function checklistDeptRefusal(dept: number | null, ids: readonly number[] | null | undefined, by: ChecklistAdder): Promise<string | null> {
  if (!ids?.length) return null;
  const bad = await hq<{ name: string; desk_department_id: number }>(
    "SELECT name, desk_department_id FROM hd_checklist_templates WHERE id = ANY($1::int[]) AND desk_department_id IS NOT NULL AND desk_department_id IS DISTINCT FROM $2::int ORDER BY name",
    [ids, dept]
  );
  if (!bad.length) return null;
  const { deskDepartmentName } = await import("./desk-departments");
  const { ALL_DESK_DEPARTMENTS_LABEL } = await import("./desk-departments-shared");
  const all = ALL_DESK_DEPARTMENTS_LABEL.toLowerCase();
  return `The checklist ${bad[0].name} is in the ${await deskDepartmentName(bad[0].desk_department_id)} desk department, so ${WHAT[by].This.toLowerCase()} can't add it. Pick a checklist of ${
    dept === null ? all : `${await deskDepartmentName(dept)} or of ${all}`
  }.`;
}

/** The names of these checklists, in the order given ("a deleted checklist" for one that is gone). */
export async function checklistNames(ids: readonly number[] | null | undefined): Promise<string[]> {
  if (!ids?.length) return [];
  const names = new Map((await hq<{ id: number; name: string }>("SELECT id, name FROM hd_checklist_templates WHERE id = ANY($1::int[])", [ids])).map((r) => [r.id, r.name]));
  return ids.map((id) => names.get(id) ?? "a deleted checklist");
}

export interface ChecklistUse {
  by: ChecklistAdder;
  id: number;
  name: string;
  /** A personal macro: named only to its owner. */
  personal: boolean;
  ids: number[];
  /** Only in changes waiting to be published, or in something not published yet. */
  draft: boolean;
}

/** Every rule, macro and recurring ticket that adds a checklist (live and in a waiting draft). */
export async function checklistUses(): Promise<ChecklistUse[]> {
  const list = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x)) : []);
  const [rules, macros, recurring] = await Promise.all([
    hq<{ id: number; name: string; ids: unknown; draft: unknown; published: number }>(
      "SELECT id, name, actions->'checklist_ids' AS ids, draft->'actions'->'checklist_ids' AS draft, published FROM hd_automations WHERE actions ? 'checklist_ids' OR draft->'actions' ? 'checklist_ids' ORDER BY name"
    ),
    hq<{ id: number; name: string; ids: unknown; owner_id: number | null }>(
      "SELECT id, title AS name, actions->'checklist_ids' AS ids, owner_id FROM hd_macros WHERE actions ? 'checklist_ids' ORDER BY title"
    ),
    hq<{ id: number; name: string; ids: number[]; draft: unknown; published: number }>(
      "SELECT id, subject AS name, checklist_ids AS ids, draft->'checklist_ids' AS draft, published FROM hd_recurring WHERE cardinality(checklist_ids) > 0 OR draft ? 'checklist_ids' ORDER BY subject"
    ),
  ]);
  const out: ChecklistUse[] = [];
  const add = (by: ChecklistAdder, r: { id: number; name: string }, ids: number[], draft: boolean, personal = false) => {
    if (ids.length) out.push({ by, id: r.id, name: r.name, personal, ids, draft });
  };
  for (const r of rules) {
    add("rule", r, list(r.ids), r.published !== 1);
    add("rule", r, list(r.draft).filter((x) => !list(r.ids).includes(x)), true);
  }
  for (const m of macros) add("macro", m, list(m.ids), false, m.owner_id !== null);
  for (const r of recurring) {
    add("recurring", r, list(r.ids), r.published !== 1);
    add("recurring", r, list(r.draft).filter((x) => !list(r.ids).includes(x)), true);
  }
  return out;
}

/** "Rule Laptop setup", "Macro Return a laptop", "A personal macro", "Recurring ticket Monthly check". */
export function checklistUseInWords(u: Pick<ChecklistUse, "by" | "name" | "personal">): string {
  if (u.by === "macro") return u.personal ? "A personal macro" : `Macro ${u.name}`;
  return `${u.by === "rule" ? "Rule" : "Recurring ticket"} ${u.name}`;
}

/**
 * Add these checklists to a ticket on behalf of a rule, a macro or a recurring ticket. One
 * already there stays as it is. Answers the names it added, and in `skipped` what it couldn't,
 * in words. Nothing is refused: a checklist deleted or unpublished since is skipped.
 *
 * `once` (a rule): a checklist this rule added before and an agent took off again is not put
 * back on the next change to the ticket.
 */
export async function addAutoChecklists(
  ticketId: number,
  ids: readonly number[] | null | undefined,
  o: { source: HdChecklistSource; source_ref: string; byLine: string; actor?: ChecklistActor | null; once?: boolean; now?: Date; client?: HdQueryable }
): Promise<{ added: string[]; skipped: string[] }> {
  const added: string[] = [];
  const skipped: string[] = [];
  if (!ids?.length) return { added, skipped };
  const run = async (client: HdQueryable) => {
    const t = (await hq<{ status: string; merged_into: number | null }>("SELECT status, merged_into FROM hd_tickets WHERE id = $1 AND deleted_at IS NULL FOR UPDATE", [ticketId], client))[0];
    if (!t || t.status === "closed" || t.merged_into) return;
    for (const id of ids.slice(0, CHECKLIST_LIMITS.perTask)) {
      if (o.once) {
        const before = await hq("SELECT 1 FROM hd_checklist_auto_adds WHERE ticket_id = $1 AND source = $2 AND source_ref = $3 AND template_id = $4", [ticketId, o.source, o.source_ref, id], client);
        if (before.length) continue;
      }
      const r = await addChecklistTx(client, ticketId, id, o.actor ?? null, { source: o.source, source_ref: o.source_ref, byLine: o.byLine, now: o.now });
      if (!r) skipped.push("couldn't add a checklist: it was deleted or is still a draft");
      // (A full ticket already has its own line saying so.)
      else if (!r.already && !r.full) added.push(r.name);
      if (r && o.once) {
        await client.query("INSERT INTO hd_checklist_auto_adds (ticket_id, source, source_ref, template_id) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [ticketId, o.source, o.source_ref, id]);
      }
    }
  };
  if (o.client) await run(o.client);
  else await withTx(run);
  if (skipped.length) logEvent("info", "helpdesk.checklist_not_added", { ticket_id: ticketId, source: o.source, ref: o.source_ref });
  return { added, skipped };
}
