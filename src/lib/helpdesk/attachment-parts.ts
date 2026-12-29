// A ticket's large files (up to 500 MB, Desk settings → Attachments) go up in
// parts of 8 MB, one after the other: a request body over 10 MB is cut short
// before it reaches a route (Next buffers what passes src/proxy.ts and stops
// there), and the proxies in front of an install cap theirs too. Parts are
// appended to a file in this machine's temp folder, so memory stays flat
// whatever the size; the last one moves it to the file store and makes the
// attachment. An upload belongs to the person who started it, and one left
// for an hour is dropped (so is every one at a restart: the browser then says
// to try again). Also each person's upload quota. 1.29.7: a customer's files go
// the same way, with their own limits (lib/helpdesk/portal-uploads). Server-only.

import "server-only";
import { randomBytes } from "node:crypto";
import { mkdtemp, open, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveUploadFile } from "../uploads";
import { AttachmentRejectedError, attachmentMaxBytes, classifyUpload, cleanFilename, recordAttachment, sweepUnboundAttachments, tooLargeSentence } from "./attachments";
import { HD_PART_BYTES } from "./attachments-shared";
import { hq, hqOne } from "./db-core";
import type { HdAttachment } from "./types";

const MB = 1024 * 1024;

/** Per person, over the last 24 hours. */
const UPLOAD_QUOTA = {
  /** Uploads not yet attached to a message. The bytes: or this many of the largest file, when that is more. */
  unboundFiles: 60,
  unboundBytes: 300 * MB,
  unboundLargest: 4,
  /** Everything uploaded, attached or not. */
  dailyFiles: 500,
  dailyBytes: 2048 * MB,
  dailyLargest: 10,
  /** Unbound uploads older than this are reclaimed when the person is over quota. */
  reclaimAfterMs: 6 * 3_600_000,
} as const;

interface Usage {
  unbound_files: number;
  unbound_bytes: number;
  daily_files: number;
  daily_bytes: number;
}

async function usageOf(userId: number): Promise<Usage> {
  const r = await hqOne<Usage>(
    `SELECT count(*) FILTER (WHERE message_id IS NULL)::int AS unbound_files,
            COALESCE(sum(size) FILTER (WHERE message_id IS NULL), 0)::float8 AS unbound_bytes,
            count(*)::int AS daily_files,
            COALESCE(sum(size), 0)::float8 AS daily_bytes
       FROM hd_attachments
      WHERE uploaded_by = $1 AND created_at > now() - interval '24 hours'`,
    [userId]
  );
  return r ?? { unbound_files: 0, unbound_bytes: 0, daily_files: 0, daily_bytes: 0 };
}

/** Null when `incoming` more bytes fit; otherwise the refusal. */
function overQuota(u: Usage, incoming: number, max: number): string | null {
  if (u.unbound_files + 1 > UPLOAD_QUOTA.unboundFiles || u.unbound_bytes + incoming > Math.max(UPLOAD_QUOTA.unboundBytes, UPLOAD_QUOTA.unboundLargest * max)) {
    return "You have too many files waiting to be sent. Send or remove them, or try again later.";
  }
  if (u.daily_files + 1 > UPLOAD_QUOTA.dailyFiles || u.daily_bytes + incoming > Math.max(UPLOAD_QUOTA.dailyBytes, UPLOAD_QUOTA.dailyLargest * max)) {
    return "You've reached today's upload limit. Try again tomorrow.";
  }
  return null;
}

/** The quota check, reclaiming the person's abandoned unbound uploads once when over. */
export async function quotaRefusal(userId: number, incoming: number): Promise<string | null> {
  const max = await attachmentMaxBytes();
  let usage = await usageOf(userId);
  let why = overQuota(usage, incoming, max);
  if (why && usage.unbound_files > 0) {
    const stale = await hq<{ id: number }>(
      "SELECT id FROM hd_attachments WHERE uploaded_by = $1 AND message_id IS NULL AND created_at < now() - make_interval(secs => $2)",
      [userId, UPLOAD_QUOTA.reclaimAfterMs / 1000]
    );
    if (stale.length) {
      await sweepUnboundAttachments(UPLOAD_QUOTA.reclaimAfterMs, stale.map((r) => Number(r.id)));
      usage = await usageOf(userId);
      why = overQuota(usage, incoming, max);
    }
  }
  return why;
}

/** Who an upload belongs to, and what they may send. */
export interface UploadOwner {
  /** Unique over everyone: nobody else can add to it or take it. */
  key: string;
  /** Uploads under way at a time. */
  atOnce: number;
  maxBytes: () => Promise<number>;
  /** Null when `incoming` more bytes, with what is on its way already, are allowed; otherwise the sentence. */
  refusal: (incoming: number, onTheirWay: { files: number; bytes: number }) => Promise<string | null>;
  row: { userId?: number; contactId?: number };
}

const staff = (userId: number): UploadOwner => ({
  key: `u${userId}`,
  atOnce: 10,
  maxBytes: attachmentMaxBytes,
  refusal: (incoming, going) => quotaRefusal(userId, incoming + going.bytes),
  row: { userId },
});
const ownerOf = (who: number | UploadOwner) => (typeof who === "number" ? staff(who) : who);

interface Pending {
  owner: string;
  row: UploadOwner["row"];
  filename: string;
  size: number;
  got: number;
  path: string;
  busy: boolean;
  at: number;
}

const IDLE_MS = 3_600_000;
const HEAD_BYTES = 4096;

// One map per process, whichever bundle asks (a route and a test load this module apart).
const g = globalThis as { __hdUploads?: { pending: Map<string, Pending>; dir: Promise<string> | null } };
const state = (g.__hdUploads ??= { pending: new Map(), dir: null });

export class UploadPartError extends Error {
  constructor(message: string, readonly status: number, readonly got?: number) {
    super(message);
  }
}

const GONE = "That upload is no longer waiting. Attach the file again.";

async function drop(id: string): Promise<void> {
  const p = state.pending.get(id);
  state.pending.delete(id);
  if (p) await unlink(p.path).catch(() => {});
}

/** Start a large file: refused at once when it is too big, a kind that can't be attached, or over the person's quota. */
export async function startUpload(who: number | UploadOwner, name: unknown, size: unknown): Promise<{ upload: string; part_bytes: number }> {
  const owner = ownerOf(who);
  for (const [id, p] of state.pending) if (!p.busy && Date.now() - p.at > IDLE_MS) await drop(id);
  if (typeof name !== "string" || !name || !Number.isInteger(size) || (size as number) <= 0) throw new UploadPartError("Say the file's name and size.", 400);
  const bytes = size as number;
  const max = await owner.maxBytes();
  if (bytes > max) throw new UploadPartError(tooLargeSentence(max), 413);
  const mine = [...state.pending.values()].filter((p) => p.owner === owner.key);
  if (mine.length >= owner.atOnce) throw new UploadPartError("You have too many files on their way. Wait for one to finish.", 429);
  const why = await owner.refusal(bytes, { files: mine.length, bytes: mine.reduce((n, p) => n + p.size, 0) });
  if (why) throw new UploadPartError(why, 429);
  state.dir ??= mkdtemp(join(/*turbopackIgnore: true*/ tmpdir(), "hd-uploads-"));
  const id = randomBytes(16).toString("hex");
  const path = join(/*turbopackIgnore: true*/ await state.dir, id);
  await (await open(/*turbopackIgnore: true*/ path, "wx", 0o600)).close();
  state.pending.set(id, { owner: owner.key, row: owner.row, filename: cleanFilename(name), size: bytes, got: 0, path, busy: false, at: Date.now() });
  return { upload: id, part_bytes: HD_PART_BYTES };
}

/**
 * The next part. `offset` is where it starts: a part that arrived but whose
 * answer was lost is sent again and answered as before. The last part
 * answers the attachment, unbound like any upload.
 */
export async function addPart(who: number | UploadOwner, id: string, offset: number, body: ReadableStream<Uint8Array> | null): Promise<{ got: number; attachment?: HdAttachment }> {
  const p = state.pending.get(id);
  if (!p || p.owner !== ownerOf(who).key) throw new UploadPartError(GONE, 404);
  if (p.busy || !Number.isInteger(offset) || offset !== p.got) throw new UploadPartError("Send the parts in order.", 409, p.got);
  p.busy = true;
  p.at = Date.now();
  try {
    const want = Math.min(HD_PART_BYTES, p.size - p.got);
    let n = 0;
    const fh = await open(/*turbopackIgnore: true*/ p.path, "r+");
    try {
      const reader = body?.getReader();
      for (;;) {
        const r = await reader?.read();
        if (!r || r.done) break;
        if (n + r.value.byteLength > want) {
          await reader!.cancel().catch(() => {});
          throw new UploadPartError("That part is larger than expected.", 400, p.got);
        }
        await fh.write(r.value, 0, r.value.byteLength, offset + n);
        n += r.value.byteLength;
      }
    } finally {
      await fh.close();
    }
    // Cut short on the way: the same part again.
    if (n !== want) throw new UploadPartError("That part didn't arrive whole.", 400, p.got);
    p.got += n;
    p.at = Date.now();
    if (p.got < p.size) return { got: p.got };
    try {
      return { got: p.got, attachment: await finish(p) };
    } finally {
      await drop(id);
    }
  } finally {
    p.busy = false;
  }
}

/** Forget one the person gave up on. */
export async function cancelUpload(who: number | UploadOwner, id: string): Promise<void> {
  if (state.pending.get(id)?.owner === ownerOf(who).key) await drop(id);
}

async function finish(p: Pending): Promise<HdAttachment> {
  const head = Buffer.alloc(Math.min(HEAD_BYTES, p.size));
  const fh = await open(/*turbopackIgnore: true*/ p.path, "r");
  try {
    await fh.read(head, 0, head.length, 0);
  } finally {
    await fh.close();
  }
  let kind: { mime: string; ext: string };
  try {
    kind = classifyUpload(head, p.filename);
  } catch (e) {
    if (e instanceof AttachmentRejectedError) throw new UploadPartError(e.message, 415);
    throw e;
  }
  const stored = await saveUploadFile(p.path, kind.ext);
  return recordAttachment({ stored, filename: p.filename, mime: kind.mime, size: p.size, ...p.row });
}

/** What everyone whose key starts with `prefix` has on its way. */
export function onTheirWay(prefix: string): { files: number; bytes: number } {
  const all = [...state.pending.values()].filter((p) => p.owner.startsWith(prefix));
  return { files: all.length, bytes: all.reduce((n, p) => n + p.size, 0) };
}

/** For tests: forget everything on its way. */
export async function resetUploadsForTests(): Promise<void> {
  state.pending.clear();
  const dir = await state.dir;
  state.dir = null;
  if (dir) await rm(/*turbopackIgnore: true*/ dir, { recursive: true, force: true });
}
