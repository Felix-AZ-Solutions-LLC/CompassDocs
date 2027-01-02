// POST /api/helpdesk/attachments   multipart/form-data, field "file"
//   → 201 { attachment: HdAttachment } (unbound: name its id in the message
//   you post next, within a day). Size cap (Desk settings → Attachments) and
//   type allowlist in lib/helpdesk/attachments; images are identified by
//   their bytes. A file over 8 MB goes to ./parts instead: a request body
//   over 10 MB is cut short before it reaches a route.
// Helpdesk 1.19.0 (helpdesk.request: requesters and agents). 30 a minute,
// and a per-person quota (UPLOAD_QUOTA, lib/helpdesk/attachment-parts): files not yet on a message are
// capped by count and bytes over the last day, and so is everything one
// person uploads in a day. Over the unbound quota, the person's own
// unbound uploads older than six hours (abandoned drafts) are removed
// first; still over, 429.

import { NextResponse } from "next/server";
import { helpdeskGate, tooMany, uploadLimited } from "@/lib/helpdesk/access";
import { quotaRefusal } from "@/lib/helpdesk/attachment-parts";
import { refusalResponse } from "@/lib/attachment-files";
import { AttachmentRejectedError, attachmentMaxBytes, saveHelpdeskAttachment, tooLargeSentence } from "@/lib/helpdesk/attachments";
import { badRequest } from "@/lib/helpdesk/routes";

export const dynamic = "force-dynamic";

const quotaResponse = (error: string) => NextResponse.json({ error }, { status: 429 });

export async function POST(req: Request) {
  const gate = await helpdeskGate("request");
  if (gate instanceof NextResponse) return gate;
  if (uploadLimited(gate.id)) return tooMany();
  const len = Number(req.headers.get("content-length") || 0);
  const max = await attachmentMaxBytes();
  if (len > max + 64 * 1024) return NextResponse.json({ error: tooLargeSentence(max) }, { status: 413 });
  // Before the body is read: a person over quota costs no disk or memory.
  const early = await quotaRefusal(gate.id, 0);
  if (early) return quotaResponse(early);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return badRequest("Send the file as multipart form data.");
  }
  const file = form.get("file");
  if (!file || typeof file === "string") return badRequest("Choose a file.");
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    if (buf.length > max) return NextResponse.json({ error: tooLargeSentence(max) }, { status: 413 });
    const late = await quotaRefusal(gate.id, buf.length);
    if (late) return quotaResponse(late);
    const attachment = await saveHelpdeskAttachment({ buf, filename: file.name || "file", mime: file.type, userId: gate.id });
    return NextResponse.json({ attachment }, { status: 201 });
  } catch (e) {
    if (e instanceof AttachmentRejectedError) return NextResponse.json({ error: e.message }, { status: 415 });
    return refusalResponse(e);
  }
}
