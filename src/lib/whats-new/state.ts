// What's new: which version runs on this database, and since when. Written
// at boot, under lib/db's boot lock, so replicas that start together write
// it once. Kept apart from lib/whats-new, which reads the database through
// lib/db: this file is what lib/db itself imports.

import type { PoolClient } from "pg";
import { currentVersion } from "../version";
import { nextVersionState, parseVersionState } from "./select";

/** The settings row: a VersionState as JSON. */
export const VERSION_STATE_KEY = "whats_new_state";

/**
 * Runs after the schema and before a fresh install's first account is made,
 * so that account is newer than `since` and is never told about an update.
 * An install that comes from before this feature has accounts older than it:
 * they are. Never the reason a boot fails: without the row, nobody is told.
 */
export async function recordRunningVersion(client: Pick<PoolClient, "query">, running = currentVersion()): Promise<void> {
  try {
    await record(client, running);
  } catch (e) {
    console.error("[whats-new] couldn't record the running version:", e);
  }
}

async function record(client: Pick<PoolClient, "query">, running: string): Promise<void> {
  const r = await client.query<{ value: string | null; now: string }>("SELECT now() AS now, (SELECT value FROM settings WHERE key = $1) AS value", [VERSION_STATE_KEY]);
  const next = nextVersionState(parseVersionState(r.rows[0].value), running, r.rows[0].now);
  if (!next) return;
  await client.query("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [VERSION_STATE_KEY, JSON.stringify(next)]);
}
