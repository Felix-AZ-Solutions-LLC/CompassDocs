// GET /api/helpdesk/calendar/upcoming → HdUpcomingEvents
//       1.20.24 (lib/helpdesk/desk-calendar upcomingEvents; the rules in desk-calendar-upcoming-shared): the desk
//       top bar's upcoming-events pill and dropdown, and the Calendar rail icon's count of today's events left.
//       The events the caller may see on the Calendar page (their teams' and their own tickets'), not cancelled,
//       still to come in the next 14 calendar days in the caller's own time zone.
//   ?browser=America/Phoenix  1.39.3: the zone this browser is set to. Someone who follows their browser is answered in
//       it, also on the first page after signing in, before BrowserZoneSync has saved it.
// Agents (helpdesk.agent), licensed, as the Calendar page.

import { NextResponse } from "next/server";
import { helpdeskGate } from "@/lib/helpdesk/access";
import { upcomingEvents, viewerZone } from "@/lib/helpdesk/desk-calendar";
import { validZone } from "@/lib/zone";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const browser = new URL(req.url).searchParams.get("browser") ?? "";
  const data = await upcomingEvents(gate, { tz: await viewerZone(validZone(browser) ? { ...gate, browser_timezone: browser } : gate) });
  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}
