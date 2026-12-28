// Send one file to the desk (the composer, Get help): in one request up to
// 8 MB, in parts above that (lib/helpdesk/attachment-parts), a part that
// fails being sent again twice. Answers the attachment, or the status and
// the server's sentence.

import { HD_PART_BYTES } from "@/lib/helpdesk/attachments-shared";
import type { HdAttachment } from "@/lib/helpdesk/types";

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

export async function uploadHelpdeskFile(file: File, onProgress?: (percent: number) => void): Promise<UploadResult> {
  if (file.size <= HD_PART_BYTES) {
    const body = new FormData();
    body.append("file", file);
    const r = await send(URL_, { method: "POST", body });
    return r.ok && r.data.attachment ? { ok: true, attachment: r.data.attachment as HdAttachment } : failed(r);
  }
  const start = await send(`${URL_}/parts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size }) });
  if (!start.ok || typeof start.data.upload !== "string") return failed(start);
  const url = `${URL_}/parts/${start.data.upload}`;
  let at = 0;
  let tries = 0;
  for (;;) {
    const r = await send(`${url}?offset=${at}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: file.slice(at, at + HD_PART_BYTES) });
    if (r.data.attachment) return { ok: true, attachment: r.data.attachment as HdAttachment };
    const got = typeof r.data.got === "number" ? r.data.got : null;
    if (r.ok && got !== null) {
      at = got;
      tries = 0;
      onProgress?.(Math.floor((at / file.size) * 100));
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
