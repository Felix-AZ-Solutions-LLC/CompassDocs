// POST /support/api/files/parts   { name, size } → 201 { upload, part_bytes }
//   Starts a customer's file that is too large to go with its message. Its
//   bytes go to ./[id]?offset=N in parts of part_bytes; the last part answers
//   the file's id, which the request or reply then names in `file_ids`
//   (lib/helpdesk/portal-uploads).
// Customer portal (1.29.7). A signed-in contact, same-origin; the portal's
// own largest size and number of files, a day's worth per contact and per
// network address, and the desk's kinds of file.

import { ipFrom } from "@/lib/audit";
import { portalGate } from "@/lib/helpdesk/portal";
import { portalJson, readSmallJson } from "@/lib/helpdesk/portal-http";
import { UploadPartError, startUpload } from "@/lib/helpdesk/attachment-parts";
import { portalUploadLimited, portalUploader } from "@/lib/helpdesk/portal-uploads";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await portalGate(req, { write: true });
  if (gate instanceof Response) return gate;
  const ip = ipFrom(req) ?? "unknown";
  if (portalUploadLimited(gate.contact.id, ip)) return portalJson({ error: "Too many files at once. Wait a while and try again." }, 429);
  const b = await readSmallJson(req, 4096);
  if (!b) return portalJson({ error: "Say the file's name and size." }, 400);
  try {
    return portalJson(await startUpload(await portalUploader(gate.contact.id, gate.settings, ip), b.name, b.size), 201);
  } catch (e) {
    if (e instanceof UploadPartError) return portalJson({ error: e.message }, e.status);
    throw e;
  }
}
