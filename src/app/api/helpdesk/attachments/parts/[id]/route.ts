// PUT    /api/helpdesk/attachments/parts/[id]?offset=N   the next part's bytes
//        → { got } , or 201 { got, attachment } for the last one. A part out of
//        order: 409 with `got`, where the next one starts.
// DELETE /api/helpdesk/attachments/parts/[id]            give the upload up
// Only for the person who started it (./route.ts); 404 for anyone else.

import { NextResponse } from "next/server";
import { hdRateLimited, helpdeskGate, tooMany } from "@/lib/helpdesk/access";
import { UploadPartError, addPart, cancelUpload } from "@/lib/helpdesk/attachment-parts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("request");
  if (gate instanceof NextResponse) return gate;
  if (hdRateLimited(`hd-part:${gate.id}`, 600, 60_000)) return tooMany();
  const offset = Number(new URL(req.url).searchParams.get("offset") ?? NaN);
  try {
    const r = await addPart(gate.id, (await params).id, offset, req.body);
    return NextResponse.json(r, { status: r.attachment ? 201 : 200 });
  } catch (e) {
    if (e instanceof UploadPartError) return NextResponse.json({ error: e.message, ...(e.got !== undefined ? { got: e.got } : {}) }, { status: e.status });
    throw e;
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("request");
  if (gate instanceof NextResponse) return gate;
  await cancelUpload(gate.id, (await params).id);
  return NextResponse.json({ ok: true });
}
