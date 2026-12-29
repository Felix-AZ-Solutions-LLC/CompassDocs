// Next copies the body of every request that passes the proxy and cuts it,
// without an error, at 10 MB. The routes that take larger ones are left out
// of the proxy's matcher (src/proxy BIG_BODY_PATHS) but for the requests it
// has work to do on. These tests read the matcher as Next does.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/proxy-big-bodies.test.ts

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as pageInfo from "next/dist/build/analysis/get-page-static-info";
import { getMiddlewareRouteMatcher } from "next/dist/shared/lib/router/utils/middleware-route-matcher";
import { BIG_BODY_PATHS, config, PREFETCH_HEADER, RETURN_PATH_HEADER } from "../src/proxy";
import { SESSION_COOKIE_NAME, SUPPORT_ACTIVITY_HEADER, SUPPORT_TOKEN_PREFIX } from "../src/lib/support-policy";

// Next's own matcher over the raw headers (its testing helper rebuilds the Cookie header, which these cases are about).
// Exported, but marked internal: its types leave it out.
const { getMiddlewareMatchers } = pageInfo as unknown as { getMiddlewareMatchers: (matcher: unknown, nextConfig: object) => Parameters<typeof getMiddlewareRouteMatcher>[0] };
const match = getMiddlewareRouteMatcher(getMiddlewareMatchers(config.matcher, {}));
const runs = (url: string, headers: Record<string, string> = {}) => match(url, { headers } as unknown as Parameters<typeof match>[1], {});

const BIG = [
  "/api/helpdesk/inbound/abc123",
  "/api/helpdesk/admin/import",
  "/api/admin/migrate",
  "/api/import",
  "/api/documents/12/attachments",
  "/api/documents/12/attachments/34",
  "/api/upload-tickets/tok",
  "/api/file-requests/upload",
  "/api/file-requests/12",
  "/support/api/requests",
  "/support/api/requests/42/messages",
];

describe("large uploads", () => {
  test("an ordinary request to a route that takes them doesn't pass the proxy", () => {
    for (const p of BIG) {
      assert.equal(runs(p), false, p);
      assert.equal(runs(p, { cookie: `${SESSION_COOKIE_NAME}=0a1b2c`, "sec-fetch-dest": "empty", "sec-fetch-site": "same-origin" }), false, p);
    }
  });

  test("one the proxy must act on still does: a support session, a header only it may write, another site's subresource", () => {
    for (const p of BIG) {
      for (const prefix of Object.values(SUPPORT_TOKEN_PREFIX)) for (const c of [`${SESSION_COOKIE_NAME}=${prefix}xyz`, `a=1; ${SESSION_COOKIE_NAME}=${prefix}xyz; b=2`, `${SESSION_COOKIE_NAME}=0a1b; ${SESSION_COOKIE_NAME}=${prefix}xyz`, `${SESSION_COOKIE_NAME}=%73${prefix.slice(1)}xyz`]) assert.equal(runs(p, { cookie: c }), true, `${p} ${c}`);
      for (const h of [RETURN_PATH_HEADER, PREFETCH_HEADER, SUPPORT_ACTIVITY_HEADER]) assert.equal(runs(p, { [h]: "/x" }), true, `${p} ${h}`);
      for (const d of ["image", "audio", "video", "track", "font", "style", "script", "object", "embed"]) assert.equal(runs(p, { "sec-fetch-dest": d }), true, `${p} ${d}`);
    }
  });

  test("everything else passes it as before", () => {
    for (const p of ["/", "/desk", "/desk/tickets/42.0", "/api/importers", "/api/helpdesk/attachments", "/api/helpdesk/attachments/parts/x", "/api/documents/12", "/support", "/support/api/files/1", "/icon.png"]) assert.equal(runs(p), true, p);
    assert.equal(runs("/_next/static/a.js"), false);
  });

  test("the copies in the matcher are the one list, and every route on it exists", () => {
    const sources = config.matcher.map((m) => (typeof m === "string" ? m : m.source));
    assert.equal(sources[0], `/((?!_next/|${BIG_BODY_PATHS}).*)`);
    for (const s of sources.slice(2)) assert.equal(s, `/((?:${BIG_BODY_PATHS}).*)`);
    for (const f of ["api/helpdesk/admin/import", "api/admin/migrate", "api/import", "api/documents/[id]/attachments", "api/upload-tickets/[token]", "api/file-requests/upload", "api/file-requests/[id]", "(portal)/support/api/requests"]) assert.ok(existsSync(`src/app/${f}/route.ts`), f);
  });
});
