// Files customers send from the portal (1.29.7; until then five files of
// 10 MB, fixed in code). How many and how large is the admin's to say (Desk
// settings, Customer portal; never more than Attachments allows the desk).
// Two ways in, one set of rules:
//
//   with the message   small ones, in its multipart form, as always;
//   ahead of it        larger ones, in parts (lib/helpdesk/attachment-parts,
//                      /support/api/files/parts), each an unbound row that
//                      names its contact. Only that contact can put it on a
//                      message, once, within a day; then it is swept away.
//
// Customers are outsiders, so what one can send is held three ways whatever
// the admin allows: per contact a day (in the database, so a restart or
// another server doesn't reset it), per network address a day, and what the
// portal has on its way at once. The kinds of file are the desk's. Server-only.

import "server-only";
import { deleteUpload } from "../uploads";
import { AttachmentRejectedError, attachmentMaxBytes, classifyUpload, saveHelpdeskAttachment } from "./attachments";
import { onTheirWay, type UploadOwner } from "./attachment-parts";
import { hdRateLimited } from "./access";
import { hq, hqOne } from "./db-core";
import { PortalRefusal, contactReachSql, type PortalFile, type PortalSettings } from "./portal";
import type { HdAttachment } from "./types";

const MB = 1024 * 1024;
const DAY_MS = 86_400_000;

export interface PortalFileRules {
  /** Files on one request or reply, and the largest. */
  files: number;
  bytes: number;
  /** One contact's in a day. */
  dayFiles: number;
  dayBytes: number;
}

export async function portalFileRules(s: PortalSettings): Promise<PortalFileRules> {
  const files = s.limits.max_files;
  const bytes = Math.min(s.limits.max_file_mb * MB, await attachmentMaxBytes());
  // Two full messages, between 100 MB and 2 GB; and always two of the largest file.
  const dayBytes = Math.max(100 * MB, 2 * bytes, Math.min(2 * files * bytes, 2048 * MB));
  return { files, bytes, dayFiles: Math.max(30, 6 * files), dayBytes };
}

const TODAY = "You've sent as many files as we can take today. Try again tomorrow, or describe it in words.";
const tooMany = (n: number) => `Attach up to ${n} ${n === 1 ? "file" : "files"} at a time.`;

/** What a contact sent in the last day: from the portal, by email, and what waits for its message. */
async function sentToday(contactId: number): Promise<{ n: number; bytes: number }> {
  const r = await hqOne<{ n: number; bytes: number }>(
    `SELECT count(*)::int AS n, coalesce(sum(a.size), 0)::float8 AS bytes
       FROM hd_attachments a LEFT JOIN hd_messages m ON m.id = a.message_id
      WHERE a.created_at > now() - interval '1 day'
        AND (a.portal_contact_id = $1
             OR (a.ticket_id IN ${contactReachSql("$1::int")} AND m.author_id IS NULL
                 AND lower(m.author_email) = (SELECT lower(c.email) FROM hd_portal_contacts c WHERE c.id = $1)))`,
    [contactId]
  );
  return r ?? { n: 0, bytes: 0 };
}

// One network address's bytes in a day (memory, like every per-address limit): three contacts' worth, so an office shares it easily.
const byIp = ((globalThis as { __hdPortalBytes?: Map<string, { since: number; bytes: number }> }).__hdPortalBytes ??= new Map());

function ipOver(ip: string | null | undefined, bytes: number, rules: PortalFileRules): boolean {
  const now = Date.now();
  if (byIp.size > 5000) for (const [k, v] of byIp) if (now - v.since > DAY_MS) byIp.delete(k);
  const key = ip || "unknown";
  const cur = byIp.get(key);
  const e = cur && now - cur.since <= DAY_MS ? cur : { since: now, bytes: 0 };
  if (e.bytes + bytes > 3 * rules.dayBytes) return true;
  e.bytes += bytes;
  byIp.set(key, e);
  return false;
}
export const resetPortalBytesForTests = (): void => byIp.clear();

/** A contact as the owner of an upload in parts. */
export async function portalUploader(contactId: number, settings: PortalSettings, ip: string | null): Promise<UploadOwner> {
  const rules = await portalFileRules(settings);
  return {
    key: `c${contactId}`,
    atOnce: rules.files,
    maxBytes: async () => rules.bytes,
    row: { contactId },
    async refusal(incoming, going) {
      const used = await sentToday(contactId);
      if (used.n + going.files + 1 > rules.dayFiles || used.bytes + going.bytes + incoming > rules.dayBytes) return TODAY;
      const all = onTheirWay("c");
      if (all.files >= 60 || all.bytes + incoming > Math.max(2048 * MB, 4 * rules.bytes)) return "A lot of files are being sent right now. Try again in a few minutes.";
      return ipOver(ip, incoming, rules) ? TODAY : null;
    },
  };
}

/** Starting an upload: 60 an hour per contact, 200 per network address. */
export function portalUploadLimited(contactId: number, ip: string): boolean {
  return hdRateLimited(`portal-upload:${contactId}`, 60, 3_600_000) || hdRateLimited(`portal-upload-ip:${ip}`, 200, 3_600_000);
}

export interface TakenFiles {
  files: HdAttachment[];
  /** The message wasn't made: the form's files go, those sent ahead wait for the next try. */
  giveUp: () => Promise<void>;
}

/**
 * The files of one message, checked and stored, before the message exists.
 * `ticketId`: a reply's request, so a file sent ahead can't be put on two
 * messages at once (a new request binds them in its own transaction).
 */
export async function takePortalFiles(
  contactId: number,
  settings: PortalSettings,
  input: { files: PortalFile[]; file_ids?: unknown },
  ip?: string | null,
  ticketId?: number
): Promise<TakenFiles> {
  const rules = await portalFileRules(settings);
  const ids = input.file_ids === undefined ? [] : input.file_ids;
  if (!Array.isArray(ids) || ids.some((x) => !Number.isSafeInteger(x) || x <= 0)) throw new PortalRefusal("The files could not be read. Attach them again.");
  const want = [...new Set(ids as number[])];
  if (input.files.length + want.length > rules.files) throw new PortalRefusal(tooMany(rules.files));
  let total = 0;
  for (const f of input.files) {
    if (f.buf.length > rules.bytes) throw new PortalRefusal(`“${f.name}” is too big. Files can be up to ${Math.round(rules.bytes / MB)} MB.`, 413);
    try {
      classifyUpload(f.buf, f.name);
    } catch (e) {
      if (e instanceof AttachmentRejectedError) throw new PortalRefusal(`“${f.name}”: ${e.message}`, 415);
      throw e;
    }
    total += f.buf.length;
  }
  if (input.files.length) {
    const used = await sentToday(contactId);
    if (used.n + input.files.length > rules.dayFiles || used.bytes + total > rules.dayBytes || ipOver(ip, total, rules)) throw new PortalRefusal(TODAY, 413);
  }
  const ahead = await claim(contactId, want, ticketId);
  const stored: HdAttachment[] = [];
  const giveUp = async () => {
    if (stored.length) {
      const rows = await hq<{ stored_name: string }>("DELETE FROM hd_attachments WHERE id = ANY($1::bigint[]) AND message_id IS NULL RETURNING stored_name", [stored.map((a) => a.id)]);
      for (const r of rows) await deleteUpload(r.stored_name);
    }
    if (ahead.length && ticketId) {
      await hq("UPDATE hd_attachments SET ticket_id = NULL WHERE id = ANY($1::bigint[]) AND message_id IS NULL AND portal_contact_id = $2 AND ticket_id = $3", [ahead.map((a) => a.id), contactId, ticketId]);
    }
  };
  try {
    for (const f of input.files) stored.push(await saveHelpdeskAttachment({ buf: f.buf, filename: f.name, contactId }));
  } catch (e) {
    await giveUp();
    throw e;
  }
  return { files: [...ahead, ...stored], giveUp };
}

const GONE = "A file didn't arrive. Send it again.";

/** This contact's own files, sent ahead and on no message yet, in the order asked for. */
async function claim(contactId: number, ids: number[], ticketId?: number): Promise<HdAttachment[]> {
  if (!ids.length) return [];
  const mine = "id = ANY($1::bigint[]) AND message_id IS NULL AND ticket_id IS NULL AND uploaded_by IS NULL AND portal_contact_id = $2 AND created_at > now() - interval '1 day'";
  const cols = "id, filename, size, mime_type";
  type R = { id: number | string; filename: string; size: number; mime_type: string };
  const rows = ticketId ? await hq<R>(`UPDATE hd_attachments SET ticket_id = $3 WHERE ${mine} RETURNING ${cols}`, [ids, contactId, ticketId]) : await hq<R>(`SELECT ${cols} FROM hd_attachments WHERE ${mine}`, [ids, contactId]);
  if (rows.length !== ids.length) {
    if (ticketId && rows.length) await hq("UPDATE hd_attachments SET ticket_id = NULL WHERE id = ANY($1::bigint[]) AND message_id IS NULL", [rows.map((r) => r.id)]);
    throw new PortalRefusal(GONE, 410);
  }
  const by = new Map(rows.map((r) => [Number(r.id), r]));
  return ids.map((id) => ({ id, name: by.get(id)!.filename, size: by.get(id)!.size, type: by.get(id)!.mime_type }));
}

/** Put them on the message once it exists. Refuses when one of them went onto another meanwhile. */
export async function bindPortalFiles(contactId: number, atts: HdAttachment[], ticketId: number, messageId: number, client?: Parameters<typeof hq>[2]): Promise<void> {
  if (!atts.length) return;
  const rows = await hq(
    `UPDATE hd_attachments SET ticket_id = $2, message_id = $3
      WHERE id = ANY($1::bigint[]) AND message_id IS NULL AND (ticket_id IS NULL OR ticket_id = $2) AND uploaded_by IS NULL AND portal_contact_id = $4
      RETURNING id`,
    [atts.map((a) => a.id), ticketId, messageId, contactId],
    client
  );
  if (client && rows.length !== atts.length) throw new PortalRefusal(GONE, 410);
}

/** What the forms say and check before anything goes up. */
export async function portalFormLimits(s: PortalSettings): Promise<{ files: number; mb: number }> {
  const r = await portalFileRules(s);
  return { files: r.files, mb: Math.round(r.bytes / MB) };
}
