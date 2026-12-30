#!/usr/bin/env node
// CompassDocs from the command line (1.31.0), for when it won't start or
// nobody can sign in:
//
//   docker compose run --rm --no-deps app node diagnose.cjs            when it won't start
//   docker compose exec app node diagnose.cjs                when it runs
//   … --json > diagnostics.json                              the same as a file to send
//
// It looks at the settings, the database, the encryption key, the folders,
// memory, disk, the network and the running server, and says what is wrong
// in plain words. It changes nothing (each folder gets one empty file, taken
// away again) and prints no password, key or address of a person. The file
// has the same format as the report from Settings → System → Diagnostics
// (src/lib/diag/shared), with "source": "command".
//
// Plain CommonJS; `pg` is the copy the app itself uses. Exit code 1 when a
// check fails.

"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const env = process.env;
const on = (v) => /^(1|true|yes)$/i.test(String(v || "").trim());
const cloud = on(env.COMPASSDOCS_CLOUD);
const uploads = env.COMPASSDOCS_UPLOAD_DIR || path.join(process.cwd(), "uploads");
const backups = env.COMPASSDOCS_BACKUP_DIR || path.join(process.cwd(), "backups");
const blob = String(env.COMPASSDOCS_FILE_STORE || "").trim().toLowerCase() === "blob";

/** What lib/diag/scrub does, in short: no passwords, tokens, keys, people or public addresses. */
function scrub(text) {
  return String(text)
    .slice(0, 4000)
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)([^\s@/]+)@/gi, "$1[redacted]@")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/g, "$1 [redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, "[redacted]")
    .replace(/\b(AccountKey|SharedAccessSignature|accesskey)=[^;\s"']+/gi, "$1=[redacted]")
    .replace(/[A-Za-z0-9._%+'-]{1,64}@([A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,5})/g, "[someone]@$1")
    .slice(0, 900);
}

const checks = [];
const say = (group, key, label, status, detail) => checks.push({ key, label, group, status, detail: scrub(detail), ms: 0 });
const mb = (b) => (b >= 2 ** 30 ? `${(b / 2 ** 30).toFixed(1)} GB` : `${Math.round(b / 2 ** 20)} MB`);

const within = (ms, p) => {
  let t;
  return Promise.race([p, new Promise((_, no) => (t = setTimeout(() => no(new Error(`no answer within ${ms / 1000} seconds`)), ms)))]).finally(() => clearTimeout(t));
};

/** 32 bytes as hex or base64 (lib/secretbox parseKeyMaterial). */
function keyOf(raw) {
  const s = String(raw).trim();
  if (/^[0-9a-f]{64}$/i.test(s)) return Buffer.from(s, "hex");
  const b = Buffer.from(s, "base64");
  return b.length === 32 ? b : null;
}

function opens(sealed, key) {
  try {
    const raw = Buffer.from(sealed.slice("enc:v1:".length), "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(raw.subarray(12, 28));
    Buffer.concat([d.update(raw.subarray(28)), d.final()]);
    return true;
  } catch {
    return false;
  }
}

function checkSettings() {
  if (!env.DATABASE_URL) say("Server", "settings", "Settings", "fail", "DATABASE_URL is not set, so CompassDocs doesn't know its database. Add it to .env or the compose file.");
  else {
    try {
      new URL(env.DATABASE_URL);
      say("Server", "settings", "Settings", "pass", "DATABASE_URL is set.");
    } catch {
      say("Server", "settings", "Settings", "fail", "DATABASE_URL is not a valid address. A password with @, : / or # in it has to be written percent-encoded.");
    }
  }
  const major = Number(process.versions.node.split(".")[0]);
  say("Server", "node", "Node", major >= 20 ? "pass" : "fail", major >= 20 ? process.version : `${process.version} is too old. CompassDocs needs Node 20 or newer.`);
}

async function limitOf(file) {
  try {
    const n = Number(fs.readFileSync(file, "utf8").trim());
    return n > 0 && n < 2 ** 50 ? n : null;
  } catch {
    return null;
  }
}

async function checkMachine() {
  const limit = (await limitOf("/sys/fs/cgroup/memory.max")) || (await limitOf("/sys/fs/cgroup/memory/memory.limit_in_bytes"));
  const have = limit || os.totalmem();
  say("Server", "memory", "Memory", have < 700 * 2 ** 20 ? "warn" : "pass", `${mb(have)} ${limit ? "allowed for this container" : "in this machine"}, ${mb(os.freemem())} free.${have < 700 * 2 ** 20 ? " That is little: the server may be stopped when it is busy." : ""}`);
}

function checkFolder(key, label, dir) {
  const probe = path.join(dir, `.diagnose-${process.pid}`);
  try {
    if (!fs.existsSync(dir)) return say("Files and backups", key, label, "fail", `${dir} doesn't exist. Is the volume mounted?`);
    fs.writeFileSync(probe, "");
    fs.unlinkSync(probe);
  } catch (e) {
    return say("Files and backups", key, label, "fail", `${dir} can't be written to (${e.code || e.message}). The app runs as user 1001: give it the folder with chown -R 1001:1001.`);
  }
  const s = fs.statfsSync(dir);
  const free = s.bavail * s.bsize;
  say("Files and backups", key, label, free < 500 * 2 ** 20 ? "fail" : free < 2 * 2 ** 30 ? "warn" : "pass", `${dir} can be written to, with ${mb(free)} free.${free < 500 * 2 ** 20 ? " It is nearly full." : ""}`);
}

/** The app's own rules for a connection (lib/db). */
function connection() {
  const url = env.DATABASE_URL;
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    /* not an address: as the app does, taken for local */
  }
  const local = ["", "localhost", "127.0.0.1", "::1"].includes(host);
  const off = env.DATABASE_SSL === "disable" || /sslmode=disable/.test(url);
  const ssl = env.DATABASE_SSL === "require" || (!local && !off) ? { rejectUnauthorized: false } : undefined;
  return { connectionString: url, ssl, connectionTimeoutMillis: 8000, statement_timeout: 10000 };
}

const DB_HELP = {
  ENOTFOUND: "Its name can't be found. Is the database's container running, and on the same network?",
  EAI_AGAIN: "Its name can't be found. Is the database's container running, and on the same network?",
  ECONNREFUSED: "Nothing answers there. Is the database running? docker compose ps shows it.",
  ETIMEDOUT: "It doesn't answer. A firewall may be in the way.",
  "28P01": "The password in DATABASE_URL is not the database's. Changing POSTGRES_PASSWORD later doesn't change it in a database that exists.",
  "28000": "The database refuses this user or connection.",
  "3D000": "The database named in DATABASE_URL doesn't exist.",
  53300: "It has no free connections.",
  "57P03": "It is still starting. Wait a minute and try again.",
};

async function checkDatabase(report) {
  if (!env.DATABASE_URL) return;
  if (String(env.DATABASE_AUTH || "").trim().toLowerCase() === "entra") return say("Database", "database", "Connection", "off", "It signs in with Microsoft Entra, which only the running app can do.");
  let pg;
  try {
    pg = require("pg");
  } catch {
    return say("Database", "database", "Connection", "fail", "The Postgres driver isn't here. Run this in the app's folder or container.");
  }
  const client = new pg.Client(connection());
  client.on("error", () => undefined);
  try {
    const at = Date.now();
    await within(10_000, client.connect());
    const v = (await client.query("SELECT split_part(version(), ' on ', 1) AS version, pg_database_size(current_database())::float8 AS bytes, clock_timestamp() AS now, to_regclass('settings')::text AS settings, to_regclass('diag_events')::text AS diag")).rows[0];
    say("Database", "database", "Connection", "pass", `${v.version}, ${mb(v.bytes)}, answered in ${Date.now() - at} ms.`);
    report.database = { version: v.version, bytes: v.bytes };
    const apart = Math.abs(new Date(v.now).getTime() - Date.now()) / 1000;
    say("Server", "clock", "Clock", apart > 30 ? "warn" : "pass", apart > 30 ? `This server's clock and the database's are ${Math.round(apart)} seconds apart.` : "Agrees with the database.");
    // The lock a starting server holds while it changes the tables (lib/db).
    const held = (await client.query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND objid = 728341 AND granted")).rows[0].n;
    const { n } = (await client.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public'")).rows[0];
    if (held) say("Database", "schema", "Tables", "warn", "A server is changing the tables right now. A large database can take minutes: let it finish.");
    else if (!v.settings) say("Database", "schema", "Tables", "warn", "The database is empty. CompassDocs makes its tables when it first starts; if this isn't a new install, DATABASE_URL points at the wrong database.");
    else say("Database", "schema", "Tables", "pass", `${n} tables.`);
    const waiting = (await client.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND state LIKE 'idle in transaction%' AND now() - state_change > interval '5 minutes'")).rows[0].n;
    if (waiting) say("Database", "stuck", "Stuck work", "warn", `${waiting} transactions left open for over five minutes. They can hold up an update: restart whatever opened them.`);
    if (v.settings) await checkKey(client);
    if (v.diag) {
      const errors = await client.query("SELECT level, source, tag, message, stack, version, count, first_at, last_at FROM diag_events WHERE last_at > now() - interval '7 days' ORDER BY (level = 'error') DESC, last_at DESC LIMIT 50");
      const starts = await client.query("SELECT at, version FROM diag_starts ORDER BY at DESC LIMIT 20");
      report.errors = errors.rows;
      report.starts = starts.rows;
      const [last] = errors.rows;
      if (last) say("Server", "errors", "Last recorded error", last.level === "error" ? "warn" : "pass", `${new Date(last.last_at).toISOString().slice(0, 16).replace("T", " ")} UTC, ${last.count} times: ${last.message}`);
    }
  } catch (e) {
    const help = DB_HELP[e.code] || (/does not support SSL/.test(e.message) ? "Set DATABASE_SSL=disable for a database in the same compose file." : "");
    say("Database", "database", "Connection", "fail", `The database can't be used: ${e.message || e.code}. ${help}`.trim());
  } finally {
    await within(2_000, client.end()).catch(() => undefined);
  }
}

async function checkKey(client) {
  const sealed = (await client.query("SELECT value FROM settings WHERE value LIKE 'enc:v1:%'")).rows.map((r) => r.value);
  const file = env.COMPASSDOCS_KEY_FILE || path.join(uploads, ".secret.key");
  let key = null;
  if (env.COMPASSDOCS_SECRET_KEY) {
    key = keyOf(env.COMPASSDOCS_SECRET_KEY);
    if (!key) return say("Server", "key", "Encryption key", "fail", "COMPASSDOCS_SECRET_KEY must be 32 bytes: 64 hex or 44 base64 characters.");
  } else {
    try {
      key = keyOf(fs.readFileSync(file, "utf8"));
      if (!key) return say("Server", "key", "Encryption key", "fail", `The key file ${file} doesn't hold a valid key.`);
    } catch (e) {
      if (e.code !== "ENOENT") return say("Server", "key", "Encryption key", "fail", `The key file ${file} can't be read (${e.code}). The app runs as user 1001: give it the file with chown 1001:1001.`);
      return say("Server", "key", "Encryption key", sealed.length ? "fail" : "pass", sealed.length ? `The key file ${file} is missing, and ${sealed.length} saved passwords need it. Put it back from a copy of the uploads folder.` : "None yet; it is made when the first password is saved.");
    }
  }
  const lost = sealed.filter((s) => !opens(s, key)).length;
  say("Server", "key", "Encryption key", lost ? "fail" : "pass", lost ? `${lost} of ${sealed.length} saved passwords can't be opened with this key. Put the old key back.` : `Opens all ${sealed.length} saved passwords.`);
}

async function checkNetwork() {
  const target = env.COMPASSDOCS_LICENSE_URL || "https://api.github.com";
  try {
    await fetch(new URL(target).origin, { method: "HEAD", signal: AbortSignal.timeout(8000) });
    say("Integrations", "outbound", "Reaching the internet", "pass", `${new URL(target).host} answers.`);
  } catch (e) {
    say("Integrations", "outbound", "Reaching the internet", "warn", `${new URL(target).host} can't be reached (${(e.cause && e.cause.code) || e.message}). Email, sign-in with Microsoft or Google and updates need it.`);
  }
}

async function checkServer() {
  const port = env.PORT || 3000;
  try {
    const r = await fetch(`http://127.0.0.1:${port}/readyz`, { signal: AbortSignal.timeout(5000) });
    say("Server", "running", "Running server", r.ok ? "pass" : "warn", r.ok ? `Answers on port ${port} and is ready.` : `Answers on port ${port} but isn't ready (${r.status}).`);
  } catch {
    say("Server", "running", "Running server", "off", `Nothing answers on port ${port} in here. That is as it should be with "docker compose run"; use "docker compose exec" to look at a server that runs.`);
  }
}

function version() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, fs.existsSync(path.join(__dirname, "package.json")) ? "" : "..", "package.json"), "utf8")).version || "";
  } catch {
    return "";
  }
}

async function main() {
  const report = {};
  checkSettings();
  await checkMachine();
  if (blob) say("Files and backups", "uploads", "File storage", "off", "Files are in Azure Blob Storage, which the running app checks.");
  else checkFolder("uploads", "Files folder", uploads);
  if (!cloud) checkFolder("backups", "Backups folder", backups);
  await Promise.all([checkDatabase(report), checkNetwork(), checkServer()]);
  const summary = { fail: 0, warn: 0, pass: 0, off: 0 };
  for (const c of checks) summary[c.status]++;
  if (process.argv.includes("--json")) {
    const id = `CD-${Array.from({ length: 8 }, () => "23456789ABCDEFGHJKMNPQRSTUVWXYZ"[crypto.randomInt(31)]).join("")}`;
    const file = {
      format: "compassdocs-diagnostics",
      schema: 1,
      source: "command",
      id,
      created_at: new Date().toISOString(),
      install: { version: version(), hosting: cloud ? "cloud" : "self-hosted" },
      summary,
      checks,
      server: { node: process.version, platform: `${os.platform()} ${os.arch()} ${os.release()}`, cpus: os.cpus().length, environment: { set: Object.keys(env).filter((k) => /^(COMPASSDOCS_|DATABASE_|OTEL_|HTTPS?_PROXY$|NODE_)/.test(k)).sort() } },
      ...report,
    };
    process.stdout.write(`${JSON.stringify(file, null, 2)}\n`);
  } else {
    const WORD = { pass: "OK       ", warn: "ATTENTION", fail: "FAILING  ", off: "-        " };
    const order = { fail: 0, warn: 1, pass: 2, off: 3 };
    console.log(`CompassDocs ${version()} diagnostics\n`);
    for (const c of [...checks].sort((a, b) => order[a.status] - order[b.status])) console.log(`${WORD[c.status]}  ${c.label}: ${c.detail}`);
    console.log(`\n${summary.fail} failing, ${summary.warn} ${summary.warn === 1 ? "needs" : "need"} attention, ${summary.pass} OK.${summary.fail ? " Send the output of the same command with --json to support if you need help." : ""}`);
  }
  process.exitCode = summary.fail ? 1 : 0;
}

if (require.main === module) main();
module.exports = { scrub, keyOf, opens };
