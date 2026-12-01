import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { setBrowserZone } from "@/lib/db";
import { validZone, zonePrefMode } from "@/lib/zone";

export const dynamic = "force-dynamic";

// The zone this person's browser is set to (components/BrowserZoneSync, on
// every page of the app and the desk). "Browser (automatic)", the default
// time zone choice (lib/zone), reads it, in the app and in emails written to
// them. Not a preference change, so any signed-in person may report it.
//
// `refresh` tells the page whether what it shows changed: only when the
// stored zone moved and this person follows their browser.
export async function POST(req: Request) {
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const tz = typeof body?.timezone === "string" ? body.timezone.trim() : "";
  if (!validZone(tz)) return NextResponse.json({ error: "Unknown time zone." }, { status: 400 });
  const changed = await setBrowserZone(gate.id, tz);
  return NextResponse.json({ ok: true, refresh: changed && zonePrefMode(gate.timezone) === "browser" });
}
