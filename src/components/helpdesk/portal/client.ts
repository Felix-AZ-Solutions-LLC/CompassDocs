// The customer portal's one fetch helper (Helpdesk 1.19.1): portal pages
// talk only to /support/api, never to the app's /api. Answers the server's
// own sentence on a refusal.

import { postForm } from "@/lib/post-form";
import { HD_PART_BYTES } from "@/lib/helpdesk/attachments-shared";
import { uploadInParts } from "../upload-file";

export type PortalResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export async function portalFetch<T = Record<string, unknown>>(url: string, init: RequestInit, fallback: string): Promise<PortalResult<T>> {
  try {
    const res = await fetch(url, { ...init, credentials: "same-origin", headers: { accept: "application/json", ...(init.headers ?? {}) } });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) return { ok: false, status: res.status, error: data?.error || fallback };
    return { ok: true, data };
  } catch {
    return { ok: false, status: 0, error: "Couldn't reach the server. Check your connection and try again." };
  }
}

/** Send a portal form with its files, saying how far it has gone up (1.29.0). Same answers as portalFetch. */
export async function portalUpload<T = Record<string, unknown>>(url: string, form: FormData, fallback: string, onProgress: (loaded: number, total: number) => void): Promise<PortalResult<T>> {
  const r = await postForm(url, form, { headers: { accept: "application/json" }, onProgress });
  if (r.ok) return { ok: true, data: r.data as T };
  if (r.status === 0) return { ok: false, status: 0, error: "Couldn't reach the server. Check your connection and try again." };
  return { ok: false, status: r.status, error: typeof r.data.error === "string" && r.data.error ? r.data.error : fallback };
}

/** Files already sent ahead, by the file itself: trying the message again doesn't send them twice. */
const ahead = new WeakMap<File, number>();

/**
 * Send a message with its files (1.29.7). Together in one form up to 8 MB;
 * more than that, each file goes ahead in parts and the form names them, so
 * the form stays small enough for the server and any proxy in front of it.
 * `onProgress` counts the files' bytes, in order.
 */
export async function portalSend<T = Record<string, unknown>>(url: string, form: FormData, files: readonly File[], fallback: string, onProgress: (loaded: number, total: number) => void): Promise<PortalResult<T>> {
  const total = files.reduce((n, f) => n + f.size, 0);
  if (total <= HD_PART_BYTES) {
    for (const f of files) form.append("files", f);
    return portalUpload<T>(url, form, fallback, onProgress);
  }
  let before = 0;
  const ids: number[] = [];
  for (const f of files) {
    let id = ahead.get(f);
    if (!id) {
      const r = await uploadInParts("/support/api/files/parts", f, (sent) => onProgress(before + sent, total));
      if (!r.ok) return { ok: false, status: r.status, error: r.error ? `“${f.name}”: ${r.error}` : `Couldn't send “${f.name}”. Check your connection and try again.` };
      id = r.attachment.id;
      ahead.set(f, id);
    }
    ids.push(id);
    before += f.size;
    onProgress(before, total);
  }
  form.append("file_ids", JSON.stringify(ids));
  const r = await portalUpload<T>(url, form, fallback, () => {});
  // Sent, or gone from the server (a day later): either way the next try starts with the files themselves.
  if (r.ok || r.status === 410) for (const f of files) ahead.delete(f);
  return r;
}

/** "4 Nov, 09:12" in the reader's own time zone. */
export function portalDate(value: string): string {
  const d = new Date(value.includes("T") || /[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}
