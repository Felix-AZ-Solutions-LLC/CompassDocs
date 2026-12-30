import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { saveUpload, sniffImage } from "@/lib/uploads";
import { putLogoBack, removeLogo, setLogo, type RemovedLogo } from "@/lib/brand-logo";
import { LOGO_MAX_BYTES, LOGO_TOO_BIG, LOGO_TYPES, LOGO_WRONG_TYPE, logoProblem } from "@/lib/logo-rules";
import { openUndo, UNDO_EXPIRED } from "@/lib/undo-token";
import { fetchFavicon } from "@/lib/favicon";
import { audit, actorFrom, ipFrom } from "@/lib/audit";

export const dynamic = "force-dynamic";

// Workspace logo management: upload an image, or fetch a website's icon.
// Either way the image lands in the uploads volume and logo_url points at the
// public /api/brand/logo route (with a per-file cache-buster).

/** The body may carry the multipart envelope on top of the file itself. */
const MAX_BODY = LOGO_MAX_BYTES + 512 * 1024;

/** Is it really such a picture? By its first bytes, whatever the browser called it (an ICO starts 00 00 01 00). */
function pictureMime(buf: Buffer): string | null {
  const img = sniffImage(buf);
  if (img) return img.mime;
  return buf.length > 22 && buf.readUInt32BE(0) === 0x00000100 ? "image/x-icon" : null;
}

export async function POST(req: Request) {
  const gate = await apiGuard("admin", "workspace.branding_manage");
  if (gate instanceof NextResponse) return gate;

  // Both modes buffer the whole body, and nothing in front of the app caps
  // it, so the declared length is the cap: Node reads no further than it. A
  // body without one (chunked) is refused, as is one declared too big.
  const declared = req.headers.get("content-length");
  if (declared === null || !/^\d+$/.test(declared)) {
    return NextResponse.json({ error: "The request must state its size (a Content-Length header)." }, { status: 411 });
  }
  if (Number(declared) > MAX_BODY) return NextResponse.json({ error: LOGO_TOO_BIG }, { status: 413 });

  const contentType = req.headers.get("content-type") || "";

  // Mode 1: multipart upload of a logo image.
  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json({ error: "Expected a file upload." }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "No file provided." }, { status: 400 });
    }
    const problem = logoProblem(file);
    if (problem) return NextResponse.json({ error: problem }, { status: problem === LOGO_TOO_BIG ? 413 : 415 });
    const buf = Buffer.from(await file.arrayBuffer());
    const mime = pictureMime(buf);
    if (!mime) return NextResponse.json({ error: LOGO_WRONG_TYPE }, { status: 415 });
    const url = await setLogo(await saveUpload(buf, LOGO_TYPES[mime]), mime);
    await audit({ actor: actorFrom(gate), action: "branding.logo_uploaded", ip: ipFrom(req) });
    return NextResponse.json({ logo_url: url });
  }

  // Mode 2: JSON { site_url }, fetch that website's icon; or { undo }, the token Remove answered with (1.29.14).
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (body?.undo !== undefined) {
    const was = openUndo<RemovedLogo>(body.undo, "branding.logo", gate.id);
    if (!was) return NextResponse.json({ error: UNDO_EXPIRED }, { status: 409 });
    const url = await putLogoBack(was);
    if (url === null) return NextResponse.json({ error: "Another logo was chosen since." }, { status: 409 });
    await audit({ actor: actorFrom(gate), action: "branding.logo_uploaded", details: { undo: true }, ip: ipFrom(req) });
    return NextResponse.json({ logo_url: url });
  }
  const siteUrl = typeof body?.site_url === "string" ? body.site_url.trim() : "";
  let parsed: URL;
  try {
    parsed = new URL(siteUrl.includes("://") ? siteUrl : `https://${siteUrl}`);
  } catch {
    return NextResponse.json({ error: "Enter a valid website URL." }, { status: 400 });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return NextResponse.json({ error: "Enter a valid http(s) URL." }, { status: 400 });
  }

  const icon = await fetchFavicon(parsed.toString());
  if (!icon) {
    return NextResponse.json(
      { error: "Couldn't find a usable icon on that site — try uploading one instead." },
      { status: 422 }
    );
  }
  // fetchFavicon stored the file already; just point the settings at it.
  const url = await setLogo(icon.stored, icon.mime);

  await audit({
    actor: actorFrom(gate),
    action: "branding.logo_fetched",
    details: { site: parsed.origin },
    ip: ipFrom(req),
  });
  return NextResponse.json({ logo_url: url });
}

// Remove the logo, a stored one or an address elsewhere. 1.29.14: answers an `undo` token; the file is kept an hour for it (lib/brand-logo).
export async function DELETE(req: Request) {
  const gate = await apiGuard("admin", "workspace.branding_manage");
  if (gate instanceof NextResponse) return gate;

  const undo = await removeLogo(gate.id);
  await audit({ actor: actorFrom(gate), action: "branding.logo_removed", ip: ipFrom(req) });
  return NextResponse.json({ ok: true, ...(undo ? { undo } : {}) });
}
