// What's new (lib/whats-new), the parts that need no database: the format of
// whats-new.json, which copy wins, who sees which items, what the page
// shows after a gap, when it opens, and the website fetch.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/whats-new.test.ts

import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import builtIn from "../whats-new.json";
import { cleanRelease, compareReleases, documentProblems, isVersion, LIMITS, releaseProblems, upTo } from "../src/lib/whats-new/format.mjs";
import {
  baselineFor,
  isFor,
  MAX_MERGED,
  mergeReleases,
  newsCards,
  nextVersionState,
  parseFrom,
  parseVersionState,
  readReleases,
  releasesFor,
  releasesSince,
  type NewsItem,
  type NewsRelease,
  type NewsViewer,
} from "../src/lib/whats-new/select";
import { fetchReleases, refreshWhatsNew, remoteReleases, resetWhatsNewForTests, whatsNewUrl, WHATS_NEW_URL } from "../src/lib/whats-new/remote";
import { arriving, isPageLoad, whatsNewHref } from "../src/lib/whats-new";
import { currentVersion } from "../src/lib/version";

const item = (o: Partial<NewsItem> = {}): NewsItem => ({ for: "everyone", title: "A thing", text: "It does this.", ...o });
const release = (version: string, items: NewsItem[] = [item({ title: version })], date = "2026-01-01"): NewsRelease => ({ version, date, title: `Release ${version}`, items });
const doc = (...releases: unknown[]) => ({ schema: 1, releases });

const nobody: NewsViewer = { helpdesk: false, desk: false, deskAdmin: false, admin: false };
const member: NewsViewer = { ...nobody, helpdesk: true };
const agent: NewsViewer = { ...member, desk: true };
const admin: NewsViewer = { ...nobody, admin: true };

describe("the format", () => {
  test("the file in the repository is valid", () => assert.deepEqual(documentProblems(builtIn), []));

  const bad: [string, unknown, RegExp][] = [
    ["a pre-release", { ...release("1.0.0"), version: "1.0.0-rc.1" }, /version/],
    ["a leading zero", { ...release("1.0.0"), version: "1.02.0" }, /version/],
    ["a date that isn't one", { ...release("1.0.0"), date: "2026-02-30" }, /real date/],
    ["no title", { ...release("1.0.0"), title: "" }, /"title" is missing/],
    ["no items", { ...release("1.0.0"), items: [] }, /"items"/],
    ["both nothing and items", { ...release("1.0.0"), nothing: "x" }, /keep one/],
    ["an unknown audience", release("1.0.0", [item({ for: "customers" as never })]), /"for"/],
    ["an unknown need", release("1.0.0", [item({ needs: "training" as never })]), /"needs"/],
    ["an unknown picture", release("1.0.0", [item({ picture: "cat" as never })]), /"picture"/],
    ["too long a text", release("1.0.0", [item({ text: "x".repeat(LIMITS.text + 1) })]), /more than 300/],
    ["a line break", release("1.0.0", [item({ text: "one\ntwo" })]), /control character/],
    ["text turned around", release("1.0.0", [item({ title: "abc\u202edef" })]), /control character/],
    ["too many items", release("1.0.0", Array.from({ length: LIMITS.items + 1 }, () => item())), /more than 12/],
  ];
  for (const [name, r, why] of bad) test(`refuses ${name}`, () => assert.match(releaseProblems(r).join("\n"), why));

  for (const href of ["https://evil.test/", "//evil.test", "/\\evil.test", "help", "javascript:alert(1)", "/a/../b", "/.git", "/%2f%2fevil", "/a b", "/a\n", "", "/a//b"]) {
    test(`refuses the link ${JSON.stringify(href)}`, () => assert.match(releaseProblems(release("1.0.0", [item({ link: { label: "Go", href } })])).join("\n"), /link\.href/));
  }
  for (const href of ["/", "/desk", "/desk/settings/attachments", "/admin/spaces?edit=1#top"]) {
    test(`takes the link ${href}`, () => assert.deepEqual(releaseProblems(release("1.0.0", [item({ link: { label: "Go", href } })])), []));
  }

  test("the whole file: newest first, once each, dates in step", () => {
    assert.match(documentProblems(doc(release("1.0.0"), release("1.1.0"))).join(), /newest goes first/);
    assert.match(documentProblems(doc(release("1.1.0"), release("1.1.0"))).join(), /listed twice/);
    assert.match(documentProblems(doc(release("1.1.0"), { ...release("1.0.0"), date: "2026-01-02" })).join(), /dated after/);
    assert.match(documentProblems({ schema: 2, releases: [release("1.0.0")] }).join(), /"schema"/);
    for (const d of [null, [], "x", { schema: 1 }, { schema: 1, releases: [] }]) assert.equal(documentProblems(d).length, 1);
  });

  test("versions compare by number", () => {
    assert.ok(compareReleases("1.10.0", "1.9.9") > 0);
    assert.equal(compareReleases("1.2.3", "1.2.3"), 0);
    assert.equal(isVersion("v1.2.3"), false);
  });

  test("only known fields travel further", () => {
    const r = cleanRelease({ ...release("1.0.0", [{ ...item(), html: "<b>" } as never]), extra: 1 });
    assert.deepEqual(r, release("1.0.0"  , [item()]));
  });

  test("upTo keeps the versions up to the one released", () => {
    assert.deepEqual(upTo(doc(release("1.2.0"), release("1.1.0"), release("1.0.0")), "1.1.0").releases.map((r: NewsRelease) => r.version), ["1.1.0", "1.0.0"]);
  });
});

describe("which copy is shown", () => {
  test("nothing newer than the running version, and a broken release is left out alone", () => {
    const d = doc(release("1.3.0"), { ...release("1.2.0"), items: [{ for: "robots" }] }, release("1.1.0"), release("1.0.0"));
    assert.deepEqual(readReleases(d, "1.2.0").map((r) => r.version), ["1.1.0", "1.0.0"]);
    assert.deepEqual(readReleases({ schema: 9, releases: [release("1.0.0")] }, "1.2.0"), []);
  });
  test("the website's entry wins, version by version", () => {
    const merged = mergeReleases([release("1.1.0"), release("1.0.0")], [{ version: "1.1.0", date: "2026-01-01", nothing: "Withdrawn." }, release("0.9.0")]);
    assert.deepEqual(merged.map((r) => [r.version, r.nothing]), [["1.1.0", "Withdrawn."], ["1.0.0", undefined], ["0.9.0", undefined]]);
  });
});

describe("who sees what", () => {
  const sees = (who: NewsViewer) => ({
    everyone: isFor(item(), who),
    help: isFor(item({ needs: "helpdesk" }), who),
    agents: isFor(item({ for: "agents" }), who),
    admins: isFor(item({ for: "admins" }), who),
    deskAdmins: isFor(item({ for: "admins", needs: "helpdesk" }), who),
  });
  test("a member without the helpdesk license", () => assert.deepEqual(sees(nobody), { everyone: true, help: false, agents: false, admins: false, deskAdmins: false }));
  test("a member with it", () => assert.deepEqual(sees(member), { everyone: true, help: true, agents: false, admins: false, deskAdmins: false }));
  test("an agent", () => assert.deepEqual(sees(agent), { everyone: true, help: true, agents: true, admins: false, deskAdmins: false }));
  test("an admin without the license", () => assert.deepEqual(sees(admin), { everyone: true, help: false, agents: false, admins: true, deskAdmins: false }));
  test("someone who runs the desk but not Settings", () =>
    assert.deepEqual(sees({ ...agent, deskAdmin: true }), { everyone: true, help: true, agents: true, admins: false, deskAdmins: true }));

  test("cards: admins, agents, everyone; the lead is the newest, and only its picture stays", () => {
    const cards = newsCards([
      release("1.2.0", [item({ title: "plain" }), item({ title: "drawn", picture: "request" }), item({ title: "a", for: "admins" })]),
      release("1.1.0", [item({ title: "old", picture: "queue" }), item({ title: "g", for: "agents", picture: "queue" })]),
    ]);
    assert.deepEqual(
      cards.map((c) => [c.audience, c.lead.title, c.lead.picture, c.items.map((i) => [i.title, i.picture])]),
      [
        ["admins", "a", undefined, []],
        ["agents", "g", undefined, []],
        ["everyone", "drawn", "request", [["plain", undefined], ["old", undefined]]],
      ]
    );
    assert.deepEqual(newsCards([]), []);
  });

  test("a release with nothing for the person drops out", () => {
    const rs = releasesFor([{ version: "1.2.0", date: "2026-01-01", nothing: "x" }, release("1.1.0", [item({ for: "admins" })]), release("1.0.0")], nobody);
    assert.deepEqual(rs.map((r) => r.version), ["1.0.0"]);
  });
});

describe("when it opens", () => {
  const since = "2026-06-01T00:00:00.000Z";
  const old = "2026-01-01T00:00:00.000Z";
  const state = { version: "1.2.0", since, previous: "1.1.0" };
  const at = (seen: string, createdAt = old, s: typeof state | { version: string; since: string; previous: null } | null = state, running = "1.2.0") => baselineFor(running, s, { seen, createdAt });

  test("seen it, or something newer: no", () => {
    assert.deepEqual(at("1.2.0"), { kind: "leave" });
    assert.deepEqual(at("1.3.0"), { kind: "leave" });
  });
  test("saw an earlier one: everything since", () => assert.deepEqual(at("1.0.0"), { kind: "updated", from: "1.0.0" }));
  test("an account made since this version started is new, not updated", () => {
    assert.deepEqual(at("", since), { kind: "new-here" });
    assert.deepEqual(at("", "2026-07-01T00:00:00Z"), { kind: "new-here" });
  });
  test("an older account with nothing on record: since the version before, or only this one", () => {
    assert.deepEqual(at(""), { kind: "updated", from: "1.1.0" });
    assert.deepEqual(at("", old, { ...state, previous: null }), { kind: "updated", from: null });
  });
  test("never after a downgrade, and never before the version is recorded", () => {
    assert.deepEqual(at("1.0.0", old, state, "1.1.5"), { kind: "leave" });
    assert.deepEqual(at("1.0.0", old, state, "1.3.0"), { kind: "leave" });
    assert.deepEqual(at("1.0.0", old, null), { kind: "leave" });
    assert.deepEqual(baselineFor("1.2.0-rc.1", state, { seen: "", createdAt: old }), { kind: "leave" });
  });

  test("the recorded version only goes up", () => {
    const now = "2026-08-01T00:00:00.000Z";
    assert.deepEqual(nextVersionState(null, "1.2.0", now), { version: "1.2.0", since: now, previous: null });
    assert.deepEqual(nextVersionState(state, "1.3.0", now), { version: "1.3.0", since: now, previous: "1.2.0" });
    assert.equal(nextVersionState(state, "1.2.0", now), null);
    assert.equal(nextVersionState(state, "1.1.0", now), null);
    assert.equal(nextVersionState(null, "dev", now), null);
    assert.deepEqual(parseVersionState(JSON.stringify(state)), state);
    for (const raw of [undefined, null, "", "{", "null", "[]", '{"version":"x","since":"2026-01-01"}', '{"version":"1.0.0","since":"soon"}']) assert.equal(parseVersionState(raw), null);
  });

  test("after a gap: every release since, newest first, at most five; else the running one", () => {
    const rs = ["1.7.0", "1.6.0", "1.5.0", "1.4.0", "1.3.0", "1.2.0", "1.1.0"].map((v) => release(v));
    assert.deepEqual(releasesSince(rs, "1.4.0", "1.7.0").map((r) => r.version), ["1.7.0", "1.6.0", "1.5.0"]);
    assert.equal(releasesSince(rs, "1.0.0", "1.7.0").length, MAX_MERGED);
    assert.deepEqual(releasesSince(rs, null, "1.6.0").map((r) => r.version), ["1.6.0"]);
    assert.deepEqual(releasesSince(rs, "1.5.0", "1.6.0").map((r) => r.version), ["1.6.0"]);
    assert.deepEqual(releasesSince(rs, null, "1.6.1"), []);
  });

  test("the address: from and next", () => {
    assert.equal(parseFrom("0"), null);
    assert.equal(parseFrom("1.2.0"), "1.2.0");
    for (const v of [undefined, "", "latest", ["1.2.0"]]) assert.equal(parseFrom(v), undefined);
    assert.equal(whatsNewHref("app", "1.2.0", "/"), "/whats-new?from=1.2.0");
    assert.equal(whatsNewHref("app", null, "/?latest=mine"), "/whats-new?from=0&next=%2F%3Flatest%3Dmine");
    assert.equal(whatsNewHref("desk", null, "/desk?source=pwa"), "/desk/whats-new?from=0&next=%2Fdesk%3Fsource%3Dpwa");
    assert.equal(whatsNewHref("app", null, "//evil.test"), "/whats-new?from=0");
  });

  test("only someone arriving", () => {
    const h = (o: Record<string, string>) => new Headers(o);
    const from = (path: string) => h({ referer: `https://docs.example.test${path}` });
    assert.ok(arriving(h({ "sec-fetch-dest": "document" }), "app"));
    assert.ok(arriving(h({ "sec-fetch-dest": "empty" }), "app"));
    assert.ok(arriving(h({}), "desk"), "an install on plain HTTP: the browser sends no Sec-Fetch headers");
    for (const dest of ["iframe", "embed", "object", "image"]) assert.equal(arriving(h({ "sec-fetch-dest": dest }), "app"), false, dest);
    assert.equal(arriving(h({ "sec-purpose": "prefetch;prerender" }), "app"), false);
    assert.equal(arriving(h({ "next-router-prefetch": "1" }), "app"), false);
    // Continue never bounces back, even when "seen" could not be stored.
    for (const p of ["/whats-new?from=0", "/desk/whats-new"]) for (const home of ["app", "desk"] as const) assert.equal(arriving(from(p), home), false);
    // In the desk, going back to the queue is not arriving.
    for (const p of ["/desk", "/desk/tickets/42"]) assert.equal(arriving(from(p), "desk"), false);
    assert.ok(arriving(from("/login"), "desk"));
    assert.ok(arriving(from("/"), "desk"));
    assert.ok(arriving(from("/desk/tickets/42"), "app"));
    assert.ok(isPageLoad(h({ accept: "text/html,application/xhtml+xml" })));
    assert.equal(isPageLoad(h({ accept: "*/*" })), false);
  });
});

describe("the website's copy", () => {
  const url = "https://news.example.test/whats-new.json";
  const json = (body: unknown, init: ResponseInit = {}) => new Response(typeof body === "string" ? body : JSON.stringify(body), init);
  const answering = (...answers: (() => Response | Promise<Response>)[]) => {
    const asked: string[] = [];
    return { asked, fetcher: async (u: string) => (asked.push(u), answers[Math.min(asked.length, answers.length) - 1]()) };
  };
  const good = () => json(doc(release("999.0.0"), release("0.1.0")));
  const env = process.env.COMPASSDOCS_WHATS_NEW_URL;
  afterEach(() => {
    if (env === undefined) delete process.env.COMPASSDOCS_WHATS_NEW_URL;
    else process.env.COMPASSDOCS_WHATS_NEW_URL = env;
    resetWhatsNewForTests();
  });

  test("the address, and switching it off", () => {
    assert.equal(whatsNewUrl({}), WHATS_NEW_URL);
    assert.equal(whatsNewUrl({ COMPASSDOCS_WHATS_NEW_URL: ` ${url} ` }), url);
    for (const off of ["", "  ", "off", "OFF"]) assert.equal(whatsNewUrl({ COMPASSDOCS_WHATS_NEW_URL: off }), null);
  });

  test("reads the file, up to the running version", async () => {
    assert.deepEqual((await fetchReleases(url, "1.0.0", answering(good).fetcher)).map((r) => r.version), ["0.1.0"]);
  });

  test("follows a redirect on the same host only", async () => {
    const to = (location: string) => () => new Response(null, { status: 302, headers: { location } });
    const same = answering(to("/v2/whats-new.json"), good);
    await fetchReleases(url, "1.0.0", same.fetcher);
    assert.deepEqual(same.asked, [url, "https://news.example.test/v2/whats-new.json"]);
    for (const location of ["https://other.example.test/x", "http://news.example.test/x", "//other.example.test/x"]) {
      const other = answering(to(location), good);
      await assert.rejects(fetchReleases(url, "1.0.0", other.fetcher), /another host/);
      assert.equal(other.asked.length, 1, "the other host is never asked");
    }
    await assert.rejects(fetchReleases(url, "1.0.0", answering(to("/again")).fetcher), /too many redirects/);
  });

  test("refuses what isn't the file", async () => {
    const no = (answer: () => Response, why: RegExp) => assert.rejects(fetchReleases(url, "1.0.0", answering(answer).fetcher), why);
    await no(() => json("<html>"), /not JSON/);
    await no(() => json({ schema: 2, releases: [] }), /schema/);
    await no(() => json("", { status: 503 }), /HTTP 503/);
    await no(() => json(" ".repeat(256 * 1024 + 1)), /larger than 256 KB/);
  });

  test("never waited for; a failure keeps what there is and is said once", async (t) => {
    process.env.COMPASSDOCS_WHATS_NEW_URL = url;
    const warn = t.mock.method(console, "warn", () => {});
    const site = answering(() => { throw new Error("down"); });
    await refreshWhatsNew(site.fetcher);
    await refreshWhatsNew(site.fetcher);
    assert.equal(site.asked.length, 1, "not asked again until the next try is due");
    assert.equal(warn.mock.callCount(), 1);
    assert.match(String(warn.mock.calls[0].arguments[0]), /\[whats-new\].*down.*built into this version/);
    assert.deepEqual(remoteReleases(), []);

    resetWhatsNewForTests();
    let answer = (_: Response) => {};
    const slow = answering(() => new Promise<Response>((r) => (answer = r)));
    const refresh = refreshWhatsNew(slow.fetcher);
    assert.deepEqual(remoteReleases(), [], "answers at once while the first request is still out");
    answer(good());
    await refresh;
    assert.deepEqual(remoteReleases().map((r) => r.version), ["0.1.0"]);
    assert.equal(slow.asked.length, 1);
  });

  test("off: nothing is asked and nothing fetched earlier is used", async () => {
    process.env.COMPASSDOCS_WHATS_NEW_URL = url;
    await refreshWhatsNew(answering(good).fetcher);
    process.env.COMPASSDOCS_WHATS_NEW_URL = "off";
    const site = answering(good);
    await refreshWhatsNew(site.fetcher);
    assert.equal(site.asked.length, 0);
    assert.deepEqual(remoteReleases(), []);
  });
});

test("the running version is one the page knows how to compare", () => assert.ok(isVersion(currentVersion())));
