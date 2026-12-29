// GET /support/api/hero   the Help Center hero's image (Desk settings →
//   Customer portal → Help Center → Hero), while the Help Center is open.
//   Public: it is on the home. Stored as an image the upload identified by
//   its bytes (PNG, JPEG, GIF or WebP); served with its sniffed type,
//   nosniff, as the portal's logo is.
// The Help Center's front door (1.23.0).

import { getHelpCentreSettings, helpCentreOpen } from "@/lib/helpdesk/help-centre";
import { portalNotFound } from "@/lib/helpdesk/portal";
import { portalView, viewCache } from "@/lib/helpdesk/portal-preview";
import { isValidStoredName, readUpload, sniffImage } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function GET() {
  const [hc, view] = await Promise.all([getHelpCentreSettings(), portalView()]);
  if (!(await helpCentreOpen({ hc, portal: view.settings })) || !hc.hero_image || !isValidStoredName(hc.hero_image)) return portalNotFound();
  let buf: Buffer;
  try {
    buf = await readUpload(hc.hero_image);
  } catch {
    return portalNotFound();
  }
  const img = sniffImage(buf);
  if (!img) return portalNotFound();
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": img.mime,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": viewCache(view),
    },
  });
}
