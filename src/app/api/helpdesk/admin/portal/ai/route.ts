// GET /api/helpdesk/admin/portal/ai → { settings, state, month, provider, plan }
// PUT /api/helpdesk/admin/portal/ai  PortalAiSettings → the same
//
// Desk settings → Customer portal → AI answers (1.23.0, the front door):
// the Help Center's assistant for requesters. Off by default. A monthly cap
// in US dollars of its own, which must sit within the plan's AI allowance
// on a CompassDocs Cloud workspace with a plan (its spending also counts
// there, as feature "portal"). The disclaimer under every answer (empty:
// the default), and whether New request starts from a description the
// assistant sorts. `provider` says whether an AI provider is set (Settings
// → AI): without one the switch can be on but nothing answers. Desk
// capability settings.manage. Audited as helpdesk.portal.ai_updated.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { readJson } from "@/lib/helpdesk/access";
import { hdCapGate } from "@/lib/helpdesk/roles";
import { badRequest } from "@/lib/helpdesk/routes";
import { cleanPortalAi, getPortalAi, portalAiMonth, portalAiState, portalPlanAllowance, savePortalAi, type PortalAiSettings } from "@/lib/helpdesk/help-front";

export const dynamic = "force-dynamic";

async function view(settings: PortalAiSettings) {
  const { aiAvailable } = await import("@/lib/ai-config");
  const [state, month, provider, allowance] = await Promise.all([portalAiState({ ai: settings }), portalAiMonth(), aiAvailable().catch(() => false), portalPlanAllowance()]);
  return { settings, state, month, provider, plan: { allowance_usd: allowance } };
}

export async function GET() {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json(await view(await getPortalAi()));
}

export async function PUT(req: Request) {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  const b = await readJson(req, 8 * 1024);
  if (!b) return badRequest("Send the settings as JSON.");
  // A cleared cap is an error, never the default: the page says so beside the box.
  const capRaw = (b as Record<string, unknown>).cap_usd;
  const capNum = typeof capRaw === "number" ? capRaw : typeof capRaw === "string" && capRaw.trim() !== "" ? Number(capRaw) : NaN;
  if (!Number.isFinite(capNum) || capNum < 0) {
    return NextResponse.json({ error: "Enter a monthly cap in US dollars (0 or more).", field: "cap_usd" }, { status: 400 });
  }
  const sent = cleanPortalAi(b);
  if (sent.enabled && sent.cap_usd <= 0) return badRequest("Set a monthly cap above $0 before turning the assistant on.");
  const allowance = await portalPlanAllowance();
  if (allowance !== null && sent.cap_usd > allowance) {
    return badRequest(`The assistant's cap can't be more than the plan's monthly AI allowance ($${allowance.toFixed(2)}).`);
  }
  const { settings, changed } = await savePortalAi(sent);
  if (changed.length) {
    await audit({
      actor: actorFrom(gate),
      action: "helpdesk.portal.ai_updated",
      targetType: "helpdesk_portal",
      targetLabel: "Customer portal Help Center",
      details: {
        changed,
        ...(changed.includes("enabled") ? { enabled: settings.enabled } : {}),
        ...(changed.includes("cap_usd") ? { cap_usd: settings.cap_usd } : {}),
        ...(changed.includes("triage") ? { triage: settings.triage } : {}),
      },
      ip: ipFrom(req),
    });
  }
  return NextResponse.json(await view(settings));
}
