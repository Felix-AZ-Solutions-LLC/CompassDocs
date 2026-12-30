// The process, its container and its database, in numbers (1.31.0). Server-only.

import "server-only";
import os from "node:os";
import v8 from "node:v8";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { readFile, statfs } from "node:fs/promises";
import { backupDir } from "../backup";
import { isCloud } from "../cloud";
import { pool } from "../db";
import { fileStoreKind } from "../file-store";
import { uploadDir } from "../uploads";

/** Every COMPASSDOCS_ variable the app, its image or its compose files read (test/diagnostics-report holds this to the code). */
export const KNOWN_ENV = new Set(
  `ACS_CONNECTION_STRING ACS_ENDPOINT ACS_PER_HOUR ACS_PER_MINUTE ACS_REPLY_TO ACS_SENDER ADMIN_PASSWORD ADMIN_USER AI_MODEL ANTHROPIC_BASE_URL AUDIT_STDOUT AUTHZ_LEGACY
   BACKUP_DIR BASE_URL BIND BLOB_ACCOUNT_URL BLOB_CONNECTION_STRING BLOB_CONTAINER BUILD_SKIP_TYPECHECK CADDY_ADMIN CADDY_CERT_DIR CLOUD DOMAIN DUO_DISABLED DUO_TEST_API_BASE
   EDITION EE EE_VERSION EMBEDDINGS_URL FALLBACK_HOSTS FETCH_ALLOW_PRIVATE FETCH_BLOCK_PRIVATE FILE_STORE HD_ATTACHMENT_MAX_MB INSECURE_COOKIES KEY_FILE
   LICENSE_AUDIENCE LICENSE_KEY LICENSE_TOKEN LICENSE_URL LOG_FORMAT M365_MAIL_TEST_BASE MAIL_TRANSPORT METRICS_TOKEN PASSWORD_HASH_CONCURRENCY PG_BIN PLANTUML_SERVER PUSH_HOSTS PUSH_SUBJECT
   REPO SECRET_KEY SERVER_JS SETUP_TOKEN SHUTDOWN_TIMEOUT SMTP_FROM SMTP_HOST SMTP_PASSWORD SMTP_PORT SMTP_SECURE SMTP_USER SSO_ONLY_DISABLED SSO_SETUP_GRAPH_BASE
   SSO_SETUP_LOGIN_BASE SUPPORT_PUBLIC_KEY TEST_REQUEST_LIMIT_SCALE TLS TRUSTED_PROXY_HOPS UPDATER_TOKEN UPDATER_URL UPLOAD_DIR USAGE_URL VERSION WHATS_NEW_URL WORKSPACE_ID`
    .split(/\s+/)
    .map((n) => `COMPASSDOCS_${n}`)
);

export const unknownEnv = (env: Record<string, string | undefined> = process.env): string[] => Object.keys(env).filter((k) => k.startsWith("COMPASSDOCS_") && !KNOWN_ENV.has(k)).sort();

/** Variables whose value says how the app runs and nothing else. */
const SHOWN_ENV = ["NODE_ENV", "COMPASSDOCS_CLOUD", "COMPASSDOCS_FILE_STORE", "COMPASSDOCS_LOG_FORMAT", "COMPASSDOCS_MAIL_TRANSPORT", "COMPASSDOCS_TRUSTED_PROXY_HOPS", "COMPASSDOCS_INSECURE_COOKIES", "COMPASSDOCS_VERSION", "COMPASSDOCS_EE_VERSION", "DATABASE_SSL", "DATABASE_AUTH", "DATABASE_POOL_MAX"];

async function number(path: string): Promise<number | null> {
  try {
    const n = Number((await readFile(path, "utf8")).trim());
    return Number.isFinite(n) && n > 0 && n < 2 ** 50 ? n : null;
  } catch {
    return null;
  }
}

/** The container's memory limit and use, when it has one (cgroup v2, then v1). */
export async function containerMemory(): Promise<{ limit: number | null; used: number | null }> {
  const [limit2, used2, limit1, used1] = await Promise.all(["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory.current", "/sys/fs/cgroup/memory/memory.limit_in_bytes", "/sys/fs/cgroup/memory/memory.usage_in_bytes"].map(number));
  return { limit: limit2 ?? limit1, used: used2 ?? used1 };
}

export async function diskOf(dir: string): Promise<{ total: number; free: number } | null> {
  try {
    const s = await statfs(dir);
    return { total: s.blocks * s.bsize, free: s.bavail * s.bsize };
  } catch {
    return null;
  }
}

/** How late the process's own timers run, over half a second: high means it is too busy to answer. */
export async function eventLoopDelayMs(): Promise<number> {
  const h = monitorEventLoopDelay({ resolution: 10 });
  h.enable();
  await new Promise((r) => setTimeout(r, 500));
  h.disable();
  // The sampler's own 10 ms are not lateness.
  return Math.max(0, Math.round(h.percentile(99) / 1e6 - 10));
}

const rows = async <T extends Record<string, unknown>>(sql: string): Promise<T[]> => {
  try {
    return (await pool().query<T>(sql)).rows;
  } catch {
    return [];
  }
};

export async function databaseFacts() {
  const [server, settings, extensions, activity, busiest, scans] = await Promise.all([
    rows<{ version: string; bytes: number; cache_hit: number | null; started: Date; deadlocks: number; temp_bytes: number }>(
      `SELECT split_part(version(), ' on ', 1) AS version, pg_database_size(current_database())::float8 AS bytes, pg_postmaster_start_time() AS started,
              round(100.0 * blks_hit / NULLIF(blks_hit + blks_read, 0), 1)::float8 AS cache_hit, deadlocks::int AS deadlocks, temp_bytes::float8 AS temp_bytes
         FROM pg_stat_database WHERE datname = current_database()`
    ),
    rows<{ name: string; value: string }>("SELECT name, current_setting(name) AS value FROM pg_settings WHERE name IN ('max_connections','shared_buffers','work_mem','maintenance_work_mem','effective_cache_size','autovacuum','server_encoding','TimeZone','ssl')"),
    rows<{ extname: string; extversion: string }>("SELECT extname, extversion FROM pg_extension ORDER BY 1"),
    rows<{ state: string; n: number }>("SELECT coalesce(state, 'other') AS state, count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() GROUP BY 1"),
    rows<{ table: string; live: number; dead: number; vacuumed: Date | null }>("SELECT relname AS table, n_live_tup::float8 AS live, n_dead_tup::float8 AS dead, GREATEST(last_vacuum, last_autovacuum) AS vacuumed FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 10"),
    rows<{ table: string; scans: number; read: number }>("SELECT relname AS table, seq_scan::float8 AS scans, seq_tup_read::float8 AS read FROM pg_stat_user_tables ORDER BY seq_tup_read DESC LIMIT 10"),
  ]);
  const p = pool() as unknown as { totalCount?: number; idleCount?: number; waitingCount?: number };
  return {
    ...(server[0] ?? {}),
    settings: Object.fromEntries(settings.map((s) => [s.name, s.value])),
    extensions: Object.fromEntries(extensions.map((e) => [e.extname, e.extversion])),
    connections: Object.fromEntries(activity.map((a) => [a.state, a.n])),
    pool: { open: p.totalCount ?? 0, idle: p.idleCount ?? 0, waiting: p.waitingCount ?? 0 },
    most_dead_rows: busiest,
    most_read_in_full: scans,
  };
}

/** How long a few everyday questions take, in milliseconds. */
export async function timings(): Promise<Record<string, number | null>> {
  const time = async (sql: string) => {
    const t = performance.now();
    try {
      await pool().query(sql);
      return Math.round((performance.now() - t) * 10) / 10;
    } catch {
      return null;
    }
  };
  const pings: number[] = [];
  for (let i = 0; i < 5; i++) pings.push((await time("SELECT 1")) ?? 0);
  return {
    round_trip: pings.sort((a, b) => a - b)[2],
    newest_documents: await time("SELECT id, title FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 20"),
    keyword_search: await time("SELECT id FROM documents WHERE deleted_at IS NULL AND search @@ websearch_to_tsquery('english', 'policy') LIMIT 20"),
    open_tickets: await time("SELECT id FROM hd_tickets WHERE deleted_at IS NULL AND solved_at IS NULL ORDER BY updated_at DESC LIMIT 50"),
    recent_audit: await time("SELECT id FROM audit_log ORDER BY at DESC LIMIT 50"),
  };
}

export async function serverFacts() {
  const mem = process.memoryUsage();
  const heap = v8.getHeapStatistics();
  const local = fileStoreKind() === "local";
  const [container, uploads, backups, loop] = await Promise.all([containerMemory(), local ? diskOf(uploadDir()) : null, isCloud() ? null : diskOf(backupDir()), eventLoopDelayMs()]);
  return {
    node: process.version,
    platform: `${os.platform()} ${os.arch()} ${os.release()}`,
    uptime_seconds: Math.round(process.uptime()),
    machine_uptime_seconds: Math.round(os.uptime()),
    cpus: os.cpus().length,
    load: os.loadavg().map((n) => Math.round(n * 100) / 100),
    memory: { machine_total: os.totalmem(), machine_free: os.freemem(), process: mem.rss, heap_used: mem.heapUsed, heap_limit: heap.heap_size_limit, external: mem.external, container_limit: container.limit, container_used: container.used },
    disk: { files: uploads, backups },
    event_loop_delay_ms: loop,
    file_store: fileStoreKind(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    environment: {
      shown: Object.fromEntries(SHOWN_ENV.filter((k) => process.env[k]).map((k) => [k, process.env[k]])),
      // Names only: what is set, never to what.
      set: Object.keys(process.env).filter((k) => /^(?:COMPASSDOCS_|DATABASE_|OTEL_|HTTPS?_PROXY$|NO_PROXY$|ANTHROPIC_|AZURE_|APPLICATIONINSIGHTS_|NODE_)/.test(k)).sort(),
      unknown: unknownEnv(),
    },
  };
}
