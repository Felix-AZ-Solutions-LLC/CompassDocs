// Large uploads, big exports and heavy mail, with the memory they hold
// measured and not only their answers (RELEASE-TESTING 14.4). What is held is
// looked at every few milliseconds, garbage taken out first
// (test/support/memory), so a bound here says how much of a file, a mail or a
// workspace is in memory at once, whatever the machine.
//
//   over a limit    refused before the rest of it is taken, also from a
//                   sender that doesn't say how much it sends
//   under it        held a stated number of times at most, and let go after
//   in parts, or    a file, an import or an export of any size: a few
//   streamed        megabytes, however large the whole is
//
// Run: DATABASE_URL=… npm run test:integration -- test/size-and-memory.test.ts

import { call } from "./support/help-harness";
import { edition } from "./support/ee-stub";
import { fixtures, withRequest } from "./support/route-harness";
import { held, MB, trickle } from "./support/memory";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import JSZip from "jszip";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = require("../src/lib/db") as typeof import("../src/lib/db");
const store = require("../src/lib/settings-store") as typeof import("../src/lib/settings-store");
const uploads = require("../src/lib/uploads") as typeof import("../src/lib/uploads");
const intake = require("../src/lib/image-intake") as typeof import("../src/lib/image-intake");
const requests = require("../src/lib/file-requests") as typeof import("../src/lib/file-requests");
const hdSettings = require("../src/lib/helpdesk/settings") as typeof import("../src/lib/helpdesk/settings");
const inbound = require("../src/lib/helpdesk/inbound") as typeof import("../src/lib/helpdesk/inbound");
const outbox = require("../src/lib/mail-outbox") as typeof import("../src/lib/mail-outbox");
const workspaceExport = require("../src/lib/workspace-export") as typeof import("../src/lib/workspace-export");
const routes = {
  import: () => require("../src/app/api/import/route") as typeof import("../src/app/api/import/route"),
  migrate: () => require("../src/app/api/admin/migrate/route") as typeof import("../src/app/api/admin/migrate/route"),
  attach: () => require("../src/app/api/documents/[id]/attachments/route") as typeof import("../src/app/api/documents/[id]/attachments/route"),
  link: () => require("../src/app/api/upload-tickets/[token]/route") as typeof import("../src/app/api/upload-tickets/[token]/route"),
  tray: () => require("../src/app/api/file-requests/[id]/route") as typeof import("../src/app/api/file-requests/[id]/route"),
  command: () => require("../src/app/api/file-requests/upload/route") as typeof import("../src/app/api/file-requests/upload/route"),
  parts: () => require("../src/app/api/helpdesk/attachments/parts/route") as typeof import("../src/app/api/helpdesk/attachments/parts/route"),
  part: () => require("../src/app/api/helpdesk/attachments/parts/[id]/route") as typeof import("../src/app/api/helpdesk/attachments/parts/[id]/route"),
  deskImport: () => require("../src/app/api/helpdesk/admin/import/route") as typeof import("../src/app/api/helpdesk/admin/import/route"),
  inbound: () => require("../src/app/api/helpdesk/inbound/[secret]/route") as typeof import("../src/app/api/helpdesk/inbound/[secret]/route"),
  exportDocs: () => require("../src/app/api/export/route") as typeof import("../src/app/api/export/route"),
  tickets: () => require("../src/app/api/helpdesk/tickets/export/route") as typeof import("../src/app/api/helpdesk/tickets/export/route"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `mem-${Date.now().toString(36)}`;
const fx = fixtures(STAMP);
const BOUNDARY = "----memorytest";
let admin = { id: 0, cookie: "" };
let spaceId = 0;
let docId = 0;

type Handler = (req: Request, ctx: never) => Promise<Response>;

/** Send a body of `bytes` to a route, a megabyte at a time; no length is declared unless asked. */
async function send(handler: Handler, url: string, bytes: number, o: { params?: Record<string, string>; form?: { name: string; type: string; fields?: Record<string, string> }; headers?: Record<string, string>; method?: string; declared?: boolean; head?: string; tail?: string; fill?: (n: number) => Buffer } = {}) {
  const part = (name: string, extra: string) => `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"${extra}\r\n\r\n`;
  const head = o.form
    ? Object.entries(o.form.fields ?? {}).map(([k, v]) => `${part(k, "")}${v}\r\n`).join("") + part("file", `; filename="${o.form.name}"\r\nContent-Type: ${o.form.type}`)
    : (o.head ?? "");
  const tail = o.form ? `\r\n--${BOUNDARY}--\r\n` : (o.tail ?? "");
  let look = () => {};
  const t = trickle(bytes, () => look(), head, tail, o.fill);
  const headers: Record<string, string> = {
    host: "localhost",
    origin: "http://localhost",
    cookie: admin.cookie,
    "x-forwarded-for": "203.0.113.90",
    ...(o.form ? { "content-type": `multipart/form-data; boundary=${BOUNDARY}` } : {}),
    ...(o.declared ? { "content-length": String(head.length + bytes + tail.length) } : {}),
    ...o.headers,
  };
  const req = new Request(`http://localhost${url}`, { method: o.method ?? "POST", headers, body: t.body, duplex: "half" } as RequestInit);
  const h = await held((l) => withRequest(req, async () => {
    look = l;
    const res = await handler(req, { params: Promise.resolve(o.params ?? {}) } as never);
    return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, any> | null };
  }));
  if (process.env.MEMORY_SAY) console.log(`# ${url.replace(/[0-9a-f]{20,}/, "…")} ${Math.round(bytes / MB)} MB: ${h.result.status}, took ${Math.round(t.taken() / MB)}, held ${h.most.toFixed(1)}, after ${h.after.toFixed(1)}`);
  return { ...h.result, taken: t.taken() / MB, most: h.most, after: h.after };
}

const say = (what: string, h: { most: number; after: number }) => process.env.MEMORY_SAY && console.log(`# ${what}: held ${h.most.toFixed(1)}, after ${h.after.toFixed(1)}`);

before(async () => {
  await db.getSetting("__schema_bootstrap__");
  // The code itself takes memory the first time it loads: all of it now, so that no test measures it.
  for (const load of Object.values(routes)) load();
  const id = await fx.user("admin", "admin");
  admin = { id, cookie: `compass_session=${await fx.session(id)}` };
  spaceId = await fx.space("big");
  docId = await fx.doc(spaceId, "Large files", "draft", "Text.");
  await db.setSetting("max_attachment_mb", "20");
  await db.setSetting("max_video_mb", "40");
});

after(async () => {
  outbox.setOutboxForTests(null);
  await fx.cleanup().catch(() => {});
  await db.pool().end();
});

describe("an upload over its limit", () => {
  const png = { name: "screen.png", type: "image/png" };
  const cases: { what: string; limit: number; run: (declared: boolean) => ReturnType<typeof send> }[] = [
    { what: "a file on a document", limit: 40, run: (declared) => send(routes.attach().POST as Handler, `/api/documents/${docId}/attachments`, 90 * MB, { params: { id: String(docId) }, form: { name: "a.pdf", type: "application/pdf" }, declared }) },
    { what: "documents to import", limit: 50, run: (declared) => send(routes.import().POST as Handler, "/api/import", 110 * MB, { form: { name: "a.zip", type: "application/zip" }, declared }) },
    { what: "a folder from another product", limit: 200, run: (declared) => send(routes.migrate().POST as Handler, "/api/admin/migrate", 300 * MB, { form: { name: "a.zip", type: "application/zip" }, declared }) },
    {
      what: "a picture through an upload link",
      limit: 20,
      run: async (declared) => {
        const { token } = await intake.createUploadTicket({ documentId: docId, userId: admin.id, insert: "none" });
        return send(routes.link().POST as Handler, `/api/upload-tickets/${token}`, 70 * MB, { params: { token }, form: png, declared });
      },
    },
    {
      what: "a file Claude asked for",
      limit: 20,
      run: async (declared) => {
        const { request } = await requests.createFileRequest({ kind: "ask", userId: admin.id, documentId: docId, filename: `a${declared}.pdf`, accept: "any", bodyMode: "none", position: "append" } as never);
        return send(routes.tray().POST as Handler, `/api/file-requests/${request.id}`, 70 * MB, { params: { id: String(request.id) }, form: { name: "a.pdf", type: "application/pdf" }, declared });
      },
    },
    {
      what: "a file by command",
      limit: 20,
      run: async (declared) => {
        const { token } = await requests.createFileRequest({ kind: "command", userId: admin.id, documentId: docId, filename: `b${declared}.pdf`, accept: "any", bodyMode: "none", position: "append" } as never);
        return send(routes.command().PUT as Handler, "/api/file-requests/upload", 70 * MB, { method: "PUT", headers: { authorization: `Bearer ${token}`, cookie: "" }, declared });
      },
    },
  ];
  for (const c of cases) {
    test(`${c.what}: refused, and no more of it taken than the limit`, async () => {
      const said = await c.run(true);
      assert.equal(said.status, 413, JSON.stringify(said.body));
      assert.equal(said.taken, 0, "a size that is too large is refused before anything is read");
      const silent = await c.run(false);
      assert.equal(silent.status, 413, JSON.stringify(silent.body));
      assert.match(String(silent.body?.error), new RegExp(`\\b${c.limit} MB`));
      assert.ok(silent.taken <= c.limit + 3, `took ${silent.taken} MB`);
      assert.ok(silent.after < 8, `${silent.after} MB still held`);
    });
  }
});

describe("an upload within its limit", () => {
  test("a video on a document: held a few times over while it is stored, then let go, and whole on disk", async () => {
    const r = await send(routes.attach().POST as Handler, `/api/documents/${docId}/attachments`, 38 * MB, { params: { id: String(docId) }, form: { name: "tour.mp4", type: "video/mp4" } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(r.most < 38 * 3.5, `held ${r.most} MB for a file of 38 MB`);
    assert.ok(r.after < 8, `${r.after} MB still held`);
    const row = (await db.pool().query("SELECT stored_name, size FROM attachments WHERE document_id = $1 ORDER BY id DESC LIMIT 1", [docId])).rows[0];
    assert.equal(Number(row.size), 38 * MB);
    assert.equal((await stat(join(uploads.uploadDir(), row.stored_name))).size, 38 * MB);
  });

  test("a folder of 120 MB from another product: looked at, then brought in", async () => {
    const zip = new JSZip();
    const picture = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), randomBytes(15 * MB)]);
    zip.file("Guide.md", "# Guide\n\n" + Array.from({ length: 8 }, (_, i) => `![p${i}](pic${i}.png)`).join("\n\n"));
    for (let i = 0; i < 8; i++) zip.file(`pic${i}.png`, picture);
    const file = join(uploads.uploadDir(), `${STAMP}.zip`);
    await writeFile(file, await zip.generateAsync({ type: "nodebuffer" }));
    const size = (await stat(file)).size;
    for (const mode of ["preview", "commit"]) {
      const part = (name: string, v: string) => `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${v}\r\n`;
      const head = `${part("mode", mode)}${part("source", "notion")}${part("newSpaceName", `${STAMP} brought`)}--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="a.zip"\r\nContent-Type: application/zip\r\n\r\n`;
      async function* body() {
        yield Buffer.from(head);
        yield* createReadStream(file, { highWaterMark: MB });
        yield Buffer.from(`\r\n--${BOUNDARY}--\r\n`);
      }
      const req = new Request("http://localhost/api/admin/migrate", {
        method: "POST",
        headers: { host: "localhost", origin: "http://localhost", cookie: admin.cookie, "content-type": `multipart/form-data; boundary=${BOUNDARY}` },
        body: Readable.toWeb(Readable.from(body(), { objectMode: false })),
        duplex: "half",
      } as RequestInit);
      const h = await held(() => withRequest(req, async () => {
        const res = await routes.migrate().POST(req);
        return { status: res.status, body: await res.json() };
      }));
      say(`migrate ${mode} ${Math.round(size / MB)} MB`, h);
      assert.equal(h.result.status, 200, JSON.stringify(h.result.body));
      assert.ok(h.most < (size / MB) * 3.5, `held ${h.most} MB for a folder of ${size / MB} MB`);
      assert.ok(h.after < 20, `${h.after} MB still held`);
      if (mode === "commit") {
        assert.equal(h.result.body.attachmentsCreated, 8, JSON.stringify(h.result.body));
        fx.spaceIds.push(h.result.body.spaceId);
      }
    }
  });
});

describe("the desk's large files", () => {
  before(async () => {
    edition.features = ["helpdesk"];
    await hdSettings.saveHelpdeskSettings({ attachment_max_mb: 300 } as never);
  });

  test("a file of 200 MB on a ticket goes up in parts: never more than a part of it held", async () => {
    const size = 200 * MB;
    const opened = await call(routes.parts().POST as never, "/api/helpdesk/attachments/parts", { cookie: admin.cookie, json: { name: "disk.zip", size } });
    assert.equal(opened.status, 201, JSON.stringify(opened.body));
    const { upload, part_bytes } = opened.body as { upload: string; part_bytes: number };
    let most = 0;
    let kept = 0;
    let last: Record<string, any> | null = null;
    for (let at = 0; at < size; at += part_bytes) {
      const n = Math.min(part_bytes, size - at);
      // A zip by its first bytes, which the server reads once it is whole.
      const r = at === 0
        ? await send(routes.part().PUT as Handler, `/api/helpdesk/attachments/parts/${upload}?offset=0`, n - 4, { method: "PUT", params: { id: upload }, head: "PK\x03\x04" })
        : await send(routes.part().PUT as Handler, `/api/helpdesk/attachments/parts/${upload}?offset=${at}`, n, { method: "PUT", params: { id: upload } });
      assert.ok(r.status === 200 || r.status === 201, JSON.stringify(r.body));
      // Over what was held before the first part: what each one leaves behind adds up.
      most = Math.max(most, kept + r.most);
      kept += r.after;
      last = r.body;
    }
    assert.ok(last?.attachment, "the last part answers the attachment");
    assert.equal(Number(last!.attachment.size), size);
    assert.ok(most < 2.5 * (part_bytes / MB), `held ${most} MB`);
  });

  const line = "1000001,The printer on the second floor is out of paper again\n";
  const rows = (n: number) => Buffer.alloc(n, line);

  test("an import file of 60 MB is written as it arrives; one over the limit stops there and leaves nothing", async () => {
    const files = async () => (await uploads.storedUsage()).bytes;
    const start = await files();
    const ok = await send(routes.deskImport().POST as Handler, "/api/helpdesk/admin/import?source=csv", 60 * MB, { headers: { "x-filename": "tickets.csv" }, head: "Id,Subject\n", fill: rows });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.ok(ok.most < 16, `held ${ok.most} MB`);
    const withOne = await files();
    assert.ok(withOne - start >= 60 * MB);
    const over = await send(routes.deskImport().POST as Handler, "/api/helpdesk/admin/import?source=csv", 260 * MB, { headers: { "x-filename": "tickets.csv" }, head: "Id,Subject\n", fill: rows });
    assert.equal(over.status, 413, JSON.stringify(over.body));
    assert.ok(over.taken < 204, `took ${over.taken} MB`);
    assert.ok(over.most < 16, `held ${over.most} MB`);
    assert.equal(await files(), withOne, "nothing of the refused file is kept");
  });
});

describe("heavy mail", () => {
  let path = "";
  before(async () => {
    await hdSettings.saveHelpdeskSettings({ inbound_secret: hdSettings.newInboundSecret(), inbound_address: "help@example.test", attachment_max_mb: 50 } as never);
    path = (await hdSettings.getHelpdeskSettings()).inbound_secret;
    await inbound.saveInboundAuthSettings({ trust_unverified_senders: true });
  });
  const mail = (subject: string) => ({
    head: JSON.stringify({ from: `${STAMP}-admin@example.test`, to: "help@example.test", subject, text: "The scans.", message_id: `<${subject.replace(/\W/g, "")}@example.test>` }).slice(0, -1) + ',"attachments":[{"filename":"scan.pdf","content_type":"application/pdf","content":"JVBERi0x',
    tail: '"}]}',
  });
  const arrives = (bytes: number, subject: string) => send(routes.inbound().POST as Handler, `/api/helpdesk/inbound/${path}`, bytes, { params: { secret: path }, headers: { "content-type": "application/json", cookie: "" }, ...mail(subject) });

  test("one of 38 MB becomes a ticket with its file, and is let go", async () => {
    const r = await arrives(38 * MB, `${STAMP} scans`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(r.most < 38 * 5, `held ${r.most} MB for a mail of 38 MB`);
    assert.ok(r.after < 20, `${r.after} MB still held`);
    const a = (await db.pool().query("SELECT a.size FROM hd_attachments a JOIN hd_messages m ON m.id = a.message_id JOIN hd_tickets t ON t.id = m.ticket_id WHERE t.subject = $1", [`${STAMP} scans`])).rows;
    assert.deepEqual(a.map((x) => Number(x.size)), [((38 * MB + 8) * 3) / 4]);
  });

  test("one over 40 MB is refused, and no more of it taken", async () => {
    const r = await arrives(90 * MB, `${STAMP} too heavy`);
    assert.equal(r.status, 413, JSON.stringify(r.body));
    assert.ok(r.taken <= 42, `took ${r.taken} MB`);
    assert.ok(r.most < 60, `held ${r.most} MB`);
    assert.equal((await db.pool().query("SELECT 1 FROM hd_tickets WHERE subject = $1", [`${STAMP} too heavy`])).rowCount, 0);
  });

  test("ten going out with 12 MB each leave one at a time", async () => {
    const file = join(uploads.uploadDir(), `${STAMP}.pdf`);
    await writeFile(file, Buffer.alloc(12 * MB, 7));
    let sent = 0;
    let bytes = 0;
    outbox.setOutboxForTests({
      autoDrain: false,
      limits: { gapMs: 0, perMinute: 10_000 },
      smtp: async (raw) => {
        sent++;
        bytes += raw.length;
      },
    });
    const queued = await held(async () => {
      for (let i = 0; i < 10; i++) {
        await outbox.enqueueOutgoing({ from: "Desk <desk@example.test>", to: `r${i}@example.test`, subject: `${STAMP} ${i}`, text: "Attached.", attachments: [{ filename: "a.pdf", path: file }] } as never, { transport: "smtp" } as never);
      }
    });
    say("queueing ten mails", queued);
    const out = await held(() => outbox.drainOutboxForTests());
    say("sending ten mails", out);
    assert.equal(sent, 10, JSON.stringify(out.result));
    assert.ok(bytes > 10 * 12 * MB);
    // One is 16 MB as mail and 29 MB as the outbox keeps it, sealed; the ten are 160 and 290.
    assert.ok(queued.most < 130, `held ${queued.most} MB while queueing`);
    assert.ok(out.most < 130, `held ${out.most} MB while sending`);
    assert.ok(out.after < 20, `${out.after} MB still held`);
  });
});

describe("big exports", () => {
  test("every document as a zip: a workspace with 60 MB of text", async () => {
    const text = (n: number) => `# Page ${n}\n\n` + randomBytes(15_000).toString("base64");
    for (let i = 0; i < 3000; i += 100) {
      await db.pool().query(
        `INSERT INTO documents (space_id, title, slug, type, status, content, summary, author)
         SELECT $1, 'P' || n, $2 || '-' || n, 'knowledge', 'draft', c, '', 'Sec Test' FROM unnest($3::int[], $4::text[]) AS x(n, c)`,
        [spaceId, STAMP, Array.from({ length: 100 }, (_, k) => i + k), Array.from({ length: 100 }, (_, k) => text(i + k))]
      );
    }
    const h = await held(() => call(routes.exportDocs().GET as never, "/api/export", { cookie: admin.cookie }).then(async (r) => ({ status: r.status, size: Number((await r.res.arrayBuffer()).byteLength) })));
    say(`documents zip ${Math.round(h.result.size / MB)} MB`, h);
    assert.equal(h.result.status, 200);
    assert.ok(h.result.size > 55 * MB);
    assert.ok(h.most < (h.result.size / MB) * 6, `held ${h.most} MB`);
    assert.ok(h.after < 20, `${h.after} MB still held`);
  });

  test("10,000 tickets as CSV: written as they are read", async () => {
    await db.pool().query(
      `INSERT INTO hd_tickets (subject, requester_id, requester_name, requester_email, status, source)
       SELECT repeat('Printer on floor ', 15) || n, $1, 'Req', 'req@example.test', 'open', 'portal' FROM generate_series(1, 10050) n`,
      [admin.id]
    );
    const list = (q: string, look = () => {}) => {
      const req = new Request(`http://localhost/api/helpdesk/tickets/export${q}`, { headers: { host: "localhost", cookie: admin.cookie } });
      return withRequest(req, async () => {
        const res = await routes.tickets().GET(req);
        assert.equal(res.status, 200, res.status === 200 ? "" : await res.clone().text());
        let bytes = 0;
        for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
          bytes += c.byteLength;
          look();
        }
        return { bytes, rows: res.headers.get("x-compass-export-rows"), capped: res.headers.get("x-compass-export-capped") };
      });
    };
    await list("?q=nothing-is-called-this"); // what loads only when an export first runs
    const h = await held((look) => list("", look));
    say(`tickets CSV ${(h.result.bytes / MB).toFixed(1)} MB`, h);
    assert.deepEqual([h.result.rows, h.result.capped], ["10000", "1"]);
    assert.ok(h.result.bytes > 2.5 * MB);
    assert.ok(h.most < 2.5, `held ${h.most} MB`);
  });

  test("the whole workspace, with 120 MB of files: a stream from end to end", async () => {
    const cloud = process.env.COMPASSDOCS_CLOUD;
    process.env.COMPASSDOCS_CLOUD = "1";
    try {
      for (let i = 0; i < 6; i++) await uploads.saveUpload(randomBytes(20 * MB), ".bin");
      const by = { id: null, name: "Ada Admin", role: "admin" };
      const row = await workspaceExport.startWorkspaceExport(by, null, { run: false });
      const made = await held(() => workspaceExport.runWorkspaceExport(row.id, by));
      say("workspace export", made);
      assert.equal(made.result?.status, "ready", JSON.stringify(made.result));
      assert.ok(Number(made.result!.size) > 120 * MB);
      assert.ok(made.most < 40, `held ${made.most} MB while it was made`);
      const down = await held(async () => {
        const { stream } = await workspaceExport.openWorkspaceExport(row.id, by, null);
        const hash = createHash("sha256");
        for await (const c of stream) hash.update(c as Buffer);
        return hash.digest("hex");
      });
      say("workspace export, downloaded", down);
      assert.equal(down.result, made.result!.sha256);
      assert.ok(down.most < 16, `held ${down.most} MB while it was sent`);
    } finally {
      if (cloud === undefined) delete process.env.COMPASSDOCS_CLOUD;
      else process.env.COMPASSDOCS_CLOUD = cloud;
    }
  });
});
