// A zip someone uploaded, opened with limits (security review, input F10).
//
// JSZip reads the archive's directory on load and inflates an entry only
// when it is asked for, whole, into memory. Nothing bounded either: a 50 MB
// upload could declare a million entries, or hold one entry that inflates
// to gigabytes (deflate reaches about 1000:1), and the import would read it
// as one string. loadZipCapped refuses an archive with too many entries or
// that declares more inflated bytes than allowed, and every entry it hands
// out is read through a counter that stops at the size the entry declared
// (an entry whose directory lies about its size is cut off there, not at
// the end of its data).

import JSZip from "jszip";

export interface ZipLimits {
  /** Files and folders in the archive. */
  entries: number;
  /** Inflated bytes, all entries together (as the archive declares them). */
  inflatedBytes: number;
  /** Inflated bytes of one entry. */
  entryBytes: number;
}

const MB = 1024 * 1024;

/** A vendor export (Notion, Confluence): up to 200 MB uploaded, attachments included. */
export const MIGRATION_ZIP_LIMITS: ZipLimits = { entries: 50_000, inflatedBytes: 1024 * MB, entryBytes: 256 * MB };
/** A content import (Markdown with front matter): up to 50 MB uploaded, text only. */
export const CONTENT_ZIP_LIMITS: ZipLimits = { entries: 20_000, inflatedBytes: 512 * MB, entryBytes: 32 * MB };

/** The archive is over a limit. The message is for the person who uploaded it. */
export class ZipLimitError extends Error {}

const mb = (n: number) => `${Math.round(n / MB)} MB`;

/** What the archive's directory says an entry inflates to (0 for a folder). */
function declaredSize(file: JSZip.JSZipObject): number {
  const n = (file as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
  return typeof n === "number" && n > 0 ? n : 0;
}

/** JSZip's own stream of an entry (what `async` and `nodeStream` are built on). */
interface EntryStream {
  on(event: "data", fn: (chunk: Uint8Array) => void): EntryStream;
  on(event: "error", fn: (e: Error) => void): EntryStream;
  on(event: "end", fn: () => void): EntryStream;
  resume(): EntryStream;
  pause(): EntryStream;
}

/** One entry's bytes, read up to `cap` and no further. */
function readEntry(file: JSZip.JSZipObject, cap: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    let over = false;
    const stream = (file as unknown as { internalStream(type: "uint8array"): EntryStream }).internalStream("uint8array");
    stream
      .on("data", (chunk) => {
        if (over) return;
        size += chunk.length;
        if (size > cap) {
          over = true;
          chunks.length = 0;
          stream.pause(); // the inflater stops with the reader
          reject(new ZipLimitError(`"${file.name.slice(0, 120)}" is larger than the archive says it is.`));
          return;
        }
        chunks.push(chunk);
      })
      .on("error", (e) => reject(e))
      .on("end", () => resolve(Buffer.concat(chunks)))
      .resume();
  });
}

/**
 * JSZip.loadAsync with limits. Throws ZipLimitError for an archive over
 * them; entries are then read with `file.async("string" | "uint8array" |
 * "nodebuffer")` as usual, each through the counter described above.
 */
export async function loadZipCapped(buffer: Buffer, limits: ZipLimits): Promise<JSZip> {
  const zip = await JSZip.loadAsync(buffer);
  const files = Object.values(zip.files);
  if (files.length > limits.entries) {
    throw new ZipLimitError(`The archive holds ${files.length.toLocaleString("en-US")} files; the most an import reads is ${limits.entries.toLocaleString("en-US")}.`);
  }
  let total = 0;
  for (const file of files) {
    const size = declaredSize(file);
    if (size > limits.entryBytes) {
      throw new ZipLimitError(`"${file.name.slice(0, 120)}" unpacks to ${mb(size)}; the most one file may be is ${mb(limits.entryBytes)}.`);
    }
    total += size;
    if (total > limits.inflatedBytes) {
      throw new ZipLimitError(`The archive unpacks to more than ${mb(limits.inflatedBytes)}, the most an import reads.`);
    }
    const read = (type: string): Promise<unknown> => {
      if (type !== "string" && type !== "uint8array" && type !== "nodebuffer") {
        return Promise.reject(new Error(`Unsupported zip read type: ${type}`));
      }
      return readEntry(file, size).then((buf) =>
        type === "string" ? buf.toString("utf8") : type === "uint8array" ? new Uint8Array(buf.buffer, buf.byteOffset, buf.length) : buf
      );
    };
    (file as unknown as { async: typeof read }).async = read;
  }
  return zip;
}

/** What a Mac puts in every zip beside the files themselves ("__MACOSX/._Plan.md"), and what a folder keeps for the computer: nobody's pages. */
export function isZipDebris(path: string): boolean {
  return /(^|\/)(__MACOSX\/|\._|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i.test(path);
}

/** The files of an upload that no page came from and no page uses, as one line for the person who sent them; null when there are none. */
export function leftOutLine(paths: string[]): string | null {
  if (!paths.length) return null;
  const named = paths.slice(0, 50).join(", ");
  const more = paths.length > 50 ? ` and ${paths.length - 50} more` : "";
  return `${paths.length} file${paths.length === 1 ? " was" : "s were"} not brought in: ${named}${more}.`;
}
