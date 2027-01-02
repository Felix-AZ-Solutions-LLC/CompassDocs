import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { readFormCapped } from "@/lib/body-reader";
import { mailOrigin } from "@/lib/workspace-origin";
import { importFromZip } from "@/lib/transfer";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_BYTES = 50 * 1024 * 1024; // 50 MB
const TOO_LARGE = "File is too large (max 50 MB).";

// Import documents from an export zip (or any zip of front-matter Markdown).
//
// Multipart fields: `file` (the zip) and, from 1.11.0 (H2), the optional
// `overwrite_policies` ('1' to also overwrite documents that require read
// confirmation, published or paused; anything else, or absent, leaves them
// unchanged and lists them in the result). The answer is the ImportResult,
// with `reconfirm_requested` (policies whose readers will be asked again)
// and `policies_skipped`. The run is one audit row (document.import: who,
// from where, with the box on or off, and the counts), and every decision
// an overwrite took is echoed beside it by transfer.ts.
export async function POST(req: Request) {
  const gate = await apiGuard("admin", "system.import");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const form = await readFormCapped(req, MAX_BYTES);
  if (form === "too-large") return NextResponse.json({ error: TOO_LARGE }, { status: 413 });
  if (!form) return NextResponse.json({ error: "Expected a file upload." }, { status: 400 });
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: TOO_LARGE }, { status: 413 });
  }

  const overwritePolicies = form.get("overwrite_policies") === "1";

  const buf = Buffer.from(await file.arrayBuffer());
  try {
    const result = await importFromZip(
      buf,
      { id: user.id, name: user.name || user.username },
      {
        overwritePolicies,
        origin: await mailOrigin(),
        audit: { actor: actorFrom(user), ip: ipFrom(req) },
      }
    );
    await audit({
      actor: actorFrom(user),
      action: "document.import",
      targetType: "system",
      targetId: null,
      targetLabel: file.name,
      details: {
        created: result.created,
        updated: result.updated,
        skipped: result.skipped,
        policies_skipped: result.policies_skipped,
        reconfirm_requested: result.reconfirm_requested,
        overwrite_policies: overwritePolicies,
        errors: result.errors.length,
      },
      ip: ipFrom(req),
    });
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json(
      { error: `Could not read the zip: ${e?.message || "invalid archive"}` },
      { status: 400 }
    );
  }
}
