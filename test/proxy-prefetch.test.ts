// The router fetches the pages behind a page's links ahead of time. Nobody
// opened those, so they are not Help Center views and not pages a support
// session viewed (src/proxy.ts, 3 and 5). On a built server Next takes the
// router's headers off before the proxy runs unless next.config.js sets
// skipProxyUrlNormalize; with it the address arrives as the router wrote it,
// _rsc included, and the proxy takes that off. Calling proxy() here cannot
// show the first half: e2e/support-access.spec and
// e2e/helpdesk-help-centre.spec do, on the built server.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/proxy-prefetch.test.ts

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { pageQuery, PREFETCH_HEADER, proxy, RETURN_PATH_HEADER } from "../src/proxy";
import { SESSION_COOKIE_NAME, SUPPORT_ACTIVITY_HEADER, SUPPORT_TOKEN_PREFIX } from "../src/lib/support-policy";

// What `next build` puts in from skipProxyUrlNormalize: the address reaches proxy() as it was written.
process.env.__NEXT_NO_MIDDLEWARE_URL_NORMALIZE = "1";

const passedOn = (address: string, headers: Record<string, string> = {}) => {
  const res = proxy(new NextRequest(new URL(address, "http://localhost:3000"), { headers }));
  return (name: string) => res.headers.get(`x-middleware-request-${name}`);
};
const support = { cookie: `${SESSION_COOKIE_NAME}=${SUPPORT_TOKEN_PREFIX.read_only}abc` };

describe("pages fetched ahead of time", () => {
  test("Next is told to leave the router's headers on for the proxy", async () => {
    const config = (await import("../next.config.js")).default as { skipProxyUrlNormalize?: boolean };
    assert.equal(config.skipProxyUrlNormalize, true);
  });

  test("a prefetch is marked and is no page viewed; opening the page is", () => {
    const ahead = passedOn("/doc/12?_rsc=1a2b3", { ...support, rsc: "1", "next-router-prefetch": "1", "next-router-segment-prefetch": "/_tree" });
    assert.equal(ahead(PREFETCH_HEADER), "1");
    assert.equal(ahead(SUPPORT_ACTIVITY_HEADER), null);
    const opened = passedOn("/doc/12?_rsc=1a2b3", { ...support, rsc: "1" });
    assert.equal(opened(PREFETCH_HEADER), null);
    assert.match(opened(SUPPORT_ACTIVITY_HEADER) ?? "", / GET \/doc\/12$/);
  });

  test("the router's _rsc is never part of the page's address, and the rest keeps its spelling", () => {
    assert.equal(passedOn("/search?q=a%20b&_rsc=1a2b3", { rsc: "1" })(RETURN_PATH_HEADER), "/search?q=a%20b");
    assert.equal(passedOn("/links?_rsc=1a2b3", { rsc: "1" })(RETURN_PATH_HEADER), "/links");
    assert.equal(pageQuery("?_rsc"), "");
    assert.equal(pageQuery("?a=1&_rsc=x&b_rsc=2&a=3"), "?a=1&b_rsc=2&a=3");
    assert.equal(pageQuery(""), "");
  });

  test("a page's Pages Router address, which would now pass as no page at all, is not served", () => {
    for (const p of ["/_next/data/build/desk.json", "/_next/data/build/index.json", "/_next/data/build/admin/support-access.json"]) {
      const res = proxy(new NextRequest(new URL(p, "http://localhost:3000"), { headers: support }));
      assert.equal(res.status, 404, p);
      assert.equal(res.headers.get("x-middleware-next"), null, p);
    }
  });
});
