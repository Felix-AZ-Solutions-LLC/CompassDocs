// COMPASSDOCS_TRUSTED_PROXY_HOPS (lib/audit ipFrom) and what 0 means (the
// sign-in review of December 2026, F1): no proxy is in front, so no
// forwarded address is believed. The one honest address is then the
// connection's own, which the server entry (scripts/start.cjs) writes into
// a header of its own before Next sees the request; without that entry the
// address is unknown, never the client's X-Forwarded-For.
//
// No database. The server here listens on the loopback interface only.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/trusted-proxy-hops.test.ts

import http from "node:http";
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { ipFrom, trustedProxyHops, PEER_HEADER } from "../src/lib/audit";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const entry = require("../scripts/start.cjs") as {
  noProxy: (env?: Record<string, string | undefined>) => boolean;
  stampPeer: (server: http.Server) => http.Server;
  PEER_HEADER: string;
};

const flag = globalThis as { __compassPeerStamp?: boolean };
const saved = process.env.COMPASSDOCS_TRUSTED_PROXY_HOPS;

afterEach(() => {
  if (saved === undefined) delete process.env.COMPASSDOCS_TRUSTED_PROXY_HOPS;
  else process.env.COMPASSDOCS_TRUSTED_PROXY_HOPS = saved;
  delete flag.__compassPeerStamp;
});

const req = (headers: Record<string, string>) => new Request("https://docs.example.test/api/auth/login", { headers });

test("the default is 1: unset, empty (what docker compose passes) or not a number; 0 only when it says 0", () => {
  assert.equal(trustedProxyHops({}), 1);
  assert.equal(trustedProxyHops({ COMPASSDOCS_TRUSTED_PROXY_HOPS: "" }), 1);
  assert.equal(trustedProxyHops({ COMPASSDOCS_TRUSTED_PROXY_HOPS: "  " }), 1);
  assert.equal(trustedProxyHops({ COMPASSDOCS_TRUSTED_PROXY_HOPS: "none" }), 1);
  assert.equal(trustedProxyHops({ COMPASSDOCS_TRUSTED_PROXY_HOPS: "-1" }), 1);
  assert.equal(trustedProxyHops({ COMPASSDOCS_TRUSTED_PROXY_HOPS: "2" }), 2);
  assert.equal(trustedProxyHops({ COMPASSDOCS_TRUSTED_PROXY_HOPS: "0" }), 0);
  assert.equal(trustedProxyHops({ COMPASSDOCS_TRUSTED_PROXY_HOPS: " 0 " }), 0);
  for (const [v, want] of [[undefined, false], ["", false], ["1", false], ["0", true], [" 0 ", true]] as const) {
    assert.equal(entry.noProxy({ COMPASSDOCS_TRUSTED_PROXY_HOPS: v }), want, `start.cjs agrees for ${JSON.stringify(v)}`);
  }
  assert.equal(entry.PEER_HEADER, PEER_HEADER, "one header name in both files");
});

test("behind the bundled proxy nothing changes: the entry the proxy added is read, and the peer header is not", () => {
  delete process.env.COMPASSDOCS_TRUSTED_PROXY_HOPS;
  assert.equal(ipFrom(req({ "x-forwarded-for": "198.51.100.7, 203.0.113.9" })), "203.0.113.9");
  assert.equal(ipFrom(req({ "x-real-ip": "203.0.113.10" })), "203.0.113.10");
  flag.__compassPeerStamp = true;
  assert.equal(ipFrom(req({ "x-forwarded-for": "203.0.113.9", [PEER_HEADER]: "192.0.2.1" })), "203.0.113.9");
  process.env.COMPASSDOCS_TRUSTED_PROXY_HOPS = "2";
  assert.equal(ipFrom(req({ "x-forwarded-for": "198.51.100.7, 203.0.113.9, 10.0.0.2" })), "203.0.113.9");
});

test("0: X-Forwarded-For and X-Real-IP are never believed; without the server entry the address is unknown", () => {
  process.env.COMPASSDOCS_TRUSTED_PROXY_HOPS = "0";
  const forged = { "x-forwarded-for": "198.51.100.7", "x-real-ip": "198.51.100.8", [PEER_HEADER]: "198.51.100.9" };
  assert.equal(ipFrom(req(forged)), null, "nothing the client sent is an address (it was 198.51.100.7)");
  // The server entry ran: the header is its own, written from the socket.
  flag.__compassPeerStamp = true;
  assert.equal(ipFrom(req({ ...forged, [PEER_HEADER]: "::ffff:192.0.2.44" })), "192.0.2.44");
  assert.equal(ipFrom(req({ "x-forwarded-for": "198.51.100.7" })), null, "and still never X-Forwarded-For");
});

test("the server entry removes the client's forwarded headers and writes the connection's own address, before the app's handler runs", async () => {
  let seen: http.IncomingHttpHeaders = {};
  const server = http.createServer((r, res) => {
    seen = r.headers;
    res.end("ok");
  });
  entry.stampPeer(server);
  assert.equal(flag.__compassPeerStamp, true, "and says so, so the app believes the header");
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const port = (server.address() as { port: number }).port;
    await new Promise<void>((resolve, reject) => {
      const out = http.request(
        { host: "127.0.0.1", port, path: "/", headers: { "X-Forwarded-For": "198.51.100.7", "X-Real-IP": "198.51.100.8", [PEER_HEADER]: "198.51.100.9" } },
        (res) => res.resume().on("end", resolve)
      );
      out.on("error", reject);
      out.end();
    });
    assert.equal(seen["x-forwarded-for"], undefined);
    assert.equal(seen["x-real-ip"], undefined);
    assert.match(String(seen[PEER_HEADER]), /^(::ffff:)?127\.0\.0\.1$/, "the socket's peer, not what the client wrote");
    process.env.COMPASSDOCS_TRUSTED_PROXY_HOPS = "0";
    assert.equal(ipFrom(req({ [PEER_HEADER]: String(seen[PEER_HEADER]) })), "127.0.0.1");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
