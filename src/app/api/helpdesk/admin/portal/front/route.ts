// GET /api/helpdesk/admin/portal/front → { settings, calendars, status }
// PUT /api/helpdesk/admin/portal/front  FrontDoorSettings → the same
//
// Desk settings → Customer portal → Contact & status (1.23.0, the front
// door): what "Talk to us" offers (an email, a phone, hours, a business
// calendar for "Open now", an urgent line, a reply time) and the status
// line (off, a link with a manual state, or a public status.json read
// server-side with the manual state as its fallback). Everything empty or
// off by default. `status` is the line as the portal would show it now.
// A field that can't be kept (an email, phone or address that doesn't
// parse) is a 400 { error, code: "invalid_fields", fields: { name: sentence } }
// and nothing is saved. Desk capability settings.manage. Audited as
// helpdesk.portal.contact_updated with { changed }.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { readJson } from "@/lib/helpdesk/access";
import { hdCapGate } from "@/lib/helpdesk/roles";
import { badRequest } from "@/lib/helpdesk/routes";
import { cleanFrontDoor, frontDoorFieldErrors, getFrontDoor, saveFrontDoor, statusLine, type FrontDoorSettings } from "@/lib/helpdesk/help-front";

export const dynamic = "force-dynamic";

async function view(settings: FrontDoorSettings) {
  const { listCalendars } = await import("@/lib/helpdesk/calendars");
  const calendars = (await listCalendars().catch(() => [])).map((c) => ({ id: c.id, name: c.name, timezone: c.timezone }));
  return { settings, calendars, status: await statusLine(settings).catch(() => null) };
}

export async function GET() {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json(await view(await getFrontDoor()));
}

export async function PUT(req: Request) {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  const b = await readJson(req, 16 * 1024);
  if (!b) return badRequest("Send the settings as JSON.");
  // Nothing typed is erased quietly: a field that can't be kept is a 400 naming it, shown beside the box.
  const fields: Record<string, string> = { ...frontDoorFieldErrors(b) };
  const sent = cleanFrontDoor(b);
  if (sent.status.mode === "auto" && !sent.status.api_url && !fields.api_url) fields.api_url = "Add the status page's status.json address, or use a manual state.";
  if (Object.keys(fields).length) {
    return NextResponse.json({ error: Object.values(fields)[0], code: "invalid_fields", fields }, { status: 400 });
  }
  if (sent.contact.calendar_id) {
    const { getCalendar } = await import("@/lib/helpdesk/calendars");
    if (!(await getCalendar(sent.contact.calendar_id).catch(() => undefined))) sent.contact.calendar_id = null;
  }
  const { settings, changed } = await saveFrontDoor(sent);
  if (changed.length) {
    await audit({
      actor: actorFrom(gate),
      action: "helpdesk.portal.contact_updated",
      targetType: "helpdesk_portal",
      targetLabel: "Customer portal Help Center",
      details: { changed, ...(changed.includes("status") ? { status_mode: settings.status.mode, state: settings.status.state } : {}) },
      ip: ipFrom(req),
    });
  }
  return NextResponse.json(await view(settings));
}
