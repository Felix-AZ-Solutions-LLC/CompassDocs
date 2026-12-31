// The workspace logo's file (Settings → Workspace → Branding). One stored
// picture, served by /api/brand/logo; logo_url points at it, or at a picture
// elsewhere. 1.33.0: the full word logo is kept the same way beside it, under
// settings of its own (wordmark_*, /api/brand/logo?which=word). 1.29.14: Remove keeps the file for an hour, so its Undo can put
// it back; the hourly maintenance takes it away after that. A replacement
// deletes the one before at once, as it always did. Server-only.

import "server-only";
import { getSetting, setSetting } from "./db";
import { sealUndo } from "./undo-token";
import { deleteUpload, isValidStoredName, uploadExists } from "./uploads";

/** The square logo, or the full word logo the bar can show in place of the name. */
export type LogoKind = "logo" | "word";
export const logoKind = (v: unknown): LogoKind => (v === "word" ? "word" : "logo");

const KEYS = {
  logo: { file: "logo_file", mime: "logo_mime", url: "logo_url", removed: "logo_removed", undo: "branding.logo" },
  word: { file: "wordmark_file", mime: "wordmark_mime", url: "wordmark_url", removed: "wordmark_removed", undo: "branding.wordmark" },
} as const;
const KEEP_MS = 60 * 60 * 1000;

export interface RemovedLogo {
  file: string;
  mime: string;
  url: string;
}

const urlOf = (stored: string, kind: LogoKind) => `/api/brand/logo?${kind === "word" ? "which=word&" : ""}v=${stored.slice(0, 12)}`;

/** What an Undo token for this picture is sealed for. */
export const undoAction = (kind: LogoKind) => KEYS[kind].undo;

/** The stored picture and its type, for whoever serves it. */
export async function logoFile(kind: LogoKind): Promise<{ file: string; mime: string } | null> {
  const [file, mime] = await Promise.all([getSetting(KEYS[kind].file), getSetting(KEYS[kind].mime)]);
  return file && mime ? { file, mime } : null;
}

async function removed(kind: LogoKind): Promise<{ file: string; at: number } | null> {
  try {
    const v = JSON.parse((await getSetting(KEYS[kind].removed)) || "null") as { file?: unknown; at?: unknown } | null;
    return v && typeof v.file === "string" && typeof v.at === "number" ? { file: v.file, at: v.at } : null;
  } catch {
    return null;
  }
}

async function forgetRemoved(kind: LogoKind, except = ""): Promise<void> {
  const was = await removed(kind);
  if (!was) return;
  if (was.file !== except) await deleteUpload(was.file);
  await setSetting(KEYS[kind].removed, "");
}

/** A stored file becomes the logo. */
export async function setLogo(stored: string, mime: string, kind: LogoKind = "logo"): Promise<string> {
  const k = KEYS[kind];
  const old = await getSetting(k.file);
  if (old && old !== stored) await deleteUpload(old);
  await setSetting(k.file, stored);
  await setSetting(k.mime, mime);
  await setSetting(k.url, urlOf(stored, kind));
  return urlOf(stored, kind);
}

/** No logo: the compass mark again (the word logo: the name again). The token puts it back; undefined when there was none, or without the server's key. */
export async function removeLogo(userId: number, kind: LogoKind = "logo"): Promise<string | undefined> {
  const k = KEYS[kind];
  const [file, mime, url] = await Promise.all([getSetting(k.file), getSetting(k.mime), getSetting(k.url)]);
  await setSetting(k.file, "");
  await setSetting(k.mime, "");
  await setSetting(k.url, "");
  await forgetRemoved(kind);
  if (!file && !url) return undefined;
  const token = sealUndo(k.undo, userId, { file: file ?? "", mime: mime ?? "", url: url ?? "" } satisfies RemovedLogo);
  if (file) {
    if (token) await setSetting(k.removed, JSON.stringify({ file, at: Date.now() }));
    else await deleteUpload(file);
  }
  return token;
}

/** The logo's address again; null when another was chosen since, or its file is gone. */
export async function putLogoBack(was: RemovedLogo, kind: LogoKind = "logo"): Promise<string | null> {
  const k = KEYS[kind];
  if ((await getSetting(k.url)) || (await getSetting(k.file))) return null;
  if (was.file) {
    if ((await removed(kind))?.file !== was.file || !isValidStoredName(was.file) || !(await uploadExists(was.file))) return null;
    await setSetting(k.file, was.file);
    await setSetting(k.mime, was.mime);
  }
  await setSetting(k.url, was.url);
  await forgetRemoved(kind, was.file);
  return was.url;
}

/** Hourly: a logo removed long enough ago leaves the store. */
export async function sweepRemovedLogo(now = Date.now()): Promise<boolean> {
  let swept = false;
  for (const kind of ["logo", "word"] as const) {
    const was = await removed(kind);
    if (!was || now - was.at < KEEP_MS) continue;
    await forgetRemoved(kind);
    swept = true;
  }
  return swept;
}
