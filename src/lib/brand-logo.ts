// The workspace logo's file (Settings → Workspace → Branding). One stored
// picture, served by /api/brand/logo; logo_url points at it, or at a picture
// elsewhere. 1.29.14: Remove keeps the file for an hour, so its Undo can put
// it back; the hourly maintenance takes it away after that. A replacement
// deletes the one before at once, as it always did. Server-only.

import "server-only";
import { getSetting, setSetting } from "./db";
import { sealUndo } from "./undo-token";
import { deleteUpload, isValidStoredName, uploadExists } from "./uploads";

const REMOVED = "logo_removed";
const KEEP_MS = 60 * 60 * 1000;

export interface RemovedLogo {
  file: string;
  mime: string;
  url: string;
}

const urlOf = (stored: string) => `/api/brand/logo?v=${stored.slice(0, 12)}`;

async function removed(): Promise<{ file: string; at: number } | null> {
  try {
    const v = JSON.parse((await getSetting(REMOVED)) || "null") as { file?: unknown; at?: unknown } | null;
    return v && typeof v.file === "string" && typeof v.at === "number" ? { file: v.file, at: v.at } : null;
  } catch {
    return null;
  }
}

async function forgetRemoved(except = ""): Promise<void> {
  const was = await removed();
  if (!was) return;
  if (was.file !== except) await deleteUpload(was.file);
  await setSetting(REMOVED, "");
}

/** A stored file becomes the logo. */
export async function setLogo(stored: string, mime: string): Promise<string> {
  const old = await getSetting("logo_file");
  if (old && old !== stored) await deleteUpload(old);
  await setSetting("logo_file", stored);
  await setSetting("logo_mime", mime);
  await setSetting("logo_url", urlOf(stored));
  return urlOf(stored);
}

/** No logo: the compass mark again. The token puts it back; undefined when there was none, or without the server's key. */
export async function removeLogo(userId: number): Promise<string | undefined> {
  const [file, mime, url] = await Promise.all([getSetting("logo_file"), getSetting("logo_mime"), getSetting("logo_url")]);
  await setSetting("logo_file", "");
  await setSetting("logo_mime", "");
  await setSetting("logo_url", "");
  await forgetRemoved();
  if (!file && !url) return undefined;
  const token = sealUndo("branding.logo", userId, { file: file ?? "", mime: mime ?? "", url: url ?? "" } satisfies RemovedLogo);
  if (file) {
    if (token) await setSetting(REMOVED, JSON.stringify({ file, at: Date.now() }));
    else await deleteUpload(file);
  }
  return token;
}

/** The logo's address again; null when another was chosen since, or its file is gone. */
export async function putLogoBack(was: RemovedLogo): Promise<string | null> {
  if ((await getSetting("logo_url")) || (await getSetting("logo_file"))) return null;
  if (was.file) {
    if ((await removed())?.file !== was.file || !isValidStoredName(was.file) || !(await uploadExists(was.file))) return null;
    await setSetting("logo_file", was.file);
    await setSetting("logo_mime", was.mime);
  }
  await setSetting("logo_url", was.url);
  await forgetRemoved(was.file);
  return was.url;
}

/** Hourly: a logo removed long enough ago leaves the store. */
export async function sweepRemovedLogo(now = Date.now()): Promise<boolean> {
  const was = await removed();
  if (!was || now - was.at < KEEP_MS) return false;
  await forgetRemoved();
  return true;
}
