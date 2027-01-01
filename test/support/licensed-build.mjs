// A licensed build for the browser tests, with a licence that works nowhere else.
//
//   node test/support/licensed-build.mjs edition            before `COMPASSDOCS_EE=1 npm run build`
//   node test/support/licensed-build.mjs licence <file>     after it: writes the licence key to <file>
//
// "licence" makes a new signing key, puts its public half in place of the real
// one in the built files (.next), and signs a licence with it. The source keeps
// the real key (RELEASING.md's guard), and the private half is never written
// down. Such a build is for tests only: it is never published.

import { generateKeyPairSync, sign } from "node:crypto";
import { cpSync, existsSync, globSync, readFileSync, writeFileSync } from "node:fs";

const [step, out] = process.argv.slice(2);

if (step === "edition") {
  if (existsSync("ee")) {
    console.error("ee/ is already here; not replacing it.");
    process.exit(1);
  }
  cpSync("test/support/licensed-edition", "ee", { recursive: true });
} else if (step === "licence" && out) {
  const real = readFileSync("src/lib/license.ts", "utf8").match(/-----BEGIN PUBLIC KEY-----\s+(\S+)\s+-----END/)?.[1];
  if (!real) throw new Error("No public key in src/lib/license.ts.");
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const mine = publicKey.export({ type: "spki", format: "der" }).toString("base64");
  let changed = 0;
  for (const f of globSync("{.next/server,.next/standalone/.next/server}/**/*.js")) {
    const text = readFileSync(f, "utf8");
    if (!text.includes(real)) continue;
    writeFileSync(f, text.replaceAll(real, mine));
    changed++;
  }
  if (!changed) throw new Error("The public key isn't in the build: build first.");
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const body = Buffer.from(
    JSON.stringify({ id: "tests", customer: "Test copy", plan: "enterprise", features: ["helpdesk", "policy_ack", "training"], seats: 0, agents: -1, issued: day(-1), expires: day(60) })
  );
  writeFileSync(out, `${body.toString("base64url")}.${sign(null, body, privateKey).toString("base64url")}`);
  console.log(`Test licence written; key replaced in ${changed} built files.`);
} else {
  console.error("Use: licensed-build.mjs edition | licence <file>");
  process.exit(2);
}
