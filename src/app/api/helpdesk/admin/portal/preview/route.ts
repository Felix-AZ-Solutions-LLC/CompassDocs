// POST /api/helpdesk/admin/portal/preview
// 1.29.14: lets this browser look at the customer portal while it is off, for an hour
// (lib/helpdesk/portal-preview): a cookie of the portal's own, tied to the caller's session. Rights: those of the
// Customer portal page (settings.manage), asked again on every page. Nothing about the portal changes, so it isn't audited.

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, secureCookie } from "@/lib/auth";
import { hdCapGate } from "@/lib/helpdesk/roles";
import { PORTAL_PREVIEW_COOKIE, portalPreviewCookieOptions, startPortalPreview } from "@/lib/helpdesk/portal-preview";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set(PORTAL_PREVIEW_COOKIE, await startPortalPreview(session), portalPreviewCookieOptions(await secureCookie(req)));
  return res;
}
