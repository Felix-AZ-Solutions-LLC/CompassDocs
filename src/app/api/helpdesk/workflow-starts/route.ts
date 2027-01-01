// GET  /api/helpdesk/workflow-starts?requester_id=   → HdDeskStartOptions
//        what the caller may start on the desk with no ticket first (lib/helpdesk/workflow-desk-start):
//        each workflow with its questions, prefilled for the requester (default: the caller; never a
//        directory value hidden from the caller), and the last requests they started one on.
//        400 when the requester can't use Get help.
// POST /api/helpdesk/workflow-starts   { workflow_id, request_type_id, requester_id?, answers?, subject?, body?,
//        attachments?, client_start_id }   make the request and start its workflow → 201 HdDeskStartResult, or 200
//        for a repeat of the same client_start_id (`duplicate: true`, nothing done twice).
//        400 a missing or wrong answer, no title where there are no questions, a requester who can't
//        use Get help; 403 not in a group that can start it (read again in the start's own
//        transaction); 409 { code: "request_type_unavailable" } unpublished or relinked meanwhile.
//        Audited helpdesk.workflow_run.started (mode "desk").
// Helpdesk 1.41.0. Anyone with a desk role whom a list names, and desk Admins (lib/helpdesk/workflow-starters);
// else 403. POST: 30 a minute per person, with the ticket's own start.

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { hdRateLimited, helpdeskGate, readJson, tooMany } from "@/lib/helpdesk/access";
import { badRequest, originOf } from "@/lib/helpdesk/routes";
import { deskStartOptions, startWorkflowFromDesk } from "@/lib/helpdesk/workflow-desk-start";
import { mayStartOnDesk, starterOf } from "@/lib/helpdesk/workflow-starters";

export const dynamic = "force-dynamic";

async function gateFor() {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  return mayStartOnDesk(await starterOf(gate)) ? gate : NextResponse.json({ error: "You're not in a group that can start workflows on the desk." }, { status: 403 });
}

export async function GET(req: Request) {
  const gate = await gateFor();
  if (gate instanceof NextResponse) return gate;
  const raw = new URL(req.url).searchParams.get("requester_id");
  const id = raw ? Number(raw) : gate.id;
  const r = Number.isInteger(id) && id > 0 ? await deskStartOptions(gate, id) : null;
  return r?.ok ? NextResponse.json(r.options) : badRequest(r ? r.error : "Choose who it is for.");
}

export async function POST(req: Request) {
  const gate = await gateFor();
  if (gate instanceof NextResponse) return gate;
  if (hdRateLimited(`hd-wf-start:${gate.id}`, 30, 60_000)) return tooMany();
  const b = await readJson(req, 256 * 1024);
  if (!b) return badRequest("Send the workflow and its answers as JSON.");
  const out = await startWorkflowFromDesk(gate, b, { origin: originOf(req), ip: ipFrom(req) });
  if (!out.ok) return NextResponse.json({ error: out.error, ...(out.code ? { code: out.code } : {}) }, { status: out.status });
  return NextResponse.json(out.result, { status: out.result.duplicate ? 200 : 201 });
}
