// POST /api/helpdesk/attachments/parts   { name, size } → 201 { upload, part_bytes }
//   Starts a file too large for one request (over 8 MB). Send its bytes to
//   ./[id]?offset=N in parts of part_bytes; the last part answers the
//   attachment (lib/helpdesk/attachment-parts). helpdesk.request, and the
//   same size cap, kinds of file, rate and quota as a small one.

import { NextResponse } from "next/server";
import { helpdeskGate, readJson, tooMany, uploadLimited } from "@/lib/helpdesk/access";
import { UploadPartError, startUpload } from "@/lib/helpdesk/attachment-parts";
import { badRequest } from "@/lib/helpdesk/routes";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await helpdeskGate("request");
  if (gate instanceof NextResponse) return gate;
  if (uploadLimited(gate.id)) return tooMany();
  const b = await readJson(req, 4096);
  if (!b) return badRequest("Say the file's name and size.");
  try {
    return NextResponse.json(await startUpload(gate.id, b.name, b.size), { status: 201 });
  } catch (e) {
    if (e instanceof UploadPartError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
