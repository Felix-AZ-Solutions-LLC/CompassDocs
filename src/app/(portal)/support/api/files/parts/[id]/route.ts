// PUT    /support/api/files/parts/[id]?offset=N   the next part's bytes
//        → { got }, or 201 { got, attachment } for the last one. A part out
//        of order: 409 with `got`, where the next one starts.
// DELETE /support/api/files/parts/[id]            give the upload up
// Customer portal (1.29.7). Only the contact who started it (./route.ts);
// 404 for anyone else. 300 parts a minute per contact.

import { portalGate } from "@/lib/helpdesk/portal";
import { portalJson } from "@/lib/helpdesk/portal-http";
import { hdRateLimited } from "@/lib/helpdesk/access";
import { UploadPartError, addPart, cancelUpload } from "@/lib/helpdesk/attachment-parts";
import { portalUploader } from "@/lib/helpdesk/portal-uploads";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  const gate = await portalGate(req, { write: true });
  if (gate instanceof Response) return gate;
  if (hdRateLimited(`portal-part:${gate.contact.id}`, 300, 60_000)) return portalJson({ error: "Too many requests. Wait a moment and try again." }, 429);
  const offset = Number(new URL(req.url).searchParams.get("offset") ?? NaN);
  try {
    const r = await addPart(await portalUploader(gate.contact.id, gate.settings, null), (await params).id, offset, req.body);
    return portalJson(r, r.attachment ? 201 : 200);
  } catch (e) {
    if (e instanceof UploadPartError) return portalJson({ error: e.message, ...(e.got !== undefined ? { got: e.got } : {}) }, e.status);
    throw e;
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const gate = await portalGate(req, { write: true });
  if (gate instanceof Response) return gate;
  await cancelUpload(await portalUploader(gate.contact.id, gate.settings, null), (await params).id);
  return portalJson({ ok: true });
}
