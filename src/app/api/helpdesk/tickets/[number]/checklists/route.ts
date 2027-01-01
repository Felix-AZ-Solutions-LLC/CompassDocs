// GET  /api/helpdesk/tickets/[number]/checklists → { checklists, can_edit, can_remove, templates }
// POST /api/helpdesk/tickets/[number]/checklists   { template_id } → the same, with the template's
//      copy added (by hand). 409 when it is already on the ticket or the ticket holds the most it
//      may. 1.43.0: or { macro_id }: the checklists of a macro the agent just used in the reply box
//      (lib/helpdesk/macros addMacroChecklistsAs). Audited (helpdesk.checklist.added); the timeline says who added it.
// Helpdesk 1.19.2 (agent W3, lib/helpdesk/checklists). Agents who work the ticket only: a
// requester, CC or portal customer gets 404 like any ticket outside their queues.

import { NextResponse } from "next/server";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { badRequest, loadTicketFor } from "@/lib/helpdesk/routes";
import { addChecklistAs, ChecklistError, checklistsEditable, ticketChecklistView } from "@/lib/helpdesk/checklists";
import { addMacroChecklistsAs } from "@/lib/helpdesk/macros";
import { offeredChecklistCard } from "@/lib/helpdesk/claude/chats";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ number: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const found = await loadTicketFor(gate, (await params).number, "work");
  if (found instanceof NextResponse) return found;
  return NextResponse.json(await ticketChecklistView(gate, found.ticket));
}

export async function POST(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const found = await loadTicketFor(gate, (await params).number, "work");
  if (found instanceof NextResponse) return found;
  const t = found.ticket;
  if (!checklistsEditable(t)) return NextResponse.json({ error: t.merged_into ? "This ticket was merged. Add the checklist to the ticket it joined." : "This ticket is closed." }, { status: 409 });
  const b = await readJson(req, 1024);
  if (b?.macro_id !== undefined) {
    const macroId = typeof b.macro_id === "number" && Number.isInteger(b.macro_id) && b.macro_id > 0 ? b.macro_id : null;
    if (!macroId) return badRequest("Choose a macro.");
    const added = await addMacroChecklistsAs(gate, t, macroId);
    if (!added) return NextResponse.json({ error: "Macro not found." }, { status: 404 });
    for (const name of added) {
      await audit({ actor: actorFrom(gate), action: "helpdesk.checklist.added", targetType: "helpdesk_ticket", targetId: t.id, targetLabel: `${ticketRef(t)} ${t.subject}`.slice(0, 200), details: { number: t.number, checklist: name, macro_id: macroId }, ip: ipFrom(req) });
    }
    return NextResponse.json(await ticketChecklistView(gate, t), { status: 201 });
  }
  const templateId = typeof b?.template_id === "number" && Number.isInteger(b.template_id) && b.template_id > 0 ? b.template_id : null;
  if (!templateId) return badRequest("Choose a checklist.");
  try {
    // 1.20.0: added from a Claude in the desk suggestion, audited so. 1.20.14: through the library's
    // addChecklistAs, which Claude's tools share; marked "via Claude in the desk" only when { card_id }
    // is this agent's offered card for this template on this ticket (review fix: a bare via is ignored).
    const fromCard = await offeredChecklistCard(gate.id, b?.card_id, { action: "add", ticketId: t.id, templateId });
    await addChecklistAs(gate, t, templateId, { ip: ipFrom(req), ...(fromCard ? { via: "claude_desk" as const } : {}) });
  } catch (e) {
    if (e instanceof ChecklistError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  return NextResponse.json(await ticketChecklistView(gate, t), { status: 201 });
}
