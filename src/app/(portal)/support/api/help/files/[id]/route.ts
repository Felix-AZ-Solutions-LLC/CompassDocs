// GET /support/api/help/files/[id]   a file a public help centre article
//   carries (its attachment list, an image, or a ::video's source and
//   poster in its body).
// Customer portal help centre (Helpdesk 1.19.4, C3). Public while the
// help centre is on; the file's own document must pass the help centre's
// rule (lib/helpdesk/help-centre publicArticleScope), else 404 like a file
// that does not exist. The four sniffed image types and videos inline,
// everything else as a download; always nosniff and a sandboxing CSP.
// Byte ranges (206 with Content-Range, 416 past the end) as the app's own
// attachment route serves them: Safari and iOS refuse to play a video
// without them.

import { helpCentreFile } from "@/lib/helpdesk/help-centre";
import { portalNotFound } from "@/lib/helpdesk/portal";
import { portalView } from "@/lib/helpdesk/portal-preview";
import { previewAsked, servePreview } from "@/lib/file-preview";
import { serveFile } from "@/lib/attachment-files";
import { uploadExists } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const raw = (await params).id;
  const id = /^\d{1,10}$/.test(raw) ? Number(raw) : 0;
  const file = await helpCentreFile(id, { portal: (await portalView()).settings });
  if (!file || !(await uploadExists(file.stored_name))) return portalNotFound();
  // 1.29.8: ?preview=1 shows it in a tab (lib/file-preview).
  const ask = previewAsked(req);
  const preview = ask ? (await servePreview(req, file, ask)).res : null;
  if (preview) return preview;
  // The app's own serving (lib/attachment-files): a file replaced behind its address is never served from an old copy.
  return serveFile(req, file, { "Content-Security-Policy": "default-src 'none'; sandbox" })?.res ?? portalNotFound();
}
