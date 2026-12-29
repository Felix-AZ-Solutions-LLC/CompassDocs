import "server-only";

// The files of documents deleted for good (1.29.5). Until now the rows went
// and the files stayed in the uploads folder (or the blob container) for
// ever, counted by nothing and reachable by nobody.
//
// The purge writes their names down in its own transaction (lib/db
// purgeTrashedTx) and this takes them out of the store afterwards: right
// away, and again at the hourly housekeeping for whatever the store refused.
// So a store that can't be reached delays the clean-up and never the delete.
//
// A file any other row still names is left alone and forgotten here. Stored
// names are random and never given twice, so there shouldn't be one; a file
// is only deleted once every place that keeps one has been asked.

import { pool } from "./db";
import { fileStore } from "./file-store";
import { isValidStoredName } from "./uploads";

/** Every column that names a stored file, and the settings that do inside their value (logos, sign-in artwork, the portal's pictures). */
const STILL_USED = `
  EXISTS (SELECT 1 FROM attachments x WHERE x.stored_name = f.stored_name)
  OR EXISTS (SELECT 1 FROM attachment_versions x WHERE x.stored_name = f.stored_name)
  OR EXISTS (SELECT 1 FROM hd_attachments x WHERE x.stored_name = f.stored_name)
  OR EXISTS (SELECT 1 FROM newsletter_assets x WHERE x.stored_name = f.stored_name)
  OR EXISTS (SELECT 1 FROM newsletter_files x WHERE x.stored_name = f.stored_name)
  OR EXISTS (SELECT 1 FROM site_icons x WHERE x.stored_name = f.stored_name)
  OR EXISTS (SELECT 1 FROM settings x WHERE strpos(x.value, f.stored_name) > 0)`;

/** Files in one go; the rest waits for the next. */
const BATCH = 500;
/** How long a purge waits for the store before it leaves the rest to the housekeeping. */
export const SWEEP_MS = 5_000;

const within = <T>(ms: number, work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    work,
    new Promise<never>((_, no) => {
      timer = setTimeout(() => no(new Error("The file store didn't answer in time.")), ms);
      timer.unref?.();
    }),
  ]).finally(() => clearTimeout(timer));
};

/** The uploads folder's delete is quiet about a file it may not remove (a read-only volume), so it is asked again. */
async function remove(name: string): Promise<void> {
  const store = fileStore();
  await store.delete(name);
  if (store.kind === "local" && (await store.stat(name))) throw new Error("The uploads folder doesn't let this file be removed.");
}

/**
 * Delete what purges left behind. Answers how many files went and how many
 * are still waiting. Stops at the first refusal: a store that is down says no
 * to all of them, and each try could take its whole time-out.
 */
export async function sweepPurgedFiles(ms = SWEEP_MS): Promise<{ deleted: number; waiting: number }> {
  const db = pool();
  const until = Date.now() + ms;
  // The ones not tried yet first, then the ones refused longest ago.
  const rows = (
    await db.query<{ stored_name: string; used: boolean }>(
      `SELECT f.stored_name, (${STILL_USED}) AS used FROM purged_files f ORDER BY f.tried_at NULLS FIRST, f.purged_at LIMIT ${BATCH}`
    )
  ).rows;
  let deleted = 0;
  for (const f of rows) {
    if (f.used || !isValidStoredName(f.stored_name)) {
      await db.query("DELETE FROM purged_files WHERE stored_name = $1", [f.stored_name]);
      continue;
    }
    const left = until - Date.now();
    if (left <= 0) break;
    try {
      await within(left, remove(f.stored_name));
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      await db.query("UPDATE purged_files SET tries = tries + 1, tried_at = now(), last_error = $2 WHERE stored_name = $1", [f.stored_name, why.slice(0, 500)]);
      console.error(`[trash] a deleted document's file is still in the file store, and will be tried again: ${why}`);
      break;
    }
    await db.query("DELETE FROM purged_files WHERE stored_name = $1", [f.stored_name]);
    deleted++;
  }
  const waiting = (await db.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM purged_files")).rows[0].n;
  return { deleted, waiting };
}
