// Send one file to the desk (the composer, Get help): in one request up to
// 8 MB, in parts above that (lib/helpdesk/attachment-parts), a part that
// fails being sent again twice. Answers the attachment, or the status and
// the server's sentence. 1.29.0: `onProgress` moves for a small file too
// (lib/post-form), and `signal` stops the upload (the file was removed, or
// the page left). 1.29.7: uploadInParts is the same for any route that takes
// parts the same way (the customer portal's).

import { HD_PART_BYTES } from "@/lib/helpdesk/attachments-shared";
import type { HdAttachment } from "@/lib/helpdesk/types";
import { postForm } from "@/lib/post-form";

export type UploadResult = { ok: true; attachment: HdAttachment } | { ok: false; status: number; error: string };

const URL_ = "/api/helpdesk/attachments";
const TRIES = 3;

async function send(url: string, init: RequestInit): Promise<{ status: number; ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, init).catch(() => null);
  if (!res) return { status: 0, ok: false, data: {} };
  return { status: res.status, ok: res.ok, data: await res.json().catch(() => ({})) };
}

const failed = (r: { status: number; data: Record<string, unknown> }): UploadResult => ({
  ok: false,
  status: r.status,
  error: typeof r.data.error === "string" ? r.data.error : "",
});

export async function uploadHelpdeskFile(file: File, onProgress?: (percent: number) => void, signal?: AbortSignal): Promise<UploadResult> {
  if (file.size <= HD_PART_BYTES) {
    const body = new FormData();
    body.append("file", file);
    const r = await postForm(URL_, body, { signal, onProgress: (sent, all) => onProgress?.(Math.floor((sent / all) * 100)) });
    return r.ok && r.data.attachment ? { ok: true, attachment: r.data.attachment as HdAttachment } : failed(r);
  }
  return uploadInParts(`${URL_}/parts`, file, (sent) => onProgress?.(Math.floor((sent / file.size) * 100)), signal);
}

/** One file, part after part, to `parts` (POST { name, size }, then PUT ./[upload]?offset=N). `onSent`: how many of its bytes arrived. */
export async function uploadInParts(parts: string, file: File, onSent?: (bytes: number) => void, signal?: AbortSignal): Promise<UploadResult> {
  const start = await send(parts, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size }) });
  if (!start.ok || typeof start.data.upload !== "string") return failed(start);
  const url = `${parts}/${start.data.upload}`;
  let at = 0;
  let tries = 0;
  for (;;) {
    if (signal?.aborted) {
      void send(url, { method: "DELETE" });
      return { ok: false, status: 0, error: "" };
    }
    const r = await send(`${url}?offset=${at}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: file.slice(at, at + HD_PART_BYTES) });
    if (r.data.attachment) return { ok: true, attachment: r.data.attachment as HdAttachment };
    const got = typeof r.data.got === "number" ? r.data.got : null;
    if (r.ok && got !== null) {
      at = got;
      tries = 0;
      onSent?.(at);
      continue;
    }
    // The part arrived and its answer was lost: go on from where the server is.
    if (r.status === 409 && got !== null && got > at) {
      at = got;
      continue;
    }
    const worthAgain = r.status === 0 || r.status === 429 || r.status >= 500 || (r.status === 400 && got !== null) || r.status === 409;
    if (!worthAgain || ++tries >= TRIES) {
      void send(url, { method: "DELETE" });
      return failed(r);
    }
    await new Promise((done) => setTimeout(done, 1000 * tries));
  }
}
