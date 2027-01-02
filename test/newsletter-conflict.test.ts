// Two people on one newsletter (1.29.0): PATCH /api/newsletter/[id] with the
// base_updated_at a page loaded refuses to write over what someone saved
// since, and an author may edit a piece in review without being told they
// can't change an approver list they didn't change. The route handler is
// called directly, as in test/ack-audience.test.ts.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/newsletter-conflict.test.ts

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import { createNewsletterDraft, createSession, createUser, deleteNewsletter, getNewsletter, getNewsletterApproverIds, setNewsletterApprovers, setNewsletterStatus, setUserNewsletterRole } from "../src/lib/db";
import { hashPassword, newToken } from "../src/lib/password";
import { fixtureQuery } from "./support/retry";

let currentRequest: Request | null = null;
const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.newsletter-conflict.virtual.js");
{
  const headers = new Module(HEADERS_STUB);
  headers.filename = HEADERS_STUB;
  headers.loaded = true;
  headers.exports = {
    headers: async () => new Headers(currentRequest?.headers ?? {}),
    cookies: async () => ({
      get: (name: string) => {
        const m = new RegExp(`(?:^|; )${name}=([^;]*)`).exec(currentRequest?.headers.get("cookie") ?? "");
        return m ? { name, value: m[1] } : undefined;
      },
      getAll: () => [],
      has: () => false,
    }),
    draftMode: async () => ({ isEnabled: false }),
  };
  require.cache[HEADERS_STUB] = headers;
  const loader = Module as unknown as { _resolveFilename: (request: string, ...rest: unknown[]) => string };
  const resolve = loader._resolveFilename;
  loader._resolveFilename = function (request: string, ...rest: unknown[]) {
    return request === "next/headers" ? HEADERS_STUB : resolve.call(this, request, ...rest);
  };
}

const STAMP = `nlconf-${Date.now()}`;
type Who = "author" | "approver" | "contributor" | "reader";
const who = {} as Record<Who, { id: number; session: string }>;
let id = 0;

async function save(as: Who, body: object): Promise<{ status: number; body: any }> {
  const { PATCH } = await import("../src/app/api/newsletter/[id]/route");
  currentRequest = new Request(`http://localhost/api/newsletter/${id}`, {
    method: "PATCH",
    headers: { cookie: `compass_session=${who[as].session}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.41" },
    body: JSON.stringify(body),
  });
  try {
    const res = await PATCH(currentRequest, { params: Promise.resolve({ id: String(id) }) });
    return { status: res.status, body: await res.json() };
  } finally {
    currentRequest = null;
  }
}

before(async () => {
  for (const name of ["author", "approver", "contributor", "reader"] as const) {
    const { hash, salt } = await hashPassword("Conflict!12345");
    const u = await createUser({ username: `${STAMP}-${name}`, name: `${name} ${STAMP}`, email: `${STAMP}-${name}@example.test`, role: "viewer", passwordHash: hash, passwordSalt: salt });
    if (name !== "reader") await setUserNewsletterRole(u.id, name === "approver" ? "approver" : "contributor");
    const session = newToken();
    await createSession(session, u.id, new Date(Date.now() + 3_600_000).toISOString());
    who[name] = { id: u.id, session };
  }
  id = (await createNewsletterDraft({ subject: "Welcome", body: "First text", author_name: "Author", created_by: who.author.id, mode: "newsletter", group_ids: "" })).id;
});

after(async () => {
  const ids = Object.values(who).map((w) => w.id);
  if (id) await deleteNewsletter(id);
  await fixtureQuery("DELETE FROM sessions WHERE user_id = ANY($1)", [ids]);
  await fixtureQuery("DELETE FROM users WHERE id = ANY($1)", [ids]);
});

describe("two people on one newsletter", () => {
  test("a save over a newer one is refused with what is saved now, and writes nothing", async () => {
    const opened = (await getNewsletter(id))!.updated_at;
    const base = new Date(opened).toISOString();
    const first = await save("approver", { body: "The approver's text", base_updated_at: base });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const second = await save("author", { body: "The author's text", base_updated_at: base });
    assert.equal(second.status, 409);
    assert.equal(second.body.conflict, true);
    assert.equal(second.body.newsletter.body, "The approver's text");
    assert.equal((await getNewsletter(id))!.body, "The approver's text");
    // From what is saved now, it goes through.
    const third = await save("author", { body: "Both texts", base_updated_at: second.body.newsletter.updated_at });
    assert.equal(third.status, 200);
    assert.equal((await getNewsletter(id))!.body, "Both texts");
  });

  test("a status that moved since counts too", async () => {
    const base = new Date((await getNewsletter(id))!.updated_at).toISOString();
    await setNewsletterStatus(id, "draft");
    const now = new Date((await getNewsletter(id))!.updated_at).toISOString();
    assert.notEqual(now, base);
    const r = await save("author", { body: "Late", base_updated_at: base });
    assert.equal(r.status, 409);
  });

  test("without a base the last save wins, as before; a bad base is refused", async () => {
    assert.equal((await save("author", { body: "No base" })).status, 200);
    assert.equal((await save("author", { body: "x", base_updated_at: "yesterday-ish" })).status, 400);
    assert.equal((await getNewsletter(id))!.body, "No base");
  });

  test("the author edits a piece in review; its approver list only an approver changes", async () => {
    await setNewsletterStatus(id, "in_review");
    await setNewsletterApprovers(id, [who.approver.id]);
    const same = await save("author", { body: "Fixed a typo", approver_ids: [who.approver.id] });
    assert.equal(same.status, 200, JSON.stringify(same.body));
    const other = await save("author", { body: "Sneaky", approver_ids: [] });
    assert.equal(other.status, 403);
    assert.equal((await getNewsletter(id))!.body, "Fixed a typo", "a refused save writes nothing");
    assert.deepEqual(await getNewsletterApproverIds(id), [who.approver.id]);
  });

  test("somebody who doesn't work on it is told nothing of it, also when they change nothing", async () => {
    for (const as of ["contributor", "reader"] as const) {
      for (const body of [{}, { subject: "Mine" }]) {
        const r = await save(as, body);
        assert.equal(r.status, 404, `${as} ${JSON.stringify(body)}`);
        assert.equal(r.body.newsletter, undefined);
      }
    }
    // Once sent, its readers may read it; the answer to a change is still no.
    await fixtureQuery("UPDATE newsletters SET status = 'sent', audience = 'everyone' WHERE id = $1", [id]);
    assert.equal((await save("reader", {})).status, 403);
  });
});
