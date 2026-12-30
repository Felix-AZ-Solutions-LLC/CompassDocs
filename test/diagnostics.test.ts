// The full diagnostics check (1.31.0, lib/diag): what is recorded, what a
// report says and what it must never say, who may run and send one, and the
// command for a server that won't start.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/diagnostics.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { lockWorkspaceMail } from "./support/mail-lock";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dbReady, pool } from "../src/lib/db";
import { runFullCheck } from "../src/lib/diag/checks";
import { browserOf } from "../src/lib/diag/browser-name";
import { flushJournal, note, noteBrowserError, noteJob, noteRequestError, noteText, pageKind, recentEvents, resetJournalForTests, sweepDiagnostics } from "../src/lib/diag/journal";
import { getReport, isReportId, readBrowser, reportEmail, type DiagnosticsReport } from "../src/lib/diag/report";
import { KNOWN_ENV, unknownEnv } from "../src/lib/diag/runtime";
import { scrub, scrubDeep } from "../src/lib/diag/scrub";
import { summaryLine } from "../src/lib/diag/shared";
import { DAILY, FEATURES, KINDS, shownSetting } from "../src/lib/diag/usage";
import { resetRateLimitsForTests } from "../src/lib/rate-limit";

const ROOT = join(__dirname, "..");
const S = `diag${Date.now().toString(36)}`;
const F = fixtures(S);
/** Words that are only in the workspace's own content: none may reach a report. */
const SECRET = `zq${S}`;
let admin: string, reader: string, plain: string;
const reports: string[] = [];
const saved = new Map<string, string | null>();

async function setting(key: string, value: string) {
  if (!saved.has(key)) saved.set(key, (await pool().query("SELECT value FROM settings WHERE key = $1", [key])).rows[0]?.value ?? null);
  await pool().query("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [key, value]);
}

async function putBack() {
  for (const [k, v] of saved) await (v === null ? pool().query("DELETE FROM settings WHERE key = $1", [k]) : pool().query("UPDATE settings SET value = $2 WHERE key = $1", [k, v]));
  saved.clear();
}

/** A mail server that takes everything and keeps what it was given. */
function mailServer(): Promise<{ port: number; got: string[]; close: () => void }> {
  const got: string[] = [];
  const server: Server = createServer((s) => {
    let data = false;
    let buf = "";
    s.on("error", () => undefined);
    s.write("220 test\r\n");
    s.on("data", (d) => {
      buf += d.toString("utf8");
      if (data) {
        if (!buf.includes("\r\n.\r\n")) return;
        got.push(buf);
        buf = "";
        data = false;
        s.write("250 kept\r\n");
        return;
      }
      for (let i = buf.indexOf("\r\n"); i >= 0 && !data; i = buf.indexOf("\r\n")) {
        const line = buf.slice(0, i).toUpperCase();
        buf = buf.slice(i + 2);
        if (line === "DATA") {
          data = true;
          s.write("354 go on\r\n");
        } else if (line === "QUIT") s.end("221 bye\r\n");
        else s.write("250 ok\r\n");
      }
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ port: (server.address() as { port: number }).port, got, close: () => server.close() })));
}

before(async () => {
  await dbReady();
  const a = await F.user("admin", "admin", { email: `${SECRET}-admin@example.test` });
  await pool().query("INSERT INTO role_assignments (role_id, user_id, scope_type, space_id) SELECT id, $1, 'global', NULL FROM roles WHERE key = 'admin' ON CONFLICT DO NOTHING", [a]);
  const r = await F.user("reader");
  await F.grant("diag reader", r, ["system.diagnostics_read"]);
  admin = await F.session(a);
  reader = await F.session(r);
  plain = await F.session(await F.user("plain"));
  const space = await F.space(`${SECRET} space`);
  const doc = await F.doc(space, `${SECRET} title`, "published", `${SECRET} body`);
  await pool().query("INSERT INTO attachments (document_id, filename, stored_name, mime_type, size) VALUES ($1, $2, $3, 'application/pdf', 3)", [doc, `${SECRET}.pdf`, `${S}-gone.pdf`]);
  // Keys of this test's own: a plain password under a real one would be sealed by whichever process starts next.
  await setting("diag_test_name", `${SECRET} company`);
  await setting("diag_test_pass", "12345678");
  await setting("diag_test_choice", "weekly");
  resetJournalForTests();
});

after(async () => {
  await putBack();
  await pool().query("DELETE FROM diag_reports WHERE id = ANY($1)", [reports]);
  await pool().query("DELETE FROM diag_events WHERE message LIKE $1 OR tag = $2", [`%${S}%`, S]);
  await pool().query("DELETE FROM diag_jobs WHERE name = $1", [S]);
  await F.cleanup();
});

const list = () => require("../src/app/api/admin/diagnostics/reports/route") as typeof import("../src/app/api/admin/diagnostics/reports/route");
const file = () => require("../src/app/api/admin/diagnostics/reports/[id]/route") as typeof import("../src/app/api/admin/diagnostics/reports/[id]/route");
const send = () => require("../src/app/api/admin/diagnostics/reports/[id]/send/route") as typeof import("../src/app/api/admin/diagnostics/reports/[id]/send/route");
const client = () => require("../src/app/api/client-errors/route") as typeof import("../src/app/api/client-errors/route");
const BASE = "/api/admin/diagnostics/reports";

describe("what is taken out", () => {
  test("people, passwords, addresses and quoted values", () => {
    assert.equal(scrub("mail to jane.doe@school.org failed"), "mail to [someone]@school.org failed");
    assert.equal(scrub("postgres://u:pw1234@db/x"), "postgres://u:[redacted]@db/x");
    assert.equal(scrub("GET https://a.b/c?token=1&x=2 failed"), "GET https://a.b/c?[removed] failed");
    assert.equal(scrub("from 203.0.113.9 and 10.0.0.4"), "from [address] and 10.0.0.4");
    assert.equal(scrub('Key (email)=(jane@x.org) already exists.'), "Key (email)=([removed]) already exists.");
    assert.deepEqual(scrubDeep({ a: ["x@y.org", 4, null, { b: "Bearer abcdefghijkl" }] }), { a: ["[someone]@y.org", 4, null, { b: "Bearer [redacted]" }] });
  });

  test("a long hostile line takes no time", () => {
    const t = performance.now();
    for (const c of ["a@", "a.", "1.", "https://a?", "Key (", "%", "-"]) scrub(c.repeat(50_000));
    assert.ok(performance.now() - t < 1000, `${performance.now() - t} ms`);
  });

  test("a setting is shown when it is a switch, a number or a known word, and only said to be set otherwise", () => {
    assert.equal(shownSetting("1"), 1);
    assert.equal(shownSetting("weekly"), "weekly");
    assert.equal(shownSetting("America/Phoenix"), "America/Phoenix");
    assert.equal(shownSetting("08:30"), "08:30");
    assert.equal(shownSetting("Acme School District"), "set");
    assert.equal(shownSetting("jane@x.org"), "set");
    assert.equal(shownSetting("enc:v1:AAAA"), "set (sealed)");
    assert.deepEqual(shownSetting('{"smtp_pass":123456,"port":25}'), { smtp_pass: "set", port: 25 });
    assert.equal(shownSetting(""), "empty");
    assert.deepEqual(shownSetting('{"enabled":true,"client_id":"123","to":["a","b"],"jane@x.org":1,"name":"Jane"}'), { enabled: true, client_id: "set", to: "2 listed", name: "set" });
  });

  test("the kind of page, not what it is about", () => {
    assert.equal(pageKind("/docs/salary-review-2026?x=1"), "/docs/…");
    assert.equal(pageKind("/admin/system/diagnostics"), "/admin/system/diagnostics");
    assert.equal(pageKind("/desk/settings/email"), "/desk/settings/email");
    assert.equal(pageKind("/desk/tickets/482"), "/desk/…");
    assert.equal(pageKind("/admin/users/Jane%20Doe"), "/admin/users/…");
    assert.equal(pageKind("/"), "/");
  });

  test("browsers by name", () => {
    assert.equal(browserOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0"), "Edge 140 on Windows");
    assert.equal(browserOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"), "Safari 18 on iOS");
    assert.equal(browserOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0"), "Firefox 140 on Mac");
    assert.equal(browserOf(""), "Other on other");
  });
});

describe("the record of errors", () => {
  test("the same error about another row is one, counted; a warning and a job are kept too", async () => {
    noteText("error", `[backup] ${S} could not write part 17`);
    noteText("error", `[backup] ${S} could not write part 18\n    at x (y.js:1:2)`);
    noteText("warn", `[mail] ${S} slow`);
    noteText("error", `⨯ Error: ${S} printed by Next`);
    noteJob(S, true, 12.4);
    await flushJournal();
    noteText("error", `[backup] ${S} could not write part 19`);
    const mine = (await recentEvents(100, 1)).filter((e) => e.message.includes(S));
    assert.deepEqual(mine.map((e) => [e.level, e.tag, e.count]), [["error", "backup", 3], ["warn", "mail", 1]]);
    assert.equal(mine[0].message, `${S} could not write part 19`);
    const job = (await pool().query("SELECT last_ok_at, last_failed_at, last_ms FROM diag_jobs WHERE name = $1", [S])).rows[0];
    assert.ok(job.last_ok_at);
    assert.equal(job.last_failed_at, null);
    assert.equal(job.last_ms, 12);
  });

  test("an error in a route says which, and the reference the person saw", async () => {
    noteRequestError(Object.assign(new Error(`${S} broke for jane@x.org`), { digest: "123456789" }), "GET", "/docs/[slug]", "render");
    const e = (await recentEvents(100, 1)).find((x) => x.message.includes(`${S} broke`))!;
    assert.equal(e.message, `GET /docs/[slug]: ${S} broke for [someone]@x.org`);
    assert.equal(e.tag, "page");
    assert.match(e.stack, /^Reference: 123456789\n/);
  });

  test("one from a browser: any signed-in person, without who or where exactly", async () => {
    const body = { message: `TypeError: ${S} x is undefined`, stack: `TypeError\n at f (https://docs.school.org/_next/static/chunks/a.js:1:2)\n at https://docs.school.org/docs/${SECRET}`, path: `/docs/${SECRET}` };
    assert.equal((await call(client().POST, request("POST", "/api/client-errors", null, body))).status, 401);
    assert.equal((await call(client().POST, request("POST", "/api/client-errors", plain, {}))).status, 400);
    assert.equal((await call(client().POST, request("POST", "/api/client-errors", plain, body, { "user-agent": "Firefox/140.0 Windows" }))).status, 204);
    const e = (await recentEvents(100, 1)).find((x) => x.message.includes(`${S} x is undefined`))!;
    assert.equal(e.source, "browser");
    assert.equal(e.tag, "/docs/…");
    assert.equal(e.stack, "Firefox 140 on Windows\nat f (/_next/static/chunks/a.js:1:2)");
    assert.ok(!JSON.stringify(e).includes(SECRET));
  });

  test("what is too old goes", async () => {
    note({ level: "error", source: "server", tag: S, message: `${S} old`, stack: "" });
    await flushJournal();
    await pool().query("UPDATE diag_events SET last_at = now() - interval '31 days' WHERE message = $1", [`${S} old`]);
    await sweepDiagnostics();
    assert.equal((await pool().query("SELECT 1 FROM diag_events WHERE message = $1", [`${S} old`])).rowCount, 0);
  });
});

describe("the checks", () => {
  test("one that throws fails with the reason, one that hangs is something to look at, one that doesn't apply is left out", async () => {
    const mk = (key: string, run: () => Promise<never | null | { status: "pass"; detail: string }>) => ({ key, label: key, group: "Server" as const, run });
    const out = await runFullCheck({ req: new Request("http://localhost/"), user: {} as never }, [mk("a", async () => { throw new Error("no jane@x.org"); }), mk("b", () => new Promise(() => undefined)), mk("c", async () => null), mk("d", async () => ({ status: "pass", detail: "ok" }))], 100);
    assert.deepEqual(out.map((c) => [c.key, c.status, c.detail]), [["a", "fail", "This check could not be made: no [someone]@x.org"], ["b", "warn", "No answer within 0 seconds."], ["d", "pass", "ok"]]);
  });

  test("a misspelled setting is named, and every one the code reads is known", () => {
    assert.deepEqual(unknownEnv({ COMPASSDOCS_BASE_ULR: "x", COMPASSDOCS_BASE_URL: "x", PATH: "x" }), ["COMPASSDOCS_BASE_ULR"]);
    const read = new Set<string>();
    const walk = (p: string) => {
      if (statSync(p).isDirectory()) return readdirSync(p).forEach((f) => walk(join(p, f)));
      if (/\.(?:ts|tsx|cjs|mjs|js|yml|example|sh)$|Dockerfile|Caddyfile/.test(p)) for (const m of readFileSync(p, "utf8").matchAll(/\bCOMPASSDOCS_[A-Z0-9_]*[A-Z0-9]\b(?!\*|_)/g)) read.add(m[0]);
    };
    for (const p of ["src", "scripts", "deploy", "Dockerfile", "next.config.js", "docker-compose.yml", "docker-compose.local.yml"]) walk(join(ROOT, p));
    assert.deepEqual([...read].filter((n) => !KNOWN_ENV.has(n)).sort(), [], "add it to KNOWN_ENV in lib/diag/runtime");
  });

  test("the lists of what is counted name tables and columns that exist", async () => {
    const { rows } = await pool().query<{ t: string }>("SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public'");
    const have = new Set(rows.map((r) => r.t));
    assert.deepEqual(FEATURES.flatMap((f) => f.tables).filter((t) => !have.has(t)), []);
    for (const [name, table, value] of KINDS) await assert.doesNotReject(pool().query(`SELECT ${value} AS v, count(*) FROM ${table} GROUP BY 1 LIMIT 1`), name);
    for (const [name, table, at, where] of DAILY) await assert.doesNotReject(pool().query(`SELECT max(${at}) FROM ${table} ${where ? `WHERE ${where}` : ""}`), name);
  });
});

describe("a report", () => {
  let report: DiagnosticsReport;

  test("only for people who may read diagnostics", async () => {
    for (const [session, status] of [[null, 401], [plain, 403]] as const) {
      assert.equal((await call(list().GET, request("GET", BASE, session))).status, status);
      assert.equal((await call(list().POST, request("POST", BASE, session, {}))).status, status);
      assert.equal((await call(file().GET, request("GET", `${BASE}/CD-AAAAAAAA`, session), { id: "CD-AAAAAAAA" })).status, status);
      assert.equal((await call(send().POST, request("POST", `${BASE}/CD-AAAAAAAA/send`, session, {}), { id: "CD-AAAAAAAA" })).status, status);
    }
    assert.equal((await call(list().GET, request("GET", BASE, reader))).status, 200);
  });

  test("has the checks, the counts and the browser, and finds the missing file", async () => {
    const r = await call(list().POST, request("POST", BASE, admin, { browser: { checks: [{ key: "reach", label: "Reaching the server", status: "pass", detail: "12 ms" }, { key: "BAD KEY", label: "x", status: "pass", detail: "" }, { key: "x", label: "x", status: "odd", detail: "" }], facts: { browser: "Edge 140 on Windows", "bad key": 1 } } }));
    assert.equal(r.status, 201);
    report = r.body.report;
    reports.push(report.id);
    assert.ok(isReportId(report.id));
    assert.equal(report.format, "compassdocs-diagnostics");
    assert.equal(report.schema, 1);
    const by = new Map(report.checks.map((c) => [c.key, c]));
    assert.equal(by.get("missing_files")!.status, "fail");
    assert.equal(by.get("schema")!.status, "pass");
    assert.equal(by.get("reach")!.group, "This browser");
    assert.deepEqual(report.browser!.facts, { browser: "Edge 140 on Windows" });
    assert.equal(report.browser!.checks.length, 1);
    assert.equal(report.summary.fail + report.summary.warn + report.summary.pass + report.summary.off, report.checks.length);
    assert.ok(!report.checks.some((c) => c.detail.startsWith("This check could not be made")), JSON.stringify(report.checks.filter((c) => c.detail.startsWith("This check"))));
    assert.ok("tables" in report.workspace);
    const w = report.workspace;
    const n = (await pool().query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public'")).rows[0].n;
    assert.equal(w.tables.length, n, "every table is counted");
    const docs = w.tables.find((t) => t.table === "documents")!;
    assert.ok(docs.rows >= 1 && docs.month! >= 1 && docs.day! >= 1);
    assert.equal(w.features.find((f) => f.key === "documents")!.state, "used this month");
    assert.equal(w.settings.diag_test_choice, "weekly");
    assert.equal(w.settings.diag_test_name, "set");
    assert.equal(w.settings.diag_test_pass, "set");
    assert.deepEqual(Object.entries(w.kinds).filter(([, v]) => v === null), []);
    assert.deepEqual(Object.entries(w.daily).filter(([, v]) => v === null), []);
  });

  test("says nothing of what people wrote, who they are, or a password", () => {
    const text = JSON.stringify(report);
    assert.ok(!text.includes(SECRET), text.slice(Math.max(0, text.indexOf(SECRET) - 200), text.indexOf(SECRET) + 60));
    assert.ok(!/"[^"]*[A-Za-z0-9._%+-]+@example\.test/.test(text));
  });

  test("downloads as the file it is sent as, and is listed", async () => {
    const r = await call(file().GET, request("GET", `${BASE}/${report.id}`, reader), { id: report.id });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-disposition")!, new RegExp(`^attachment; filename="compassdocs-diagnostics-\\d{4}-\\d\\d-\\d\\d-${report.id}\\.json"$`));
    assert.deepEqual(r.body, report);
    assert.equal((await call(file().GET, request("GET", `${BASE}/${report.id}?view=1`, reader), { id: report.id })).headers.get("content-disposition"), null);
    for (const id of ["CD-ZZZZZZZZ", "../x", ""]) assert.equal((await call(file().GET, request("GET", `${BASE}/x`, reader), { id })).status, 404);
    const l = (await call(list().GET, request("GET", BASE, reader))).body.reports.find((x: { id: string }) => x.id === report.id);
    assert.deepEqual(l.summary, report.summary);
    assert.equal(l.sent_to, null);
  });

  test("goes to support by email, with the file, and says why when it can't", async () => {
    const url = `${BASE}/${report.id}/send`;
    const go = (body: unknown) => call(send().POST, request("POST", url, admin, body), { id: report.id });
    assert.equal((await go({ to: "nobody", reply_to: "me@x.org" })).body.field, "to");
    assert.equal((await go({ to: "a@x.org, b@x.org", reply_to: "me@x.org" })).body.field, "to");
    assert.equal((await go({ to: "help@x.org\r\nBcc: z@x.org", reply_to: "me@x.org" })).body.field, "to");
    assert.equal((await go({ to: "help@x.org", reply_to: "" })).body.field, "reply_to");
    // The workspace's mail settings are everyone's: held alone, and put back before they are let go.
    const lock = await lockWorkspaceMail("exclusive");
    try {
      await setting("mail_method", "smtp");
      await setting("smtp_host", "");
      const none = await go({ to: "help@x.org", reply_to: "me@x.org" });
      assert.equal(none.status, 502);
      assert.match(none.body.error, /^The email could not be sent: /);
      const mail = await mailServer();
      try {
        for (const [k, v] of [["smtp_host", "127.0.0.1"], ["smtp_port", String(mail.port)], ["smtp_from", "docs@x.org"], ["smtp_secure", "none"]]) await setting(k, v);
        const r = await go({ to: "help@x.org", reply_to: "me@x.org", note: "The desk is slow since Monday." });
        assert.equal(r.status, 200, r.text);
        assert.equal(mail.got.length, 1);
        assert.match(mail.got[0], /^To: help@x\.org\r$/m);
        assert.match(mail.got[0], /^Reply-To: me@x\.org\r$/m);
        assert.match(mail.got[0], /The desk is slow since Monday\./);
        assert.ok(mail.got[0].includes(`${report.id}.json`));
        const attached = /filename="?compassdocs[\s\S]*?\r\n\r\n([A-Za-z0-9+/=\r\n]+)\r\n--/.exec(mail.got[0])!;
        assert.deepEqual(JSON.parse(Buffer.from(attached[1], "base64").toString("utf8")), report);
      } finally {
        mail.close();
      }
    } finally {
      await putBack();
      await lock.release(await import("../src/lib/helpdesk/email"));
    }
    const l = (await call(list().GET, request("GET", BASE, admin))).body.reports.find((x: { id: string }) => x.id === report.id);
    assert.equal(l.sent_to, "help@x.org");
    const logged = (await pool().query("SELECT action FROM audit_log WHERE details->>'report' = $1 ORDER BY id", [report.id])).rows.map((x) => x.action);
    assert.deepEqual(logged, ["diagnostics.run", "diagnostics.send"]);
  });

  test("the email says what is wrong before anything else", async () => {
    const { subject, text } = reportEmail((await getReport(report.id))!, "", { name: "Jo", email: "jo@x.org" });
    assert.ok(subject.startsWith(`Diagnostics ${report.id}: `));
    assert.match(text, /^No description was given\./);
    assert.ok(text.indexOf("FAILING") < text.indexOf("ATTENTION") || !text.includes("ATTENTION"));
    assert.equal(summaryLine({ fail: 2, warn: 0, pass: 5, off: 1 }), "2 failing, 5 OK, 1 not set up");
  });

  test("ten in ten minutes, then a pause; and only the last ten are kept", async () => {
    resetRateLimitsForTests();
    const { diagnosticsRunRateLimited } = await import("../src/lib/rate-limit");
    for (let i = 0; i < 10; i++) assert.equal(diagnosticsRunRateLimited(S), false);
    assert.equal(diagnosticsRunRateLimited(S), true);
    assert.equal(readBrowser(null), null);
    assert.equal(readBrowser({ checks: Array.from({ length: 50 }, () => ({ key: "a", label: "a", status: "pass", detail: "x".repeat(900) })), facts: 4 })!.checks.length, 20);
  });
});

describe("the command for a server that won't start", () => {
  const run = (env: Record<string, string>, ...args: string[]) =>
    new Promise<{ code: number; out: string }>((resolve) =>
      execFile(process.execPath, [join(ROOT, "scripts/diagnose.cjs"), ...args], { env: { PATH: process.env.PATH, NODE_PATH: join(ROOT, "node_modules"), COMPASSDOCS_LICENSE_URL: "http://127.0.0.1:9", PORT: "9", ...env } as unknown as NodeJS.ProcessEnv, timeout: 40_000 }, (e, out) => resolve({ code: (e?.code as number | undefined) ?? 0, out }))
    );
  const dir = mkdtempSync(join(tmpdir(), "diag-"));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const folders = { COMPASSDOCS_UPLOAD_DIR: dir, COMPASSDOCS_BACKUP_DIR: dir };

  test("a wrong password and a missing folder are said in plain words, and the password isn't", async () => {
    const u = new URL(process.env.DATABASE_URL!);
    u.password = `wrong${SECRET}`;
    const r = await run({ ...folders, DATABASE_URL: String(u), COMPASSDOCS_BACKUP_DIR: join(dir, "nope") });
    assert.equal(r.code, 1);
    assert.match(r.out, /FAILING {4}Connection: .*The password in DATABASE_URL is not the database's/);
    assert.match(r.out, /FAILING {4}Backups folder: .* doesn't exist/);
    assert.ok(!r.out.includes(SECRET));
    assert.deepEqual(readdirSync(dir), [], "it leaves nothing behind");
  });

  test("--json is a report in the same format", async () => {
    const r = await run({ ...folders, DATABASE_URL: process.env.DATABASE_URL! }, "--json");
    const j = JSON.parse(r.out);
    assert.equal(j.format, "compassdocs-diagnostics");
    assert.equal(j.schema, 1);
    assert.equal(j.source, "command");
    assert.ok(isReportId(j.id));
    assert.equal(j.checks.find((c: { key: string }) => c.key === "database").status, "pass");
    assert.equal(j.summary.pass + j.summary.warn + j.summary.fail + j.summary.off, j.checks.length);
    assert.ok(!r.out.includes(new URL(process.env.DATABASE_URL!).password + "@"));
  });

  test("no DATABASE_URL", async () => {
    assert.match((await run(folders)).out, /FAILING {4}Settings: DATABASE_URL is not set/);
  });
});
