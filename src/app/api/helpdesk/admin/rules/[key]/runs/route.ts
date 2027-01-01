// GET /api/helpdesk/admin/rules/[key]/runs   → RuleRunsAnswer (lib/helpdesk/rules-page-shared)
// What one rule did in the last 30 days, newest first, 50 at most: when, on which ticket, what held
// and what it couldn't do. `key`: "a12" an automation, "r3" an assignment rule. Only tickets the
// caller can work are named; the rest are a number (`hidden`). 1.44.0. Who sees the rule on the Rules
// page sees its history (404 otherwise).

import { NextResponse } from "next/server";
import { ruleRunsFor, rulesGate } from "@/lib/helpdesk/rules-page";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  const v = await rulesGate();
  if (v instanceof NextResponse) return v;
  const r = await ruleRunsFor(v, (await ctx.params).key);
  return r ? NextResponse.json(r) : NextResponse.json({ error: "Rule not found." }, { status: 404 });
}
