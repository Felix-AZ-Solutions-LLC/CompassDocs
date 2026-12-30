import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { answer, jsonBody, notFound, pathId } from "@/lib/handbook-api";
import { featureEnabled } from "@/lib/ee";
import { handbookPeople, handbookPeopleCsv, remindHandbookPeople } from "@/lib/handbook-people";
import { HandbookError, HANDBOOK_ITEMS_MAX } from "@/lib/handbooks";

export const dynamic = "force-dynamic";

// Who confirmed a handbook as a whole, and who still has to (1.29.9;
// lib/handbook-people says whose names each person gets, and why).
//
//   GET ?show=waiting|confirmed&q= → HandbookPeople: up to 200 rows with the
//       counts and what the caller may do.
//   GET ?format=csv → everyone the caller sees, still to confirm first.
//       Audited as handbook.people_exported.
//   POST { user_ids? } → { reminded, skipped }: a reminder by bell and email
//       to those people, or to everyone who still has to. Once an hour per
//       person; for a lead, once per the reminder interval (429 with the
//       reason when one person was asked for). Audited as
//       handbook.people_reminded.
//
// Session only at the guard: who may is either-or (a permission, or leading
// a group), decided in the library. 402 without read confirmation, 404 for a
// handbook the caller can't open, 403 for one whose people they may not see,
// 409 when it asks nobody to confirm it.

type Ctx = { params: Promise<{ id: string }> };

async function licensed(): Promise<NextResponse | null> {
  if (await featureEnabled("policy_ack")) return null;
  return NextResponse.json({ error: "Read confirmations are not included in your license." }, { status: 402 });
}

export async function GET(req: Request, ctx: Ctx) {
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  const denied = await licensed();
  if (denied) return denied;
  const id = pathId((await ctx.params).id);
  if (!id) return notFound();
  const sp = new URL(req.url).searchParams;
  if (sp.get("format") === "csv") {
    try {
      const csv = await handbookPeopleCsv(gate, id, req);
      return new Response(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="handbook-${id}-confirmations.csv"`,
          "cache-control": "no-store",
        },
      });
    } catch (e) {
      if (e instanceof HandbookError) return NextResponse.json({ error: e.message }, { status: e.status });
      throw e;
    }
  }
  const show = sp.get("show");
  return answer(() => handbookPeople(gate, id, { show: show === "waiting" || show === "confirmed" ? show : undefined, q: sp.get("q") ?? "" }));
}

export async function POST(req: Request, ctx: Ctx) {
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  const denied = await licensed();
  if (denied) return denied;
  const id = pathId((await ctx.params).id);
  if (!id) return notFound();
  const b = await jsonBody(req);
  if ("denied" in b) return b.denied;
  const ids = (b.body as { user_ids?: unknown } | null)?.user_ids;
  if (
    ids !== undefined &&
    (!Array.isArray(ids) || ids.length < 1 || ids.length > HANDBOOK_ITEMS_MAX || ids.some((n) => typeof n !== "number" || !Number.isSafeInteger(n) || n <= 0 || n > 2147483647))
  ) {
    return NextResponse.json({ error: "'user_ids' must be up to 200 user ids." }, { status: 400 });
  }
  return answer(async () => {
    const { reminded, skipped } = await remindHandbookPeople(gate, id, ids ? [...new Set(ids as number[])] : null, req);
    return { reminded, skipped };
  });
}
