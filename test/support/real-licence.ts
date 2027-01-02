// The licence as it really works, for a test: lib/ee and lib/license
// themselves, over an edition that has the code (./licensed-edition), and
// keys signed here. Only the vendor's public key is swapped, at the moment
// Node checks a signature, so nothing in src/ differs from what ships.
//
// Import it after the harness (which puts ./ee-stub in lib/ee's place) and
// before any module of the app: it takes the stub's place.

import "./ee-stub";
import crypto, { generateKeyPairSync, sign, type KeyLike } from "node:crypto";
import Module from "node:module";
import path from "node:path";

const ROOT = path.join(__dirname, "..", "..");
const REAL = path.join(ROOT, "src", "lib", "ee.ts");
const loader = Module as unknown as { _resolveFilename: (request: string, parent: { filename?: string } | null, ...rest: unknown[]) => string };
const before = loader._resolveFilename;
loader._resolveFilename = function (request, parent, ...rest) {
  if (request === "@ee") return path.join(__dirname, "licensed-edition", "index.ts");
  if (request === "@/lib/ee" || (/^\.\.?\/ee$/.test(request) && path.resolve(path.dirname(parent?.filename ?? ""), request) === REAL.slice(0, -3))) return REAL;
  return before.call(this, request, parent, ...rest);
};

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const verify = crypto.verify as (alg: null, data: Buffer, key: KeyLike, signature: Buffer) => boolean;
Object.assign(crypto, {
  verify: (alg: null, data: Buffer, key: KeyLike, signature: Buffer) => verify(alg, data, typeof key === "string" && key.includes("BEGIN PUBLIC KEY") ? publicKey : key, signature),
});

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** A signed key that runs out in `days` (negative: it has). */
export function licenceKey(days: number, claims: Record<string, unknown> = {}): string {
  const body = Buffer.from(JSON.stringify({ id: "tests", customer: "Test Company", plan: "enterprise", features: ["helpdesk", "policy_ack", "training"], seats: 0, agents: -1, issued: day(-400), expires: day(days), ...claims }));
  return `${body.toString("base64url")}.${sign(null, body, privateKey).toString("base64url")}`;
}
