// What an Undo is allowed to put back (1.29.0, STYLEGUIDE §Feedback, "Undo on
// the notice").
//
// A change that offers Undo answers with a token: what the thing was before,
// signed. The Undo sends the token back to the same route, which checks the
// person's rights again and restores exactly that. Signed because a quiet
// restore (no notices, no read-confirmation decision) is only right for the
// state the server itself saw a moment ago: a client that could name its own
// "before" could publish unread text without telling anyone.
//
// Bound to the person who made the change and to one kind of change, valid
// for 15 minutes. Stateless: an HMAC under a key derived from the master key.
//
// Server-only.

import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getMasterKey } from "./secretbox";

export const UNDO_TOKEN_MS = 15 * 60 * 1000;
/** 200 documents with their tags fit many times over. */
const MAX_LENGTH = 1_000_000;

/** Said when a token is missing, someone else's, too old or not for this. */
export const UNDO_EXPIRED = "This can't be undone any more. Make the change by hand instead.";

export type UndoKind = "documents" | "attachment" | "user.disable" | "group.member_remove" | "page.place" | "reviewed" | "users.bulk" | "branding.logo" | "branding.wordmark";

function mac(payload: string): Buffer {
  const key = createHmac("sha256", getMasterKey()).update("compassdocs-undo-v1").digest();
  return createHmac("sha256", key).update(payload).digest();
}

/** Undefined on a server without its encryption key: the change this follows has been made, and only the Undo is left out. */
export function sealUndo(kind: UndoKind, userId: number, data: unknown, now = Date.now()): string | undefined {
  const payload = Buffer.from(JSON.stringify({ k: kind, u: userId, x: now + UNDO_TOKEN_MS, d: data })).toString("base64url");
  try {
    return `${payload}.${mac(payload).toString("base64url")}`;
  } catch (e) {
    console.error("[undo] no Undo offered:", e instanceof Error ? e.message : e);
    return undefined;
  }
}

/** The data of a token this person was given for this kind of change; null for anything else. */
export function openUndo<T>(token: unknown, kind: UndoKind, userId: number, now = Date.now()): T | null {
  if (typeof token !== "string" || token.length > MAX_LENGTH) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1), "base64url");
  try {
    const want = mac(payload);
    if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
    const o = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { k: string; u: number; x: number; d: T };
    return o.k === kind && o.u === userId && o.x >= now ? o.d : null;
  } catch {
    return null;
  }
}
