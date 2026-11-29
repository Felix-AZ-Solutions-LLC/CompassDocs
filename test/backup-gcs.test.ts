// Google Cloud Storage as a backup destination (1.24.0, Google Workspace
// parity R1). The S3 destination talks to Cloud Storage's XML API with an
// HMAC key: https://storage.googleapis.com, path-style, region "auto". No
// test may call Google, so a stand-in here behaves as the XML API does where
// it differs from AWS:
//
//   - it takes a signed PUT and DELETE at /<bucket>/<key> (SigV4, region
//     "auto", service "s3", an HMAC access key);
//   - it refuses an aws-chunked body and trailing checksum headers
//     (x-amz-trailer, STREAMING-* content hashes): AWS SDK v3's default
//     since 3.729 sends a CRC32 that way, and Cloud Storage answers 400.
//
// lib/backup-s3 asks for checksums only where required for a Cloud Storage
// endpoint. The control test shows the SDK's default failing against the same
// stand-in, so this test would catch the rule being dropped.

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { GCS_ENDPOINT, GCS_REGION, isGcsEndpoint, s3ClientOptions } from "../src/lib/backup-s3";

const ACCESS = "GOOG1EXAMPLEHMACACCESSKEY0000000000000000000000000000000";
const SECRET = "test-hmac-secret-not-a-real-one";
const BUCKET = "district-backups";

interface Seen {
  method: string;
  path: string;
  headers: IncomingMessage["headers"];
}

let server: Server;
let base = "";
const objects = new Map<string, Buffer>();
const seen: Seen[] = [];

function gcsError(code: string, message: string): string {
  return `<?xml version='1.0' encoding='UTF-8'?><Error><Code>${code}</Code><Message>${message}</Message></Error>`;
}

before(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://x");
      seen.push({ method: req.method ?? "", path: url.pathname, headers: req.headers });
      const auth = String(req.headers.authorization ?? "");
      // SigV4 with an HMAC key, scoped to region "auto" and service "s3".
      if (!new RegExp(`^AWS4-HMAC-SHA256 Credential=${ACCESS}/\\d{8}/${GCS_REGION}/s3/aws4_request, SignedHeaders=[^,]+, Signature=[0-9a-f]{64}$`).test(auth)) {
        res.writeHead(403, { "content-type": "application/xml" }).end(gcsError("SignatureDoesNotMatch", "The request signature we calculated does not match."));
        return;
      }
      // What Cloud Storage's XML API doesn't take: aws-chunked bodies and trailing checksums.
      const enc = String(req.headers["content-encoding"] ?? "");
      const hash = String(req.headers["x-amz-content-sha256"] ?? "");
      if (enc.includes("aws-chunked") || req.headers["x-amz-trailer"] || hash.startsWith("STREAMING-")) {
        res.writeHead(400, { "content-type": "application/xml" }).end(gcsError("InvalidArgument", "Invalid argument."));
        return;
      }
      const [, bucket, ...rest] = url.pathname.split("/");
      const key = decodeURIComponent(rest.join("/"));
      if (bucket !== BUCKET || !key) {
        res.writeHead(404, { "content-type": "application/xml" }).end(gcsError("NoSuchBucket", "The specified bucket does not exist."));
        return;
      }
      if (req.method === "PUT") {
        objects.set(key, Buffer.concat(chunks));
        res.writeHead(200, { etag: '"0"' }).end();
        return;
      }
      if (req.method === "DELETE") {
        objects.delete(key);
        res.writeHead(204).end();
        return;
      }
      res.writeHead(405).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
});

after(() => {
  server?.close();
});

const cfg = () => ({ bucket: BUCKET, region: GCS_REGION, endpoint: base, prefix: "compassdocs", accessKeyId: ACCESS, secretAccessKey: SECRET });

describe("lib/backup-s3: Cloud Storage's endpoint and options", () => {
  test("storage.googleapis.com (and a regional host) is Cloud Storage; others are not", () => {
    assert.equal(isGcsEndpoint(GCS_ENDPOINT), true);
    assert.equal(isGcsEndpoint("https://storage.googleapis.com/"), true);
    assert.equal(isGcsEndpoint("https://us-east1.storage.googleapis.com"), true);
    assert.equal(isGcsEndpoint("https://abc.r2.cloudflarestorage.com"), false);
    assert.equal(isGcsEndpoint("https://storage.googleapis.com.evil.example"), false);
    assert.equal(isGcsEndpoint(""), false);
    assert.equal(isGcsEndpoint(undefined), false);
    assert.equal(isGcsEndpoint("not a url"), false);
  });

  test("Cloud Storage gets checksums only where required, path-style and region auto; AWS and R2 keep the SDK's default", () => {
    const g = s3ClientOptions({ region: "", endpoint: GCS_ENDPOINT, accessKeyId: ACCESS, secretAccessKey: SECRET });
    assert.equal(g.region, "auto");
    assert.equal(g.forcePathStyle, true);
    assert.equal(g.requestChecksumCalculation, "WHEN_REQUIRED");
    assert.equal(g.responseChecksumValidation, "WHEN_REQUIRED");
    const aws = s3ClientOptions({ region: "eu-west-1", accessKeyId: "AKIA", secretAccessKey: "x" });
    assert.equal(aws.forcePathStyle, false);
    assert.equal(aws.requestChecksumCalculation, undefined, "AWS: the SDK's own default");
    const r2 = s3ClientOptions({ region: "auto", endpoint: "https://abc.r2.cloudflarestorage.com", accessKeyId: "a", secretAccessKey: "b" });
    assert.equal(r2.forcePathStyle, true);
    assert.equal(r2.requestChecksumCalculation, undefined, "R2: unchanged");
  });
});

describe("a backup to Cloud Storage (a stand-in for its XML API)", () => {
  // The real code decides by the endpoint's host, so the endpoint is Google's
  // name and only this process resolves it to the stand-in (no request leaves).
  let restore: (() => void) | null = null;
  let google = "";
  before(async () => {
    // The CommonJS module object (an ES namespace is read-only): net.connect reads dns.lookup from it at each connection.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const dns = require("node:dns") as typeof import("node:dns");
    const orig = dns.lookup;
    (dns as unknown as { lookup: unknown }).lookup = ((host: string, opts: unknown, cb?: unknown) => {
      const done = (typeof opts === "function" ? opts : cb) as (e: Error | null, a: unknown, f?: number) => void;
      const all = typeof opts === "object" && opts !== null && (opts as { all?: boolean }).all;
      if (host === "storage.googleapis.com") return all ? done(null, [{ address: "127.0.0.1", family: 4 }]) : done(null, "127.0.0.1", 4);
      return (orig as (...a: unknown[]) => void)(host, opts, cb);
    }) as typeof dns.lookup;
    restore = () => {
      (dns as unknown as { lookup: unknown }).lookup = orig;
    };
    google = `http://storage.googleapis.com:${new URL(base).port}`;
  });
  after(() => restore?.());

  function dumpFile(name: string, size: number): { file: string; bytes: Buffer } {
    const dir = mkdtempSync(path.join(tmpdir(), "gcs-"));
    const file = path.join(dir, name);
    const bytes = randomBytes(size);
    writeFileSync(file, bytes);
    return { file, bytes };
  }

  test("control: the SDK's default checksum upload is refused, as Cloud Storage refuses it", async () => {
    const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
    const { createReadStream } = await import("node:fs");
    const { file } = dumpFile("control.dump", 4096);
    const plain = new S3Client({ region: GCS_REGION, endpoint: google, forcePathStyle: true, credentials: { accessKeyId: ACCESS, secretAccessKey: SECRET } });
    await assert.rejects(
      plain.send(new PutObjectCommand({ Bucket: BUCKET, Key: "compassdocs/control.dump", Body: createReadStream(file), ContentLength: 4096 })),
      (e: Error & { name?: string }) => /InvalidArgument/.test(`${e.name} ${e.message}`),
      "the default (aws-chunked with a CRC32 trailer) is what Cloud Storage refuses"
    );
    assert.equal(objects.has("compassdocs/control.dump"), false);
  });

  test("the destination uploads a dump byte for byte under the prefix, path-style, and removes it", async () => {
    const { makeS3Destination } = await import("../src/lib/backup-destinations");
    const { file, bytes } = dumpFile("compassdocs-2026-11-29.dump", 256 * 1024);
    const dest = makeS3Destination({ ...cfg(), endpoint: google });
    assert.equal(dest.label, `Google Cloud Storage (${BUCKET})`);
    seen.length = 0;
    await dest.upload(file, "compassdocs-2026-11-29.dump");
    assert.deepEqual(objects.get("compassdocs/compassdocs-2026-11-29.dump"), bytes);
    const put = seen.find((r) => r.method === "PUT")!;
    assert.equal(put.path, `/${BUCKET}/compassdocs/compassdocs-2026-11-29.dump`, "path-style, under the prefix");
    assert.equal(put.headers["x-amz-trailer"], undefined, "no trailing checksum");
    assert.ok(!String(put.headers["content-encoding"] ?? "").includes("aws-chunked"));
    await dest.remove("compassdocs-2026-11-29.dump");
    assert.equal(objects.has("compassdocs/compassdocs-2026-11-29.dump"), false);
  });

  test("Save & test's check writes and deletes its object", async () => {
    const { testS3With } = await import("../src/lib/backup-config");
    seen.length = 0;
    assert.deepEqual(await testS3With({ ...cfg(), endpoint: google }), { ok: true });
    assert.deepEqual(seen.map((r) => `${r.method} ${r.path}`), [`PUT /${BUCKET}/compassdocs/.compassdocs-connection-test`, `DELETE /${BUCKET}/compassdocs/.compassdocs-connection-test`]);
    const bad = await testS3With({ ...cfg(), endpoint: google, accessKeyId: "GOOG1WRONG" });
    assert.equal(bad.ok, false);
    assert.match(bad.error ?? "", /^Cloud Storage test failed: /);
  });
});
