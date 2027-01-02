// POST   /api/helpdesk/admin/portal/hero  multipart { file } → { settings }
// DELETE /api/helpdesk/admin/portal/hero                   → { settings }
// GET    /api/helpdesk/admin/portal/hero                   → the picture, Help Center open or not (1.44.6, as the logo's)
//
// The Help Center's hero image (1.23.0, the front door), as the portal's
// logo works (/api/helpdesk/admin/portal/logo): the existing uploads store
// (lib/uploads); PNG, JPEG, GIF or WebP, identified by its bytes (never
// SVG), up to 4 MB. It shows under a fixed scrim, so text stays readable
// whatever the picture. Desk capability settings.manage. Audited as
// helpdesk.portal.help_centre_updated { changed: ["hero_image"] }.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { hdCapGate } from "@/lib/helpdesk/roles";
import { badRequest, notFound } from "@/lib/helpdesk/routes";
import { deleteUpload, isValidStoredName, readUpload, saveUpload, sniffImage } from "@/lib/uploads";
import { getHelpCentreSettings, saveHelpCentreSettings } from "@/lib/helpdesk/help-centre";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024;

async function record(req: Request, gate: SessionUser, removed: boolean) {
  await audit({
    actor: actorFrom(gate),
    action: "helpdesk.portal.help_centre_updated",
    targetType: "helpdesk_portal",
    targetLabel: "Customer portal Help Center",
    details: { changed: ["hero_image"], removed },
    ip: ipFrom(req),
  });
}

export async function GET() {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  const { hero_image: stored } = await getHelpCentreSettings();
  const buf = isValidStoredName(stored) ? await readUpload(stored).catch(() => null) : null;
  const img = buf && sniffImage(buf);
  if (!buf || !img) return notFound();
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": img.mime, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, no-store" },
  });
}

export async function POST(req: Request) {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  const declared = req.headers.get("content-length");
  if (declared === null || !/^\d+$/.test(declared)) return NextResponse.json({ error: "The request must state its size." }, { status: 411 });
  if (Number(declared) > MAX_BYTES + 256 * 1024) return NextResponse.json({ error: "Hero images are limited to 4 MB." }, { status: 413 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return badRequest("Expected a file upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return badRequest("No file provided.");
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Hero images are limited to 4 MB." }, { status: 413 });
  const buf = Buffer.from(await file.arrayBuffer());
  const img = sniffImage(buf);
  if (!img) return NextResponse.json({ error: "Use a PNG, JPEG, GIF or WebP image." }, { status: 415 });
  const stored = await saveUpload(buf, img.ext);
  const before = await getHelpCentreSettings();
  const { settings } = await saveHelpCentreSettings({ ...before, hero_image: stored });
  if (before.hero_image && before.hero_image !== stored) await deleteUpload(before.hero_image);
  await record(req, gate, false);
  return NextResponse.json({ settings });
}

export async function DELETE(req: Request) {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  const before = await getHelpCentreSettings();
  if (!before.hero_image) return NextResponse.json({ settings: before });
  const { settings } = await saveHelpCentreSettings({ ...before, hero_image: "" });
  await deleteUpload(before.hero_image);
  await record(req, gate, true);
  return NextResponse.json({ settings });
}
