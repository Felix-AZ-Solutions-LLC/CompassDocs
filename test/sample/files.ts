// The sample company's files: a small real one of every kind the product
// takes, and the one that is exactly at the size limit.
//
// files.zip holds the kinds a program had to write (Office, video, sound,
// pictures). Two of them only start like the real thing, as nothing free
// writes them: sample.msg (an OLE container without a message in it) and
// sample.heic (its first 24 bytes).

import { mkdirSync, readFileSync, truncateSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import JSZip from "jszip";
import { FILE_LIMIT } from "./company";
import { Random } from "./kit";

const OFFICE = "application/vnd.openxmlformats-officedocument.";
/** Every extension the product takes in a ticket, and the type it records (lib/helpdesk/attachments HD_FILE_TYPES: the test compares). */
export const KINDS: Readonly<Record<string, string>> = {
  pdf: "application/pdf", txt: "text/plain", log: "text/plain", csv: "text/csv", md: "text/plain", json: "application/json", rtf: "application/rtf",
  doc: "application/msword", docx: `${OFFICE}wordprocessingml.document`, xls: "application/vnd.ms-excel", xlsx: `${OFFICE}spreadsheetml.sheet`,
  ppt: "application/vnd.ms-powerpoint", pptx: `${OFFICE}presentationml.presentation`,
  odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet", odp: "application/vnd.oasis.opendocument.presentation",
  zip: "application/zip", eml: "message/rfc822", msg: "application/vnd.ms-outlook",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", gif: "image/gif", webp: "image/webp",
  heic: "image/heic", heif: "image/heif", bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav",
};
const SAME_AS: Record<string, string> = { jpeg: "jpg", jfif: "jpg", heif: "heic", tiff: "tif" };

const TEXTS: Record<string, string> = {
  txt: "Kalibrierprotokoll\n\nPrüfmittel: PX-40\nErgebnis: in Ordnung ✓\n",
  log: "2026-03-29 01:59:58 logger started\n2026-03-29 03:00:02 clock moved forward one hour\n2026-03-29 03:00:03 reading 21.4\n",
  csv: "serial,reading,unit\nPX-40-0017,4.02,bar\nPX-40-0018,3.98,bar\nFM-12-2201,\"12,5\",l/min\n",
  md: "# Notes\n\n- Bring the **blue** cable\n- Größe M, bitte\n",
  json: '{"device":"data logger","interval_seconds":60,"zone":"Europe/Berlin"}\n',
  eml: "From: Ines Duarte <ines.duarte@orbisfarm.example>\r\nTo: care@brightmoor.example\r\nSubject: Certificate\r\nDate: Tue, 3 Mar 2026 09:12:00 +0100\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nPlease send the certificate for the PX-40.\r\n",
};

export interface Stored {
  stored_name: string;
  mime_type: string;
  size: number;
}

/** A picture of 320 × 200 with a few bars in it. Stored, not compressed: its size must not hang on the machine's zlib. */
function picture(r: Random): Buffer {
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    out.set(body, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const width = 320;
  const height = 200;
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 2; // two bits a pixel, out of a palette of four
  head[9] = 3;
  const palette = Buffer.from([244, 246, 250, 51, 102, 242, 15, 118, 110, r.int(150, 250), r.int(80, 200), 60]);
  const bars = Array.from({ length: 10 }, () => [r.int(20, 180), r.int(1, 3)]);
  const lines = Buffer.alloc((1 + width / 4) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width / 4; x++) {
      const [tall, color] = bars[Math.floor(x / 8)];
      if (x % 8 > 1 && height - y < tall) lines[y * (1 + width / 4) + 1 + x] = color * 0b01010101;
    }
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head), chunk("PLTE", palette), chunk("IDAT", deflateSync(lines, { level: 0 })), chunk("IEND", Buffer.alloc(0))]);
}

export class Files {
  private readonly r = new Random("files");
  /** What goes on the disk: bytes, or how many zeros. */
  readonly list: { name: string; content: Buffer | number }[] = [];
  private constructor(private readonly kinds: ReadonlyMap<string, Buffer>) {}

  static async open(): Promise<Files> {
    const zip = await JSZip.loadAsync(readFileSync(path.join(__dirname, "files.zip")));
    const kinds = new Map<string, Buffer>(Object.entries(TEXTS).map(([ext, text]) => [ext, Buffer.from(text)]));
    for (const f of Object.values(zip.files)) kinds.set(path.extname(f.name).slice(1), await f.async("nodebuffer"));
    const pack = new JSZip();
    for (const name of ["log", "csv", "png"]) pack.file(`messung/readings.${name}`, kinds.get(name)!, { date: new Date(Date.UTC(2026, 2, 29, 12)) });
    kinds.set("zip", await pack.generateAsync({ type: "nodebuffer", compression: "STORE" }));
    return new Files(kinds);
  }

  private store(ext: string, mime_type: string, content: Buffer | number): Stored {
    const name = `${this.r.hex(32)}.${ext}`;
    this.list.push({ name, content });
    return { stored_name: name, mime_type, size: typeof content === "number" ? content : content.length };
  }
  /** One of KINDS. */
  of(ext: string): Stored {
    const content = this.kinds.get(SAME_AS[ext] ?? ext);
    if (!content) throw new Error(`No sample of a .${ext} file.`);
    return this.store(ext, KINDS[ext], content);
  }
  picture(): Stored {
    return this.store("png", "image/png", picture(this.r));
  }
  /** The largest file a document takes. It is a hole in the disk: it costs nothing to make. */
  atTheLimit(): Stored {
    return this.store("bin", "application/octet-stream", FILE_LIMIT.bytes);
  }

  writeTo(dir: string): void {
    mkdirSync(dir, { recursive: true });
    for (const { name, content } of this.list) {
      const file = path.join(dir, name);
      writeFileSync(file, typeof content === "number" ? "" : content);
      if (typeof content === "number") truncateSync(file, content);
    }
  }
}
