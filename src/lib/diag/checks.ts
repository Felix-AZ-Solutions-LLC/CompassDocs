// The full check (1.31.0, Settings → System → Diagnostics → Run full check):
// everything lib/diagnostics already asked, and what used to take someone
// with a shell: memory, disk, restarts, the encryption key, stuck queries,
// broken indexes, missing files, backups, background jobs, each mailbox,
// each sign-in and sync connection, and the errors of the last day.
//
// Every check answers: one that throws is a failure that says so, one that
// takes over CHECK_MS is something to look at. Nothing here changes
// anything, sends anything, or says a person's name. Server-only.

import "server-only";
import { isCloud } from "../cloud";
import { pool, schemaReady } from "../db";
import * as base from "../diagnostics";
import type { DiagnosticCheck } from "../diagnostics";
import { featureEnabled } from "../ee";
import { fileStore, fileStoreKind } from "../file-store";
import type { SessionUser } from "../types";
import { uploadDir } from "../uploads";
import { recentEvents } from "./journal";
import { containerMemory, diskOf, eventLoopDelayMs, unknownEnv } from "./runtime";
import { scrub } from "./scrub";
import type { CheckGroup, FullCheck, FullStatus } from "./shared";

export const CHECK_MS = 15_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type Found = Omit<DiagnosticCheck, "status" | "key" | "label" | "off"> & { status: FullStatus };
interface Check {
  key: string;
  label: string;
  group: CheckGroup;
  /** Null: it doesn't apply here, and isn't shown. */
  run: (ctx: Context) => Promise<Found | null>;
}
interface Context {
  req: Request;
  user: SessionUser;
  now: number;
}

const ok = (detail: string): Found => ({ status: "pass", detail });
const look = (detail: string, fix?: Found["fix"]): Found => ({ status: "warn", detail, fix });
const bad = (detail: string, fix?: Found["fix"]): Found => ({ status: "fail", detail, fix });
const off = (detail: string, fix?: Found["fix"]): Found => ({ status: "off", detail, fix });
const N = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const size = (b: number) => (b >= 2 ** 30 ? `${(b / 2 ** 30).toFixed(1)} GB` : `${Math.round(b / 2 ** 20)} MB`);
const ago = (ms: number) => (ms < HOUR ? N(Math.max(1, Math.round(ms / 60_000)), "minute") : ms < 2 * DAY ? N(Math.round(ms / HOUR), "hour") : N(Math.round(ms / DAY), "day"));
const one = async <T extends Record<string, unknown>>(sql: string, params?: unknown[]) => (await pool().query<T>(sql, params)).rows[0];

/** A check lib/diagnostics already has, in this list. */
const existing =
  (run: (ctx: Context) => Promise<DiagnosticCheck | null> | DiagnosticCheck): Check["run"] =>
  async (ctx) => {
    const c = await run(ctx);
    return c && { status: c.off ? "off" : c.status, detail: c.detail, fix: c.fix };
  };

const disk = (what: string, dir: () => string | Promise<string>) => async (): Promise<Found | null> => {
  const d = await diskOf(await dir());
  if (!d) return null;
  const said = `${size(d.free)} free of ${size(d.total)} for ${what}.`;
  if (d.free < 500 * 2 ** 20) return bad(`${said} It is nearly full: free some space or make the disk larger.`);
  return d.free < 2 * 2 ** 30 || d.free / d.total < 0.05 ? look(`${said} Make room before it fills up.`) : ok(said);
};

export const CHECKS: Check[] = [
  // --- Server
  {
    key: "restarts",
    label: "Restarts",
    group: "Server",
    run: async () => {
      const r = await one<{ n: number }>("SELECT count(*)::int AS n FROM diag_starts WHERE at > now() - interval '24 hours'");
      const up = ago(process.uptime() * 1000);
      if (r.n <= 6) return ok(`Running for ${up}${r.n ? `; started ${N(r.n, "time")} in the last 24 hours` : ""}.`);
      const said = `Started ${r.n} times in the last 24 hours, and running for ${up}.`;
      return r.n > 20 ? bad(`${said} Something keeps stopping it: see the errors below and the container's log.`) : look(`${said} That is more than updates explain, unless there are several copies of the server.`);
    },
  },
  {
    key: "memory",
    label: "Memory",
    group: "Server",
    run: async () => {
      const v8 = await import("node:v8");
      const heap = v8.getHeapStatistics();
      const [c, rss] = [await containerMemory(), process.memoryUsage().rss];
      const heapShare = process.memoryUsage().heapUsed / heap.heap_size_limit;
      const share = c.limit ? rss / c.limit : 0;
      const said = `The server uses ${size(rss)}${c.limit ? ` of the ${size(c.limit)} its container may use` : ""}.`;
      if (heapShare > 0.92 || share > 0.95) return bad(`${said} It is about to run out and will be stopped: give the container more memory.`);
      return heapShare > 0.8 || share > 0.85 ? look(`${said} That is close to its limit.`) : ok(said);
    },
  },
  {
    key: "busy",
    label: "Answering in time",
    group: "Server",
    run: async () => {
      const ms = await eventLoopDelayMs();
      return ms > 250 ? look(`The server was ${ms} ms late with its own timers just now: something keeps it busy, so pages are slow for everyone.`) : ok("The server is not overloaded.");
    },
  },
  {
    key: "clock",
    label: "Clock",
    group: "Server",
    run: async () => {
      const t = Date.now();
      const r = await one<{ now: Date }>("SELECT clock_timestamp() AS now");
      const apart = Math.abs(new Date(r.now).getTime() - (t + Date.now()) / 2);
      return apart > 30_000 ? look(`The server's clock and the database's are ${ago(apart)} apart. Codes, links and schedules can fail: turn on time sync on both machines.`) : ok("The server and the database agree on the time.");
    },
  },
  {
    key: "key",
    label: "Encryption key",
    group: "Server",
    run: async () => {
      const { getMasterKey, isSealed, MasterKeyError, openSecret } = await import("../secretbox");
      try {
        getMasterKey();
      } catch (e) {
        // Its message says what to do.
        if (e instanceof MasterKeyError) return bad(e.message);
        throw e;
      }
      const { rows } = await pool().query<{ value: string }>("SELECT value FROM settings WHERE value LIKE 'enc:v1:%'");
      const lost = rows.filter((r) => isSealed(r.value) && openSecret(r.value) === "").length;
      return lost ? bad(`${N(lost, "saved password")} of ${rows.length} can't be opened with this server's key. The key file or COMPASSDOCS_SECRET_KEY was changed: put the old one back, or enter those passwords again.`) : ok(rows.length ? `Opens all ${N(rows.length, "saved password")}.` : "Readable.");
    },
  },
  {
    key: "environment",
    label: "Environment settings",
    group: "Server",
    run: async () => {
      const unknown = unknownEnv();
      return unknown.length ? look(`CompassDocs doesn't know ${unknown.slice(0, 5).join(", ")}${unknown.length > 5 ? ` and ${unknown.length - 5} more` : ""}. Check the spelling: a setting with a typo does nothing.`) : ok("Every COMPASSDOCS_ setting is one CompassDocs knows.");
    },
  },
  {
    key: "errors",
    label: "Errors in the last day",
    group: "Server",
    run: async ({ now }) => {
      const events = (await recentEvents(100, 1)).filter((e) => e.level === "error" && now - Date.parse(e.last_at) < DAY);
      if (!events.length) return ok("None.");
      const [most] = [...events].sort((a, b) => b.count - a.count);
      return look(`${N(events.length, "different error")}. Most often: “${most.message.slice(0, 160)}”. They are listed further down.`);
    },
  },
  // --- Database
  { key: "database", label: "Connection", group: "Database", run: existing(() => base.checkDatabase()) },
  { key: "schema", label: "Tables up to date", group: "Database", run: async () => (schemaReady() ? ok("This version's tables are in place.") : bad("This version's changes to the database could not be made. The log says why; the server tries again by itself.")) },
  {
    key: "pool",
    label: "Free connections",
    group: "Database",
    run: async () => {
      const p = pool() as unknown as { totalCount?: number; waitingCount?: number };
      const r = await one<{ used: number; most: number }>("SELECT (SELECT count(*) FROM pg_stat_activity)::int AS used, current_setting('max_connections')::int AS most");
      const said = `${r.used} of the database's ${r.most} connections in use, ${p.totalCount ?? 0} by this server.`;
      if (r.used > r.most * 0.95) return bad(`${said} New ones will be refused.`);
      return (p.waitingCount ?? 0) > 5 || r.used > r.most * 0.8 ? look(`${said} ${p.waitingCount ? `${N(p.waitingCount, "request")} waiting for one.` : "Few are left."}`) : ok(said);
    },
  },
  {
    key: "stuck",
    label: "Stuck work",
    group: "Database",
    run: async () => {
      const r = await one<{ long: number; idle: number; blocked: number }>(
        `SELECT count(*) FILTER (WHERE state = 'active' AND now() - query_start > interval '1 minute')::int AS long,
                count(*) FILTER (WHERE state LIKE 'idle in transaction%' AND now() - state_change > interval '5 minutes')::int AS idle,
                count(*) FILTER (WHERE cardinality(pg_blocking_pids(pid)) > 0 AND now() - query_start > interval '10 seconds')::int AS blocked
           FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND backend_type = 'client backend'`
      );
      const said = [r.long && `${N(r.long, "query", "queries")} running for over a minute`, r.idle && `${N(r.idle, "transaction")} left open`, r.blocked && `${N(r.blocked, "query", "queries")} waiting for another`].filter(Boolean);
      return said.length ? look(`${said.join(", ")}.`) : ok("Nothing is stuck.");
    },
  },
  {
    key: "indexes",
    label: "Indexes",
    group: "Database",
    run: async () => {
      const { rows } = await pool().query<{ name: string }>("SELECT c.relname AS name FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE NOT i.indisvalid AND c.relnamespace = 'public'::regnamespace");
      return rows.length ? look(`${N(rows.length, "index", "indexes")} not finished: ${rows.slice(0, 5).map((r) => r.name).join(", ")}. Searches they serve are slow until they are built again.`) : ok("All in order.");
    },
  },
  {
    key: "cleanup",
    label: "Database clean-up",
    group: "Database",
    run: async () => {
      const { rows } = await pool().query<{ name: string }>("SELECT relname AS name FROM pg_stat_user_tables WHERE n_dead_tup > 100000 AND n_dead_tup > n_live_tup ORDER BY n_dead_tup DESC LIMIT 5");
      return rows.length ? look(`Postgres isn't keeping up with clean-up on ${rows.map((r) => r.name).join(", ")}. Check that autovacuum is on.`) : ok("Postgres keeps up.");
    },
  },
  // --- Files and backups
  { key: "uploads", label: "File storage", group: "Files and backups", run: existing(() => base.checkUploads()) },
  { key: "disk_files", label: "Space for files", group: "Files and backups", run: async () => (fileStoreKind() === "local" ? disk("files", uploadDir)() : null) },
  {
    key: "missing_files",
    label: "Files in place",
    group: "Files and backups",
    run: async () => {
      const { rows } = await pool().query<{ stored_name: string }>(
        `(SELECT stored_name FROM attachments ORDER BY id DESC LIMIT 150) UNION ALL (SELECT stored_name FROM attachments ORDER BY random() LIMIT 150)`
      );
      const names = [...new Set(rows.map((r) => r.stored_name))];
      if (!names.length) return ok("No files on documents yet.");
      const store = fileStore();
      let gone = 0;
      for (let i = 0; i < names.length; i += 20) gone += (await Promise.all(names.slice(i, i + 20).map((n) => store.stat(n)))).filter((s) => s === null).length;
      return gone ? bad(`${N(gone, "file")} of the ${names.length} looked at are missing from ${store.describe()}. Was the uploads folder moved, or restored without its files?`) : ok(`All ${names.length} looked at are there.`);
    },
  },
  {
    key: "backups",
    label: "Backups",
    group: "Files and backups",
    run: async ({ now }) => {
      if (isCloud()) return null;
      const [{ getAppSettings }, { listBackups }, { destinationStatus }] = await Promise.all([import("../settings-store"), import("../backup"), import("../backup-destinations")]);
      const fix = { href: "/admin/backups", label: "Open Backups" };
      const [every, list, places] = [(await getAppSettings()).backup_frequency as string, await listBackups(), await destinationStatus()];
      const newest = list[0] ? now - Date.parse(list[0].created_at) : null;
      const last = newest === null ? "There is no backup yet." : `The last one is ${ago(newest)} old.`;
      if (every === "off") return look(`Scheduled backups are off. ${last}`, fix);
      if (newest === null || newest > ((every === "weekly" ? 7 : 1) + 1) * DAY) return bad(`Backups have stopped: one is due every ${every === "weekly" ? "week" : "day"}. ${last}`, fix);
      const away = places.filter((p) => p.configured && p.key !== "local");
      return ok(`${last} ${N(list.length, "backup")} kept${away.length ? `, also in ${away.map((p) => p.label).join(" and ")}` : ", on this server only"}.`);
    },
  },
  {
    key: "disk_backups",
    label: "Space for backups",
    group: "Files and backups",
    run: async () => (isCloud() ? null : disk("backups", async () => (await import("../backup")).backupDir())()),
  },
  // --- Email
  { key: "email", label: "Sending email", group: "Email", run: existing(() => base.checkMail({ live: true })) },
  { key: "outbox", label: "Outbox", group: "Email", run: existing(() => base.checkOutbox()) },
  {
    key: "email_result",
    label: "Email of the last week",
    group: "Email",
    run: async () => {
      const r = await one<{ sent: number; failed: number; bounced: number }>(
        `SELECT count(*) FILTER (WHERE sent_at IS NOT NULL)::int AS sent, count(*) FILTER (WHERE status = 'failed')::int AS failed, count(*) FILTER (WHERE bounced_at IS NOT NULL)::int AS bounced
           FROM mail_outbox WHERE created_at > now() - interval '7 days'`
      );
      if (!r.sent && !r.failed) return ok("None was sent.");
      const said = `${N(r.sent, "email")} sent, ${r.failed} failed, ${r.bounced} came back.`;
      return r.failed + r.bounced > Math.max(5, r.sent * 0.05) ? look(said, { href: "/admin/notifications/email#outbox", label: "Open the outbox" }) : ok(said);
    },
  },
  // --- Sign-in and address
  { key: "address", label: "Address and Claude connector", group: "Sign-in and address", run: existing(({ req }) => base.checkMcpConnector(req)) },
  {
    key: "cookies",
    label: "Secure sign-in cookies",
    group: "Sign-in and address",
    run: async () => (/^(1|true|yes)$/i.test(process.env.COMPASSDOCS_INSECURE_COOKIES ?? "") ? look("COMPASSDOCS_INSECURE_COOKIES is on, so sign-in cookies also travel without HTTPS. Turn it off once the site has HTTPS.") : ok("Cookies follow the site's HTTPS.")),
  },
  {
    key: "sso",
    label: "Single sign-on",
    group: "Sign-in and address",
    run: async () => {
      const { getSsoConfig, ssoAuthority, ssoConfigured } = await import("../sso-config");
      const { getSamlConfig, samlConfigured } = await import("../saml-config");
      const [cfg, saml] = await Promise.all([getSsoConfig(), getSamlConfig()]);
      const fix = { href: "/admin/sso", label: "Open Single sign-on" };
      if (!ssoConfigured(cfg)) return samlConfigured(saml) ? ok("SAML is set up.") : off("Not set up. People sign in with a password.", fix);
      const { safeFetch } = await import("../safe-fetch");
      const res = await safeFetch(`${ssoAuthority(cfg).replace(/\/+$/, "")}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) return bad(`The sign-in service answered ${res.status} when asked for its details. Check the tenant or the authority.`, fix);
      return ok(`${cfg.vendor === "google" ? "Google" : cfg.vendor === "microsoft" ? "Microsoft" : "The sign-in service"} answers${cfg.ssoOnly ? ", and is the only way in" : ""}.`);
    },
  },
  {
    key: "sign_ins",
    label: "Failed sign-ins",
    group: "Sign-in and address",
    run: async () => {
      const r = await one<{ good: number; failed: number }>("SELECT count(*) FILTER (WHERE action = 'auth.login')::int AS good, count(*) FILTER (WHERE action = 'auth.login_failed')::int AS failed FROM audit_log WHERE at > now() - interval '24 hours'");
      const said = `${N(r.good, "sign-in")} and ${r.failed} failed in the last 24 hours.`;
      return r.failed > 50 && r.failed > r.good ? look(`${said} Someone may be guessing passwords, or a saved one is wrong.`, { href: "/admin/audit", label: "Open the audit log" }) : ok(said);
    },
  },
  // --- Background work
  ...(
    [
      ["minutely", "Every-minute work", 10 * 60_000, "Email, schedules, the helpdesk's clocks and reminders wait."],
      ["hourly", "Hourly work", 3 * HOUR, "Backups, reminders, digests and syncs wait."],
    ] as const
  ).map(
    ([name, label, late, means]): Check => ({
      key: `job_${name}`,
      label,
      group: "Background work",
      run: async ({ now }) => {
        const { flushJournal } = await import("./journal");
        await flushJournal();
        const r = await one<{ last_ok_at: Date | null; last_ms: number }>("SELECT last_ok_at, last_ms FROM diag_jobs WHERE name = $1", [name]);
        const since = r?.last_ok_at ? now - new Date(r.last_ok_at).getTime() : null;
        if (since !== null && since < late) return ok(`Last done ${ago(since)} ago, in ${r.last_ms < 1000 ? `${r.last_ms} ms` : `${Math.round(r.last_ms / 1000)} seconds`}.`);
        // The first run comes a little after the start.
        if (process.uptime() * 1000 < 5 * 60_000) return ok("Not run yet since the start a moment ago.");
        return bad(`${since === null ? "It has not finished once" : `It last finished ${ago(since)} ago`}. ${means} Restart CompassDocs, and send the report if it happens again.`);
      },
    })
  ),
  {
    key: "job_errors",
    label: "Work that failed",
    group: "Background work",
    run: async ({ now }) => {
      const tags = /^(?:backup|reviews|digest|notify-digest|training|compliance|periodic|directory|maintenance|newsletter|announcements|mail-outbox|doc-schedule|status|helpdesk|ack|domain|proxy|audit|whats-new|support|workspace-export|minutely|hourly)$/;
      const events = (await recentEvents(100, 1)).filter((e) => e.level === "error" && e.source === "server" && tags.test(e.tag) && now - Date.parse(e.last_at) < DAY);
      return events.length ? look(`In the last day: ${events.slice(0, 3).map((e) => `${e.tag}: ${e.message.slice(0, 120)} (${N(e.count, "time")})`).join("; ")}.`) : ok("Nothing failed in the last day.");
    },
  },
  {
    key: "schedules",
    label: "Things due",
    group: "Background work",
    run: async () => {
      const r = await one<{ docs: number; news: number; posts: number }>(
        `SELECT (SELECT count(*) FROM documents WHERE deleted_at IS NULL AND status <> 'published' AND publish_at < now() - interval '15 minutes')::int AS docs,
                (SELECT count(*) FROM newsletters WHERE sent_at IS NULL AND scheduled_at < now() - interval '15 minutes')::int AS news,
                (SELECT count(*) FROM announcements WHERE posted_at IS NULL AND archived_at IS NULL AND publish_at < now() - interval '15 minutes')::int AS posts`
      );
      const said = [r.docs && N(r.docs, "document"), r.news && N(r.news, "newsletter"), r.posts && N(r.posts, "announcement")].filter(Boolean);
      return said.length ? look(`${said.join(", ")} should have gone out by now.`) : ok("Everything scheduled went out in time.");
    },
  },
  // --- Search and AI
  { key: "ai", label: "AI assistant", group: "Search and AI", run: existing(() => base.checkAi()) },
  { key: "semantic", label: "Search by meaning", group: "Search and AI", run: existing(() => base.checkSemantic()) },
  {
    key: "search_index",
    label: "Search index",
    group: "Search and AI",
    run: async () => {
      const r = await one<{ n: number }>("SELECT count(*)::int AS n FROM documents WHERE deleted_at IS NULL AND search IS NULL");
      return r.n ? look(`${N(r.n, "document")} can't be found by search. Saving one puts it back.`) : ok("Every document can be found.");
    },
  },
  // --- Helpdesk
  { key: "agents", label: "Agents", group: "Helpdesk", run: existing(() => base.checkHelpdeskAgents()) },
  {
    key: "live",
    label: "Live updates",
    group: "Helpdesk",
    run: async () => {
      if (!(await featureEnabled("helpdesk"))) return null;
      const { liveAvailable, liveStreamCount } = await import("../helpdesk/live");
      const n = liveStreamCount();
      if (liveAvailable()) return ok(`On, with ${N(n, "open screen")} on this server.`);
      return n ? look("Not connected to the database's notices, so open desks refresh on a timer instead of at once.") : ok("Ready; nobody has the desk open on this server.");
    },
  },
  {
    key: "mailboxes",
    label: "Help mailboxes",
    group: "Helpdesk",
    run: async () => {
      if (!(await featureEnabled("helpdesk"))) return null;
      const r = await one<{ boxes: number; m365: number; failing: number; error: string | null; senders: number }>(
        `SELECT (SELECT count(*) FROM hd_mailboxes)::int AS boxes, (SELECT count(*) FROM hd_m365_mailboxes)::int AS m365,
                (SELECT count(*) FROM hd_m365_mailboxes WHERE last_error <> '')::int AS failing,
                (SELECT last_error FROM hd_m365_mailboxes WHERE last_error <> '' ORDER BY last_error_at DESC NULLS LAST LIMIT 1) AS error,
                (SELECT count(*) FROM hd_send_addresses WHERE last_error <> '')::int AS senders`
      );
      const fix = { href: "/desk/settings/email", label: "Open Email" };
      if (r.failing) return bad(`${r.failing} of ${N(r.m365, "Microsoft 365 mailbox", "Microsoft 365 mailboxes")} can't be read: ${r.error}`, fix);
      if (r.senders) return look(`${N(r.senders, "send-from address", "send-from addresses")} was refused the last time.`, fix);
      return r.boxes ? ok(`${N(r.boxes, "address", "addresses")}, none with a problem.`) : off("No help address yet.", fix);
    },
  },
  {
    key: "desk_stuck",
    label: "Work waiting on the desk",
    group: "Helpdesk",
    run: async () => {
      if (!(await featureEnabled("helpdesk"))) return null;
      const r = await one<{ sends: number; hooks: number; runs: number; mail: number }>(
        `SELECT (SELECT count(*) FROM hd_pending_sends WHERE finished_at IS NULL AND due_at < now() - interval '10 minutes')::int AS sends,
                (SELECT count(*) FROM hd_webhook_deliveries WHERE finished_at IS NULL AND created_at < now() - interval '1 hour')::int AS hooks,
                (SELECT count(*) FROM hd_workflow_runs WHERE state = 'failed' AND started_at > now() - interval '7 days')::int AS runs,
                (SELECT count(*) FROM hd_m365_messages WHERE state = 'failed' AND created_at > now() - interval '7 days')::int AS mail`
      );
      const said = [r.sends && `${N(r.sends, "reply", "replies")} not sent yet`, r.hooks && `${N(r.hooks, "webhook")} not delivered`, r.runs && `${N(r.runs, "workflow")} failed this week`, r.mail && `${N(r.mail, "email")} could not be made into a ticket this week`].filter(Boolean);
      return said.length ? look(`${said.join(", ")}.`) : ok("Nothing is waiting too long.");
    },
  },
  // --- Integrations
  { key: "outbound", label: "Reaching the internet", group: "Integrations", run: existing(() => base.checkOutboundHttps()) },
  {
    key: "connections",
    label: "Microsoft and Google",
    group: "Integrations",
    run: async ({ user, now }) => {
      const { connectionsView } = await import("../connections");
      const view = await connectionsView(user, new Date(now));
      const rows = [...view.microsoft, ...view.google];
      const fix = { href: "/admin/connections", label: "Open Connections" };
      const wrong = rows.filter((r) => r.status === "attention");
      if (wrong.length) return bad(wrong.map((r) => `${r.name}: ${r.note}`).join(" "), fix);
      const ending = rows.filter((r) => view.expiring.includes(r.key));
      if (ending.length) return look(`A secret has ended or ends soon: ${ending.map((r) => `${r.name}${r.expiry?.date ? ` (${r.expiry.date})` : ""}`).join(", ")}.`, fix);
      const on = rows.filter((r) => r.status === "connected");
      return on.length ? ok(`${on.map((r) => r.name).join(", ")}: working.`) : off("None connected.", fix);
    },
  },
  {
    key: "directory_sync",
    label: "Directory sync",
    group: "Integrations",
    run: async ({ now }) => {
      const [{ getDirectorySyncStatus }, { getGoogleSyncStatus }] = await Promise.all([import("../directory-config"), import("../directory-google-config")]);
      const runs = [["Microsoft", await getDirectorySyncStatus()] as const, ["Google", await getGoogleSyncStatus()] as const].filter(([, s]) => s);
      const fix = { href: "/admin/directory", label: "Open Directory" };
      if (!runs.length) return off("Never run.", fix);
      const failed = runs.filter(([, s]) => !s!.ok);
      if (failed.length) return bad(failed.map(([v, s]) => `The last ${v} sync failed: ${s!.error ?? "no reason given"}`).join(" "), fix);
      const held = runs.filter(([, s]) => s!.blocked);
      if (held.length) return look(`The last sync would have removed ${held[0][1]!.blocked!.doomed} of ${held[0][1]!.blocked!.total} people, so removing was held.`, fix);
      return ok(runs.map(([v, s]) => `${v}: ${N(s!.count ?? 0, "person", "people")}, ${ago(now - Date.parse(s!.at))} ago`).join(". ") + ".");
    },
  },
  {
    key: "channels",
    label: "Messages to channels",
    group: "Integrations",
    run: async () => {
      const { listWebhooks } = await import("../db");
      const on = (await listWebhooks()).filter((h) => h.enabled === 1);
      if (!on.length) return off("None set up.");
      const failed = on.filter((h) => (h.last_status ?? "").startsWith("failed"));
      return failed.length ? look(`${failed.length} of ${on.length} aren't arriving. Last answer: ${failed[0].last_status}.`, { href: "/admin/notifications", label: "Open Webhooks" }) : ok(`${N(on.length, "channel")}, all arriving.`);
    },
  },
  {
    key: "status_polls",
    label: "Service status",
    group: "Integrations",
    run: async () => {
      const r = await one<{ n: number; late: number }>("SELECT count(*)::int AS n, count(*) FILTER (WHERE last_checked_at < now() - interval '2 hours')::int AS late FROM status_services");
      if (!r.n) return off("No services followed.");
      return r.late ? look(`${r.late} of ${N(r.n, "service")} not checked for over two hours.`) : ok(`${N(r.n, "service")} followed, all checked lately.`);
    },
  },
  { key: "metrics", label: "Metrics", group: "Integrations", run: existing(() => base.checkMetrics()) },
  // --- License and updates
  { key: "license", label: "License", group: "License and updates", run: existing(() => base.checkLicense()) },
  {
    key: "version",
    label: "Version",
    group: "License and updates",
    run: async () => {
      const { currentVersion, getUpdateStatus } = await import("../version");
      if (isCloud()) return ok(`${currentVersion()}, kept up to date by CompassDocs Cloud.`);
      await getUpdateStatus();
      const { knownUpdate } = await import("../version");
      const u = knownUpdate();
      return u?.available ? look(`${currentVersion()}; ${u.latest.replace(/^v/, "")} is available.`, { href: "/admin/system#version", label: "See the update" }) : ok(`${currentVersion()}, the newest.`);
    },
  },
];

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Asked one by one before the rest, so the checks don't measure one another. */
const ALONE = new Set(["busy", "database", "pool", "clock"]);
/** The rest: this many at a time, which leaves the server connections for the people using it. */
const TOGETHER = 4;

/** Every check, each within its time, in the order of the list. Never throws. */
export async function runFullCheck(ctx: Omit<Context, "now"> & { now?: number }, checks: readonly Check[] = CHECKS, limitMs = CHECK_MS): Promise<FullCheck[]> {
  const full: Context = { now: Date.now(), ...ctx };
  const ask = async (c: Check): Promise<FullCheck | null> => {
    const started = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<Found>((resolve) => {
      timer = setTimeout(() => resolve(look(`No answer within ${Math.round(limitMs / 1000)} seconds.`)), limitMs);
    });
    const found = await Promise.race([c.run(full).catch((e): Found => bad(`This check could not be made: ${said(e)}`)), late]);
    clearTimeout(timer);
    if (!found) return null;
    const { fix, detail, status } = found;
    return { key: c.key, label: c.label, group: c.group, status, detail: scrub(detail, 900), ...(fix && status !== "pass" ? { fix } : {}), ms: Math.round(performance.now() - started) };
  };
  const done = new Map<string, FullCheck | null>();
  for (const c of checks) if (ALONE.has(c.key)) done.set(c.key, await ask(c));
  const waiting = checks.filter((c) => !ALONE.has(c.key));
  await Promise.all(
    Array.from({ length: TOGETHER }, async () => {
      for (let c = waiting.shift(); c; c = waiting.shift()) done.set(c.key, await ask(c));
    })
  );
  return checks.map((c) => done.get(c.key) ?? null).filter((c) => c !== null);
}
