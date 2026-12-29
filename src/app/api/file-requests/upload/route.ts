// PUT /api/file-requests/upload   the assistant's own upload (add_file, how
//   "command"): the raw file as the body, the one-time token in
//   Authorization: Bearer cdu_… (a header, so no proxy's address log ever
//   holds it). POST takes the same, for curl --data-binary.
//   → { ok, added, size, message }
//
// No session: the token is the credential. It adds the one file it was made
// for to the one place it was made for, once, within ten minutes, as the
// person the connector acts for, whose rights are checked again now. It reads
// nothing: the answer carries only the name and size just sent (1.29.1,
// lib/file-requests).

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { FileRefused, readBody, tooLarge } from "@/lib/file-intake";
import { receiveFile, requesterOf } from "@/lib/file-receive";
import { requestByToken } from "@/lib/file-requests";
import { uploadTicketRateLimited } from "@/lib/rate-limit";
import { mailOrigin } from "@/lib/workspace-origin";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  const ip = ipFrom(req);
  if (uploadTicketRateLimited(ip || "anon")) return NextResponse.json({ error: "Too many attempts. Wait a minute and try again." }, { status: 429 });
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const r = await requestByToken("command", token);
  if (!r) return NextResponse.json({ error: "That upload command isn't valid. Ask for a new one with add_file." }, { status: 404 });
  try {
    const placed = await receiveFile(
      r,
      await requesterOf(r),
      async (max) => {
        const buf = await readBody(req, max);
        if (!buf) throw tooLarge(max);
        return { buf, filename: r.filename };
      },
      { source: "command", origin: await mailOrigin(), ip }
    );
    return NextResponse.json({ ok: true, added: placed.added, size: placed.size, message: "The file is in place. file_status has the details." });
  } catch (e) {
    if (e instanceof FileRefused) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

export const POST = PUT;
